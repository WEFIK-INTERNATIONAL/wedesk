package in.wefik.wedesk.printer;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Asks the site for work, prints it, and says what became of it. The same as Worker.cs of the Windows program. Four threads:
 * one asks, one draws and sends, one looks how the printer is doing, one looks for printers.
 */
final class Worker {
    private static final Map<String, String> WORDS = Map.of(
        "paper", "Out of paper. Put paper in, it goes on by itself.",
        "offline", "The printer does not answer. Is it switched on and in this Wi-Fi?",
        "jam", "Paper is stuck in the printer.",
        "door", "The printer is open. Close it.",
        "attention", "The printer needs you. Look at its lights or its screen.");

    private static final class Report {
        final String file, state, note;
        final int pages;

        Report(String file, String state, String note, int pages) {
            this.file = file;
            this.state = state;
            this.note = note;
            this.pages = pages;
        }
    }

    private final Site site;
    private final String version, device;
    private final Memory memory;
    private final Finder finder;
    private final Drawer drawer;
    private final Screen screen;
    private final Listener listener = new Listener(this::wake);
    private final Printers printers;

    // What the threads share, behind one lock.
    private final Object lock = new Object();
    private final List<Report> reports = new ArrayList<>();
    private final List<Job> jobs = new ArrayList<>();
    private Map<String, Object> work;
    private Job current;
    private boolean woken, connect, disconnect, slept;
    private volatile boolean running = true;

    // Only the thread that asks touches these.
    private String key, code;
    private volatile String page;
    private boolean accepted, fresh = true;
    private String shop, newer;
    private Object told;
    private Screen.State shown;
    private int listed; // printers on that screen

    Worker(String site, String version, String device, Memory memory, Finder finder, Drawer drawer, Screen screen) {
        this.site = new Site(site);
        this.version = version;
        this.device = device;
        this.memory = memory;
        this.finder = finder;
        this.drawer = drawer;
        this.screen = screen;
        printers = new Printers(finder, memory);
        key = memory.get("key");
        accepted = key != null;
        if (!accepted && memory.get("request") != null) {
            // Android has ended the app while its owner was looking at the code in the browser.
            Map<String, Object> request = Json.map(memory.get("request"));
            key = (String) request.get("key");
            code = (String) request.get("code");
            page = (String) request.get("page");
        }
    }

    /** It belongs to a shop, or has asked for one. Otherwise there is nothing to do. */
    static boolean needed(Memory memory) { return memory.get("key") != null || memory.get("request") != null; }

    void start() {
        if (accepted) show(Screen.State.Kind.ON, null, "", "One moment.", true);
        else if (key != null) show(Screen.State.Kind.ACCEPT, code, null, null, true);
        thread("ask", this::ask);
        thread("print", this::print);
        thread("look", this::look);
        thread("find", this::find);
    }

    private static void thread(String name, Runnable what) {
        Thread t = new Thread(what, name);
        t.setDaemon(true);
        t.start();
    }

    void stop() {
        running = false;
        synchronized (lock) {
            for (Job job : jobs) job.stop("stopped");
            lock.notifyAll();
        }
        thread("end", () -> listener.listen(null, null));
    }

    void wake() {
        synchronized (lock) {
            woken = true;
            lock.notifyAll();
        }
    }

    void connect() { synchronized (lock) { connect = true; } wake(); }

    void disconnect() { synchronized (lock) { disconnect = true; } wake(); }

    /** Another Wi-Fi, or the phone has slept: the line to Supabase is dead by now, even if nobody has noticed. */
    void awake() { synchronized (lock) { slept = true; } wake(); }

    List<Printers.One> printers() { return printers.all(); }

    /** A printer that hides, by its address. Takes a while. False when no printer answers there. */
    boolean add(String address) {
        boolean found = printers.add(address);
        if (found) wake();
        return found;
    }

    void remove(String name) {
        printers.remove(name);
        wake();
    }

    /** Where the owner accepts this phone, or the job list. Always a page of our own site. */
    String page() {
        String p = page;
        return p != null && p.startsWith(site.base + "/") ? p : site.base + "/dashboard";
    }

    private void show(Screen.State.Kind kind, String code, String shop, String line, boolean awake) {
        Screen.State state = new Screen.State(kind, code, shop, line, awake, newer);
        int found = printers.all().size();
        if (state.same(shown) && found == listed) return;
        shown = state;
        listed = found;
        screen.show(state);
    }

    // ------------------------------------------------------------ asking

    private void ask() {
        for (int failed = 0; running; ) {
            int seconds;
            try {
                seconds = question();
                failed = 0;
            } catch (Site.Refused e) {
                forget(accepted ? "WeDesk no longer prints on this phone. Press Connect to change that." : "This phone was not accepted. Press Connect to try again.");
                seconds = -1;
            } catch (IOException | RuntimeException e) {
                seconds = Math.min(60, 2 << failed);
                failed = Math.min(failed + 1, 5);
                if (failed > 1 && shown != null && shown.kind != Screen.State.Kind.OFF) show(shown.kind, shown.code, shown.shop, "No internet. Trying again.", true);
                else if (failed > 1) show(Screen.State.Kind.OFF, null, null, "No internet. Trying again.", true);
            }
            synchronized (lock) {
                try {
                    if (!woken && running) lock.wait(seconds < 0 ? 0 : Math.max(1, seconds) * 1000L);
                    woken = false;
                } catch (InterruptedException e) {
                    return;
                }
            }
            try { Thread.sleep(100); } catch (InterruptedException e) { return; } // two things that happen together are one question
        }
    }

    /** One conversation with the site. Returns the seconds until the next one, or -1 when there is nothing to ask. */
    @SuppressWarnings("unchecked")
    private int question() throws IOException {
        boolean wantsIn, wantsOut, wasAsleep;
        synchronized (lock) {
            wantsIn = connect;
            wantsOut = disconnect;
            wasAsleep = slept;
            disconnect = slept = false;
        }
        if (wasAsleep) listener.listen(null, null); // and again with the next answer
        if (wantsOut) {
            String old = key;
            forget(null);
            if (old != null) try { site.goodbye(old); } catch (IOException e) { /* the owner can also disconnect in WeDesk */ }
        }
        if (key == null) {
            if (!wantsIn) return -1;
            Map<String, Object> about = new LinkedHashMap<>();
            about.put("name", device);
            about.put("system", "android");
            about.put("version", version);
            about.put("printers", printers.forSite());
            Map<String, Object> hello = site.hello(about);
            synchronized (lock) {
                connect = false;
                reports.clear();
            }
            memory.set("request", Json.write(hello));
            key = (String) hello.get("key");
            page = (String) hello.get("page");
            show(Screen.State.Kind.ACCEPT, (String) hello.get("code"), null, null, true);
        }

        List<Map<String, Object>> list = printers.forSite();
        List<Report> sent;
        Map<String, Object> question = new LinkedHashMap<>();
        question.put("version", version);
        question.put("listening", listener.joined());
        if (fresh) question.put("fresh", true);
        if (!list.equals(told)) question.put("printers", list);
        synchronized (lock) {
            sent = new ArrayList<>(reports.subList(0, Math.min(100, reports.size())));
            List<Object> wire = new ArrayList<>(), holding = new ArrayList<>();
            for (Report r : sent) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("file", r.file);
                m.put("state", r.state);
                m.put("note", r.note);
                if (r.pages > 0) m.put("pages", r.pages);
                wire.add(m);
            }
            for (Job job : jobs) holding.add(job.file);
            question.put("reports", wire);
            question.put("holding", holding);
            question.put("ready", work == null && current == null && jobs.size() < 2); // the next one is drawn while the last page comes out
        }
        Map<String, Object> answer = site.ask(key, question);
        synchronized (lock) { reports.removeAll(sent); }
        if (!running) return -1; // Android has ended it in the meantime
        told = list;
        if (answer.get("shop") == null) return 3; // the owner is still looking at the code

        if (!accepted) {
            memory.set("key", key);
            memory.set("request", null);
            accepted = true;
            page = null;
        }
        fresh = false;
        shop = (String) answer.get("shop");
        String theirs = (String) answer.get("version");
        newer = theirs != null && newer(theirs, version) ? theirs : null;
        Map<String, Object> channel = (Map<String, Object>) answer.get("listen");
        listener.listen(channel == null ? null : (String) channel.get("url"), channel == null ? null : (String) channel.get("topic"));

        boolean busy;
        String line;
        synchronized (lock) {
            for (Object file : (List<Object>) answer.get("stop")) for (Job job : jobs) if (job.file.equals(file)) job.stop("stopped");
            if (answer.get("work") != null) {
                work = (Map<String, Object>) answer.get("work");
                jobs.add(current = new Job((String) work.get("file")));
                lock.notifyAll();
            }
            busy = !jobs.isEmpty();
            line = work != null ? "Printing " + String.valueOf(work.get("title")).replace("WeDesk ", "") + "." : busy ? "The printer is working." : "Waiting for jobs.";
            for (Job job : jobs) if (job.trouble != null) line = WORDS.getOrDefault(job.trouble, line);
        }
        int next = answer.get("work") != null ? 60 : Math.max(1, ((Number) answer.get("next")).intValue()); // with work it is woken when it can take more
        if (!busy && printers.forSite().isEmpty()) line = "No printer found yet.";
        show(Screen.State.Kind.ON, null, shop, line, busy || next < 300); // 300: the shop is closed
        return busy && !listener.joined() ? Math.min(next, 4) : next; // without the line it hears of Stop only by asking
    }

    /** "1.10.0" is newer than "1.9.2". */
    static boolean newer(String theirs, String ours) {
        String[] a = theirs.split("\\."), b = ours.split("\\.");
        for (int i = 0; i < Math.max(a.length, b.length); i++) {
            int x = i < a.length ? Integer.parseInt(a[i]) : 0, y = i < b.length ? Integer.parseInt(b[i]) : 0;
            if (x != y) return x > y;
        }
        return false;
    }

    /** The key is worth nothing any more. What is on its way to the printer belongs to nobody now. */
    private void forget(String line) {
        memory.set("key", null);
        memory.set("request", null);
        listener.listen(null, null);
        key = page = shop = null;
        accepted = false;
        fresh = true;
        told = null;
        synchronized (lock) { for (Job job : jobs) job.stop("stopped"); }
        show(Screen.State.Kind.OFF, null, null, line, false);
    }

    /** Kept until the site has heard it. Only the newest word about a file that is still printing matters. */
    private void say(Report report) {
        reports.removeIf(r -> r.file.equals(report.file) && r.state.equals("printing"));
        reports.add(report);
    }

    // ------------------------------------------------------------ printing

    private void print() {
        while (running) {
            Map<String, Object> now;
            Job job;
            synchronized (lock) {
                while (work == null && running) try { lock.wait(); } catch (InterruptedException e) { return; }
                if (!running) return;
                now = work;
                job = current;
            }
            Report failed = null;
            try {
                print(now, job);
            } catch (Trouble t) {
                failed = new Report(job.file, "failed", job.end != null ? job.end : t.note, t.pages);
            } catch (IOException | RuntimeException | OutOfMemoryError e) {
                failed = new Report(job.file, "failed", job.end != null ? job.end : "error", 0);
            }
            synchronized (lock) {
                if (failed != null) {
                    jobs.remove(job);
                    say(failed);
                }
                work = null;
                current = null;
            }
            wake();
        }
    }

    private void print(Map<String, Object> work, Job job) throws Trouble, IOException {
        boolean test = "test".equals(work.get("type")), color = (Boolean) work.get("color"), duplex = (Boolean) work.get("duplex");
        String type = test ? "pdf" : (String) work.get("type"), range = (String) work.get("range");
        int copies = Math.max(1, ((Number) work.get("copies")).intValue());
        byte[] file = test ? Slip.test(color, new java.text.SimpleDateFormat("d MMM yyyy, HH:mm", java.util.Locale.ENGLISH).format(new java.util.Date())) : download(job);

        NetPrinter to = printer((String) work.get("printer"), job);
        if (to.foreign) throw new Trouble("no_printer");
        boolean inColor = to.drawsColor(color);
        Sheet sheet = to.sheet(inColor);
        int inFile, toPrint;
        boolean onItsSide;
        Drawer.Drawn first = drawer.draw(type, file, range, inColor, sheet);
        try {
            inFile = first.inFile;
            toPrint = first.toPrint;
            onItsSide = first.onItsSide;
            // The customer's phone said something else, so the price is wrong.
            if (work.get("pages") != null && inFile > ((Number) work.get("pages")).intValue()) throw new Trouble("pages", inFile);
            job.pages = inFile;
        } catch (Trouble t) {
            first.close();
            throw t;
        }

        Map<?, ?> slip = (Map<?, ?>) work.get("slip");
        boolean both = duplex && to.duplex && toPrint > 1;
        Raster.Sides sides = !both ? Raster.Sides.ONE : onItsSide ? Raster.Sides.SHORT : Raster.Sides.LONG;
        int empty = both && toPrint % 2 == 1 && copies > 1 ? 1 : 0; // every copy starts on a new sheet
        int count = (slip == null ? 0 : both ? 2 : 1) + copies * (toPrint + empty);
        Drawer.Drawn[] ready = {first};
        try {
            job.send(to, (String) work.get("title"), color, sides, out -> {
                Pages pages = to.pages(inColor, sides, count);
                Copies set = new Copies(out);
                pages.to(set);
                if (slip != null) {
                    if (ready[0] != null) ready[0].close(); // one drawing at a time, so the file is opened again after this one
                    ready[0] = null;
                    try (Drawer.Drawn d = drawer.draw("pdf", Slip.job((String) slip.get("code"), (String) slip.get("text")), null, inColor, sheet)) { pages.page(d.rows); }
                    if (both) pages.page(null);
                }
                for (int copy = 0; copy < copies; copy++) {
                    if (copy > 0 && set.again()) continue;
                    if (copy == 0 && copies > 1) set.keep();
                    Drawer.Drawn d = ready[0] != null ? ready[0] : drawer.draw(type, file, range, inColor, sheet);
                    ready[0] = null;
                    try {
                        for (int i = 0; i < toPrint; i++) {
                            job.check();
                            pages.page(d.rows);
                        }
                    } finally {
                        d.close();
                    }
                    if (empty > 0) pages.page(null);
                }
                set.flush();
            });
        } finally {
            if (ready[0] != null) ready[0].close();
        }
    }

    /** Remembers what the first copy looked like on its way to the printer, unless it is too much for a phone. */
    private static final class Copies extends OutputStream {
        private static final int MOST = 24 * 1024 * 1024;
        private final OutputStream to;
        private ByteArrayOutputStream kept;

        Copies(OutputStream to) { this.to = new java.io.BufferedOutputStream(to, 64 * 1024); }

        void keep() { kept = new ByteArrayOutputStream(); }

        /** Sends it once more. False when it was not kept. */
        boolean again() throws IOException {
            if (kept == null) return false;
            kept.writeTo(to);
            return true;
        }

        @Override public void write(int b) throws IOException { write(new byte[] {(byte) b}, 0, 1); }

        @Override public void write(byte[] b, int from, int length) throws IOException {
            to.write(b, from, length);
            if (kept == null) return;
            if (kept.size() + length > MOST) kept = null;
            else kept.write(b, from, length);
        }

        @Override public void flush() throws IOException { to.flush(); }
    }

    private byte[] download(Job job) throws Trouble, IOException {
        for (int time = 1; ; time++) {
            job.check();
            try {
                return site.file(key, job.file);
            } catch (Site.Gone | Site.Refused e) {
                throw new Trouble("stopped");
            } catch (IOException e) {
                if (time == 6) throw e;
                job.pause(time * 2000);
            }
        }
    }

    /** Waits for a printer that is switched off, until look() gives up. */
    private NetPrinter printer(String name, Job job) throws Trouble {
        for (;;) {
            job.check();
            String address = printers.address(name);
            if (address == null) throw new Trouble("no_printer");
            job.at(address);
            try {
                return NetPrinter.ask(address);
            } catch (IOException e) {
                finder.lookAgain(); // the Wi-Fi may have given it another address
                job.pause(3000);
            }
        }
    }

    // ------------------------------------------------------------ looking after printers

    private void look() {
        while (running) {
            List<Job> list;
            synchronized (lock) {
                while (jobs.isEmpty() && running) try { lock.wait(); } catch (InterruptedException e) { return; }
                list = new ArrayList<>(jobs);
            }
            for (Job job : list) {
                String before = job.trouble;
                boolean over = job.look();
                if (!over && Objects.equals(before, job.trouble)) continue;
                synchronized (lock) {
                    if (!jobs.contains(job)) continue; // print() has said that it failed
                    if (over) {
                        jobs.remove(job);
                        say(new Report(job.file, job.end == null ? "done" : "failed", job.end, job.end == null ? job.pages : 0));
                    } else say(new Report(job.file, "printing", job.trouble, 0));
                }
                wake();
            }
            try { Thread.sleep(1000); } catch (InterruptedException e) { return; }
        }
    }

    private void find() {
        while (running) {
            if (printers.look()) wake();
            if (printers.all().isEmpty()) finder.lookAgain(); // somebody is waiting for the first one
            try { Thread.sleep(5000); } catch (InterruptedException e) { return; }
        }
    }
}
