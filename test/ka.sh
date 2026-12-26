#!/bin/sh
# Java liest die nachgebildete Karte, JavaScript deutet sie
cd "$(dirname "$0")/.."; mkdir -p build/sim; javac -encoding UTF-8 -d build/sim app/src/main/java/io/github/bahnrat/nfcqrbarcode/TagIo.java app/src/main/java/io/github/bahnrat/nfcqrbarcode/KaCard.java test/sim/SimKa.java || exit 1
java -cp build/sim SimKa > build/ka.json || exit 1
node -e '
globalThis.Core=require("./app/src/main/assets/core.js");const T=require("./app/src/main/assets/tickets.js"),o=JSON.parse(require("fs").readFileSync("build/ka.json")),b=Core.b64dec;
const r=T.chipcard({dir:b(o.dir),app:b(o.app),log:b(o.log),tickets:o.tickets.map(b)});r.sections.forEach(s=>console.log(s.title,s.rows.map(x=>x.join("=")).join(" ; ")));console.log("Log",r.log);
const j=JSON.stringify(r),ok=["Deutschlandticket (9999)","01.05.2024, 03:00 Uhr, abgelaufen","Jörg Muster","17.05.1970","Bundesrepublik gesamt","12.04.2024, 14:37","Ort 8000128"].every(x=>j.includes(x))&&r.sections.length===3&&r.log.length===1&&b(o.tickets[0]).length>256;console.log(ok?"ALLE OK":"FEHLER");process.exit(ok?0:1)'
