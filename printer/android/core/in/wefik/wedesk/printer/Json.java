package in.wefik.wedesk.printer;

import java.util.*;

/** JSON reader and writer for the site's answers. No dependencies, depth limited to 32 levels. */
final class Json {
    private final String src;
    private int pos, depth;

    static Object parse(String json) { return new Json(json.trim()).value(); }

    @SuppressWarnings("unchecked")
    static Map<String, Object> map(String json) { return (Map<String, Object>) parse(json); }

    static String write(Object v) { StringBuilder b = new StringBuilder(); write(v, b); return b.toString(); }

    private Json(String s) { src = s; }

    private Object value() {
        skip();
        if (depth++ > 32) throw new IllegalArgumentException("JSON too deep");
        try {
            char c = src.charAt(pos);
            if (c == '{') return object();
            if (c == '[') return array();
            if (c == '"') return string();
            if (c == 't') { pos += 4; return Boolean.TRUE; }
            if (c == 'f') { pos += 5; return Boolean.FALSE; }
            if (c == 'n') { pos += 4; return null; }
            return number();
        } finally { depth--; }
    }

    private Map<String, Object> object() {
        Map<String, Object> map = new LinkedHashMap<>();
        pos++; skip();
        while (pos < src.length() && src.charAt(pos) != '}') {
            if (!map.isEmpty()) { expect(','); skip(); }
            String k = string(); skip(); expect(':');
            map.put(k, value()); skip();
        }
        expect('}');
        return map;
    }

    private List<Object> array() {
        List<Object> list = new ArrayList<>();
        pos++; skip();
        while (pos < src.length() && src.charAt(pos) != ']') {
            if (!list.isEmpty()) { expect(','); }
            list.add(value()); skip();
        }
        expect(']');
        return list;
    }

    private String string() {
        expect('"');
        StringBuilder b = new StringBuilder();
        while (pos < src.length() && src.charAt(pos) != '"') {
            char c = src.charAt(pos++);
            if (c != '\\') { b.append(c); continue; }
            char e = src.charAt(pos++);
            switch (e) {
                case '"': case '\\': case '/': b.append(e); break;
                case 'b': b.append('\b'); break;
                case 'f': b.append('\f'); break;
                case 'n': b.append('\n'); break;
                case 'r': b.append('\r'); break;
                case 't': b.append('\t'); break;
                case 'u': b.append((char) Integer.parseInt(src.substring(pos, pos + 4), 16)); pos += 4; break;
                default: b.append(e);
            }
        }
        expect('"');
        return b.toString();
    }

    private Number number() {
        int start = pos;
        if (pos < src.length() && src.charAt(pos) == '-') pos++;
        while (pos < src.length() && Character.isDigit(src.charAt(pos))) pos++;
        boolean frac = pos < src.length() && (src.charAt(pos) == '.' || src.charAt(pos) == 'e' || src.charAt(pos) == 'E');
        if (frac) {
            if (src.charAt(pos) == '.') { pos++; while (pos < src.length() && Character.isDigit(src.charAt(pos))) pos++; }
            if (pos < src.length() && (src.charAt(pos) == 'e' || src.charAt(pos) == 'E')) { pos++; if (src.charAt(pos) == '+' || src.charAt(pos) == '-') pos++; while (pos < src.length() && Character.isDigit(src.charAt(pos))) pos++; }
            return Double.parseDouble(src.substring(start, pos));
        }
        return Long.parseLong(src.substring(start, pos));
    }

    private void skip() { while (pos < src.length() && src.charAt(pos) <= ' ') pos++; }

    private void expect(char c) {
        if (pos >= src.length() || src.charAt(pos) != c)
            throw new IllegalArgumentException("expected '" + c + "' near «" + src.substring(Math.max(0, pos - 5), Math.min(src.length(), pos + 10)) + "»");
        pos++;
    }

    @SuppressWarnings("unchecked")
    private static void write(Object v, StringBuilder b) {
        if (v == null) { b.append("null"); return; }
        if (v instanceof Boolean || v instanceof Long || v instanceof Integer) { b.append(v); return; }
        if (v instanceof Double) { b.append(v); return; }
        if (v instanceof Number) { b.append(((Number) v).longValue()); return; }
        if (v instanceof String) {
            b.append('"');
            for (int i = 0, n = ((String) v).length(); i < n; i++) {
                char c = ((String) v).charAt(i);
                if (c == '"') b.append("\\\"");
                else if (c == '\\') b.append("\\\\");
                else if (c == '\n') b.append("\\n");
                else if (c == '\r') b.append("\\r");
                else if (c == '\t') b.append("\\t");
                else if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
                else b.append(c);
            }
            b.append('"');
            return;
        }
        if (v instanceof Map) {
            b.append('{'); boolean first = true;
            for (Map.Entry<?, ?> e : ((Map<?, ?>) v).entrySet()) {
                if (!first) b.append(','); first = false;
                write(String.valueOf(e.getKey()), b); b.append(':'); write(e.getValue(), b);
            }
            b.append('}'); return;
        }
        if (v instanceof List) {
            b.append('['); boolean first = true;
            for (Object item : (List<?>) v) { if (!first) b.append(','); first = false; write(item, b); }
            b.append(']'); return;
        }
        throw new IllegalArgumentException("cannot write " + v.getClass().getName());
    }
}
