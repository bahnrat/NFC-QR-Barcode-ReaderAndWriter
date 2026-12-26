/* Fahrkarten lesen: UIC 918.3 (#UT), UIC 918.9 (U1/U2, statisch und dynamisch), FCB 1–3. Erkennt VDV-KA.
   Aufbau der DB-Blöcke nach uic-918-3 (MIT). Zeigt nur an, prüft weder Unterschrift noch Gültigkeit. */
(function (root) {
'use strict';
const L1 = b => Core.latin1(b), T = b => Core.decodeText(b), num = b => b.reduce((a, x) => a * 256 + x, 0), p2 = n => String(n).padStart(2, '0');
const RICS = { 80: 'Deutsche Bahn', 1080: 'Deutsche Bahn', 81: 'ÖBB', 1181: 'ÖBB', 85: 'SBB', 1185: 'SBB', 87: 'SNCF', 1187: 'SNCF', 84: 'NS', 1184: 'NS', 88: 'SNCB/NMBS', 1088: 'SNCB/NMBS', 54: 'ČD', 1154: 'ČD', 86: 'DSB', 1186: 'DSB', 74: 'SJ', 1174: 'SJ', 1251: 'PKP Intercity', 1155: 'MÁV', 1156: 'ZSSK' };
const co = (n, ia) => n != null ? (RICS[n] ? `${RICS[n]} (${n})` : 'Nr. ' + n) : ia || '';
let SM = null;
const station = id => { if (!SM) { SM = {}; if (root.STATIONS) root.STATIONS.split('|').forEach(s => { SM[8e6 + +s.slice(0, 6)] = s.slice(6); }); } return SM[+id]; };
const stn = (o, p) => { const n = o[p + 'StationNameUTF8'], i = o[p + 'StationNum'], a = o[p + 'StationIA5']; return n || (i != null ? (/^stationUIC/.test(o.stationCodeTable || 'stationUIC') && station(i)) || 'Bahnhof ' + i : a || ''); };

/* --- Datum --- */
const doy = (y, d) => new Date(Date.UTC(y, 0, d)), plus = (d, n) => new Date(d.getTime() + (n || 0) * 864e5);
const fd = d => `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`, ft = m => m == null ? '' : `, ${p2(Math.floor(m / 60))}:${p2(m % 60)} Uhr`;
const dmy = s => /^\d{8}$/.test(s) ? `${s.slice(0, 2)}.${s.slice(2, 4)}.${s.slice(4)}` : s;
const CLS = { first: '1. Klasse', second: '2. Klasse', notApplicabble: '', notApplicable: '', tourist: 'Tourist', comfort: 'Komfort', premium: 'Premium', business: 'Business', all: 'alle Klassen', premiumFirst: 'Premium 1. Klasse', standardFirst: 'Standard 1. Klasse', premiumSecond: 'Premium 2. Klasse', standardSecond: 'Standard 2. Klasse' };
const PAX = { adult: 'Erwachsene', senior: 'Senioren', child: 'Kinder', youth: 'Jugendliche', dog: 'Hund', bicycle: 'Fahrrad', freeAddonPassenger: 'Mitfahrer frei', freeAddonChild: 'Kinder frei' };
const KIND = { openTicket: 'Fahrkarte', pass: 'Zeitkarte', reservation: 'Reservierung', carCarriageReservation: 'Autozug-Reservierung', customerCard: 'Kundenkarte', counterMark: 'Gruppen-Beikarte', countermark: 'Gruppen-Beikarte', parkingGround: 'Parkschein', fipTicket: 'FIP-Fahrschein', stationPassage: 'Bahnsteigkarte', voucher: 'Gutschein', delayConfirmation: 'Verspätungsbestätigung', extension: 'Eigene Erweiterung' };

/* --- FCB --- */
function fcbView(d) {
  const S = [], i = d.issuingDetail || {}, base = doy(i.issuingYear || 2000, i.issuingDay || 1), money = v => v == null ? '' : (v / 10 ** (i.currencyFract ?? 2)).toLocaleString('de-DE', { minimumFractionDigits: i.currencyFract ?? 2 }) + ' ' + (i.currency || 'EUR');
  const valid = o => { const a = plus(base, o.validFromDay), b = plus(a, o.validUntilDay); return [['Gültig ab', fd(a) + ft(o.validFromTime)], ['Gültig bis', fd(b) + ft(o.validUntilTime)]]; };
  const region = l => (l || []).map(r => { const v = r.value || {}; if (r.key === 'zones') { const z = (v.zoneId || []).join(', ') || v.nutsCode || (v.binaryZoneId ? Core.hex(v.binaryZoneId, '') : ''); return z && 'Zonen ' + z + (v.carrierNum != null ? ` (${co(v.carrierNum)})` : ''); } if (r.key === 'lines') return (v.lineId || []).length ? 'Linien ' + v.lineId.join(', ') : ''; if (r.key === 'viaStations') return via(v); if (r.key === 'trainLink') return `Zug ${v.trainNum ?? v.trainIA5 ?? ''}, ${fd(plus(base, v.travelDate))}${ft(v.departureTime)}` + (stn(v, 'from') ? `, ${stn(v, 'from')} – ${stn(v, 'to')}` : ''); return 'Gebiet (Koordinaten)'; }).filter(Boolean).join('\n');
  const via = v => { const own = v.stationNum != null ? (station(v.stationNum) || String(v.stationNum)) : v.stationIA5 || v.stationNameUTF8 || ''; return [own, (v.route || []).map(via).join(' – '), v.alternativeRoutes && v.alternativeRoutes.length ? '(' + v.alternativeRoutes.map(via).join(' oder ') + ')' : ''].filter(Boolean).join(' – '); };
  const tariff = l => (l || []).map(t => [`${t.numberOfPassengers ?? 1} × ${PAX[t.passengerType] || t.passengerType || 'Reisende'}`, t.tariffDesc, (t.reductionCard || []).map(c => c.cardName).filter(Boolean).join(', ')].filter(Boolean).join(', ')).join('\n');
  const ref = o => [['Nummer', o.referenceIA5 || (o.referenceNum != null ? String(o.referenceNum) : '')], ['Produkt', [o.productIdIA5 || o.productIdNum, (o.productOwnerNum != null || o.productOwnerIA5) && 'von ' + co(o.productOwnerNum, o.productOwnerIA5)].filter(Boolean).join(' ')]];
  const place = p => p ? [p.coach && 'Wagen ' + p.coach, (p.placeString || (p.placeIA5 || []).join(', ') || (p.placeNum || []).join(', ')) && 'Platz ' + (p.placeString || [...(p.placeIA5 || []), ...(p.placeNum || [])].join(', ')), p.placeDescription].filter(Boolean).join(', ') : '';
  for (const doc of d.transportDocument || []) {
    const k = doc.ticket.key, o = doc.ticket.value || {}, R = [];
    const trip = () => { const a = stn(o, 'from'), b = stn(o, 'to'); if (a || b) R.push(['Strecke', `${a || '?'} – ${b || '?'}` + (o.returnIncluded ? ', mit Rückfahrt' : '')]); };
    if (k === 'openTicket' || k === 'counterMark' || k === 'countermark') { trip(); R.push(...valid(o), ['Klasse', CLS[o.classCode] ?? o.classCode], ['Gebiet', o.validRegionDesc], ['Über', region(o.validRegion)], ['Reisende', tariff(o.tariffs)], ['Gruppe', o.groupName]); if (o.returnDescription) { const q = o.returnDescription; R.push(['Rückfahrt', `${stn(q, 'from')} – ${stn(q, 'to')}`]); } }
    else if (k === 'pass') R.push(['Art', o.passDescription || (o.passType === 1 ? 'Eurail' : o.passType === 2 ? 'Interrail' : o.passType)], ...valid(o), ['Klasse', CLS[o.classCode] ?? o.classCode], ['Reisetage', o.numberOfDaysOfTravel], ['Fahrten', o.numberOfPossibleTrips], ['Aktivierte Tage', (o.activatedDay || []).map(x => fd(plus(base, (o.validFromDay || 0) + x))).join(', ')], ['Gebiet', region(o.validRegion)], ['Länder', (o.countries || []).join(', ')], ['Reisende', tariff(o.tariffs)]);
    else if (k === 'reservation') { const a = plus(base, o.departureDate), b = plus(a, o.arrivalDate); R.push(['Zug', [o.serviceBrandAbrUTF8, o.trainNum ?? o.trainIA5].filter(x => x != null).join(' ')]); trip(); R.push(['Abfahrt', fd(a) + ft(o.departureTime)], ['Ankunft', o.arrivalTime != null ? fd(b) + ft(o.arrivalTime) : ''], ['Klasse', CLS[o.classCode] ?? o.classCode], ['Platz', [place(o.places), place(o.additionalPlaces)].filter(Boolean).join('\n')], ['Fahrradplatz', place(o.bicyclePlaces)], ['Reisende', tariff(o.tariff)]); }
    else if (k === 'customerCard') { const c = o.customer || {}; R.push(['Karte', o.cardTypeDescr || o.cardType], ['Inhaber', [c.title, c.firstName, c.secondName, c.lastName].filter(Boolean).join(' ')], ['Kartennummer', o.cardIdIA5 || o.cardIdNum], ['Klasse', CLS[o.classCode] ?? o.classCode]); if (o.validFromYear) { R.push(['Gültig ab', fd(doy(o.validFromYear, o.validFromDay || 1))]); if (o.validUntilDay) R.push(['Gültig bis', fd(doy(o.validFromYear + (o.validUntilYear || 0), o.validUntilDay))]); } }
    else if (k === 'fipTicket') R.push(...valid(o), ['Klasse', CLS[o.classCode] ?? o.classCode], ['Reisetage', o.numberOfTravelDays], ['Bahnen', (o.carrierNum || []).map(x => co(x)).join(', ')]);
    else if (k === 'parkingGround') R.push(['Ort', o.location], ['Von', o.fromParkingDate != null ? fd(plus(base, o.fromParkingDate)) : ''], ['Bis', o.fromParkingDate != null ? fd(plus(base, o.fromParkingDate + (o.untilParkingDate || 0))) : ''], ['Kennzeichen', o.numberPlate], ['Zugangscode', o.accessCode]);
    else if (k === 'voucher') { if (o.validFromYear) R.push(['Gültig ab', fd(doy(o.validFromYear, o.validFromDay || 1))]); R.push(['Wert', o.value ? money(o.value) : '']); }
    else if (k === 'stationPassage') R.push(['Bahnhof', (o.stationNameUTF8 || (o.stationNum || []).map(x => station(x) || x) || []).toString()], ...valid(o));
    else if (k === 'delayConfirmation') R.push(['Zug', o.trainNum ?? o.trainIA5], ['Verspätung', o.delay != null ? o.delay + ' Minuten' : '']);
    R.push(['Preis', k === 'voucher' ? '' : money(o.price)], ['Hinweis', o.infoText], ...ref(o)); S.push({ title: KIND[k] || k, rows: R });
  }
  const tr = d.travelerDetail || {}, who = (tr.traveler || []).map((t, n) => { const y = t.yearOfBirth, dob = y ? (t.dayOfBirthInMonth && t.monthOfBirth ? `${p2(t.dayOfBirthInMonth)}.${p2(t.monthOfBirth)}.${y}` : t.dayOfBirth ? fd(doy(y, t.dayOfBirth)) : t.monthOfBirth ? `${p2(t.monthOfBirth)}.${y}` : String(y)) : ''; return [['Name' + (tr.traveler.length > 1 ? ' ' + (n + 1) : ''), [t.title, t.firstName, t.secondName, t.lastName].filter(Boolean).join(' ')], ['Geboren', dob], ['Art', PAX[t.passengerType]], ['Kundennummer', t.customerIdIA5 || t.customerIdNum], ['Status', (t.status || []).map(s => s.customerStatusDescr).filter(Boolean).join(', ')]]; }).flat();
  if (tr.groupName) who.push(['Gruppe', tr.groupName]); if (who.some(r => r[1])) S.push({ title: 'Reisende', rows: who });
  const c = d.controlDetail || {}, ids = [c.identificationByIdCard && 'Personalausweis', c.identificationByPassportId && 'Reisepass', ...(c.identificationByCardReference || []).map(r => [r.cardName || 'Karte', r.cardIdIA5 || r.cardIdNum || (r.trailingCardIdNum != null || r.trailingCardIdIA5 ? 'endet auf ' + (r.trailingCardIdIA5 || r.trailingCardIdNum) : r.leadingCardIdNum != null || r.leadingCardIdIA5 ? 'beginnt mit ' + (r.leadingCardIdIA5 || r.leadingCardIdNum) : '')].filter(Boolean).join(' '))].filter(Boolean);
  const ctl = [['Ausweis zur Fahrkarte', ids.join(', ')], ['Hinweis', c.infoText]]; if (ctl.some(r => r[1])) S.push({ title: 'Kontrolle', rows: ctl });
  S.push({ title: 'Ausstellung', rows: [['Aussteller', i.issuerName || co(i.issuerNum, i.issuerIA5) || co(i.securityProviderNum, i.securityProviderIA5)], ['Ausgestellt am', i.issuingYear ? fd(base) + (i.issuingTime != null ? ft(i.issuingTime).replace(' Uhr', ' UTC') : '') : ''], ['Auftrag', i.issuerPNR], ['Muster', i.specimen ? 'ja, kein gültiges Ticket' : '']] });
  return S;
}

/* --- klassische Blöcke --- */
const SB = { 1: 'Preismodell', 2: 'Produktklasse', 3: 'Produktklasse Hinfahrt', 4: 'Produktklasse Rückfahrt', 9: 'Personen', 12: 'Kinder', 14: 'Klasse', 15: 'Hinfahrt ab', 16: 'Hinfahrt nach', 17: 'Rückfahrt ab', 18: 'Rückfahrt nach', 19: 'Vorgangsnummer', 20: 'Vertragspartner', 21: 'Über', 23: 'Name', 26: 'Preisart', 27: 'Ausweis', 28: 'Vorname, Name', 31: 'Gültig ab', 32: 'Gültig bis', 35: 'Startbahnhof', 36: 'Zielbahnhof', 40: 'Anzahl Personen' };
const PK = { 0: 'C (Nahverkehr)', 1: 'B (IC/EC)', 2: 'A (ICE)' }, IDT = { 1: 'Kreditkarte', 4: 'BahnCard', 7: 'EC-Karte', 8: 'Bonus.card business', 9: 'Personalausweis', 10: 'Reisepass', 11: 'bahn.bonus Card' };
function bl(b, ver) {
  const s = T(b); let p = 2, n = +s.substr(p++, 1), R = []; const len = ver === '02' ? 46 : 26;
  for (let k = 0; k < n; k++, p += len) { const a = s.substr(p, len), o = ver === '02' ? 22 : 0; R.push(['Gültig ab', dmy(a.substr(o, 8))], ['Gültig bis', dmy(a.substr(o + 8, 8))], ['Seriennummer', a.slice(o + 16).trim()]); }
  let m = +s.substr(p, 2); p += 2;
  while (m-- > 0 && s[p] === 'S') { const t = +s.substr(p + 1, 3), l = +s.substr(p + 4, 4); let v = s.substr(p + 8, l).trim(); p += 8 + l; if (t === 35 || t === 36) v = (station(v) || station(8e6 + +v) || '') + ` (${v})`; if (t === 14) v = v.replace(/^S?([12])$/, '$1. Klasse'); if (t === 28 || t === 23) v = v.replace(/#/g, ' '); if (t >= 2 && t <= 4) v = PK[v] || v; if (t === 9) { const q = v.split('-'); v = `${+q[0]} Erwachsene` + (+q[1] ? `, davon ${+q[1]} mit BahnCard` : ''); } if (SB[t]) R.push([SB[t], v]); else if (t !== 41) R.push(['Feld S' + String(t).padStart(3, '0'), v]); }
  return { title: 'Fahrkarte', rows: R };
}
const KO = { 5000: 'VDV eTicket Service', 6262: 'DB Fernverkehr', 6263: 'DB Regio', 6260: 'DB Vertrieb' }, LAND = ['', 'Bundesrepublik gesamt', 'Baden-Württemberg', 'Bayern', 'Berlin', 'Brandenburg', 'Bremen', 'Hamburg', 'Hessen', 'Mecklenburg-Vorpommern', 'Niedersachsen', 'Nordrhein-Westfalen', 'Rheinland-Pfalz', 'Saarland', 'Sachsen', 'Sachsen-Anhalt', 'Schleswig-Holstein', 'Thüringen'];
const KP = { 1000: 'City-mobil Einzelfahrt', 1001: 'City-mobil Tageskarte', 1002: 'Baden-Württemberg-Ticket', 1004: 'Baden-Württemberg-Ticket Nacht', 1005: 'Bayern-Ticket', 1007: 'Bayern-Ticket Nacht', 1008: 'Brandenburg-Berlin-Ticket', 1010: 'Mecklenburg-Vorpommern-Ticket', 1011: 'Niedersachsen-Ticket', 1012: 'Rheinland-Pfalz-Ticket', 1014: 'Saarland-Ticket', 1016: 'Sachsen-Anhalt-Ticket', 1017: 'Sachsen-Ticket', 1018: 'Schleswig-Holstein-Ticket', 1019: 'Thüringen-Ticket', 1201: 'Quer-durchs-Land-Ticket', 2000: 'City-Ticket', 9999: 'Deutschlandticket' };
const kaT = b => { const v = num(b); return `${p2(v >>> 16 & 31)}.${p2(v >>> 21 & 15)}.${1990 + (v >>> 25)}, ${p2(v >>> 11 & 31)}:${p2(v >>> 5 & 63)} Uhr`; };
function vu(b) {
  const S = []; let p = 7; for (let k = 0; k < b[6] && p + 26 <= b.length; k++) {
    const l = b[p + 25], pr = num(b.subarray(p + 6, p + 8)), po = num(b.subarray(p + 8, p + 10)), R = [['Produkt', (KP[pr] || 'Nr. ' + pr) + ` (${KO[po] || 'Nr. ' + po})`], ['Gültig ab', kaT(b.subarray(p + 10, p + 14))], ['Gültig bis', kaT(b.subarray(p + 14, p + 18))], ['Preis', num(b.subarray(p + 18, p + 21)) ? (num(b.subarray(p + 18, p + 21)) / 100).toFixed(2).replace('.', ',') + ' EUR' : ''], ['Berechtigung', String(num(b.subarray(p, p + 4)))], ['Ausgegeben von', KO[num(b.subarray(p + 4, p + 6))] || 'Nr. ' + num(b.subarray(p + 4, p + 6))]];
    if (l >= 5) { const d = b.subarray(p + 26, p + 26 + l), w = d[2] === 0x10 || d[2] === 0x0F ? 2 : 3, org = num(d.subarray(3, 5)), z = []; for (let q = 5; q + w <= d.length; q += w) { const t = num(d.subarray(q, q + w)); z.push(org === 5000 ? LAND[t] || t : (org === 6262 || org === 6263) && station(t) || t); } R.splice(3, 0, ['Gebiet', z.join(', ')]); }
    S.push({ title: 'Nahverkehrsanteil (VDV)', rows: R }); p += 26 + l;
  } return S;
}
function tlay(b) {
  const lay = L1(b.subarray(0, 4)), n = +L1(b.subarray(4, 8)); let p = 8; const f = [];
  for (let k = 0; k < n && p + 13 <= b.length; k++) { const g = (a, z) => +L1(b.subarray(p + a, p + z)), len = g(9, 13); f.push({ r: g(0, 2), c: g(2, 4), t: T(b.subarray(p + 13, p + 13 + len)) }); p += 13 + len; }
  const rows = []; for (const x of f) x.t.split(/\r?\n/).forEach((t, k) => { if (!t.trim()) return; const r = rows[x.r + k] || (rows[x.r + k] = []); [...t].forEach((ch, j) => { r[x.c + j] = ch; }); });
  return { lay, text: rows.length ? Array.from(rows, r => r ? Array.from(r, c => c || ' ').join('').trimEnd() : '').join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '') : '' };
}
async function inflate(b) {
  const ds = new DecompressionStream('deflate'), w = ds.writable.getWriter(), out = []; w.write(b).catch(() => {}); w.close().catch(() => {});
  const r = ds.readable.getReader(); let n = 0; try { for (;;) { const { done, value } = await r.read(); if (done) break; out.push(value); n += value.length; if (n > 2e6) break; } } catch (e) { if (!out.length) throw new Error('Die gepackten Ticketdaten sind beschädigt.'); }
  return Core.concat(...out);
}
async function classic(b) {
  const v = +L1(b.subarray(3, 5)), rics = L1(b.subarray(5, 9)); let sig = v === 1 ? 50 : 64, S = [], raw = [], grid = '';
  if (!/^\d{4}$/.test(L1(b.subarray(14 + sig, 18 + sig)))) sig = sig === 50 ? 64 : 50;
  const n = +L1(b.subarray(14 + sig, 18 + sig)), d = await inflate(b.subarray(18 + sig, n ? 18 + sig + n : b.length)); let p = 0;
  while (p + 12 <= d.length) {
    const id = L1(d.subarray(p, p + 6)), ver = L1(d.subarray(p + 6, p + 8)), len = +L1(d.subarray(p + 8, p + 12)); if (!(len >= 12)) break; const x = d.subarray(p + 12, p + len); p += len;
    let done = true; try {
      if (id === 'U_HEAD') { const s = L1(x), t = s.substr(24, 12); S.push({ last: 1, title: 'Kopfdaten', rows: [['Aussteller', co(+s.slice(0, 4))], ['Auftrag', s.slice(4, 24).trim()], ['Ausgestellt am', /^\d{12}$/.test(t) ? `${dmy(t.slice(0, 8))}, ${t.slice(8, 10)}:${t.slice(10)} Uhr` : '']] }); }
      else if (id === 'U_TLAY') { const g = tlay(x); grid = g.text; raw.push(`U_TLAY (${g.lay})`); }
      else if (id === 'U_FLEX') { const o = root.Uic.fcb({ 13: 1 }[+ver] || +ver, x); S.unshift(...fcbView(o)); raw.push(dump(o)); }
      else if (id === '0080BL') S.unshift(bl(x, ver)); else if (id === '0080VU') S.push(...vu(x));
      else if (id === '0080ID') S.push({ title: 'Kontrolle', rows: [['Ausweis zur Fahrkarte', `${IDT[+L1(x.subarray(0, 2))] || 'Art ' + L1(x.subarray(0, 2))}, endet auf ${L1(x.subarray(2)).trim()}`]] });
      else done = false;
    } catch (e) { done = false; }
    if (!done) { const t = T(x); raw.push(`${id} ${ver}: ` + (/[\x00-\x08\x0e-\x1f\ufffd]/.test(t) ? Core.hex(x) : t.trim())); }
  }
  S.sort((a, c) => (a.last || 0) - (c.last || 0));
  return { format: `UIC 918.3, Version ${v}`, sections: S, grid, raw: raw.join('\n\n'), tech: [['Unterschrift von', co(+rics, rics)], ['Schlüsselnummer', L1(b.subarray(9, 14))]] };
}
function dyn(b) {
  const h = root.Uic.header(b), l2 = h.level2SignedData, l1 = l2.level1Data, S = [], raw = [];
  for (const e of l1.dataSequence) if (/^FCB\d/.test(e.dataFormat)) { const o = root.Uic.fcb(+e.dataFormat.slice(3), e.data); S.push(...fcbView(o)); raw.push(dump(o)); } else raw.push(e.dataFormat + ': ' + Core.hex(e.data));
  const y = l1.endOfValidityYear, live = l2.level2Data;
  if (live && live.decoded) raw.push(live.dataFormat + '\n' + dump(live.decoded));
  return { format: `UIC 918.9 (${h.format})${h.level2Signature ? ', dynamisch' : ''}`, sections: S, grid: '', raw: raw.join('\n\n'), tech: [['Unterschrift von', co(l1.securityProviderNum, l1.securityProviderIA5)], ['Schlüsselnummer', l1.keyId], ['Code gültig bis', y ? fd(doy(y, l1.endOfValidityDay || 1)) + ft(l1.endOfValidityTime).replace(' Uhr', ' UTC') : ''], ['Gültigkeitsdauer', l1.validityDuration ? l1.validityDuration + ' Sekunden' : '']] };
}
function dump(o, ind = '') {
  const v = x => x instanceof Uint8Array ? Core.hex(x, '') : x === true ? 'ja' : x === false ? 'nein' : String(x);
  return Object.entries(o).filter(([, x]) => x !== undefined && x !== null).map(([k, x]) => { const n = Array.isArray(o) ? `[${+k + 1}]` : k; if (typeof x !== 'object' || x instanceof Uint8Array) return `${ind}${n}: ${v(x)}`; if (Array.isArray(x) && x.every(q => typeof q !== 'object')) return `${ind}${n}: ${x.join(', ')}`; return `${ind}${n}\n${dump(x, ind + '  ')}`; }).join('\n');
}
function detect(b) {
  if (b.length > 80 && b[0] === 0x23 && b[1] === 0x55 && b[2] === 0x54) return 'ut';
  if (b.length > 20 && (b[0] & 0x7F) === 1 && b[1] === 0x55 && ((b[2] & 0xFE) === 0x62 || (b[2] & 0xFE) === 0x64)) return 'dyn';
  if (b.length > 130 && b[0] === 0x9E && L1(b.subarray(130)).includes('VDV')) return 'vdv';
  return null;
}
async function parse(b) {
  const k = detect(b); let r;
  if (k === 'ut') r = await classic(b); else if (k === 'dyn') r = dyn(b);
  else if (k === 'vdv') r = { format: 'VDV-Kernapplikation', sections: [], raw: '', tech: [], note: 'Das ist eine Nahverkehrs-Fahrkarte im VDV-Format. Ihr Inhalt steckt in der Unterschrift und lässt sich nur mit den Schlüsseln des VDV eTicket Service auspacken. Die liegen der App nicht bei.' };
  else return null;
  r.sections.forEach(s => { s.rows = s.rows.filter(x => x[1] !== undefined && x[1] !== null && x[1] !== '' && x[1] !== false).map(x => [x[0], String(x[1]).trim()]).filter((x, i, a) => a.findIndex(y => y[0] === x[0] && y[1] === x[1]) === i); }); r.sections = r.sections.filter(s => s.rows.length); r.tech = r.tech.filter(x => x[1]);
  if (!r.sections.length && !r.grid && !r.note) r.note = 'Das Ticketformat ist erkannt, der Inhalt lässt sich aber nicht deuten.';
  return r;
}

/* --- eTicket-Chipkarte (VDV-KA). Feldaufbau nach parse-vdv-chipcard, Christian Zietz (MIT) --- */
const TN = { 0xE0: 'Applikationsverzeichnis', 0xE1: 'Applikationsdaten', 0xE2: 'Verzeichniseintrag Applikation', 0xE3: 'Logbuch', 0xE4: 'Verzeichniseintrag Logbuch', 0xE7: 'Verzeichniseintrag Kundendaten', 0xE8: 'Berechtigung', 0xE9: 'Verzeichniseintrag Berechtigung', 0xEA: 'Separate Daten Berechtigung', 0xEC: 'Verzeichniseintrag Schlüsselregister', 0xC0: 'Zeiger', 0xC3: 'Letzte Transaktion', 0xC7: 'Infotext', 0x80: 'Applikation dynamisch', 0x81: 'Applikation statisch', 0x82: 'Logbuch statisch', 0x83: 'Berechtigung statisch', 0x84: 'Berechtigung dynamisch', 0x85: 'Produktspezifischer Teil', 0x89: 'Transaktion', 0x8A: 'Produktspezifische Transaktionsdaten', 0x8B: 'Fahrttransaktion', 0x8D: 'Statusänderung Berechtigung', 0x8E: 'Statusänderung Applikation', 0x99: 'Ausgabekennung', 0xDB: 'Fahrgast', 0xDC: 'Geltungsbereich' };
function tlv(b, deep) {
  const o = []; let p = 0;
  while (p + 2 <= b.length) {
    const t = b[p++]; if (!t) continue; let l = b[p++]; if (l > 0x80) { let c = l & 127; l = 0; while (c-- > 0) l = l * 256 + b[p++]; }
    const v = b.subarray(p, p + l); p += l; const e = { t, v };
    if (((t & 0x20) && t !== 0xED && (t >= 0xE0 || deep !== 2)) || (t === 0x85 && v.length > 2 && v[0] >> 4 === 0xD)) e.k = tlv(v, t === 0x85 ? 2 : deep); o.push(e);
  } return o;
}
const all = (n, t) => n.flatMap(e => [...(e.t === t ? [e] : []), ...(e.k ? all(e.k, t) : [])]), one = (n, t) => all(n, t)[0];
const tree = (n, i = '') => n.map(e => `${i}${Core.hex([e.t])} ${TN[e.t] || ''}`.trimEnd() + (e.k ? '\n' + tree(e.k, i + '  ') : ': ' + Core.hex(e.v, ''))).join('\n');
const org = n => KO[n] ? `${KO[n]} (${n})` : 'Nr. ' + n, at = (v, p, n) => num(v.subarray(p, p + n));
const kaMs = b => { const v = num(b); return new Date(1990 + (v >>> 25), (v >>> 21 & 15) - 1, v >>> 16 & 31, v >>> 11 & 31, v >>> 5 & 63).getTime(); };
function chipcard(o, now = Date.now()) {
  const dir = tlv(o.dir), S = [], B = o.tickets.map(x => tlv(x)), raw = ['Verzeichnis\n' + tree(dir)], tech = [];
  all(dir, 0xE9).forEach((e, i) => {
    const s = one(e.k, 0x83) || one(B[i] || [], 0x83), d = one(e.k, 0x84), n = B[i] || [], R = [];
    if (s && s.v.length >= 20) { const v = s.v, pr = at(v, 6, 2), po = at(v, 8, 2), bis = v.subarray(16, 20);
      R.push(['Produkt', po === 5000 && pr >= 9995 && pr <= 9999 ? `Deutschlandticket (${pr})` : (po >= 6260 && po <= 6263 && KP[pr]) || 'Nr. ' + pr], ['Tarif von', org(po)], ['Gültig ab', num(v.subarray(12, 16)) ? kaT(v.subarray(12, 16)) : ''], ['Gültig bis', num(bis) ? kaT(bis) + (kaMs(bis) < now ? ', abgelaufen' : '') : ''], ['Ausgegeben von', org(at(v, 4, 2))], ['Berechtigung', at(v, 0, 4)]); }
    for (const f of all(n, 0xDB)) { const v = f.v; if (v.length < 5) continue; const g = Core.hex(v.subarray(1, 5), ''); let nm = T(v.subarray(5)).replace(/\0+$/, '').trim(); const kurz = /@/.test(nm); nm = nm.replace(/[#@]/g, ' ');
      R.push(['Name', nm + (kurz ? ' (auf der Karte gekürzt)' : '')], ['Geboren', /^0+$/.test(g) ? '' : `${g.slice(6)}.${g.slice(4, 6)}.${g.slice(0, 4)}`], ['Geschlecht', { 1: 'männlich', 2: 'weiblich', 3: 'divers' }[v[0]]]); }
    for (const f of all(n, 0xDC)) { const v = f.v, po = at(v, 1, 2), w = v[0] === 0x0F || v[0] === 0x10 ? 2 : 3, z = []; for (let q = 3; q + w <= v.length; q += w) { const x = at(v, q, w); z.push(po === 5000 && LAND[x] || x); } if (z.length) R.push(['Gebiet', z.join(', ') + (po === 5000 ? '' : ` (${org(po)})`)]); }
    for (const f of all(n, 0xC7)) R.push(['Hinweis', T(f.v).replace(/\0/g, '').trim()]);
    if (d && d.v.length) R.push(['Status', d.v[0] === 7 ? '7 (wie nach der Ausgabe)' : d.v[0]]);
    S.push({ title: 'Fahrkarte' + (all(dir, 0xE9).length > 1 ? ' ' + (i + 1) : ''), rows: R }); if (n.length) raw.push(`Fahrkarte ${i + 1}\n` + tree(n));
  });
  const a = one(dir, 0x81) || one(tlv(o.app), 0x81); if (a && a.v.length >= 15) S.push({ title: 'Karte', rows: [['Kartennummer', at(a.v, 0, 4)], ['Herausgeber', org(at(a.v, 4, 2))], ['Karte gültig ab', kaT(a.v.subarray(7, 11))], ['Karte gültig bis', kaT(a.v.subarray(11, 15))]] });
  const L = tlv(o.log), seen = [], log = []; for (const e of [...L, ...B.flat()].length ? [...all(L, 0x89), ...B.flatMap(n => all(n, 0x89))] : []) { if (e.v.length < 27) continue; const h = Core.hex(e.v); if (seen.includes(h)) continue; seen.push(h); log.push({ ms: kaMs(e.v.subarray(16, 20)), row: [kaT(e.v.subarray(16, 20)), `${org(at(e.v, 9, 2))}, Gerät ${at(e.v, 12, 2)}, Ort ${at(e.v, 21, 3)}, Vorgang ${e.v[26]}`] }); }
  if (o.app.length) raw.push('Applikationsdaten\n' + tree(tlv(o.app))); if (o.log.length) raw.push('Logbuch\n' + tree(L));
  S.forEach(s => { s.rows = s.rows.filter(x => x[1] !== undefined && x[1] !== '' && x[1] !== null).map(x => [x[0], String(x[1])]); });
  return { sections: S.filter(s => s.rows.length), log: log.sort((x, y) => y.ms - x.ms).map(x => x.row), raw: raw.join('\n\n'), empty: !all(dir, 0xE9).length };
}
root.Tickets = { detect, parse, chipcard, _: { tlay, bl, vu } };
if (typeof module !== 'undefined') module.exports = root.Tickets;
})(typeof self !== 'undefined' ? self : globalThis);
