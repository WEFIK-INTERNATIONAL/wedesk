package in.wefik.wedesk.printer;

import java.io.EOFException;
import java.io.IOException;
import java.io.InterruptedIOException;
import java.net.HttpURLConnection;

/**
 * One file on its way to paper. One thread draws and sends it, which can wait for the printer for a long time. Another one
 * calls look() every second, sees what is wrong, and can end it at any moment.
 */
final class Job {
    private static final long GIVE_UP = 10 * 60_000;

    final String file;
    /** The true number of pages of the file. */
    volatile int pages = 1;
    /** Why no paper is coming at the moment. It can pass. */
    volatile String trouble;
    /** Why it did not come out. null when it did. */
    volatile String end;

    private volatile String address;
    private volatile int id;
    private volatile boolean written, sent;
    private volatile HttpURLConnection line;
    private String progress = "";
    private int idle; // looks in a row at which the printer had nothing to do
    private long well = System.nanoTime(), moved = well, ended;

    Job(String file) { this.file = file; }

    void stop(String why) {
        if (end == null) end = why;
        HttpURLConnection waiting = line;
        if (waiting != null) new Thread(waiting::disconnect).start(); // Android allows no network on some threads
    }

    /** Throws when it was ended. */
    void check() throws Trouble {
        if (end != null) throw new Trouble(end);
    }

    void pause(long ms) throws Trouble {
        for (long until = System.nanoTime() + ms * 1_000_000; System.nanoTime() < until; ) {
            check();
            try { Thread.sleep(100); } catch (InterruptedException e) { throw new Trouble("error"); }
        }
    }

    /** Where to ask while nothing has been sent yet. */
    void at(String address) { this.address = address; }

    /** Pages of a print job. Called again when the printer was busy, so it starts from the beginning each time. */
    interface Drawing { void write(java.io.OutputStream to) throws IOException, Trouble; }

    void send(NetPrinter to, String title, boolean color, Raster.Sides sides, Drawing drawing) throws Trouble, IOException {
        Trouble[] inside = {null};
        boolean[] begun = {false};
        Ipp.Body body = new Ipp.Body() {
            @Override public void write(java.io.OutputStream out) throws IOException {
                try {
                    begun[0] = true;
                    written = false;
                    drawing.write(out);
                    written = true;
                } catch (Trouble t) {
                    inside[0] = t;
                    throw new InterruptedIOException(t.note);
                } catch (EOFException e) { // from the drawing: PDFium could not go on
                    inside[0] = new Trouble("broken");
                    throw e;
                }
            }
            @Override public void through(HttpURLConnection c) { line = c; }
        };
        address = to.address;
        try {
            for (;;) {
                check();
                Ipp.Answer a;
                try {
                    // Pages that a busy printer sends back would be drawn for nothing.
                    if (!to.creates() && how(address).number("printer-state", 0) == 4) {
                        pause(1500);
                        continue;
                    }
                    a = to.start(title, color, sides, body);
                } catch (IOException e) {
                    if (begun[0] || end != null) throw e;
                    pause(2000); // it did not even get the question. look() says that it does not answer
                    continue;
                }
                if (a.ok()) {
                    id = a.number("job-id", 0);
                    break;
                }
                // Many printers take one job at a time.
                if (a.status != Ipp.BUSY && a.status != Ipp.NOT_ACCEPTING) throw new Trouble("error");
                begun[0] = false;
                pause(1500);
            }
            if (to.creates()) {
                check();
                Ipp.Answer a = to.send(id, body);
                if (!a.ok()) {
                    cancel();
                    throw new Trouble("error");
                }
            }
            sent = true;
        } catch (IOException e) {
            // Every page is there, only the answer got lost. look() sees what becomes of them.
            if (written && inside[0] == null && end == null) sent = true;
            if (sent) return;
            // Some pages may be out, so it is never sent a second time by itself.
            cancel();
            if (inside[0] != null) throw inside[0];
            check();
            String wrong;
            try {
                wrong = NetPrinter.trouble(how(address));
            } catch (IOException away) {
                wrong = "offline";
            }
            throw new Trouble(wrong != null ? wrong : "error");
        } finally {
            line = null;
        }
    }

    /** Asks the printer how it goes. True when the job is over. */
    boolean look() {
        long now = System.nanoTime();
        String wrong = null, at = address, step = "";
        boolean over = false;
        if (at == null) return false;
        try {
            Ipp.Answer p = how(at);
            wrong = NetPrinter.trouble(p);
            idle = p.number("printer-state", 0) == 3 ? idle + 1 : 0;
            int state = 0;
            boolean forgotten = false;
            if (id > 0) {
                Ipp.Answer j = Ipp.ask(at, new Ipp.Question(Ipp.GET_JOB, at).integer("job-id", id).user().keyword("requested-attributes", "job-state", "job-state-reasons", "job-impressions-completed", "job-media-sheets-completed").end(), null, 8);
                state = j.number("job-state", 0);
                forgotten = j.status == Ipp.NOT_FOUND;
                step = state + " " + j.number("job-impressions-completed", 0) + " " + j.number("job-media-sheets-completed", 0);
                if (state == 7) stop("stopped"); // at the printer itself
                if (state == 8) stop(wrong != null ? wrong : "error");
                if (state == 6 && wrong == null) wrong = "attention";
            }
            // A printer that has forgotten the job has finished it. One that cannot say is finished when it stays idle.
            over = state >= 7 || forgotten || state == 0 && written && idle > (sent ? 2 : 10);
        } catch (IOException e) {
            wrong = "offline";
        }
        if (end != null) {
            trouble = null;
            if (ended == 0) {
                ended = now;
                cancel();
            }
            return sent && (over || now - ended > 20_000_000_000L); // nobody waits for a printer that is switched off
        }
        if (over && written && !sent) { // everything is printed, only the last answer never came
            sent = true;
            HttpURLConnection waiting = line;
            if (waiting != null) waiting.disconnect();
        }
        if (over && sent) return true;
        if (wrong == null || !step.equals(progress)) well = now;
        else if (now - well > GIVE_UP * 1_000_000) stop(wrong);
        if (!step.equals(progress) || !sent) moved = now;
        progress = step;
        // Some printers never say what is wrong. Such a job is not given up, a long document looks the same.
        trouble = wrong != null ? wrong : now - moved > GIVE_UP * 1_000_000 ? "attention" : null;
        return false;
    }

    private static Ipp.Answer how(String address) throws IOException {
        return Ipp.ask(address, new Ipp.Question(Ipp.GET_PRINTER, address).user().keyword("requested-attributes", "printer-state", "printer-state-reasons").end(), null, 8);
    }

    private void cancel() {
        if (id <= 0) return;
        try {
            Ipp.ask(address, new Ipp.Question(Ipp.CANCEL_JOB, address).integer("job-id", id).user().end(), null, 8);
        } catch (IOException e) {
            // Then it is off, or finished
        }
    }
}
