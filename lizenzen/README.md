# Verwendete Bestandteile

| Bestandteil | Lizenz | Wo |
|---|---|---|
| Zint 2.15, Robin Stuart und Mitwirkende | BSD-3-Clause | `native/zint`, `app/src/main/assets/zint.*`. Angepasst: FNC1 an zweiter Stelle bei QR-Codes (`native/patch.py`) |
| zxing-cpp, ZXing-Autoren und Mitwirkende | Apache-2.0 | `app/src/main/assets/zxing_reader.wasm` |
| zxing-wasm 3.1.9, Ze-Zheng Wu | MIT | `app/src/main/assets/zxing.js` |
| dosipas-ts, Théophile Helleboid, mit asn1-per-ts | MIT | `app/src/main/assets/uic.js` |
| OpenPGP.js 6.3.3 | LGPL-3.0 | `app/src/main/assets/openpgp.js`, unverändert, Quelltext: https://github.com/openpgpjs/openpgpjs |
| uic-918-3 | MIT | Feldaufbau der DB-Tickets in `app/src/main/assets/tickets.js` |
| parse-vdv-chipcard, Christian Zietz | MIT | Befehle und Feldaufbau in `KaCard.java` und `app/src/main/assets/tickets.js` |
| Bahnhofsnamen: Deutsche Bahn, Open Data | CC BY 4.0 | `app/src/main/assets/stations.js`, über db-stations (ISC), auf Nummer und Name gekürzt |

QR Code ist eine eingetragene Marke von DENSO WAVE INCORPORATED.
