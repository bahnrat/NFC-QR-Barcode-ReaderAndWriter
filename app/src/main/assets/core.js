/* Ohne lang.js (Tests in Node) bleibt der deutsche Text stehen */
if (typeof tx === 'undefined') globalThis.tx = (s, ...v) => typeof s === 'string' ? s : s.reduce((a, x, i) => a + v[i - 1] + x);
/* NFC QR Barcode – Kernfunktionen ohne Oberfläche (läuft auch in Node zum Testen) */
(function (root) {
'use strict';
const te = new TextEncoder();
const utf8 = s => te.encode(s);
const latin1 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };
function decodeText(b) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1252').decode(b); }
}
const concat = (...a) => { const n = a.reduce((x, y) => x + y.length, 0), r = new Uint8Array(n); let p = 0; for (const x of a) { r.set(x, p); p += x.length; } return r; };
const b64enc = b => btoa(latin1(b));
const b64dec = s => { const t = atob(s), r = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) r[i] = t.charCodeAt(i); return r; };
const hex = (b, sep = ' ') => Array.from(b, x => x.toString(16).padStart(2, '0').toUpperCase()).join(sep);

/* ---------- Zint ---------- */
let Z = null;
function useZint(m) { Z = m; }
const DATA = 0, UNI = 1, GS1 = 2, ESC = 8, PAREN = 16, NOCHK = 32, XESC = 0x100;
function setStr(k, v) { const b = concat(utf8(v), [0]), p = Z._malloc(b.length); Z.HEAPU8.set(b, p); Z._zw_str(k, p); Z._free(p); }
/* o: {id, segs:[{bytes,eci}], mode, o1,o2,o3, height, hrt, out, quiet, primary, sa:{index,count,id}, aim, scale, dot, fg, bg, border, file, rot} */
function encode(o) {
  if (!Z) throw new Error(tx('Zint ist noch nicht geladen'));
  Z._zw_new(o.id);
  const I = (k, v) => { if (v !== undefined && v !== null && v !== '') Z._zw_int(k, v | 0); };
  I(1, o.o1); I(2, o.o2); I(3, o.o3); I(4, o.mode || 0); I(5, o.out); I(6, o.hrt === false ? 0 : 1);
  I(9, o.wsx); I(10, o.wsy); I(11, o.border); I(12, o.aim);
  if (o.sa) { I(7, o.sa.index); I(8, o.sa.count); if (o.sa.id !== undefined && o.sa.id !== '') setStr(2, String(o.sa.id)); }
  if (o.height) Z._zw_float(1, o.height);
  Z._zw_float(2, o.scale || 1);
  if (o.dot) Z._zw_float(3, o.dot);
  if (o.primary) setStr(1, o.primary);
  setStr(3, (o.fg || '#000000').replace('#', '')); setStr(4, (o.bg || '#ffffff').replace('#', ''));
  if (o.file) setStr(5, 'out.' + o.file);
  for (const s of o.segs) { const p = Z._malloc(s.bytes.length + 1); Z.HEAPU8.set(s.bytes, p); Z._zw_seg(p, s.bytes.length, s.eci || 0); Z._free(p); }
  const rc = Z._zw_run(o.file ? 1 : 0, o.rot || 0);
  const msg = Z.UTF8ToString(Z._zw_err());
  if (rc >= 5) { const e = new Error(deutsch(msg)); e.code = rc; throw e; }
  const r = { rc, warn: rc ? deutsch(msg) : '', hrt: Z.UTF8ToString(Z._zw_hrt()), rows: Z._zw_get(4), cols: Z._zw_get(5), o1: Z._zw_get(1), o2: Z._zw_get(2), o3: Z._zw_get(3), eci: Z._zw_get(6) };
  if (o.file) r.data = Z.HEAPU8.slice(Z._zw_mem(), Z._zw_mem() + Z._zw_memn());
  else {
    r.w = Z._zw_bw(); r.h = Z._zw_bh();
    const p = Z._zw_bmp(), n = r.w * r.h, src = Z.HEAPU8.subarray(p, p + 3 * n), d = new Uint8ClampedArray(4 * n);
    for (let i = 0, a = 0, b = 0; i < n; i++) { d[b++] = src[a++]; d[b++] = src[a++]; d[b++] = src[a++]; d[b++] = 255; }
    r.rgba = d;
  }
  return r;
}
function deutsch(m) {
  const n = (m.match(/(?:Error|Warning) (\d+)/) || [])[1];
  let t = m;
  if (/too long|exceeds|Too much|too big/i.test(m)) t = tx('Zu viel Inhalt für diesen Code oder die gewählte Größe.');
  else if (/check digit/i.test(m)) t = tx('Prüfziffer stimmt nicht.');
  else if (/\(digits only\)|numbers only|digits? only/i.test(m)) t = tx('Hier sind nur Ziffern erlaubt.');
  else if (/Invalid character/i.test(m)) t = tx('Der Inhalt hat ein Zeichen, das dieser Code nicht darstellen kann.');
  else if (/Converted to .*ECI|ECI \d+ encoding|Encoded with ECI|Encoding.*ECI/i.test(m)) t = tx('Zeichensatz-Kennung (ECI) wurde automatisch eingefügt.');
  else if (/No input data|No data/i.test(m)) t = tx('Noch kein Inhalt.');
  return t === m ? m : t + ' (Zint: ' + m.replace(/^(Error|Warning) \d+: /, '') + ')';
}

/* ---------- Aufteilen auf mehrere QR-Codes (Structured Append) ---------- */
const xor = b => b.reduce((a, x) => a ^ x, 0);
function cut(b, n) { // n Teile, nie mitten in einem UTF-8-Zeichen
  const r = []; let p = 0;
  for (let i = 0; i < n; i++) {
    let e = i === n - 1 ? b.length : Math.round(b.length * (i + 1) / n);
    while (e < b.length && e > p && (b[e] & 0xC0) === 0x80) e--;
    r.push(b.subarray(p, e)); p = e;
  }
  return r;
}
function splitQR(base, bytes, eci, count) {
  const id = xor(bytes);
  const go = n => cut(bytes, n).map((p, i) => encode(Object.assign({}, base, { segs: [{ bytes: p, eci }], sa: { index: i + 1, count: n, id } })));
  if (count) return go(count);
  let err;
  for (let n = Math.min(16, Math.max(2, Math.ceil(bytes.length / 1200))); n <= 16; n++) { try { return go(n); } catch (e) { err = e; if (e.code !== 5) throw e; } }
  throw err || Object.assign(new Error(tx('Auch 16 QR-Codes reichen für diesen Inhalt nicht.')), { code: 5 });
}
/* Farben prüfen: Leser erwarten einen dunklen Code auf hellem Grund. Gibt eine Meldung zurück oder ''. */
function colorCheck(fg, bg) {
  const L = c => { const n = parseInt(c.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255].reduce((s, v, i) => { v /= 255; return s + [.2126, .7152, .0722][i] * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); }, 0); }, f = L(fg), b = L(bg);
  if (f >= b) return tx('Der Code muss dunkler sein als der Hintergrund, sonst lesen ihn viele Apps nicht.');
  return (b + .05) / (f + .05) < 4.5 ? tx('Diese Farben sind sich zu ähnlich, der Code wäre schlecht lesbar. Bitte dunkler oder den Hintergrund heller wählen.') : '';
}
/* ---------- Animiertes GIF aus zweifarbigen Bildern (Ergebnisse von encode) ----------
   k: Vergrößerung, delay: Hundertstelsekunden je Bild; läuft endlos. Ungleich große Codes werden mittig gesetzt. */
function gif(parts, k, delay, fg, bg) {
  const rgb = (c, d) => { const n = parseInt((c || d).slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; }, F = rgb(fg, '#000000'), B = rgb(bg, '#ffffff');
  const W = Math.max(...parts.map(p => p.w)) * k, H = Math.max(...parts.map(p => p.h)) * k, w16 = n => [n & 255, n >> 8];
  const out = [new Uint8Array([...utf8('GIF89a'), ...w16(W), ...w16(H), 0x80, 0, 0, ...B, ...F, 0x21, 0xFF, 11, ...utf8('NETSCAPE2.0'), 3, 1, 0, 0, 0])];
  for (const p of parts) {
    const px = new Uint8Array(W * H), ox = Math.floor((W - p.w * k) / 2), oy = Math.floor((H - p.h * k) / 2);
    for (let y = 0; y < p.h; y++) {
      const row = (oy + y * k) * W; for (let x = 0; x < p.w; x++) if (p.rgba[4 * (y * p.w + x)] === F[0] && p.rgba[4 * (y * p.w + x) + 1] === F[1] && p.rgba[4 * (y * p.w + x) + 2] === F[2]) px.fill(1, row + ox + x * k, row + ox + (x + 1) * k);
      for (let j = 1; j < k; j++) px.copyWithin(row + j * W, row, row + W);
    }
    out.push(new Uint8Array([0x21, 0xF9, 4, 4, ...w16(delay), 0, 0, 0x2C, 0, 0, 0, 0, ...w16(W), ...w16(H), 0, 2]), lzw(px), new Uint8Array([0]));
  }
  out.push(new Uint8Array([0x3B])); return concat(...out);
}
/* GIF-LZW für zwei Farben (Codegröße 2), Ausgabe in Blöcken zu 255 Byte */
function lzw(px) {
  let buf = new Uint8Array(4096), n = 0, blk = 0, acc = 0, bits = 0; const next = new Uint16Array(8192), CLR = 4, END = 5; let size = 3, free = 6;
  const byte = b => { if (n + 2 > buf.length) { const t = new Uint8Array(buf.length * 2); t.set(buf); buf = t; } if (n === blk) n++; buf[n++] = b; if (n - blk === 256) { buf[blk] = 255; blk = n; } };
  const put = c => { acc |= c << bits; bits += size; while (bits >= 8) { byte(acc & 255); acc >>>= 8; bits -= 8; } };
  put(CLR); let cur = px[0];
  for (let i = 1; i < px.length; i++) {
    const s = cur * 2 + px[i]; if (next[s]) { cur = next[s]; continue; }
    put(cur);
    if (free === 4096) { put(CLR); next.fill(0); size = 3; free = 6; } else { if (free === 1 << size) size++; next[s] = free++; }
    cur = px[i];
  }
  put(cur); put(END); if (bits) byte(acc & 255); if (n > blk) buf[blk] = n - blk - 1;
  return buf.subarray(0, n);
}
/* Sammler für mehrteilige Codes */
class Collector {
  constructor() { this.sets = new Map(); }
  add(r) {
    if (!(r.sequenceSize > 1) || r.sequenceIndex < 0) return null;
    const k = r.format + '|' + r.sequenceId + '|' + r.sequenceSize;
    if (!this.sets.has(k)) this.sets.set(k, { size: r.sequenceSize, parts: new Map(), format: r.format, id: r.sequenceId });
    const s = this.sets.get(k), neu = !s.parts.has(r.sequenceIndex);
    s.parts.set(r.sequenceIndex, r.bytes.slice());
    const done = s.parts.size === s.size;
    const out = { size: s.size, have: s.parts.size, missing: [], neu, done, format: s.format };
    for (let i = 0; i < s.size; i++) if (!s.parts.has(i)) out.missing.push(i + 1);
    if (done) {
      out.bytes = concat(...Array.from({ length: s.size }, (_, i) => s.parts.get(i)));
      if (/^QR/.test(s.format)) out.parityOk = String(xor(out.bytes)) === String(s.id);
    }
    return out;
  }
  clear() { this.sets.clear(); }
}

/* ---------- vCard ---------- */
function unfold(t) { return t.replace(/\r\n?/g, '\n').replace(/=\n/g, m => m).replace(/\n[ \t]/g, ''); }
function qp(s, cs) { const o = []; for (let i = 0; i < s.length; i++) { if (s[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) { o.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; } else o.push(...utf8(s[i])); } try { return new TextDecoder(cs || 'utf-8').decode(new Uint8Array(o)); } catch (e) { return decodeText(new Uint8Array(o)); } }
const unesc = s => s.replace(/\\([\\;,nN:])/g, (_, c) => /n/i.test(c) ? '\n' : c);
/* Kopf einer Zeile zerlegen; Doppelpunkt und Semikolon zählen nur außerhalb von "..." und (...) */
function vHead(l) {
  const seg = []; let q = false, d = 0, from = 0;
  for (let i = 0; i < l.length; i++) {
    const c = l[i]; if (c === '"') q = !q; else if (!q && c === '(') d++; else if (!q && c === ')' && d) d--;
    if (q || d) continue;
    if (c === ';') { seg.push(l.slice(from, i)); from = i + 1; } else if (c === ':') { seg.push(l.slice(from, i)); return { seg, val: l.slice(i + 1) }; }
  }
  const p = l.indexOf(':'); return p < 0 ? null : { seg: l.slice(0, p).split(';'), val: l.slice(p + 1) }; // offenes Anführungszeichen
}
const VTYPE = { HOME: tx('privat'), WORK: tx('dienstlich'), CELL: tx('mobil'), MOBILE: tx('mobil'), FAX: tx('Fax'), HOMEFAX: tx('Fax privat'), WORKFAX: tx('Fax dienstlich'), OTHERFAX: tx('Fax'), MAIN: tx('Zentrale'), PAGER: tx('Pager'), CAR: tx('Auto'), VIDEO: tx('Video'), OTHER: tx('sonstige'), HOMEPAGE: tx('Homepage'), IPHONE: 'iPhone', TEXTPHONE: tx('Schreibtelefon') };
const VSKIP = /^(PREF|VOICE|INTERNET|TEXT|MSG|DOM|INTL|POSTAL|PARCEL|X400|BBS|MODEM|ISDN|PCS|QUOTED-PRINTABLE|BASE64|B|8BIT|7BIT|UTF-8|URI)$/i;
/* Bezeichnung eines Eintrags: eigene Label haben Vorrang vor TYPE */
function vLabel(x, own) {
  const nice = t => { t = t.trim(); const m = t.match(/^_\$!<(.*)>!\$_$/); if (m) t = m[1]; return VTYPE[t.toUpperCase()] || t.replace(/^X-/i, ''); };
  if (own) return nice(own);
  return [...new Set(x.filter(t => t && !VSKIP.test(t)).map(nice))].join(', ');
}
/* Anschrift wie auf dem Briefumschlag: Straße, PLZ Ort, Land untereinander */
const adrText = p => { const [box, ext, street, city, region, zip, land] = p.map(y => (y || '').trim()); return [box, ext, street, [zip, city].filter(Boolean).join(' '), region, land].filter(Boolean).join('\n'); };
/* Kontakt als Datenzeilen für das Kontaktformular von Android. Der VCF-Import von Android hängt die Anschrift in eine Zeile, hier bekommt er sie fertig umgebrochen.
   Nur für einzelne Kontakte mit Anschrift, deren Angaben alle übertragbar sind; sonst null, dann bleibt es beim VCF. */
function contactRows(cards) {
  if (cards.length !== 1 || cards[0].photo) return null;
  const c = cards[0], rows = [], P = 'vnd.android.cursor.item/', get = n => c.f.find(x => x.name === n), n = get('N'), org = get('ORG'), job = get('TITLE');
  const type = (r, x, map, none) => { const M = {}; for (const k in map) M[k.split(', ').map(y => tx(y)).join(', ')] = map[k]; const k = x.label ? M[x.label] : none; if (k == null) { r.data2 = '0'; r.data3 = x.label; } else r.data2 = '' + k; return r; };
  if (!c.f.some(x => x.name === 'ADR' && x.value)) return null;
  for (const x of c.f) {
    if (/^(N|FN|ORG|TITLE|REV|PRODID|UID)$/.test(x.name) || !x.value) { if (/^(N|FN|ORG|TITLE)$/.test(x.name) && c.f.filter(y => y.name === x.name).length > 1) return null; continue; }
    if (x.name === 'ADR') { const p = x.parts.map(y => y.trim()); rows.push(type({ mimetype: P + 'postal-address_v2', data1: x.fmt || x.value, data4: [p[1], p[2]].filter(Boolean).join('\n'), data5: p[0], data7: p[3], data8: p[4], data9: p[5], data10: p[6] }, x, { privat: 1, dienstlich: 2, sonstige: 3 }, 1)); }
    else if (x.name === 'TEL') rows.push(type({ mimetype: P + 'phone_v2', data1: x.value }, x, { privat: 1, mobil: 2, dienstlich: 3, 'Fax dienstlich': 4, 'dienstlich, Fax': 4, 'Fax, dienstlich': 4, 'Fax privat': 5, 'privat, Fax': 5, 'Fax, privat': 5, Pager: 6, sonstige: 7, Zentrale: 12 }, 7));
    else if (x.name === 'EMAIL') rows.push(type({ mimetype: P + 'email_v2', data1: x.value }, x, { privat: 1, dienstlich: 2, sonstige: 3, mobil: 4 }, 3));
    else if (x.name === 'URL') rows.push(type({ mimetype: P + 'website', data1: x.value }, x, { Homepage: 1, privat: 4, dienstlich: 5, sonstige: 7 }, 7));
    else if (x.name === 'NOTE') rows.push({ mimetype: P + 'note', data1: x.value });
    else if (x.name === 'BDAY' && /^\d{4}-\d\d-\d\d$/.test(x.value)) rows.push({ mimetype: P + 'contact_event', data1: x.value, data2: '3' });
    else return null;
  }
  const o = org ? org.parts.map(y => y.trim()) : []; if (org || job) rows.unshift({ mimetype: P + 'organization', data1: o[0], data5: o.slice(1).filter(Boolean).join(', '), data4: job && job.value, data2: '1' });
  if (n && n.value) { const p = n.parts; rows.unshift({ mimetype: P + 'name', data1: c.name, data2: p[1], data3: p[0], data4: p[3], data5: p[2], data6: p[4] }); }
  for (const r of rows) for (const k in r) if (!r[k]) delete r[k];
  return { name: c.name, rows };
}
function parseVcf(text) {
  const lines = unfold(text).split('\n'), cards = []; let c = null;
  for (let i = 0; i < lines.length; i++) {
    const H = vHead(lines[i]); if (!H) continue;
    const dot = H.seg[0].match(/^(.*)\.([^.]*)$/), group = dot ? dot[1].trim().toUpperCase() : '', name = (dot ? dot[2] : H.seg[0]).trim().toUpperCase(), types = []; let v = H.val, fmt = '', own = '', enc = '', cs = '';
    for (const p of H.seg.slice(1)) {
      const cu = p.match(/^X-CUSTOM\((.*)\)$/i); // Samsung und andere Android-Kontakte
      if (cu) { const k = cu[1].split(','), t = k.filter(y => !/^(CHARSET|ENCODING)=/i.test(y)).join(','); own = /QUOTED-PRINTABLE/i.test(cu[1]) ? qp(t, (cu[1].match(/CHARSET=([\w-]+)/i) || [])[1]) : t; continue; }
      const e = p.indexOf('='), key = e < 0 ? 'TYPE' : p.slice(0, e).trim().toUpperCase(), val = (e < 0 ? p : p.slice(e + 1)).trim().replace(/^"(.*)"$/, '$1');
      if (e < 0 && /^(QUOTED-PRINTABLE|BASE64)$/i.test(val)) enc = val.toUpperCase();
      else if (key === 'TYPE') types.push(...val.split(',').map(y => y.trim().replace(/^"|"$/g, '')));
      else if (key === 'ENCODING') enc = val.toUpperCase(); else if (key === 'CHARSET') cs = val;
      else if (/^X-(AB)?LABEL$/.test(key)) own = unesc(val);
      else if (key === 'LABEL' && (name !== 'ADR' || !/\d|\\n|\^n|,|\n/.test(val))) own = unesc(val); else if (key === 'LABEL') fmt = unesc(val).replace(/\^n/g, '\n'); // bei ADR meist die ausgeschriebene Anschrift, dann kein Name
    }
    if (enc === 'QUOTED-PRINTABLE') { while (/=$/.test(v) && i + 1 < lines.length) v = v.slice(0, -1) + lines[++i]; v = qp(v, cs); }
    if (name === 'BEGIN') { if (/VCARD/i.test(v)) c = { f: [], photo: 0, lab: {}, raw: [] }; continue; }
    if (!c) continue;
    if (name === 'END') { cards.push(c); c = null; continue; }
    c.raw.push({ name, group, line: lines[i], head: H.seg, val: H.val });
    if (name === 'PHOTO' || name === 'LOGO') { c.photo += v.length; if (name === 'PHOTO') c.photoData = v; c.photoPar = H.seg.slice(1).join(';').toUpperCase(); continue; }
    if (name === 'VERSION') { c.version = v; continue; }
    if (/^X-(AB)?LABEL$/.test(name) && group) { c.lab[group] = unesc(v); continue; }
    if (name === 'X-ABADR') continue;
    const multi = /^(N|ADR|ORG)$/.test(name), parts = multi ? v.split(/(?<!\\);/).map(unesc) : [unesc(v)];
    c.f.push({ name, group, types, own, ri: c.raw.length - 1, ...(multi ? { parts } : {}), ...(fmt ? { fmt } : {}), value: name === 'ADR' ? adrText(parts) || fmt : name === 'N' ? [parts[3], parts[1], parts[2], parts[0], parts[4]].filter(Boolean).join(' ') : name === 'TEL' ? parts[0].replace(/^tel:/i, '') : parts.map(y => y.trim()).filter(Boolean).join(', ') });
  }
  for (const k of cards) {
    for (const x of k.f) { x.ownName = x.own || (x.group && k.lab[x.group]) || ''; x.label = vLabel(x.types, x.ownName); x.ty = x.types; delete x.types; delete x.own; }
    const g = n => (k.f.find(x => x.name === n) || {}).value; k.name = g('FN') || g('N') || g('ORG') || tx('(ohne Namen)'); delete k.lab;
  }
  return cards;
}
/* Foto, Logo, Ton entfernen, damit es auf Chip oder Code passt */
function slimVcf(text) {
  const src = text.replace(/\r\n?/g, '\n').split('\n'), out = []; let skip = false;
  for (const l of src) {
    if (/^[ \t]/.test(l)) { if (!skip) out.push(l); continue; }
    if (skip && !/^[\w.-]+[;:]/.test(l)) continue; // vCard 2.1: Base64 ohne Einrückung
    skip = /^(?:[\w-]+\.)?(PHOTO|LOGO|SOUND|KEY)[;:]/i.test(l);
    if (!skip) out.push(l);
  }
  return out.join('\r\n').replace(/(\r\n){2,}/g, '\r\n');
}
/* Kontakt zum Bearbeiten zerlegen. Was die Maske nicht kennt, bleibt als Rohzeile in extra erhalten; was sich nicht übertragen lässt, steht in lost. */
function editCard(text) {
  const cards = parseVcf(text); if (cards.length !== 1) return null;
  const c = cards[0], ver = (c.version || '3.0').trim(), v3 = /^[34]\.0$/.test(ver), st = { ver: ver === '4.0' ? ver : '3.0', top: {}, tels: [], mails: [], adrs: [], urls: [], extra: [], lost: [] }, T = st.top, done = new Set(), used = new Set();
  const kind = x => {
    const up = x.ty.map(t => t.toUpperCase()), pref = up.includes('PREF');
    if (x.ownName && !/^_\$!</.test(x.ownName)) return { t: 'own', own: x.ownName };
    let k = x.ownName ? [x.ownName.replace(/^_\$!<|>!\$_$/g, '').toUpperCase()] : x.ty.filter(t => t && !VSKIP.test(t)); k = k.map(t => t.toUpperCase() === 'MOBILE' ? 'CELL' : VTYPE[t.toUpperCase()] ? t.toUpperCase() : t);
    if (k.includes('FAX')) k = [...k.filter(t => t !== 'FAX'), 'FAX'];
    return { t: k.map(t => /^[\w-]+$/.test(t) ? t : `"${t.replace(/"/g, '')}"`).join(','), pref };
  };
  /* Originalzeilen zum Eintrag: Bleibt er unverändert, werden sie genau so zurückgeschrieben */
  const put = (list, x, o) => { const r = c.raw[x.ri], head = r.line.slice(0, r.line.length - r.val.length);
    if (v3) o.src = { sig: vSig(o), kind: vKind(o), at: c.raw.filter((q, i) => i < x.ri && x.group && q.group === x.group && /^X-(AB)?LABEL$|^X-ABADR$/.test(q.name)).length, head: !r.line.endsWith(r.val) || /ENCODING/i.test(head) ? '' : x.name === 'TEL' && /^tel:/i.test(r.val) ? head + r.val.slice(0, 4) : head, parts: x.parts ? x.parts.length : 0, lines: c.raw.filter((r, i) => i === x.ri || (x.group && r.group === x.group && /^X-(AB)?LABEL$|^X-ABADR$/.test(r.name))).map(r => r.line) }; list.push(o); };
  for (const x of c.f) {
    const p = x.parts, once = !used.has(x.name); let ok = true;
    if (x.name === 'N' && once) Object.assign(T, { last: p[0], first: p[1], mid: p[2], title: p[3], suf: p[4] });
    else if (x.name === 'FN' && once) T.fn = x.value;
    else if (x.name === 'ORG' && once) { T.org = (p[0] || '').trim(); T.orgMore = p.slice(1).filter(Boolean); }
    else if (x.name === 'TITLE' && once) T.role = x.value;
    else if (x.name === 'NOTE' && once) T.note = x.value;
    else if (x.name === 'BDAY' && once && /^\d{4}-?\d\d-?\d\d$/.test(x.value)) T.bday = x.value.replace(/^(\d{4})-?(\d\d)-?(\d\d)$/, '$1-$2-$3');
    else if (x.name === 'TEL') put(st.tels, x, { ...kind(x), v: x.value });
    else if (x.name === 'EMAIL') put(st.mails, x, { ...kind(x), v: x.value });
    else if (x.name === 'URL') put(st.urls, x, { ...kind(x), v: x.value });
    else if (x.name === 'ADR') { const q = p.map(y => y.trim()), o = { ...kind(x) }; ADRK.forEach((k, i) => { o[k] = q[i] || ''; }); if (x.fmt) o.fmt = x.fmt; const full = ADRK.filter(k => o[k]); o.one = full.find(k => o[k].includes('\n')) || (full.length === 1 && /^(box|ext)$/.test(full[0]) ? full[0] : !full.length && o.fmt ? 'fmt' : ''); put(st.adrs, x, o); }
    else if (x.name === 'LABEL') put(st.adrs, x, { ...kind(x), prop: 'LABEL', one: 'fmt', fmt: x.value });
    else ok = false;
    if (ok) { used.add(x.name); done.add(x.ri); if (x.group) done.add('g' + x.group); }
  }
  if (!T.first && !T.last && T.fn && T.fn !== T.org) { const w = T.fn.trim().split(/\s+/); T.last = w.pop(); T.first = w.join(' '); }
  T.fnFor = fullName(T); T.eol = /\r\n/.test(text) || !/\n/.test(text) ? '\r\n' : '\n'; T.noEnd = !/[\r\n]\s*$/.test(text); // selbst vergebener Anzeigename bleibt, solange der Name nicht geändert wird
  c.raw.forEach((r, i) => {
    if (done.has(i) || /^(VERSION|REV|PRODID)$/.test(r.name) || (r.group && done.has('g' + r.group) && /^X-(AB)?LABEL$|^X-ABADR$/.test(r.name))) return;
    if (r.name === 'PHOTO' && !v3) { const d = r.val.match(/^data:image\/([\w.+-]+);base64,(.*)$/i), t = d ? d[1] : (r.head.slice(1).join(';').match(/JPE?G|PNG|GIF|WEBP/i) || ['JPEG'])[0], b = (d ? d[2] : r.val).replace(/\s/g, '');
      if (d || /BASE64|ENCODING=B/i.test(r.head.join(';'))) st.extra.push({ name: 'PHOTO', line: `PHOTO;ENCODING=b;TYPE=${t.toUpperCase()}:${b}` }); else st.lost.push(r.name); return; }
    if (v3) st.extra.push({ name: r.name, line: r.line });
    else { const x = c.f.find(y => y.ri === i); if (x && /^(NICKNAME|ROLE)$/.test(x.name)) st.extra.push({ name: x.name, line: `${x.name}:${ve(x.value)}` }); else if (!x || x.value) st.lost.push(r.name); }
  });
  /* Name, Firma und so weiter: Originalzeile behalten, solange sich nichts daran ändert */
  if (v3) { T.src = {}; for (const [n, l] of topLines({ ...T, org: T.org || '' })) { const x = c.f.find(y => y.name === n), r = x && c.raw[x.ri]; if (!r || !r.group) T.src[n] = { gen: l, raw: r ? r.line : null }; } }
  return st;
}
const vKind = x => JSON.stringify([x.t === 'own' ? '' : x.t || '', x.t === 'own' || !x.t ? x.own || '' : '', x.fmt || '']);
function topLines(o) {
  const L = [['N', `N:${ve(o.last)};${ve(o.first)};${ve(o.mid)};${ve(o.title)};${ve(o.suf)}`], ['FN', `FN:${ve(o.fn && o.fnFor === fullName(o) ? o.fn : fullName(o))}`]];
  if (o.org) L.push(['ORG', 'ORG:' + [o.org, ...(o.orgMore || [])].map(ve).join(';')]); if (o.role) L.push(['TITLE', 'TITLE:' + ve(o.role)]);
  if (/^\d{4}-\d\d-\d\d$/.test(o.bday || '')) L.push(['BDAY', 'BDAY:' + o.bday]); if (o.note) L.push(['NOTE', 'NOTE:' + ve(o.note)]);
  return L;
}
const ADRK = ['box', 'ext', 'street', 'city', 'region', 'zip', 'country'];
const vSig = x => JSON.stringify([x.t === 'own' ? '' : x.t || '', x.t === 'own' || !x.t ? x.own || '' : '', x.v || '', x.fmt || '', ...ADRK.map(k => x[k] || '')]);
const fullName = o => [o.title, o.first, o.mid, o.last, o.suf].filter(Boolean).join(' ') || o.org || '';
const ve = s => (s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([;,])/g, '\\$1');
function makeVcard(o) {
  const L = ['BEGIN:VCARD', 'VERSION:' + (o.ver || '3.0')], top = topLines(o).map(([n, l]) => { const s = o.src && o.src[n]; return [n, s && s.gen === l ? s.raw : l]; }).filter(x => x[1]), T = re => L.push(...top.filter(x => re.test(x[0])).map(x => x[1]));
  T(/^(N|FN|ORG|TITLE)$/);
  if (o.cell) L.push('TEL;TYPE=CELL:' + o.cell); if (o.work) L.push('TEL;TYPE=WORK,VOICE:' + o.work);
  if (o.mail) L.push('EMAIL:' + o.mail); if (o.url) L.push('URL:' + o.url);
  if (o.street || o.zip || o.city || o.country) L.push(`ADR;TYPE=WORK:;;${ve(o.street)};${ve(o.city)};;${ve(o.zip)};${ve(o.country)}`);
  /* Mehrere Einträge mit Art oder eigenem Namen. Eigene Namen stehen doppelt drin: als TYPE für Android, als X-ABLabel für Apple und Google. */
  const taken = [...['tels', 'mails', 'adrs', 'urls'].flatMap(k => (o[k] || []).flatMap(x => x.src ? x.src.lines : [])), ...(o.extra || []).map(x => x.line)].map(l => (l.match(/^([\w-]+)\./) || [])[1]).filter(Boolean).map(g => g.toLowerCase());
  let n = 0; const add = (name, x, val) => {
    if (x.src && x.src.sig === vSig(x)) { L.push(...x.src.lines); return; }
    if (x.src && x.src.head && x.src.kind === vKind(x)) { // nur der Wert ist neu: Kopf und Bezeichnung bleiben
      let v = val; if (name === 'ADR' || /^ADR;/.test(name)) while (v.split(/(?<!\\);/).length > Math.max(1, x.src.parts) && /(^|[^\\]);$/.test(v)) v = v.slice(0, -1);
      L.push(...x.src.lines.map((l, i) => i === x.src.at ? x.src.head + v : l)); return; }
    if (!x.own) { L.push(name + (x.t || x.pref ? ';TYPE=' + [x.t, x.pref && 'PREF'].filter(Boolean).join(',') : '') + ':' + val); return; }
    const own = x.own.replace(/["\r\n]/g, '').trim(), g = (() => { do n++; while (taken.includes('item' + n)); return 'item' + n; })(); L.push(`${g}.${name};TYPE=${/^[\w-]+$/.test(own) ? own : `"${own}"`}:${val}`, `${g}.X-ABLabel:${ve(own)}`);
  };
  for (const x of o.tels || []) if (x.v) add('TEL', x, x.v.trim());
  for (const x of o.mails || []) if (x.v) add('EMAIL', x, x.v.trim());
  for (const x of o.adrs || []) if (x.prop) { if (x.fmt) add(x.prop, x, ve(x.fmt)); } else if (x.fmt || ADRK.some(k => x[k])) add(x.fmt ? `ADR;LABEL="${x.fmt.replace(/"/g, "'").replace(/\n/g, '\\n')}"` : 'ADR', x, `${ve(x.box)};${ve(x.ext)};${ve(x.street)};${ve(x.city)};${ve(x.region)};${ve(x.zip)};${ve(x.country)}`);
  for (const x of o.urls || []) if (x.v) add('URL', x, x.v.trim());
  T(/^(BDAY|NOTE)$/); for (const x of o.extra || []) L.push(x.line); L.push('END:VCARD');
  const nl = o.eol || '\r\n'; return L.join(nl) + (o.noEnd ? '' : nl);
}

/* ---------- Inhalte deuten ---------- */
function classify(t) {
  const s = t.trim(), f = (p, k) => { const m = s.match(new RegExp('(?:^' + p + '|;)' + k + ':((?:\\\\.|[^;\\\\])*)', 'i')); return m ? m[1].replace(/\\(.)/g, '$1') : ''; };
  if (/^BEGIN:VCARD/i.test(s)) return { kind: 'vcard', label: tx('Kontakt (vCard)'), cards: parseVcf(s) };
  if (/^BEGIN:(VCALENDAR|VEVENT)/i.test(s)) return { kind: 'ics', label: tx('Kalendertermin') };
  if (/^WIFI:/i.test(s)) return { kind: 'wifi', label: tx('WLAN-Zugang'), ssid: f('WIFI:', 'S'), pass: f('WIFI:', 'P'), sec: f('WIFI:', 'T') || tx('offen') };
  if (/^otpauth(-migration)?:/i.test(s)) return { kind: 'otp', label: tx('Einmalkennwort (TOTP/HOTP), geheim halten') };
  if (/^BCD\r?\n00[12]\r?\n/.test(s)) { const l = s.split(/\r?\n/); return { kind: 'giro', label: tx('SEPA-Überweisung (GiroCode)'), rows: [[tx('Empfänger'), l[5]], ['IBAN', l[6]], [tx('Betrag'), l[7]], [tx('Zweck'), l[10] || l[9]]] }; }
  if (/^-----BEGIN PGP MESSAGE-----/.test(s)) return { kind: 'pgp', label: tx('Verschlüsselte Nachricht') };
  if (/^https?:\/\/\S+$/i.test(s)) return { kind: 'url', label: tx('Internetadresse') };
  if (/^(mailto:|MATMSG:)/i.test(s)) return { kind: 'uri', label: tx('E-Mail') };
  if (/^tel:/i.test(s)) return { kind: 'uri', label: tx('Telefonnummer') };
  if (/^(sms|smsto):/i.test(s)) return { kind: 'uri', label: tx('SMS') };
  if (/^geo:/i.test(s)) return { kind: 'uri', label: tx('Standort') };
  return { kind: 'text', label: tx('Text') };
}

/* ---------- NDEF ---------- */
const PFX = ['', 'http://www.', 'https://www.', 'http://', 'https://', 'tel:', 'mailto:', 'ftp://anonymous:anonymous@', 'ftp://ftp.', 'ftps://', 'sftp://', 'smb://', 'nfs://', 'ftp://', 'dav://', 'news:', 'telnet://', 'imap:', 'rtsp://', 'urn:', 'pop:', 'sip:', 'sips:', 'tftp:', 'btspp://', 'btl2cap://', 'btgoep://', 'tcpobex://', 'irdaobex://', 'file://', 'urn:epc:id:', 'urn:epc:tag:', 'urn:epc:pat:', 'urn:epc:raw:', 'urn:epc:', 'urn:nfc:'];
const rec = {
  uri(u) { let c = 0; for (let i = 1; i < PFX.length; i++) if (u.startsWith(PFX[i]) && PFX[i].length > PFX[c].length) c = i; return { tnf: 1, type: utf8('U'), payload: concat([c], utf8(u.slice(PFX[c].length))) }; },
  text(t, lang = 'de') { const l = utf8(lang); return { tnf: 1, type: utf8('T'), payload: concat([l.length], l, utf8(t)) }; },
  mime(m, b) { return { tnf: 2, type: utf8(m), payload: b }; },
  ext(m, b) { return { tnf: 4, type: utf8(m), payload: b }; },
  app(p) { return { tnf: 4, type: utf8('android.com:pkg'), payload: utf8(p) }; },
  wifi(ssid, pass, auth) {
    const t = (id, v) => concat([id >> 8, id & 255, v.length >> 8, v.length & 255], v);
    const A = { open: [0, 1, 0, 1], wpa2: [0, 0x20, 0, 8], mixed: [0, 0x22, 0, 0xC] }[auth || 'wpa2'];
    const cred = concat(t(0x1026, [1]), t(0x1045, utf8(ssid)), t(0x1003, A.slice(0, 2)), t(0x100F, A.slice(2)), t(0x1027, utf8(pass || '')), t(0x1020, [255, 255, 255, 255, 255, 255]));
    return { tnf: 2, type: utf8('application/vnd.wfa.wsc'), payload: t(0x100E, cred) };
  }
};
function buildNdef(rs) {
  if (!rs.length) return new Uint8Array([0xD0, 0, 0]);
  return concat(...rs.map((r, i) => {
    const id = r.id || new Uint8Array(0), n = r.payload.length, sr = n < 256;
    const h = (i === 0 ? 0x80 : 0) | (i === rs.length - 1 ? 0x40 : 0) | (sr ? 0x10 : 0) | (id.length ? 8 : 0) | r.tnf;
    return concat([h, r.type.length], sr ? [n] : [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255], id.length ? [id.length] : [], r.type, id, r.payload);
  }));
}
function parseNdef(b) {
  const out = []; let p = 0, chunk = null;
  while (p < b.length) {
    const h = b[p++], tnf = h & 7, tl = b[p++]; let n;
    if (h & 0x10) n = b[p++]; else { n = ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0; p += 4; }
    const il = h & 8 ? b[p++] : 0;
    if (!(p + tl + il + n <= b.length)) throw new Error(tx`NDEF-Datensatz unvollständig (${n} Byte angekündigt, ${Math.max(0, b.length - p - tl - il)} vorhanden)`);
    const type = b.slice(p, p += tl), id = b.slice(p, p += il), payload = b.slice(p, p += n);
    if (chunk) { chunk.parts.push(payload); if (!(h & 0x20)) { out.push({ tnf: chunk.tnf, type: chunk.type, id: chunk.id, payload: concat(...chunk.parts) }); chunk = null; } }
    else if (h & 0x20) chunk = { tnf, type, id, parts: [payload] };
    else out.push({ tnf, type, id, payload });
    if (h & 0x40 && !chunk) break;
  }
  if (chunk) throw new Error(tx('NDEF-Datensatz unvollständig (Teilstück fehlt)'));
  return out;
}
function describe(r) {
  const t = latin1(r.type), size = r.payload.length;
  if (r.tnf === 0) return { title: tx('Leerer Datensatz'), size };
  if (r.tnf === 1 && t === 'U') return { title: tx('Adresse (URI)'), text: (PFX[r.payload[0]] || '') + decodeText(r.payload.subarray(1)), size, mime: 'text/plain' };
  if (r.tnf === 1 && t === 'T') { const s = r.payload[0], l = s & 63, raw = r.payload.subarray(1 + l); let txt; if (s & 128) { const be = !(raw[0] === 0xFF && raw[1] === 0xFE); txt = new TextDecoder(be ? 'utf-16be' : 'utf-16le').decode(raw); } else txt = decodeText(raw); return { title: tx('Text (') + latin1(r.payload.subarray(1, 1 + l)) + ')', text: txt, size, mime: 'text/plain' }; }
  if (r.tnf === 1 && t === 'Sp') { try { const k = parseNdef(r.payload).map(describe); return { title: tx('Smart Poster'), text: k.filter(x => x.text).map(x => x.text).join('\n'), size, mime: 'text/plain' }; } catch (e) { /* roh zeigen */ } }
  if (r.tnf === 2) {
    if (/vcard/i.test(t)) return { title: tx('Kontakt (vCard)'), text: decodeText(r.payload), size, mime: 'text/x-vcard', ext: 'vcf' };
    if (/wfa\.wsc/.test(t)) { const w = wsc(r.payload); return { title: tx('WLAN-Zugang'), text: `WIFI:S:${w.ssid};T:${w.pass ? 'WPA' : 'nopass'};P:${w.pass};;`, size, mime: 'text/plain' }; }
    if (t === 'application/pgp-encrypted') return { title: tx('Verschlüsselte Nachricht'), pgp: true, size, mime: t, ext: 'pgp' };
    if (/^text\/|json|xml|calendar/i.test(t)) return { title: t, text: decodeText(r.payload), size, mime: t, ext: /calendar/.test(t) ? 'ics' : 'txt' };
    return { title: t, hex: true, size, mime: t, ext: (t.match(/^image\/(\w+)/) || [])[1] || 'bin' };
  }
  if (r.tnf === 3) return { title: tx('Absolute Adresse'), text: t, size };
  if (r.tnf === 4) return t === 'android.com:pkg' ? { title: tx('Android-App öffnen'), text: latin1(r.payload), size } : { title: tx('Eigener Typ ') + t, hex: true, size, mime: 'application/octet-stream', ext: 'bin' };
  return { title: tx('Datensatz Typ ') + (t || r.tnf), hex: true, size, mime: 'application/octet-stream', ext: 'bin' };
}
function wsc(b) { const o = { ssid: '', pass: '' }; (function w(b) { for (let p = 0; p + 4 <= b.length;) { const id = b[p] << 8 | b[p + 1], n = b[p + 2] << 8 | b[p + 3], v = b.subarray(p + 4, p + 4 + n); if (id === 0x100E) w(v); if (id === 0x1045) o.ssid = decodeText(v); if (id === 0x1027) o.pass = decodeText(v); p += 4 + n; } })(b); return o; }

root.Core = { utf8, latin1, decodeText, concat, b64enc, b64dec, hex, useZint, encode, splitQR, gif, colorCheck, Collector, parseVcf, contactRows, editCard, adrText, slimVcf, makeVcard, classify, rec, buildNdef, parseNdef, describe, xor, cutParts: cut, M: { DATA, UNI, GS1, ESC, PAREN, NOCHK, XESC }, cap: id => Z._zw_cap(id), zver: () => Z._zw_ver() };
if (typeof module !== 'undefined') module.exports = root.Core;
})(typeof self !== 'undefined' ? self : globalThis);
