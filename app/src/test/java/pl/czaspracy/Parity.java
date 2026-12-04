package pl.czaspracy;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.TimeZone;

/** Porównuje obliczenia widżetu (Logika.java) z aplikacją (logic.js) na przypadkach z test/parity.gen.js. */
public final class Parity {
    private Parity() {
    }

    private static void eq(List<String> errs, String what, Object js, Object java) {
        if (!Objects.equals(js, java)) errs.add(what + ": JS=" + js + " Java=" + java);
    }

    public static List<String> check(String json) throws Exception {
        List<String> errs = new ArrayList<>();
        JSONArray cases = new JSONArray(json);
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            JSONObject st = c.getJSONObject("state");
            JSONObject nw = c.getJSONObject("now");
            Logika.Now n = new Logika.Now(nw.getString("key"), nw.getInt("min"));
            JSONObject ex = c.getJSONObject("expect");
            String id = "#" + i + " (" + n.key + " " + Logika.hm(n.min) + ") ";

            eq(errs, id + "saldo", ex.getInt("balance"), Logika.balance(st, n));

            JSONObject calcs = ex.getJSONObject("calcs");
            JSONObject days = st.getJSONObject("days");
            for (String k : Logika.keys(calcs)) {
                JSONObject e = calcs.getJSONObject(k);
                Logika.Calc r = Logika.calc(k, days.getJSONObject(k), st, n);
                eq(errs, id + k + " stan", e.optString("state", ""), r.state == null ? "" : r.state);
                eq(errs, id + k + " bilans", e.getInt("diff"), r.diff);
                if (e.has("worked")) eq(errs, id + k + " przepracowane", e.getInt("worked"), r.worked);
                if (e.has("planned")) eq(errs, id + k + " wyjście", e.getInt("planned"), r.planned);
                if (e.has("end")) eq(errs, id + k + " koniec", e.getInt("end"), r.end);
            }

            Logika.Calc cur = Logika.currentOpen(st, n);
            JSONObject eo = ex.optJSONObject("open");
            if (eo == null) {
                if (cur != null) errs.add(id + "trwa: JS brak, Java " + cur.key);
            } else if (cur == null) {
                errs.add(id + "trwa: JS " + eo.getString("key") + ", Java brak");
            } else {
                eq(errs, id + "trwa dzień", eo.getString("key"), cur.key);
                eq(errs, id + "trwa wyjście", eo.getInt("planned"), cur.planned);
                eq(errs, id + "trwa odbiór", eo.getInt("use"), cur.use);
                eq(errs, id + "trwa norma", eo.getInt("norm"), cur.norm);
                eq(errs, id + "budzik ms", eo.getLong("exitMs"), Logika.epochMs(cur.key, cur.planned));
            }

            Logika.Opt p = Logika.startPrimary(st, n);
            JSONObject ep = ex.optJSONObject("primary");
            eq(errs, id + "start podpowiedź", ep == null ? "-" : ep.getString("key") + " " + ep.getString("hm"),
                    p == null ? "-" : p.key + " " + p.hm);
            JSONArray eopts = ex.getJSONArray("options");
            List<Logika.Opt> opts = Logika.startOptions(st, n);
            StringBuilder a = new StringBuilder(), b = new StringBuilder();
            for (int j = 0; j < eopts.length(); j++) {
                JSONObject o = eopts.getJSONObject(j);
                a.append(o.getString("key")).append(' ').append(o.getString("hm")).append(' ').append(o.getInt("delta")).append(';');
            }
            for (Logika.Opt o : opts) b.append(o.key).append(' ').append(o.hm).append(' ').append(o.delta).append(';');
            eq(errs, id + "zmiany", a.toString(), b.toString());

            Logika.Calc lc = Logika.lastClosed(st, n, 14 * 60);
            JSONObject el = ex.optJSONObject("last");
            eq(errs, id + "ostatnia zmiana", el == null ? "-" : el.getString("key") + " " + el.getInt("start") + " " + el.getInt("end"),
                    lc == null ? "-" : lc.key + " " + lc.start + " " + lc.end);

            JSONObject wd = ex.getJSONObject("workdays");
            for (String k : Logika.keys(wd)) eq(errs, id + k + " dzień roboczy", wd.getBoolean(k), Logika.isWorkday(k, st));

            JSONArray plans = ex.getJSONArray("plans");
            for (int j = 0; j < plans.length(); j++) {
                String k = plans.getString(j);
                eq(errs, id + k + " plan", true, Logika.isPlan(days.getJSONObject(k)));
            }

            JSONArray durs = ex.getJSONArray("durs");
            for (int j = 0; j < durs.length(); j++) {
                JSONArray d = durs.getJSONArray(j);
                int x = d.getInt(0);
                eq(errs, "dur " + x, d.getString(1), Logika.dur(x, false));
                eq(errs, "dur+ " + x, d.getString(2), Logika.dur(x, true));
            }

            Logika.Widok w = Logika.widok(st, n);   // nie może się wywrócić
            if (w.big == null || w.big.isEmpty()) errs.add(id + "widżet: pusty duży tekst");
        }
        return errs;
    }

    public static void main(String[] args) throws Exception {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Warsaw"));
        String json = new String(Files.readAllBytes(Paths.get(args[0])), StandardCharsets.UTF_8);
        List<String> errs = check(json);
        for (int i = 0; i < Math.min(40, errs.size()); i++) System.out.println(errs.get(i));
        System.out.println(errs.isEmpty() ? "Java = JS: OK (" + new JSONArray(json).length() + " przypadków)" : errs.size() + " różnic");
        if (args.length > 1) {   // podgląd tekstów widżetu
            JSONArray cases = new JSONArray(json);
            for (int i = 0; i < Math.min(Integer.parseInt(args[1]), cases.length()); i++) {
                JSONObject c = cases.getJSONObject(i);
                Logika.Widok w = Logika.widok(c.getJSONObject("state"),
                        new Logika.Now(c.getJSONObject("now").getString("key"), c.getJSONObject("now").getInt("min")));
                System.out.println("[" + w.label + "] " + w.big + " | " + w.small + " | " + w.bottom + " | przycisk " + w.button);
            }
        }
        System.exit(errs.isEmpty() ? 0 : 1);
    }
}
