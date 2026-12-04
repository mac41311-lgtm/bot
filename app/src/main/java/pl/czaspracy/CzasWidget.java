package pl.czaspracy;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

/** Widżet na ekranie głównym: godzina wyjścia albo saldo i jeden duży przycisk START lub KONIEC. */
public class CzasWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) {
        m.updateAppWidget(id, build(c));
    }

    static int count(Context c) {
        try {
            int[] ids = AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, CzasWidget.class));
            return ids == null ? 0 : ids.length;
        } catch (Exception e) {
            return 0;
        }
    }

    /** Odśwież wszystkie widżety (po zmianie danych w aplikacji albo z widżetu). */
    static void updateAll(Context c) {
        try {
            AppWidgetManager m = AppWidgetManager.getInstance(c);
            int[] ids = m.getAppWidgetIds(new ComponentName(c, CzasWidget.class));
            if (ids == null || ids.length == 0) return;
            m.updateAppWidget(ids, build(c));
        } catch (Exception e) {
            Log.w(MainActivity.TAG, "widget", e);
        }
    }

    static RemoteViews build(Context c) {
        Logika.Widok w = Dane.widok(c);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setTextViewText(R.id.w_label, w.label);
        v.setTextViewText(R.id.w_big, w.big);
        v.setTextColor(R.id.w_big, w.bigColor);
        v.setTextViewTextSize(R.id.w_big, TypedValue.COMPLEX_UNIT_SP, w.big.length() > 10 ? 22 : 32);
        v.setTextViewText(R.id.w_small, w.small);
        v.setViewVisibility(R.id.w_small, w.small.isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.w_bottom, w.bottom);
        v.setViewVisibility(R.id.w_bottom, w.bottom.isEmpty() ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.w_start, w.button == Logika.BTN_START ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.w_end, w.button == Logika.BTN_END ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.w_open, w.button == Logika.BTN_OPEN ? View.VISIBLE : View.GONE);
        v.setOnClickPendingIntent(R.id.w_start, akcja(c, WidgetAkcja.START, 1));
        v.setOnClickPendingIntent(R.id.w_end, akcja(c, WidgetAkcja.KONIEC, 2));
        PendingIntent open = otworz(c);
        v.setOnClickPendingIntent(R.id.w_open, open);
        v.setOnClickPendingIntent(R.id.w_panel, open);
        v.setOnClickPendingIntent(R.id.w_bottom, open);
        return v;
    }

    static PendingIntent akcja(Context c, String action, int req) {
        Intent i = new Intent(c, WidgetAkcja.class).setAction(action);
        return PendingIntent.getBroadcast(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent otworz(Context c) {
        Intent i = new Intent(c, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 3, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
