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
dumpui() { adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; adb pull /sdcard/ui.xml "$OUT/$1.xml" > /dev/null 2>&1; }
# start "teraz" (żeby test nie zależał od godziny, o której ruszy)
dumpui ui_02a
if grep -q 'text="Teraz' "$OUT/ui_02a.xml"; then tap "Teraz" ui_02; else tap "Start" ui_02; fi
shot 03_po_starcie
tap "30 min" ui_03;   shot 04_odbior
tap "Koniec" ui_04;   shot 05_koniec
dumpui ui_05k
adb shell dumpsys alarm | grep -c "$PKG" > "$OUT/alarm_po_koncu.txt" || true
tap "Historia" ui_05; shot 06_historia

# czy dane przetrwają zamknięcie aplikacji
adb shell am force-stop $PKG
sleep 1
adb shell am start -W -n $PKG/.MainActivity > /dev/null 2>&1
sleep 6
shot 07_po_restarcie
adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1
adb pull /sdcard/ui.xml "$OUT/ui_07.xml" > /dev/null 2>&1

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
echo "FAIL=$FAIL" | tee "$OUT/result.txt"
exit $FAIL
