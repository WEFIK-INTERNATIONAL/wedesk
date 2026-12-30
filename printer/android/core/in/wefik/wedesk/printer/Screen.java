package in.wefik.wedesk.printer;

/** Shows how things stand. Called from any thread, whenever something changed. */
interface Screen {
    void show(State state);

    final class State {
        /** OFF: no shop, and `line` may say why. ACCEPT: the owner has to accept `code`. ON: it prints for `shop`, which is "" until the first answer. */
        enum Kind { OFF, ACCEPT, ON }

        final Kind kind;
        final String code, shop;
        /** What it is doing, or what is wrong. */
        final String line;
        /** It has work, or could get some at any moment. The phone must not fall asleep. */
        final boolean awake;
        /** The version on the site when it is newer than this one, otherwise null. */
        final String newer;

        State(Kind kind, String code, String shop, String line, boolean awake, String newer) {
            this.kind = kind;
            this.code = code;
            this.shop = shop;
            this.line = line;
            this.awake = awake;
            this.newer = newer;
        }

        boolean same(State o) {
            return o != null && kind == o.kind && awake == o.awake && java.util.Objects.equals(code, o.code) && java.util.Objects.equals(shop, o.shop)
                && java.util.Objects.equals(line, o.line) && java.util.Objects.equals(newer, o.newer);
        }
    }
}
