package in.wefik.wedesk.printer;

import java.util.Map;

/** Looks for printers in the network. */
interface Finder {
    /**
     * Name to address, for example "EPSON L3250 Series" to "ipp://192.168.1.20:631/ipp/print". The name stays the same when
     * the printer gets another address. Answers at once with what it knows.
     */
    Map<String, String> now();

    /** A printer did not answer: it may have another address by now. Returns at once. */
    void lookAgain();
}
