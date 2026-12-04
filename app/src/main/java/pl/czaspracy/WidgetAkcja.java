package pl.czaspracy;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import android.widget.Toast;

/** Dotknięcie START albo KONIEC na widżecie. */
public class WidgetAkcja extends BroadcastReceiver {
    static final String START = "pl.czaspracy.START";
    static final String KONIEC = "pl.czaspracy.KONIEC";

    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction(), msg = null;
        if (START.equals(a)) msg = Dane.start(c);
        else if (KONIEC.equals(a)) msg = Dane.koniec(c);
        CzasWidget.updateAll(c);
        if (msg != null) {
            Log.i(MainActivity.TAG, "widżet: " + msg);
            Toast.makeText(c, msg, Toast.LENGTH_LONG).show();
        }
    }
}
