#!/usr/bin/env python3
"""Dotyka element ekranu po jego tekście (przez uiautomator). Użycie: tap.py "Tekst" zapis.xml
Jeśli element chowa się pod dolnym paskiem ekranów, najpierw przewija stronę."""
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

want, out = sys.argv[1], sys.argv[2]
# "~tekst" = bez rozróżniania wielkości liter (np. przyciski systemowe "Add" / "ADD")
ci = want.startswith('~')
if ci:
    want = want[1:]
TABS = ('Dziś', 'Historia', 'Urlopy', 'Ustawienia')


def dump():
    subprocess.run(['adb', 'shell', 'uiautomator', 'dump', '/sdcard/ui.xml'], capture_output=True, timeout=90)
    subprocess.run(['adb', 'pull', '/sdcard/ui.xml', out], capture_output=True, timeout=60)
    return ET.parse(out).getroot()


def bounds(n):
    b = re.findall(r'\d+', n.get('bounds', ''))
    return tuple(map(int, b)) if len(b) == 4 else None


for attempt in range(6):
    try:
        root = dump()
    except Exception as e:  # zrzut bywa pusty, gdy ekran się zmienia
        print('dump failed:', e)
        time.sleep(2)
        continue
    found, bar_top, offscreen = [], None, False
    for n in root.iter('node'):
        label = ((n.get('text') or '') + ' ' + (n.get('content-desc') or '')).strip()
        b = bounds(n)
        if not b or b[2] <= b[0] or b[3] <= b[1]:
            if label and (label.lower().startswith(want.lower()) if ci else label.startswith(want)):
                offscreen = True
            continue
        if label in TABS and n.get('clickable') == 'true':
            bar_top = b[1] if bar_top is None else min(bar_top, b[1])
        if (label.lower().startswith(want.lower()) if ci else label.startswith(want)):
            score = (0 if n.get('clickable') == 'true' else 1, len(label))
            found.append((score, b, label))
    if found:
        found.sort()
        _, (x1, y1, x2, y2), label = found[0]
        x, y = (x1 + x2) // 2, (y1 + y2) // 2
        hidden = want not in TABS and bar_top is not None and y >= bar_top - 6
        if hidden and attempt < 5:
            print('"%s" pod paskiem (y=%d, pasek od %d) – przewijam' % (label, y, bar_top))
            subprocess.run(['adb', 'shell', 'input', 'swipe', '160', str(int(bar_top * 0.8)), '160', str(int(bar_top * 0.3)), '400'], timeout=30)
            time.sleep(1.5)
            continue
        print('tap "%s" at %d,%d' % (label, x, y))
        subprocess.run(['adb', 'shell', 'input', 'tap', str(x), str(y)], timeout=30)
        sys.exit(0)
    if offscreen and attempt < 5:
        print('"%s" poza ekranem – przewijam' % want)
        subprocess.run(['adb', 'shell', 'input', 'swipe', '160', '450', '160', '120', '400'], timeout=30)
        time.sleep(1.5)
        continue
    time.sleep(2)

print('NOT FOUND: ' + want)
sys.exit(1)
