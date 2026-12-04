package pl.czaspracy;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Calendar;

/** Dane w telefonie i akcje START / KONIEC wywoływane z widżetu (bez otwierania aplikacji). */
final class Dane {
    private Dane() {
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE);
    }

    static JSONObject load(Context c) {
        String raw = prefs(c).getString("data", "");
        if (raw == null || raw.isEmpty()) return Logika.nowy();
        try {
            return new JSONObject(raw);
        } catch (JSONException e) {
            return null;
        }
    }

    static void save(Context c, JSONObject st) {
        prefs(c).edit().putString("data", st.toString()).commit();
    }

    static Logika.Now now() {
        return Logika.Now.of(Calendar.getInstance());
    }

    /** START: jak duży zielony przycisk w aplikacji (najbliższa zmiana albo teraz, plan odbioru od razu). */
    static synchronized String start(Context c) {
        JSONObject st = load(c);
        if (st == null) return "Otwórz aplikację";
        Logika.Now n = now();
        Logika.Calc cur = Logika.currentOpen(st, n);
        if (cur != null) return "Praca trwa od " + Logika.hm(cur.start);
        Logika.Opt p = Logika.startPrimary(st, n);
        String key = p != null ? p.key : n.key;
        String t = p != null ? p.hm : Logika.hm(n.min);
        JSONObject days = Logika.days(st);
        JSONObject prev = days.optJSONObject(key);
        if (prev != null && !Logika.isPlan(prev)
                && (!Logika.str(prev, "start").isEmpty() || !"work".equals(Logika.typeOf(prev)))) {
            return "Ten dzień ma już wpis. Otwórz aplikację, żeby go zmienić.";
        }
        JSONObject d = Logika.newWorkDay(st, key, t, prev);
        Logika.put(days, key, d);
        save(c, st);
        Logika.Calc nc = Logika.calc(key, d, st, n);
        if (nc.norm > 0 && Logika.notify(st)) {
            long at = Logika.epochMs(key, nc.planned);
            if (at > System.currentTimeMillis() + 30000) {
                int bal = Logika.balance(st, n);
                ExitReceiver.schedule(c, at, "Możesz wychodzić", "Koniec pracy o " + Logika.hm(nc.planned) + "."
                        + (nc.use > 0 ? " Odbierasz " + Logika.dur(nc.use, false) + ", zostanie "
                        + Logika.dur(bal - nc.use, false) + "." : ""));
            }
        }
        buzz(c);
        return "Start " + t + (nc.norm > 0 ? ", wyjście " + Logika.hm(nc.planned) : "");
    }

    /** KONIEC: zamyka trwającą zmianę teraz (jak czerwony przycisk w aplikacji). */
    static synchronized String koniec(Context c) {
        JSONObject st = load(c);
        if (st == null) return "Otwórz aplikację";
        Logika.Now n = now();
        Logika.Calc cur = Logika.currentOpen(st, n);
        if (cur == null) return "Nie ma rozpoczętej pracy";
        long e = n.abs - Logika.dayIndex(cur.key) * 1440L;
        if (e < cur.start) e = cur.start;
        JSONObject d = Logika.days(st).optJSONObject(cur.key);
        Logika.put(d, "end", Logika.hm(e));
        save(c, st);
        ExitReceiver.cancel(c);
        Logika.Calc done = Logika.calc(cur.key, d, st, n);
        buzz(c);
        return "Koniec " + Logika.hm(e) + ". " + (done.diff > 0 ? "Nadgodziny +" + Logika.dur(done.diff, false)
                : done.diff < 0 ? "Odebrane " + Logika.dur(-done.diff, false) : "Równo z normą") + ".";
    }

    static Logika.Widok widok(Context c) {
        JSONObject st = load(c);
        if (st == null) {
            Logika.Widok w = new Logika.Widok();
            w.label = "Czas pracy";
            w.big = "Otwórz";
            w.button = Logika.BTN_OPEN;
            return w;
        }
        return Logika.widok(st, now());
    }

    @SuppressWarnings("deprecation")
    static void buzz(Context c) {
        try {
            Vibrator v = (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(40, VibrationEffect.DEFAULT_AMPLITUDE));
            else v.vibrate(40);
        } catch (Exception ignored) {
            // wibracja to tylko dodatek
        }
    }
}
