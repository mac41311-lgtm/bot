#!/usr/bin/env python3
"""Dotyka element ekranu po jego tekście (przez uiautomator). Użycie: tap.py "Tekst" zapis.xml"""
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

want, out = sys.argv[1], sys.argv[2]


def dump():
    subprocess.run(['adb', 'shell', 'uiautomator', 'dump', '/sdcard/ui.xml'], capture_output=True, timeout=90)
    subprocess.run(['adb', 'pull', '/sdcard/ui.xml', out], capture_output=True, timeout=60)
    return ET.parse(out).getroot()


for attempt in range(5):
    try:
        root = dump()
    except Exception as e:  # zrzut bywa pusty, gdy ekran się zmienia
        print('dump failed:', e)
        time.sleep(2)
        continue
    found = []
    for n in root.iter('node'):
        label = ((n.get('text') or '') + ' ' + (n.get('content-desc') or '')).strip()
        if not label.startswith(want):
            continue
        b = re.findall(r'\d+', n.get('bounds', ''))
        if len(b) != 4:
            continue
        x1, y1, x2, y2 = map(int, b)
        if x2 <= x1 or y2 <= y1:
            continue
        score = (0 if n.get('clickable') == 'true' else 1, len(label))
        found.append((score, (x1 + x2) // 2, (y1 + y2) // 2, label))
    if found:
        found.sort()
        _, x, y, label = found[0]
        print('tap "%s" at %d,%d' % (label, x, y))
        subprocess.run(['adb', 'shell', 'input', 'tap', str(x), str(y)], timeout=30)
        sys.exit(0)
    time.sleep(2)

print('NOT FOUND: ' + want)
sys.exit(1)
