package in.wefik.wedesk.printer;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** The printers this phone has found. As on a computer, they stay in the list when they are switched off. */
final class Printers {
    static final class One {
        final String name;
        String address;
        /** foreign: only its maker's app can print on it. */
        boolean color, duplex, foreign;

        One(String name) { this.name = name; }
    }

    private final Finder finder;
    private final Memory memory;
    private final List<One> list = new ArrayList<>();

    @SuppressWarnings("unchecked")
    Printers(Finder finder, Memory memory) {
        this.finder = finder;
        this.memory = memory;
        String saved = memory.get("printers");
        if (saved == null) return;
        for (Object o : (List<Object>) Json.parse(saved)) {
            Map<String, Object> m = (Map<String, Object>) o;
            One one = new One((String) m.get("name"));
            one.address = (String) m.get("address");
            one.color = (Boolean) m.get("color");
            one.duplex = (Boolean) m.get("duplex");
            one.foreign = (Boolean) m.get("foreign");
            list.add(one);
        }
    }

    /** What the site is told: the ones we can print on. */
    synchronized List<Map<String, Object>> forSite() {
        List<Map<String, Object>> all = new ArrayList<>();
        for (One one : list) {
            if (one.foreign || all.size() == 50) continue;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", one.name);
            m.put("color", one.color);
            m.put("duplex", one.duplex);
            all.add(m);
        }
        return all;
    }

    synchronized List<One> all() { return new ArrayList<>(list); }

    /** null when it was removed. */
    synchronized String address(String name) {
        for (One one : list) if (one.name.equals(name)) return one.address;
        return null;
    }

    synchronized void remove(String name) {
        list.removeIf(one -> one.name.equals(name));
        save();
    }

    /** Asks what the finder has found. Takes a while. True when something is new. */
    boolean look() {
        boolean news = false;
        for (Map.Entry<String, String> found : finder.now().entrySet()) {
            String known = address(found.getKey()), safe = found.getValue().replaceFirst("^ipp:", "ipps:");
            if (found.getValue().equals(known) || safe.equals(known)) continue;
            for (String address : new String[] {found.getValue(), safe}) { // some insist on a locked line
                try {
                    keep(found.getKey(), NetPrinter.ask(address));
                    news = true;
                    break;
                } catch (IOException | RuntimeException e) { // also an address that is none
                    // It announces itself but does not answer. Perhaps the next time
                }
            }
        }
        return news;
    }

    /** By hand, for a printer that hides: "192.168.1.20", or a whole address. False when no printer answers there. */
    boolean add(String typed) {
        String host = typed.trim();
        String[] tries = host.contains("://") ? new String[] {host} : new String[] {"ipp://" + port(host) + "/ipp/print", "ipp://" + port(host) + "/ipp", "ipps://" + port(host) + "/ipp/print", "ipp://" + port(host) + "/"};
        for (String address : tries) {
            try {
                NetPrinter p = NetPrinter.ask(address);
                keep(p.name.isEmpty() ? host : p.name, p);
                return true;
            } catch (IOException | RuntimeException e) {
                // The next one
            }
        }
        return false;
    }

    private static String port(String host) { return host.matches(".*:\\d+") ? host : host + ":631"; }

    private synchronized void keep(String name, NetPrinter p) {
        String clean = name.replaceAll("[\\p{Cntrl}]", " ").trim(); // the site takes no others
        One one = null;
        for (One each : list) if (each.name.equals(clean)) one = each;
        if (one == null) list.add(one = new One(clean.length() > 260 ? clean.substring(0, 260) : clean));
        one.address = p.address;
        one.color = p.color;
        one.duplex = p.duplex;
        one.foreign = p.foreign;
        save();
    }

    private void save() {
        List<Object> all = new ArrayList<>();
        for (One one : list) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", one.name);
            m.put("address", one.address);
            m.put("color", one.color);
            m.put("duplex", one.duplex);
            m.put("foreign", one.foreign);
            all.add(m);
        }
        memory.set("printers", Json.write(all));
    }
}
