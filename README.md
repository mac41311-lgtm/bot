# Czas pracy

Prosta aplikacja na Androida do liczenia czasu pracy: godzina wyjścia, nadgodziny do odbioru i urlop.

**Pobierz APK:** https://github.com/mac41311-lgtm/bot/releases/download/czas-pracy-apk/CzasPracy.apk

## Co robi
- Start jednym dotknięciem. Podpowiada najbliższą zmianę (domyślnie 6:00, 14:00, 22:00).
- Duża godzina wyjścia. Wybierasz, ile nadgodzin odbierasz dziś (15 min, 30 min, 1 h… albo wszystko) i od razu widzisz, o której wychodzisz.
- Koniec jednym dotknięciem. Jeśli zapomnisz, dzień zamknie się sam o planowanej godzinie.
- Saldo nadgodzin ze wszystkich dni. Drobne minuty po czasie są zaokrąglane (domyślnie do 15 min, da się zmienić).
- Nocne zmiany, soboty i święta (w dzień wolny cały czas to nadgodziny).
- Urlop: wymiar, zaległy z poprzedniego roku, na żądanie (4 dni), dodawanie od–do bez weekendów i świąt.
- Historia miesiąca, poprawianie dowolnego dnia, L4, wolne za nadgodziny, korekta salda.
- Powiadomienie „Możesz wychodzić” o wyliczonej godzinie.
- Kopia zapasowa: wysyłasz sobie tekst (np. mailem) i wczytujesz na nowym telefonie.

## Budowa
- `app/src/main/assets/` – ekrany (HTML, CSS, JavaScript). Obliczenia są w `logic.js`.
- `app/src/main/java/` – okno Androida, zapis danych w telefonie, budzik i powiadomienie.
- `.github/workflows/apk.yml` – GitHub buduje APK, sprawdza je na emulatorze i wystawia link.
- `test/` – testy obliczeń (`node test/logic.test.js`) i ekranów.

Klucz podpisu (`app/czaspracy.jks`) jest w repozytorium celowo: każda nowa wersja musi mieć ten sam podpis,
żeby instalowała się na starą bez kasowania danych.
