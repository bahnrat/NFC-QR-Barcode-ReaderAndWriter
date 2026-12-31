# NFC-QR-Barcode-ReaderAndWriter

Android-App, die QR-Codes, Barcodes, weitere 2D-Codes (Aztec, Data Matrix, PDF417 usw.) und NFC in einem liest und schreibt. Auf dem Handy heißt sie kurz **NFC QR Barcode**.

Keine Internet-Berechtigung, keine Werbung, kein Verlauf. Alles bleibt auf dem Gerät. Einzelheiten stehen in der [Datenschutzerklärung](DATENSCHUTZ.md).

## ⬇ [App herunterladen (APK)](https://github.com/bahnrat/NFC-QR-Barcode-ReaderAndWriter/releases/latest/download/NFC-QR-Barcode.apk)

Für Android 8 oder neuer, 1,8 MB. [Alle Versionen](https://github.com/bahnrat/NFC-QR-Barcode-ReaderAndWriter/releases) · [So wird sie installiert](#installieren)

*English: Offline Android app that reads and writes QR codes, barcodes and NFC tags and displays railway tickets. The user interface is available in English and German and follows the phone’s language.*

<img src="bilder/start.png" width="200" alt="Startseite"> <img src="bilder/erstellen.png" width="200" alt="Code erstellen"> <img src="bilder/nfc.png" width="200" alt="NFC-Chip gelesen"> <img src="bilder/datenbank.png" width="200" alt="NFC-Datenbank">

## Was sie kann

- **Scannen:** QR, Micro QR, rMQR, Data Matrix, Aztec, PDF417, MaxiCode und die üblichen Strichcodes, per Kamera oder aus einem Bild. Mehrteilige QR-Codes setzt sie wieder zusammen, auch aus einer animierten GIF-Datei.
- **Erstellen:** 100 Codearten mit Zint. Bei QR alle Versionen, Fehlerkorrekturstufen und Masken, Kanji, ECI, GS1, FNC1 und Aufteilen auf bis zu 16 Codes. Export als PNG, SVG, EPS und PDF, mehrteilige QR-Codes auch als animiertes GIF. Drucken auf A4 mit fester Breite in Millimetern.
- **Kontakte:** Eigene Kontakte direkt in der App anlegen, mit beliebig vielen Nummern, E-Mail-Adressen, Anschriften und Webadressen samt Bezeichnung. Als QR-Code, auf NFC oder als VCF-Datei. Vorhandene VCF-Dateien gehen ebenso, und gelesene Kontakte lassen sich bearbeiten.
- **Mehrteilige QR-Codes (Structured Append):** Diese App sammelt die Teile nacheinander, auch aus einer Animation. Die App „QRQR“ von arara liest sie ebenfalls, braucht aber alle Teile gleichzeitig im Bild. Dafür gibt es „Alle auf ein Blatt“. Viele andere Apps lesen nur einen der Codes, und melden nicht, dass etwas fehlt.
- **NFC:** Lesen, Schreiben mit Gegenlesen, Kopieren und Sperren. Große Inhalte wie Kontakte mit Foto liest sie blockweise direkt vom Chip (Typ 2, 4 und 5).
- **NFC-Datenbank:** Gelesene Inhalte auf Wunsch aufheben und später auf beliebig viele Chips schreiben, ohne dass der alte Chip da sein muss. Immer verschlüsselt gespeichert, wahlweise mit eigenem Kennwort, mit Sichern und Wiederherstellen.
- **Verschlüsseln:** QR-Codes und NFC-Einträge mit einem Kennwort schützen (OpenPGP, AES-256). Lesbar sind sie auch mit anderen Programmen, die OpenPGP mit Kennwort beherrschen, etwa GnuPG oder PGPony.
- **Fahrkarten:** Barcodes nach UIC 918.3 und 918.9, auch dynamische, sowie eTicket-Chipkarten nach VDV-KA.
> **Teststand:** Auf einem Samsung S24 Ultra getestet sind NFC-Lesen und -Schreiben (unter anderem NTAG216, DESFire und MIFARE Classic), QR-Scannen und mehrteilige QR-Codes, auch als animiertes GIF. Echte Fahrkarten liefen bisher nur am PC. Rückmeldungen sind willkommen.

## Was sie nicht kann

- **Echtheit prüfen:** Fahrkarten werden nur angezeigt. Unterschrift und Gültigkeit prüft die App nicht.
- **VDV-Barcodes öffnen:** Sie werden erkannt, der Inhalt braucht aber die Schlüssel des VDV eTicket Service.
- **Vergessene Kennwörter ersetzen:** Ohne das Kennwort ist ein verschlüsselter Inhalt verloren. Notfalldaten deshalb nicht verschlüsseln.
- SQRC, iQR und Frame QR sind nicht offengelegt und fehlen deshalb. Han Xin, DotCode, Grid Matrix, Ultracode und Postcodes lassen sich nur erstellen, nicht scannen.

## Installieren

Benötigt Android 8 oder neuer.

1. Die APK oben auf dieser Seite herunterladen oder selbst bauen (siehe unten).
2. Datei auf dem Handy öffnen und die Installation aus dieser Quelle erlauben. Bei aktiver Internetverbindung kann die App durch "Google Play Protect" auf schädliche Inhalte geprüft werden. Ist das nicht gewünscht, dann die App nicht installieren, oder bei inaktiver Internetverbindung installieren.
3. In gesicherten Bereichen wie Samsungs Secure Folder kann NFC gesperrt sein. Auf einem Samsung-Handy hat es dort im Test funktioniert. Falls nicht, die App im normalen Bereich installieren.

## Karten und Chips richtig auflegen

1. Die Karte am besten auf einen Tisch legen und mit dem Daumen leicht am Rand festhalten.
2. Das Smartphone mit der Rückseite auflegen und langsam verschieben, bis es die Karte erkennt. Die NFC-Antenne sitzt je nach Modell an einer anderen Stelle, oft in der Mitte oder im oberen Drittel.
3. Danach nichts mehr bewegen, bis der Inhalt angezeigt wird. Vor allem DESFire-Karten reagieren empfindlich, da kann schon ein halber Millimeter genügen.

Reißt der Kontakt ab, setzt die App von selbst neu an. Hilft das nicht, das Smartphone ohne Hülle auflegen.

## Mittesten

Besonders hilfreich sind Tests mit:

- NFC-Chips verschiedener Typen, vor allem großen (NTAG216, ICODE, ST25DV, DESFire). Zum Schreiben bitte nur Chips nehmen, deren Inhalt entbehrlich ist.
- großen Kontaktdateien, auf NFC und als mehrteiliger QR-Code
- DB-Tickets, Tickets anderer Bahnen und eTicket-Chipkarten

„Sperren“ (nur im Expertenmodus) macht einen Chip **endgültig** schreibgeschützt.

Fehler bitte über **Issues** melden.

> **Bitte keine Ticketcodes, Bildschirmfotos von Fahrkarten oder ausgelesene Kartendaten hochladen.** Darin stehen Name und oft das Geburtsdatum, und Issues sind für alle sichtbar. Es reicht, die betroffene Zeile zu beschreiben.

## Übersetzen

Die App gibt es auf Deutsch und Englisch. Wer eine weitere Sprache beisteuern möchte: `app/src/main/assets/sprachen/en.js` kopieren und die rechte Seite übersetzen. Eingetragen wird die neue Sprache in `lang.js` und `index.html`. Bitte nur Sprachen, die man selbst sicher beherrscht, keine Maschinenübersetzung.

## Bauen

### Mit Android Studio

1. Android Studio ab Version Otter 3 (2025.2.3), **File > Open** und den Projektordner wählen.
2. Die Gradle-Synchronisierung abwarten. Fehlende SDK-Teile bietet Android Studio zum Nachladen an.
3. Handy per USB verbinden (USB-Debugging an) und auf **Run** klicken.

Die Debug-Version heißt auf dem Handy „NFC QR Test“ und lässt sich neben der normalen App installieren.

Für ein signiertes Release gehören `nfcqrbarcode.jks` und `kennwort.txt` in den Ordner `signatur/`. Er steht in `.gitignore` und gehört nicht ins Repository. Ohne Schlüssel entsteht eine unsignierte APK.

### Ohne Android Studio (Ubuntu oder Debian)

    sudo apt install default-jdk libandroid-23-java aapt apksigner zipalign dalvik-exchange zip
    sh build.sh

Das ergibt `build/NFC-QR-Barcode.apk`. Fehlt der Ordner `signatur/`, legt das Skript einen eigenen Schlüssel an. Eine so gebaute APK lässt sich nicht über eine anders signierte installieren.

### Bibliotheken

Nur nach Änderungen an den Bibliotheken:

    sh native/build.sh          # Zint, braucht das Paket emscripten
    cd native/ticket && npm install dosipas-ts esbuild && npx esbuild entry.js --bundle --minify --format=iife --global-name=Uic --target=chrome90 --outfile=../../app/src/main/assets/uic.js

## Prüfen

    node test/core.test.js      # Codes erzeugen und zurücklesen
    node test/vcard.test.js     # Kontakte
    sh test/ka.sh               # nachgebildete Chipkarte
    sh test/nfc.sh              # Ablauf der NFC-Steuerung mit nachgebildetem Android
    mkdir -p build/sim && javac -encoding UTF-8 -d build/sim app/src/main/java/io/github/bahnrat/nfcqrbarcode/TagIo.java test/sim/Sim.java && java -cp build/sim Sim
    node test/ticket.test.mjs PFAD/ZU/node_modules/dosipas-ts

Die Python-Dateien in `test/` prüfen die Oberfläche und brauchen Playwright und Google Chrome. `test/kaui.py` setzt `test/ka.sh` voraus, `test/cam.py` setzt `test/ui.py` und ffmpeg voraus.

## Aufbau

- `app/src/main/java/`: Android-Hülle in Java. `TagIo.java` liest und schreibt Chips, `KaCard.java` liest eTicket-Karten.
- `app/src/main/assets/`: Oberfläche und Bibliotheken (WebAssembly)
- `native/`: Quellen von Zint und des Ticket-Decoders
- `lizenzen/`: Hinweise zu den verwendeten Bestandteilen

## Lizenz

GPL-3.0, siehe [LICENSE](LICENSE). Für die verwendeten Bibliotheken gelten deren eigene Lizenzen, siehe [lizenzen](lizenzen/README.md).

Wer eine eigene Version veröffentlicht, ersetzt bitte Datenschutzerklärung und Impressum durch eigene Angaben: `DATENSCHUTZ.md`, `PRIVACY.md` und die Dateien `datenschutz*.html` und `impressum*.html` in `app/src/main/assets`.

QR Code ist eine eingetragene Marke von DENSO WAVE INCORPORATED. Das Projekt steht in keiner Verbindung zu Denso Wave, zu Verkehrsunternehmen oder zum VDV.
