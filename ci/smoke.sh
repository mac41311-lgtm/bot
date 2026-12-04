#!/usr/bin/env bash
# Test na emulatorze: instalacja, uruchomienie, kilka dotknięć, zrzuty ekranu i logi.
set -u
OUT=smoke
PKG=pl.czaspracy
mkdir -p "$OUT"
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
tap() { python3 ci/tap.py "$1" "$OUT/$2.xml" >> "$OUT/taps.txt" 2>&1; sleep 2; }

adb wait-for-device
{ adb shell getprop ro.build.version.release; adb shell date; } > "$OUT/android.txt" 2>&1
adb install -r CzasPracy.apk > "$OUT/install.txt" 2>&1
echo "install exit: $?" >> "$OUT/install.txt"
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
adb logcat -c
adb shell am start -W -n $PKG/.MainActivity > "$OUT/start.txt" 2>&1
sleep 10

shot 01_powitanie
tap "Gotowe" ui_01;   shot 02_dzis
# zrzut drzewa ekranu; ponawiany, bo zaraz po starcie WebView bywa jeszcze pusty
dumpui() {
  for i in 1 2 3 4 5; do
    adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1
    adb pull /sdcard/ui.xml "$OUT/$1.xml" > /dev/null 2>&1
    grep -q 'text="[^"]' "$OUT/$1.xml" 2>/dev/null && return 0
    sleep 2
  done
}
# start "teraz" (żeby test nie zależał od godziny, o której ruszy)
dumpui ui_02a
if grep -q 'text="Teraz' "$OUT/ui_02a.xml"; then tap "Teraz" ui_02; else tap "Start" ui_02; fi
shot 03_po_starcie
tap "30 min" ui_03;   shot 04_odbior
tap "Koniec" ui_04;   shot 05_koniec
dumpui ui_05k
adb shell dumpsys alarm | grep -c "Alarm{.*$PKG" > "$OUT/alarm_po_koncu.txt" || true   # tylko oczekujące budziki
tap "Historia" ui_05; shot 06_historia

# czy dane przetrwają zamknięcie aplikacji
adb shell am force-stop $PKG
sleep 1
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1
sleep 6
shot 07_po_restarcie
dumpui ui_07

# --- widżet: czyste dane, dodanie widżetu przyciskiem w aplikacji, START i KONIEC z ekranu głównego ---
tap "Ustawienia" ui_10
tap "Usuń wszystkie dane" ui_11
tap "Usuń wszystko" ui_12
sleep 1
tap "Widżet na ekranie" ui_13
sleep 3
shot 09_prosba_o_widzet
tap "~add" ui_14
sleep 3
adb shell input keyevent KEYCODE_HOME
sleep 3
shot 10_ekran_glowny
dumpui ui_15
WUI=0
if grep -q 'text="START"' "$OUT/ui_15.xml"; then
  WUI=1
  tap "START" ui_16;  sleep 2; shot 11_widzet_po_starcie; dumpui ui_17
  tap "KONIEC" ui_18; sleep 2; shot 12_widzet_po_koncu;   dumpui ui_19
fi
echo "widget_ui=$WUI" > "$OUT/widget.txt"

# powiadomienie: wywołaj odbiornik tak, jak zrobi to budzik o godzinie wyjścia
adb root > /dev/null 2>&1; sleep 4; adb wait-for-device
adb shell "am broadcast -n $PKG/.ExitReceiver --es title 'Mozesz wychodzic' --es text 'Koniec pracy o 14:00, test'" > "$OUT/broadcast.txt" 2>&1
sleep 3
adb shell dumpsys notification --noredact > "$OUT/notif_full.txt" 2>&1
grep -c "pkg=$PKG" "$OUT/notif_full.txt" > "$OUT/notif_count.txt" || true
rm -f "$OUT/notif_full.txt"
adb shell cmd statusbar expand-notifications > /dev/null 2>&1; sleep 2
shot 08_powiadomienie
adb shell cmd statusbar collapse > /dev/null 2>&1

# widżet bez ekranu głównego (gdyby launcher go nie położył): te same akcje bezpośrednio
if [ "$WUI" = "0" ]; then
  adb shell "am broadcast -n $PKG/.WidgetAkcja -a pl.czaspracy.START" >> "$OUT/widget.txt" 2>&1; sleep 2
  adb shell "am broadcast -n $PKG/.WidgetAkcja -a pl.czaspracy.KONIEC" >> "$OUT/widget.txt" 2>&1; sleep 2
fi
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1
sleep 5
tap "Dziś" ui_20a
shot 13_aplikacja_po_widzecie
dumpui ui_20

adb shell dumpsys alarm > "$OUT/alarm_full.txt" 2>&1
grep -n -A4 "$PKG" "$OUT/alarm_full.txt" > "$OUT/alarm.txt" || true
rm -f "$OUT/alarm_full.txt"
adb logcat -d > "$OUT/logcat_full.txt"
grep -E "CzasPracy|AndroidRuntime" "$OUT/logcat_full.txt" > "$OUT/logcat.txt" || true

FAIL=0
grep -q "Success" "$OUT/install.txt" || { echo "BŁĄD: instalacja"; FAIL=1; }
grep -A3 "FATAL EXCEPTION" "$OUT/logcat_full.txt" | grep -q "Process: $PKG" && { echo "BŁĄD: aplikacja się zamknęła"; FAIL=1; }
grep -q "JS ERROR" "$OUT/logcat.txt" && { echo "BŁĄD: błąd w skrypcie strony"; FAIL=1; }
grep -q "Dziś przepracowane" "$OUT/ui_05k.xml" || { echo "BŁĄD: Koniec nie zamknął dnia"; FAIL=1; }
grep -q "Dziś przepracowane" "$OUT/ui_07.xml" || { echo "BŁĄD: dane nie przetrwały restartu"; FAIL=1; }
[ "$(cat "$OUT/alarm_po_koncu.txt" 2>/dev/null)" = "0" ] || { echo "BŁĄD: budzik został po końcu dnia"; FAIL=1; }
[ "$(cat "$OUT/notif_count.txt" 2>/dev/null)" != "0" ] || { echo "BŁĄD: powiadomienie się nie pokazało"; FAIL=1; }
if [ "$WUI" = "1" ]; then
  grep -q 'text="KONIEC"' "$OUT/ui_17.xml" || { echo "BŁĄD: widżet nie pokazał KONIEC po starcie"; FAIL=1; }
  grep -qE 'Wychodzisz o|Możesz wychodzić|Dzień wolny' "$OUT/ui_17.xml" || { echo "BŁĄD: widżet bez godziny wyjścia"; FAIL=1; }
  grep -q 'Przepracowane' "$OUT/ui_19.xml" || { echo "BŁĄD: widżet nie zamknął dnia"; FAIL=1; }
fi
grep -q "Dziś przepracowane" "$OUT/ui_20.xml" || { echo "BŁĄD: aplikacja nie widzi dnia zapisanego widżetem"; FAIL=1; }
echo "FAIL=$FAIL" | tee "$OUT/result.txt"
exit $FAIL
