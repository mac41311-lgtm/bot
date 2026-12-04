package pl.czaspracy;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.GregorianCalendar;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;

/**
 * Obliczenia jak w assets/logic.js – ta sama logika dla widżetu, który działa bez otwierania aplikacji.
 * Bez zależności od Androida (poza org.json), żeby dało się ją sprawdzać testami na komputerze.
 */
final class Logika {
    private Logika() {
    }

    /** Chwila: dzień RRRR-MM-DD, minuta dnia i minuty od początku epoki (do porównań). */
    static final class Now {
        final String key;
        final int min;
        final long abs;

        Now(String key, int min) {
            this.key = key;
            this.min = min;
            this.abs = dayIndex(key) * 1440L + min;
        }

        static Now of(Calendar c) {
            return new Now(keyOf(c), c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE));
        }
    }

    /** Wynik dla jednego dnia (jak calc() w logic.js). */
    static final class Calc {
        String key;
        String type = "work";
        String state = "";
        int diff, worked, start, end, planned, norm, brk, use;
        long elapsed;
    }

    static final class Opt {
        String key, hm;
        int delta;
    }

    static final Map<String, String> TYPES = new HashMap<>();

    static {
        TYPES.put("work", "Praca");
        TYPES.put("vac", "Urlop");
        TYPES.put("vacOD", "Urlop na żądanie");
        TYPES.put("sick", "L4");
        TYPES.put("otOff", "Wolne za nadgodziny");
        TYPES.put("other", "Inne wolne");
    }

    /* ---------- JSON ---------- */
    static boolean has(JSONObject o, String k) {
        return o != null && o.has(k) && !o.isNull(k);
    }

    static String str(JSONObject o, String k) {
        if (!has(o, k)) return "";
        Object v = o.opt(k);
        return v == null ? "" : String.valueOf(v);
    }

    static int num(JSONObject o, String k, int def) {
        if (!has(o, k)) return def;
        Object v = o.opt(k);
        if (v instanceof Number) return (int) Math.round(((Number) v).doubleValue());
        try {
            return (int) Math.round(Double.parseDouble(String.valueOf(v)));
        } catch (NumberFormatException e) {
            return def;
        }
    }

    static void put(JSONObject o, String k, Object v) {
        try {
            o.put(k, v);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    static JSONObject settings(JSONObject st) {
        JSONObject s = st == null ? null : st.optJSONObject("settings");
        return s != null ? s : new JSONObject();
    }

    static JSONObject days(JSONObject st) {
        JSONObject d = st.optJSONObject("days");
        if (d == null) {
            d = new JSONObject();
            put(st, "days", d);
        }
        return d;
    }

    static int normMin(JSONObject st) {
        return num(settings(st), "normMin", 480);
    }

    static int breakMin(JSONObject st) {
        return num(settings(st), "breakMin", 0);
    }

    static int round(JSONObject st) {
        return num(settings(st), "round", 15);
    }

    static boolean notify(JSONObject st) {
        JSONObject s = settings(st);
        return !has(s, "notify") || s.optBoolean("notify", true);
    }

    static List<Integer> workDays(JSONObject st) {
        List<Integer> out = new ArrayList<>();
        JSONArray a = settings(st).optJSONArray("workDays");
        if (a == null) {
            for (int i = 1; i <= 5; i++) out.add(i);
            return out;
        }
        for (int i = 0; i < a.length(); i++) out.add(a.optInt(i, -1));
        return out;
    }

    static List<String> shifts(JSONObject st) {
        List<String> out = new ArrayList<>();
        JSONObject s = settings(st);
        JSONArray a = s.optJSONArray("shifts");
        if (a == null) {
            if (!s.has("shifts")) {
                out.add("06:00");
                out.add("14:00");
                out.add("22:00");
            }
            return out;
        }
        for (int i = 0; i < a.length(); i++) out.add(a.optString(i, ""));
        return out;
    }

    /** Nowe, puste dane (jak newState() w logic.js). */
    static JSONObject nowy() {
        JSONObject st = new JSONObject();
        JSONObject s = new JSONObject();
        put(s, "normMin", 480);
        put(s, "breakMin", 0);
        JSONArray sh = new JSONArray();
        sh.put("06:00");
        sh.put("14:00");
        sh.put("22:00");
        put(s, "shifts", sh);
        JSONArray wd = new JSONArray();
        for (int i = 1; i <= 5; i++) wd.put(i);
        put(s, "workDays", wd);
        put(s, "round", 15);
        put(s, "notify", true);
        put(s, "vacDefault", 26);
        put(st, "v", 1);
        put(st, "settings", s);
        put(st, "days", new JSONObject());
        put(st, "adj", new JSONArray());
        put(st, "vacYears", new JSONObject());
        put(st, "meta", new JSONObject());
        return st;
    }

    /* ---------- daty i godziny ---------- */
    static String pad(int n) {
        return (n < 10 ? "0" : "") + n;
    }

    static String keyOf(Calendar c) {
        return c.get(Calendar.YEAR) + "-" + pad(c.get(Calendar.MONTH) + 1) + "-" + pad(c.get(Calendar.DAY_OF_MONTH));
    }

    static int[] ymd(String k) {
        String[] p = k.split("-");
        return new int[]{Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2])};
    }

    static Calendar local(String k) {
        int[] a = ymd(k);
        Calendar c = new GregorianCalendar();
        c.clear();
        c.set(a[0], a[1] - 1, a[2], 0, 0, 0);
        return c;
    }

    static long dayIndex(String k) {
        int[] a = ymd(k);
        Calendar c = new GregorianCalendar(TimeZone.getTimeZone("UTC"));
        c.clear();
        c.set(a[0], a[1] - 1, a[2], 0, 0, 0);
        return Math.round(c.getTimeInMillis() / 86400000.0);
    }

    static String addDays(String k, int n) {
        Calendar c = local(k);
        c.add(Calendar.DAY_OF_MONTH, n);
        return keyOf(c);
    }

    /** 0 = niedziela … 6 = sobota (jak getDay() w JS). */
    static int weekday(String k) {
        return local(k).get(Calendar.DAY_OF_WEEK) - 1;
    }

    static long absOf(String k, int min) {
        return dayIndex(k) * 1440L + min;
    }

    /** Czas w milisekundach dla minuty `min` od północy dnia `k` (czas lokalny, jak setMinutes w JS). */
    static long epochMs(String k, int min) {
        int[] a = ymd(k);
        Calendar c = new GregorianCalendar();
        c.clear();
        c.set(a[0], a[1] - 1, a[2], 0, min, 0);
        return c.getTimeInMillis();
    }

    /** "HH:MM" → minuty; błędny zapis → -1. */
    static int toMin(String t) {
        if (t == null) return -1;
        String[] p = t.trim().split(":");
        if (p.length < 2) return -1;
        try {
            return Integer.parseInt(p[0].trim()) * 60 + Integer.parseInt(p[1].trim());
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    static String hm(long min) {
        long m = ((min % 1440) + 1440) % 1440;
        return pad((int) (m / 60)) + ":" + pad((int) (m % 60));
    }

    /** "2 h 30 min", "45 min", "−1 h" */
    static String dur(int min, boolean plus) {
        String sign = min < 0 ? "−" : (plus && min > 0 ? "+" : "");
        int a = Math.abs(min), h = a / 60, m = a % 60;
        if (h > 0 && m > 0) return sign + h + " h " + m + " min";
        if (h > 0) return sign + h + " h";
        return sign + m + " min";
    }

    /* ---------- święta w Polsce ---------- */
    static int[] easter(int y) {
        int a = y % 19, b = y / 100, c = y % 100, d = b / 4, e = b % 4, f = (b + 8) / 25, g = (b - f + 1) / 3;
        int h = (19 * a + b - d - g + 15) % 30, i = c / 4, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
        int m = (a + 11 * h + 22 * l) / 451;
        int month = (h + l - 7 * m + 114) / 31, day = ((h + l - 7 * m + 114) % 31) + 1;
        return new int[]{month, day};
    }

    private static final Map<Integer, Map<String, String>> HOL = new HashMap<>();

    static synchronized Map<String, String> holidays(int y) {
        Map<String, String> map = HOL.get(y);
        if (map != null) return map;
        map = new HashMap<>();
        String p = y + "-";
        map.put(p + "01-01", "Nowy Rok");
        map.put(p + "01-06", "Trzech Króli");
        map.put(p + "05-01", "Święto Pracy");
        map.put(p + "05-03", "Święto Konstytucji 3 Maja");
        map.put(p + "08-15", "Wniebowzięcie NMP");
        map.put(p + "11-01", "Wszystkich Świętych");
        map.put(p + "11-11", "Święto Niepodległości");
        if (y >= 2025) map.put(p + "12-24", "Wigilia");
        map.put(p + "12-25", "Boże Narodzenie");
        map.put(p + "12-26", "Drugi dzień Bożego Narodzenia");
        int[] e = easter(y);
        String ek = p + pad(e[0]) + "-" + pad(e[1]);
        map.put(ek, "Wielkanoc");
        map.put(addDays(ek, 1), "Poniedziałek Wielkanocny");
        map.put(addDays(ek, 49), "Zielone Świątki");
        map.put(addDays(ek, 60), "Boże Ciało");
        HOL.put(y, map);
        return map;
    }

    static String holidayName(String k) {
        return holidays(Integer.parseInt(k.substring(0, 4))).get(k);
    }

    static boolean isWorkday(String k, JSONObject st) {
        return workDays(st).contains(weekday(k)) && holidayName(k) == null;
    }

    static int defaultNorm(String k, JSONObject st) {
        return isWorkday(k, st) ? normMin(st) : 0;
    }

    /* ---------- liczenie dnia ---------- */
    static int roundDev(int dev, int r) {
        if (r <= 1) return dev;
        int q = (int) (Math.ceil(Math.abs(dev) / (double) r - 0.5) * r);
        if (q == 0) return 0;
        return dev < 0 ? -q : q;
    }

    static String typeOf(JSONObject d) {
        String t = str(d, "type");
        return t.isEmpty() ? "work" : t;
    }

    static Calc calc(String k, JSONObject d, JSONObject st, Now now) {
        Calc r = new Calc();
        r.key = k;
        r.type = typeOf(d);
        if ("otOff".equals(r.type)) {
            r.diff = -(has(d, "norm") ? num(d, "norm", 0) : normMin(st));
            return r;
        }
        if (!"work".equals(r.type)) return r;
        String start = str(d, "start");
        if (start.isEmpty()) {
            r.state = "empty";
            return r;
        }
        int s = toMin(start);
        int norm = has(d, "norm") ? num(d, "norm", 0) : defaultNorm(k, st);
        int brk = has(d, "brk") ? num(d, "brk", 0) : breakMin(st);
        int use = Math.max(0, Math.min(num(d, "use", 0), norm));
        r.start = s;
        r.norm = norm;
        r.brk = brk;
        r.use = use;
        r.planned = s + norm + brk - use;
        int e;
        String end = str(d, "end");
        if (!end.isEmpty()) {
            e = toMin(end);
            if (e < s) e += 1440;
            r.state = "closed";
        } else {
            long el = now.abs - absOf(k, s);
            int span = (norm > 0 ? Math.max(norm + brk - use, 0) : 600) + 360;
            if (el < -720) {
                r.state = "future";
                return r;
            }
            if (el <= span) {
                r.state = "open";
                r.elapsed = el;
                return r;
            }
            if (norm == 0) {
                r.state = "missing";
                return r;
            }
            e = r.planned;
            r.state = "auto";
        }
        r.end = e;
        r.worked = Math.max(0, e - s - brk);
        int dev = r.worked - (norm - use);
        r.diff = roundDev(dev, round(st)) - use;
        return r;
    }

    static List<String> keys(JSONObject o) {
        List<String> out = new ArrayList<>();
        if (o == null) return out;
        for (Iterator<String> it = o.keys(); it.hasNext(); ) out.add(it.next());
        return out;
    }

    static int balance(JSONObject st, Now now) {
        int sum = 0;
        JSONArray adj = st.optJSONArray("adj");
        if (adj != null) {
            for (int i = 0; i < adj.length(); i++) {
                JSONObject a = adj.optJSONObject(i);
                if (a != null) sum += num(a, "min", 0);
            }
        }
        JSONObject days = st.optJSONObject("days");
        for (String k : keys(days)) {
            JSONObject d = days.optJSONObject(k);
            if (d != null) sum += calc(k, d, st, now).diff;
        }
        return sum;
    }

    /** Trwająca zmiana (może być z wczoraj – nocna). */
    static Calc currentOpen(JSONObject st, Now now) {
        Calc best = null;
        JSONObject days = st.optJSONObject("days");
        for (String k : keys(days)) {
            JSONObject d = days.optJSONObject(k);
            if (d == null || !"work".equals(typeOf(d))) continue;
            if (str(d, "start").isEmpty() || !str(d, "end").isEmpty()) continue;
            Calc c = calc(k, d, st, now);
            if (!"open".equals(c.state)) continue;
            if (best == null || absOf(k, c.start) > absOf(best.key, best.start)) best = c;
        }
        return best;
    }

    /** Ostatnia zakończona zmiana, jeśli skończyła się w ciągu `within` minut. */
    static Calc lastClosed(JSONObject st, Now now, int within) {
        Calc best = null;
        long bestEnd = Long.MIN_VALUE;
        JSONObject days = st.optJSONObject("days");
        for (String k : keys(days)) {
            JSONObject d = days.optJSONObject(k);
            if (d == null || !"work".equals(typeOf(d)) || str(d, "start").isEmpty()) continue;
            Calc c = calc(k, d, st, now);
            if (!"closed".equals(c.state) && !"auto".equals(c.state)) continue;
            long ea = absOf(k, c.end);
            if (ea <= now.abs && now.abs - ea <= within && ea > bestEnd) {
                best = c;
                bestEnd = ea;
            }
        }
        return best;
    }

    /** Godziny zmian jako propozycje startu (jak startOptions w logic.js), posortowane. */
    static List<Opt> startOptions(JSONObject st, Now now) {
        List<Opt> list = new ArrayList<>();
        for (String t : shifts(st)) {
            int m = toMin(t);
            if (m < 0) continue;
            int delta = m - now.min;
            if (delta < -120) delta += 1440;
            else if (delta >= 1320) delta -= 1440;
            int at = now.min + delta;
            Opt o = new Opt();
            o.hm = hm(m);
            o.key = at < 0 ? addDays(now.key, -1) : (at >= 1440 ? addDays(now.key, 1) : now.key);
            o.delta = delta;
            list.add(o);
        }
        Collections.sort(list, (a, b) -> Integer.compare(a.delta, b.delta));
        return list;
    }

    /** Zmiana, którą podpowiada duży przycisk Start (albo null = „teraz”). */
    static Opt startPrimary(JSONObject st, Now now) {
        Opt p = null;
        for (Opt o : startOptions(st, now)) {
            if (o.delta >= -45 && o.delta <= 120 && (p == null || o.delta < p.delta)) p = o;
        }
        return p;
    }

    /* ---------- plany odbioru ---------- */
    static boolean isPlan(JSONObject d) {
        return d != null && "work".equals(typeOf(d)) && str(d, "start").isEmpty() && num(d, "plan", 0) > 0;
    }

    /** Nowy dzień pracy po naciśnięciu START (jak doStart w app.js). */
    static JSONObject newWorkDay(JSONObject st, String key, String start, JSONObject prev) {
        JSONObject d = new JSONObject();
        put(d, "type", "work");
        put(d, "start", start);
        put(d, "end", JSONObject.NULL);
        put(d, "use", isPlan(prev) ? num(prev, "plan", 0) : 0);
        put(d, "norm", defaultNorm(key, st));
        put(d, "brk", breakMin(st));
        put(d, "note", prev != null ? str(prev, "note") : "");
        return d;
    }

    /* ---------- widżet: co pokazać ---------- */
    static final int BTN_START = 1, BTN_END = 2, BTN_OPEN = 3;
    static final int YELLOW = 0xFFF6C21C, PINK = 0xFFFFA4A4, WHITE = 0xFFFFFFFF;

    static final class Widok {
        String label = "", big = "", small = "", bottom = "";
        int bigColor = YELLOW;
        int button = BTN_START;
    }

    static String balanceText(int bal) {
        return bal < 0 ? "Do odrobienia: " + dur(-bal, false) : "Nadgodziny: " + dur(bal, false);
    }

    static Widok widok(JSONObject st, Now n) {
        Widok w = new Widok();
        int bal = balance(st, n);
        Calc cur = currentOpen(st, n);
        if (cur != null) {
            w.button = BTN_END;
            w.bottom = balanceText(bal);
            if (cur.norm > 0) {
                long left = absOf(cur.key, cur.planned) - n.abs;
                w.label = left > 0 ? "Wychodzisz o" : "Możesz wychodzić";
                w.big = hm(cur.planned);
                w.small = "Start " + hm(cur.start) + (cur.use > 0 ? ", odbierasz " + dur(cur.use, false) : "");
            } else {
                w.label = "Dzień wolny, liczy się wszystko";
                w.big = "od " + hm(cur.start);
                w.small = "cały czas to nadgodziny";
            }
            return w;
        }
        JSONObject day = st.optJSONObject("days") != null ? st.optJSONObject("days").optJSONObject(n.key) : null;
        if (day != null && !"work".equals(typeOf(day))) {
            w.button = BTN_OPEN;
            w.label = "Dziś";
            String t = TYPES.get(typeOf(day));
            w.big = t != null ? t : typeOf(day);
            w.bigColor = WHITE;
            w.bottom = balanceText(bal);
            return w;
        }
        if (day != null && !str(day, "start").isEmpty()) {
            Calc c = calc(n.key, day, st, n);
            w.button = BTN_OPEN;
            w.bottom = balanceText(bal);
            if ("closed".equals(c.state) || "auto".equals(c.state)) {
                w.label = "Dziś przepracowane";
                w.big = dur(c.worked, false);
                w.bigColor = WHITE;
                w.small = hm(c.start) + "–" + hm(c.end) + ", " + (c.diff > 0 ? "nadgodziny +" + dur(c.diff, false)
                        : c.diff < 0 ? "odebrane " + dur(-c.diff, false) : "równo z normą");
            } else {
                w.label = "Zaplanowany start";
                w.big = hm(c.start);
            }
            return w;
        }
        // jeszcze nie zaczęte
        w.button = BTN_START;
        w.label = bal < 0 ? "Do odrobienia" : "Nadgodziny do wykorzystania";
        w.big = dur(Math.abs(bal), false);
        w.bigColor = bal < 0 ? PINK : YELLOW;
        int plan = isPlan(day) ? num(day, "plan", 0) : 0;
        Calc lc = lastClosed(st, n, 14 * 60);
        if (plan > 0) w.small = "Plan na dziś: odbierasz " + dur(plan, false);
        else if (lc != null && !lc.key.equals(n.key)) w.small = "Ostatnia zmiana " + hm(lc.start) + "–" + hm(lc.end);
        else if (!isWorkday(n.key, st)) w.small = "Dziś dzień wolny";
        else w.small = "Naciśnij START, gdy zaczynasz";
        return w;
    }
}
