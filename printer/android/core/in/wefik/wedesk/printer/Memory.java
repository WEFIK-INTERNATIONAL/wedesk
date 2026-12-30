package in.wefik.wedesk.printer;

/** What must outlast a restart: "key" (from the site), "code" and "page" while it waits to be accepted, and what the finder keeps. */
interface Memory {
    /** null when it was never set. */
    String get(String name);

    /** null forgets it. Must be on the disk when this returns: a lost key means connecting again. */
    void set(String name, String value);
}
