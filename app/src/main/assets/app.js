'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const h = (t, a = {}, ...k) => { const e = document.createElement(t); for (const n in a) { if (n.startsWith('on')) e.addEventListener(n.slice(2), a[n]); else if (n === 'class') e.className = a[n]; else if (a[n] === true) e.setAttribute(n, ''); else if (a[n] !== false && a[n] != null) e.setAttribute(n, a[n]); } e.append(...k.flat().filter(x => x != null && x !== false)); return e; };
Lang.page(document.body);
const N = window.Native || null, U = Core.utf8, kb = n => n < 1024 ? n + tx(' Byte') : (n / 1024).toLocaleString(Lang.loc, { maximumFractionDigits: 1 }) + ' KB';
let tt; const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 2400); };
window.onToast = o => toast(Lang.msg(o.text));
const copy = (t, secret) => { if (N) N.copy(t, !!secret); else navigator.clipboard && navigator.clipboard.writeText(t); toast(tx('Kopiert')); };
/* Liest die Zwischenablage nur auf Knopfdruck. Eine Adresse wird ersetzt, Text an der Schreibmarke eingefügt */
async function paste(i, all) {
  let t = ''; try { t = N ? N.paste() : await navigator.clipboard.readText(); } catch (e) { /* nicht erlaubt */ } if (all) t = (t || '').trim(); if (!t) return toast(tx('In der Zwischenablage ist kein Text'));
  if (all) i.value = t; else i.setRangeText(t, i.selectionStart, i.selectionEnd, 'end'); i.dispatchEvent(new Event('input', { bubbles: true }));
}
const save = (n, m, b) => N ? N.save(n, m, Core.b64enc(b)) : dl(n, m, b);
const share = (n, m, b, view) => { if (!N) return dl(n, m, b); if (!N.share(n, m, Core.b64enc(b), !!view)) toast(tx('Keine passende App gefunden')); };
const dl = (n, m, b) => h('a', { href: URL.createObjectURL(new Blob([b], { type: m })), download: n }).click();
const dlg = $('#dlg'); const closeDlg = () => dlg.open && dlg.close();
const ask = (...k) => { dlg.replaceChildren(...k.filter(x => x != null && x !== false)); dlg.showModal(); };
const pickFile = acc => new Promise(ok => { const i = h('input', { type: 'file', accept: acc, hidden: true }); i.onchange = async () => { const f = i.files[0]; i.remove(); ok(f ? { name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) } : null); }; document.body.append(i); i.click(); });

/* Knopf sinkt sofort beim Berühren ein und bleibt kurz unten, sonst ist ein schneller Tipp nicht zu sehen. Die Funktion wartet darauf nicht. */
{ let b = null, t0 = 0; const up = now => { const e = b; b = null; if (e) setTimeout(() => e.classList.remove('down'), now ? 0 : Math.max(0, 180 - (Date.now() - t0))); };
  document.addEventListener('pointerdown', e => { up(true); const x = e.target.closest && e.target.closest('button'); if (x && !x.disabled) { b = x; t0 = Date.now(); x.classList.add('down'); } }, true);
  document.addEventListener('pointerup', () => up(), true); document.addEventListener('pointercancel', () => up(true), true); }
/* ================= Navigation ================= */
let page = 'home';
function go(p) {
  if (p === 'home') drawMem(); if (p === 'box') { page = p; Box.enter(); } if (p !== 'nfc') disarm();
  page = p; $$('.page').forEach(e => e.hidden = e.id !== 'p-' + p); $$('nav button').forEach(b => { const on = b.dataset.p === (p === 'box' ? 'nfc' : p); b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
  $('main').scrollTop = 0; stopPlay();
  if (p === 'scan') { if (!shown) startCam(); } else stopCam();
  if (p === 'nfc') nfcMode(nmode); else if (N) N.nfc(p === 'make' ? 'idle' : 'read', ''); // auch auf anderen Seiten anlassen, sonst übernimmt Android die Karte
}
$$('nav button').forEach(b => b.onclick = () => go(b.dataset.p));
$$('.tiles button').forEach(b => b.onclick = () => { const g = b.dataset.go; if (g === 'read' || g === 'write') { nmode = g; nerr = ''; go('nfc'); } else go(g); });
window.onBack = () => { if (dlg.open) { closeDlg(); return true; } if (Box.back()) return true; if (page !== 'home') { go('home'); return true; } return false; };
document.addEventListener('visibilitychange', () => { if (document.hidden) stopCam(); else if (page === 'scan' && !shown) startCam(); });
window.onNativeResume = () => { if (page === 'nfc') nfcStatus(); };

/* ================= Scannen ================= */
const video = $('#video'), scv = document.createElement('canvas'), sctx = scv.getContext('2d', { willReadFrequently: true });
const coll = new Core.Collector(); let stream = null, scanning = false, shown = false, last1d = '', camBusy = false, tick = 0;
const LINEAR = /^(Codabar|Code|PZN|ITF|DataBar|EAN|ISBN|UPC|Telepen)/;
const FORMATS = ['Codabar', 'Code39', 'Code39Ext', 'Code32', 'PZN', 'Code93', 'Code128', 'ITF', 'ITF14', 'DataBar', 'DataBarLtd', 'DataBarExp', 'DataBarExpStk', 'EANUPC', 'TelepenAlpha', 'PDF417', 'CompactPDF417', 'MicroPDF417', 'Aztec', 'QRCode', 'MicroQRCode', 'RMQRCode', 'DataMatrix', 'MaxiCode'];
const readImg = (id, o = {}) => ZXingWASM.readBarcodes(id, { formats: FORMATS, textMode: 'Plain', eanAddOnSymbol: 'Read', maxNumberOfSymbols: 16, ...o });
function camMsg(...k) { $('#cammsg').replaceChildren(...k); }
async function startCam() {
  if (stream || camBusy) return; camBusy = true; camMsg(tx('Kamera startet …'));
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (page !== 'scan' || document.hidden) { camBusy = false; stopCam(); return; }
    video.srcObject = stream; await video.play(); camMsg();
    const t = stream.getVideoTracks()[0], c = t.getCapabilities ? t.getCapabilities() : {};
    if (c.focusMode && c.focusMode.includes('continuous')) t.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    $('#b-torch').hidden = !c.torch; $('#b-torch').dataset.on = '';
    $('#zoomw').hidden = !(c.zoom && c.zoom.max > c.zoom.min); if (c.zoom) { const z = $('#zoom'); z.min = Math.max(1, c.zoom.min); z.max = Math.min(8, c.zoom.max); z.step = .1; z.value = 1; z.oninput = () => t.applyConstraints({ advanced: [{ zoom: +z.value }] }).catch(() => {}); }
    scanning = true; loop();
  } catch (e) {
    stream = null;
    camMsg(h('div', {}, /NotAllowed|Permission/.test(e.name) ? tx('Kein Zugriff auf die Kamera.') : tx('Die Kamera ist nicht verfügbar.')), h('button', { onclick: () => startCam() }, tx('Noch einmal versuchen')), N && h('button', { onclick: () => N.appSettings() }, tx('Berechtigung ändern')));
  }
  camBusy = false;
}
function stopCam() { scanning = false; if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; } }
$('#b-torch').onclick = e => { const on = !e.target.dataset.on; stream && stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }).then(() => { e.target.dataset.on = on ? '1' : ''; }).catch(() => toast(tx('Licht nicht verfügbar'))); };
async function loop() {
  while (scanning) {
    if (video.videoWidth && zxReady) {
      const W = video.videoWidth, H = video.videoHeight, full = tick++ % 3 === 2, s = full ? 1 : .72; // abwechselnd Ausschnitt in voller Schärfe und ganzes Bild
      const q = Math.min(W, H), w = full ? W : Math.round(q * s), hh = full ? H : Math.round(q * s), k = Math.min(1, 1100 / Math.max(w, hh));
      scv.width = Math.round(w * k); scv.height = Math.round(hh * k);
      sctx.drawImage(video, (W - w) / 2, (H - hh) / 2, w, hh, 0, 0, scv.width, scv.height);
      let r = []; try { r = await readImg(sctx.getImageData(0, 0, scv.width, scv.height)); } catch (e) { console.error(e); }
      if (scanning && r.length) handle(r, true);
    }
    await new Promise(r => setTimeout(r, 40));
  }
}
function handle(rs, live) {
  const out = [];
  for (const r of rs) {
    const c = coll.add(r);
    if (c) {
      if (c.neu && N && live) N.buzz();
      if (c.done) { r.merged = c; r.bytes = c.bytes; r.text = Core.decodeText(c.bytes); out.push(r); }
      else { showParts(c); }
    } else out.push(r);
  }
  if (live && out.length && out.every(r => LINEAR.test(r.format))) { const k = out.map(r => r.format + r.text).join('|'); if (k !== last1d) { last1d = k; return; } } // Strichcodes: zwei gleiche Lesungen
  if (!out.length) return; last1d = '';
  if (N) N.buzz(); shown = true; stopCam(); $('#cam').hidden = true; $('#parts').hidden = true; coll.clear();
  $('#scanres').replaceChildren(...out.map(resultCard)); $('#b-scan').hidden = false; $('main').scrollTop = 0;
}
function showParts(c) {
  const p = $('#parts'); p.hidden = false;
  p.replaceChildren(h('strong', {}, tx`Mehrteiliger Code: ${c.have} von ${c.size} gelesen`), h('div', { class: 'dots' }, Array.from({ length: c.size }, (_, i) => h('i', { class: c.missing.includes(i + 1) ? '' : 'on' }))), h('div', { class: 'meta' }, tx('Es fehlt noch Teil ') + c.missing.join(', ')));
}
$('#b-scan').onclick = () => { shown = false; coll.clear(); $('#scanres').replaceChildren(); $('#cam').hidden = false; $('#parts').hidden = true; $('#b-scan').hidden = true; startCam(); };
$('#b-scan').hidden = true;
$('#b-img').onclick = () => $('#f-img').click();
$('#f-img').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) scanBlob(f); };
/* Animiertes Bild (GIF, WebP, PNG): alle Bilder lesen, bis jeder Teil da ist. null, wenn es nur ein Bild ist oder das Gerät es nicht kann. */
async function scanFrames(f) {
  if (!('ImageDecoder' in window)) return null;
  const buf = await f.arrayBuffer(), b = new Uint8Array(buf, 0, Math.min(16, buf.byteLength)), s = Core.latin1(b);
  const type = s.startsWith('GIF8') ? 'image/gif' : s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP' ? 'image/webp' : s.startsWith('\x89PNG') ? 'image/png' : ''; if (!type || !await ImageDecoder.isTypeSupported(type)) return null;
  const d = new ImageDecoder({ data: buf, type });
  try {
    await d.completed; await d.tracks.ready; const n = d.tracks.selectedTrack.frameCount; if (n < 2) return null;
    const c = h('canvas'), x = c.getContext('2d', { willReadFrequently: true }), seen = new Set(), own = new Core.Collector(), all = [];
    for (let i = 0; i < Math.min(n, 600); i++) {
      const v = (await d.decode({ frameIndex: i })).image, k = Math.min(1, 1600 / Math.max(v.displayWidth, v.displayHeight)); c.width = Math.round(v.displayWidth * k); c.height = Math.round(v.displayHeight * k);
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(v, 0, 0, c.width, c.height); v.close(); toast(tx`Animation wird gelesen: Bild ${i + 1} von ${n}`);
      let full = false; for (const r of await readImg(x.getImageData(0, 0, c.width, c.height), { tryDenoise: true })) { const key = [r.format, r.sequenceId, r.sequenceSize, r.sequenceIndex, r.text].join('\u0000'); if (seen.has(key)) continue; seen.add(key); all.push(r); const q = own.add(r); if (q && q.done) full = true; }
      if (full) break;
    }
    return all;
  } finally { d.close(); }
}
async function scanBlob(f) {
  try {
    await zxLoad; let fr = null; try { fr = await scanFrames(f); } catch (e) { console.error(e); }
    if (fr) { $('#toast').classList.remove('on'); if (!fr.length) return toast(tx('Kein Code im Bild gefunden')); coll.clear(); handle(fr, false); if (!shown) toast(tx('In der Animation fehlen Teile')); return; } const bm = await createImageBitmap(f); let r = [];
    for (const m of [2000, 1000, 4000]) { const k = Math.min(1, m / Math.max(bm.width, bm.height)); if (m === 4000 && Math.max(bm.width, bm.height) <= 2000) break; const c = h('canvas'); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0, c.width, c.height); r = await readImg(x.getImageData(0, 0, c.width, c.height), { tryDenoise: true }); if (r.length) break; }
    if (!r.length) return toast(tx('Kein Code im Bild gefunden')); handle(r, false);
  } catch (e) { toast(tx('Das Bild lässt sich nicht öffnen')); }
}
const printable = b => { let c = 0; for (const x of b) if (x < 9 || (x > 13 && x < 32 && x !== 29 && x !== 30 && x !== 4 && x !== 27)) c++; return c === 0; };
const actions = (text, bytes, info, isText, secret) => {
  const b = [], A = (t, f, p) => b.push(h('button', { class: p ? 'pri' : '', onclick: f }, t));
  if (info.kind === 'url') A(tx('Öffnen'), () => openUrl(text.trim()), 1);
  if (info.kind === 'uri') A(tx('Öffnen'), () => { let s = text.trim(); const m = s.match(/^SMSTO:([^:]*):?([\s\S]*)$/i); if (m) s = 'smsto:' + m[1] + '?body=' + encodeURIComponent(m[2]); const mm = s.match(/^MATMSG:TO:(.*?);SUB:(.*?);BODY:([\s\S]*?);;/i); if (mm) s = `mailto:${mm[1]}?subject=${encodeURIComponent(mm[2])}&body=${encodeURIComponent(mm[3])}`; if (N && !N.openUri(s)) toast(tx('Keine passende App gefunden')); }, 1);
  if (info.kind === 'vcard') A(tx('In Kontakte übernehmen'), () => { const c = N && N.addContact && Core.contactRows(info.cards); if (!c || !N.addContact(c.name, JSON.stringify(c.rows))) share(tx('Kontakt.vcf'), 'text/x-vcard', bytes, true); }, 1);
  if (info.kind === 'vcard' && info.cards.length === 1) A(tx('Bearbeiten'), () => editContact(text));
  if (info.kind === 'ics') A(tx('In Kalender übernehmen'), () => share(tx('Termin.ics'), 'text/calendar', bytes, true), 1);
  if (info.kind === 'wifi') A(tx('Kennwort kopieren'), () => copy(info.pass, true), 1);
  if (isText) A(tx('Kopieren'), () => copy(text, secret || info.kind === 'otp' || info.kind === 'wifi'));
  const ext = info.kind === 'vcard' ? ['vcf', 'text/x-vcard'] : info.kind === 'ics' ? ['ics', 'text/calendar'] : isText ? ['txt', 'text/plain'] : ['bin', 'application/octet-stream'];
  A(tx('Speichern'), () => save(Box.fname() + '.' + ext[0], ext[1], bytes)); A(tx('Teilen'), () => share(Box.fname() + '.' + ext[0], ext[1], bytes));
  if (isText && !secret) { A(tx('Neuer Code'), () => toMake(text)); A(tx('Auf NFC'), () => toNfc(text)); }
  return h('div', { class: 'row' }, b);
};
/* Verschlüsselte Nachricht: Kennwort erfragen, dann den Inhalt wie gewohnt zeigen. Kennwort und Klartext bleiben nur im Speicher. */
/* Kennwort merken, nur auf Wunsch. mode: 0 aus, 1 merken, 2 merken und selbst einsetzen */
const Mem = { mode: () => N && N.pwMode ? N.pwMode() : 0, set: m => N.setPwMode(m), save: pw => { if (pw && Mem.mode() && !N.pwSave(pw)) { Mem.set(0); toast(tx('Dieses Handy kann das Kennwort nicht sicher speichern')); } }, load: () => Mem.mode() ? N.pwLoad() : '', show: () => !!(N && N.pwShow && N.pwShow()) };
/* Häkchen auf der Startseite */
function drawMem() {
  $('#mem').hidden = !(N && N.pwMode); const m = Mem.mode(); $('#mem-on').checked = m > 0; $('#mem-auto').checked = m > 1; $('#mem-sub').hidden = !m; $('#mem-show').checked = Mem.show();
  $('#mem-t').textContent = !m ? tx('Für alle, die immer dasselbe Kennwort nutzen. Es bleibt verschlüsselt auf diesem Handy.') : (Mem.load() ? tx('Es ist ein Kennwort gemerkt.') : tx('Noch keines gemerkt, das nächste eingegebene wird übernommen.')) + tx(' Wer das entsperrte Handy hat, kann damit alles öffnen. Ausschalten löscht es.');
}
$('#mem-on').onchange = e => { Mem.set(e.target.checked ? 1 : 0); drawMem(); }; $('#mem-auto').onchange = e => { Mem.set(e.target.checked ? 2 : 1); drawMem(); };
$('#mem-show').onchange = e => { N.setPwShow(e.target.checked); pgVis(e.target.checked); npg.show = e.target.checked; };
const MEMO = tx('Das gemerkte Kennwort ist eingetragen.');
function pgpView(text) {
  const box = h('div', {}, h('p', { class: 'hint' }, tx('Nachricht wird geprüft …'))), raw = () => h('details', {}, h('summary', {}, tx('Verschlüsselter Text')), h('p', { class: 'txt mono' }, text), actions(text, U(text), { kind: 'pgp' }, true));
  Pgp.kind(text).then(k => {
    if (k !== 'kennwort') return box.replaceChildren(h('p', {}, k === 'schluessel' ? tx('Diese Nachricht ist für einen bestimmten PGP-Schlüssel verschlüsselt, nicht mit einem Kennwort. Bitte in einer PGP-App wie PGPony oder OpenKeychain öffnen.') : tx('Diese PGP-Nachricht ist nicht verschlüsselt. Bitte in einer PGP-App öffnen.')), raw());
    const pw = h('input', { type: Mem.show() ? 'text' : 'password', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' }), er = h('p', { class: 'err', role: 'alert' }), go = h('button', { class: 'pri' }, tx('Entschlüsseln')), sh = h('button', { type: 'button', onclick: () => { const s = pw.type === 'password'; pw.type = s ? 'text' : 'password'; sh.textContent = s ? tx('Verbergen') : tx('Anzeigen'); } }, Mem.show() ? tx('Verbergen') : tx('Anzeigen'));
    let auto = false;
    const run = async () => {
      er.textContent = ''; if (!pw.value) { er.textContent = tx('Bitte das Kennwort eingeben.'); return; } go.disabled = true; go.textContent = tx('Einen Moment …');
      try {
        const d = await Pgp.decrypt(text, pw.value); if (!auto) Mem.save(pw.value); pw.value = ''; const isT = printable(d.bytes), t = isT ? Core.decodeText(d.bytes) : '', info = isT ? Core.classify(t) : { kind: 'bin', label: tx('Datei') };
        const act = actions(t, d.bytes, info, isT, true); if (!isT && d.name) act.replaceChildren(h('button', { class: 'pri', onclick: () => save(d.name.replace(/[\\/:*?"<>|]/g, '_'), 'application/octet-stream', d.bytes) }, tx('Speichern')));
        box.replaceChildren(h('p', { class: 'ok' }, auto ? tx('Mit dem gemerkten Kennwort entschlüsselt') : tx('Entschlüsselt')), h('h3', {}, info.label + (d.name && !isT ? ': ' + d.name : '')), contentView(t, d.bytes, info, isT), act, h('p', { class: 'hint' }, tx('Ohne „Speichern“ oder „Teilen“ bleibt davon nichts auf dem Handy zurück.')));
      } catch (e) { er.textContent = auto ? tx('Das gemerkte Kennwort passt nicht. Bitte das richtige eingeben.') : e.message; if (auto) pw.value = ''; auto = false; go.disabled = false; go.textContent = tx('Entschlüsseln'); pw.select(); }
    };
    go.onclick = run; pw.onkeydown = e => { if (e.key === 'Enter') run(); };
    box.replaceChildren(h('label', { class: 'f' }, tx('Kennwort'), pw), er, h('div', { class: 'row' }, go, sh), raw());
    pw.value = Mem.load(); if (pw.value) pw.closest('label').after(h('p', { class: 'hint' }, MEMO)); if (pw.value && Mem.mode() > 1) { auto = true; run(); }
  }).catch(e => box.replaceChildren(h('p', { class: 'err' }, e.message), raw()));
  return box;
}
const openUrl = u => { let host = u; try { host = new URL(u).host; } catch (e) { /* zeigen */ } ask(h('h2', {}, tx('Adresse öffnen?')), h('p', {}, tx('Ziel: '), h('strong', {}, host)), h('p', { class: 'txt mono' }, u), h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen')), h('button', { class: 'pri', onclick: () => { closeDlg(); if (N) { if (!N.openUri(u)) toast(tx('Kein Browser gefunden')); } } }, tx('Öffnen')))); };
function contentView(text, bytes, info, isText) {
  if (!isText) return h('p', { class: 'txt mono' }, Core.hex(bytes.subarray(0, 512)) + (bytes.length > 512 ? ' …' : ''));
  if (info.kind === 'vcard' && info.cards.length) return h('div', {}, info.cards.length > 1 ? h('p', {}, h('strong', {}, info.cards.length + tx(' Kontakte'))) : '', info.cards.slice(0, 50).map((c, i) => { const t = h('table', {}, c.f.filter(x => x.value && !/^(N|REV|PRODID|UID)$/.test(x.name)).slice(0, 40).map(x => h('tr', {}, h('td', {}, (VF[x.name] || x.name) + (x.label ? ` (${x.label})` : '')), h('td', {}, vcLink(x))))); if (c.photo) t.append(h('tr', {}, h('td', {}, tx('Foto')), h('td', {}, 'enthalten, ' + kb(Math.round(c.photo * .75))))); return info.cards.length === 1 ? h('div', {}, h('h2', {}, c.name), t) : h('details', { open: i === 0 && info.cards.length < 4 }, h('summary', {}, c.name), t); }));
  if (info.kind === 'wifi') return h('table', {}, [[tx('Netzname'), info.ssid], [tx('Kennwort'), info.pass || '–'], [tx('Verschlüsselung'), info.sec]].map(r => h('tr', {}, h('td', {}, r[0]), h('td', {}, r[1]))));
  if (info.kind === 'giro') return h('table', {}, info.rows.map(r => h('tr', {}, h('td', {}, r[0]), h('td', {}, r[1] || '–'))));
  return h('p', { class: 'txt' }, text.replace(/\x1d/g, '␝').replace(/\x1e/g, '␞').replace(/\x04/g, '␄'));
}
/* Nummer, Mail, Web und Anschrift im Kontakt antippbar machen */
function vcLink(x) {
  const v = x.value, go = u => () => { if (N && !N.openUri(u)) toast(tx('Keine passende App gefunden')); };
  const f = x.name === 'TEL' ? go('tel:' + v.replace(/[^\d+*#]/g, '')) : x.name === 'EMAIL' ? go('mailto:' + v) : x.name === 'ADR' ? go('geo:0,0?q=' + encodeURIComponent(v.replace(/\n/g, ', '))) : x.name === 'URL' && /^(https?:\/\/)?[^\s:/]+\.[^\s]+$/i.test(v) ? () => openUrl(/^https?:/i.test(v) ? v : 'https://' + v) : null;
  return f ? h('button', { class: 'lnk', onclick: f }, v) : v;
}
const VF = { FN: tx('Name'), TEL: tx('Telefon'), EMAIL: tx('E-Mail'), ORG: tx('Firma'), TITLE: tx('Funktion'), ROLE: tx('Rolle'), ADR: tx('Anschrift'), URL: tx('Web'), NOTE: tx('Notiz'), BDAY: tx('Geburtstag'), ANNIVERSARY: tx('Jahrestag'), 'X-ABDATE': tx('Datum'), LABEL: tx('Adressetikett'), IMPP: tx('Messenger'), CATEGORIES: tx('Gruppen'), NICKNAME: tx('Spitzname') };
const FN = { QRCode: tx('QR-Code'), QRCodeModel1: tx('QR-Code Modell 1'), QRCodeModel2: tx('QR-Code'), MicroQRCode: 'Micro QR', RMQRCode: 'rMQR', DataMatrix: 'Data Matrix', AztecCode: 'Aztec', AztecRune: 'Aztec Rune', EAN13: 'EAN-13', EAN8: 'EAN-8', UPCA: 'UPC-A', UPCE: 'UPC-E' };
function eciList(b) { const s = Core.latin1(b), r = []; s.replace(/\\(\d{6})/g, (_, n) => { r.push(+n); return ''; }); return [...new Set(r)]; }
function resultCard(r) {
  const isText = printable(r.bytes) || (r.hasECI && !/\u0000/.test(r.text)), info = isText ? Core.classify(r.text) : { kind: 'bin', label: tx('Binärdaten') }, fn = FN[r.format] || r.format;
  const sid = r.symbologyIdentifier, gs1 = r.contentType === 'GS1', rows = [[tx('Codeart'), fn + (r.version ? (/QR/.test(r.format) ? ', Version ' : ', ') + r.version : '')], [tx('Fehlerkorrektur'), r.ecLevel], [tx('Umfang'), `${kb(r.bytes.length)}${isText ? ', ' + [...r.text].length + tx(' Zeichen') : ''}`], [tx('Kennung'), sid + (gs1 ? ' (GS1)' : /^\]Q[56]/.test(sid) ? tx(' (FNC1 an zweiter Stelle)') : '')]];
  if (r.hasECI && !r.merged) rows.push([tx('Zeichensatz (ECI)'), eciList(r.bytesECI).join(', ') || tx('ja')]);
  if (r.merged) rows.push([tx('Besteht aus'), r.merged.size + tx(' Codes') + (r.merged.parityOk === false ? tx(' – Prüfsumme weicht ab') : r.merged.parityOk ? tx(', Prüfsumme stimmt') : '')]);
  const mk = (r.extra || '').match(/"DataMask":(\d)/); if (mk) rows.push([tx('Maskenmuster'), mk[1]]);
  if (r.isInverted) rows.push([tx('Farben'), tx('invertiert')]); if (r.isMirrored) rows.push([tx('Lage'), tx('gespiegelt')]);
  if (Tickets.detect(r.bytes)) return ticketCard(r, rows, fn);
  return h('article', { class: 'res' }, h('h2', {}, gs1 ? tx('GS1-Daten') : info.label), h('p', { class: 'fmt' }, fn), info.kind === 'pgp' ? pgpView(r.text) : [contentView(r.text, r.bytes, info, isText), actions(r.text, r.bytes, info, isText)], isText && h('div', { class: 'row' }, Box.btn({ x: r.text })),
    h('details', {}, h('summary', {}, tx('Technische Angaben')), h('table', {}, rows.filter(x => x[1]).map(x => h('tr', {}, h('td', {}, x[0]), h('td', {}, String(x[1]))))), isText && h('p', { class: 'txt mono', style: 'margin-top:10px' }, Core.hex(r.bytes.subarray(0, 256)) + (r.bytes.length > 256 ? ' …' : ''))));
}

/* Fahrkarten: Decoder und Bahnhofsliste erst bei Bedarf laden */
let tkLoad = null;
const loadJs = f => new Promise((ok, no) => document.head.append(h('script', { src: f, onload: ok, onerror: () => no(new Error(tx('Der Ticketleser fehlt.'))) })));
const tbl = rows => h('table', {}, rows.map(x => h('tr', {}, h('td', {}, x[0]), h('td', { style: 'white-space:pre-line' }, String(x[1])))));
function ticketCard(r, rows, fn) {
  const box = h('div', {}, h('p', { class: 'hint' }, tx('Fahrkarte wird gelesen …'))), tech = h('div', {}, tbl(rows.filter(x => x[1]))), sub = h('p', { class: 'fmt' }, fn);
  const act = h('div', { class: 'row' }), bin = () => [h('button', { onclick: () => save(tx('Fahrkarte.bin'), 'application/octet-stream', r.bytes) }, tx('Rohdaten speichern'))];
  (async () => {
    try {
      await (tkLoad = tkLoad || Promise.all([loadJs('uic.js'), loadJs('stations.js')])); const t = await Tickets.parse(r.bytes); sub.textContent = `${fn}, ${t.format}`;
      box.replaceChildren(...[t.note && h('p', {}, t.note), ...t.sections.map(s => h('div', { style: 'margin-bottom:14px' }, h('h3', {}, s.title), tbl(s.rows))), t.grid && h('details', { open: !t.sections.some(s => s.title === tx('Fahrkarte')) }, h('summary', {}, tx('Aufdruck der Fahrkarte')), h('pre', { class: 'grid' }, t.grid)), t.raw && h('details', {}, h('summary', {}, tx('Alle Felder')), h('pre', { class: 'grid wrap' }, t.raw)), !t.note && h('p', { class: 'hint', style: 'margin-top:10px' }, tx('Nur gelesen, nicht auf Echtheit geprüft.'))].filter(Boolean));
      tech.append(tbl(t.tech)); const txt = [...t.sections.map(s => s.title + '\n' + s.rows.map(x => x[0] + ': ' + x[1]).join('\n')), t.grid].filter(Boolean).join('\n\n');
      act.replaceChildren(...[txt && h('button', { onclick: () => copy(txt, true) }, tx('Kopieren')), ...bin()].filter(Boolean));
    } catch (e) { box.replaceChildren(h('p', { class: 'err' }, tx('Die Fahrkarte ist erkannt, lässt sich aber nicht vollständig lesen. ') + e.message)); act.replaceChildren(...bin()); }
  })();
  return h('article', { class: 'res' }, h('h2', {}, tx('Fahrkarte')), sub, box, act, h('details', {}, h('summary', {}, tx('Technische Angaben')), tech, h('p', { class: 'txt mono', style: 'margin-top:10px' }, Core.hex(r.bytes.subarray(0, 256)) + (r.bytes.length > 256 ? ' …' : ''))));
}

/* ================= Eingabemasken ================= */
const wesc = s => s.replace(/([\\;,:"])/g, '\\$1'), day = d => d.replace(/[-:]/g, '') + (d.length === 16 ? '00' : '');
const FORMS = {
  text: { n: tx('Text'), f: [['t', tx('Text'), 'area']], g: v => v.t },
  url: { n: tx('Internetadresse'), f: [['u', tx('Adresse'), 'url', 'https://']], g: v => v.u && !/^[a-z][a-z0-9+.-]*:/i.test(v.u) ? 'https://' + v.u : v.u },
  contact: { n: tx('Kontakt erstellen') },
  vcf: { n: tx('Kontaktdatei (VCF)'), file: '.vcf,text/x-vcard,text/vcard' },
  wifi: { n: tx('WLAN-Zugang'), f: [['s', tx('Netzname')], ['p', tx('Kennwort')], ['a', tx('Verschlüsselung'), [['WPA', 'WPA/WPA2/WPA3'], ['SAE', tx('Nur WPA3')], ['WEP', 'WEP'], ['nopass', tx('Offen')]]], ['h', tx('Netz ist versteckt'), 'check']], g: v => v.s ? `WIFI:T:${v.a};S:${wesc(v.s)};${v.a === 'nopass' ? '' : `P:${wesc(v.p)};`}${v.h ? 'H:true;' : ''};` : '' },
  mail: { n: tx('E-Mail'), f: [['a', tx('An'), 'email'], ['s', tx('Betreff')], ['b', tx('Text'), 'area']], g: v => { const q = [v.s && 'subject=' + encodeURIComponent(v.s), v.b && 'body=' + encodeURIComponent(v.b)].filter(Boolean).join('&'); return v.a ? 'mailto:' + v.a + (q ? '?' + q : '') : ''; } },
  tel: { n: tx('Telefonnummer'), f: [['t', tx('Nummer'), 'tel']], g: v => v.t ? 'tel:' + v.t.replace(/[^\d+*#]/g, '') : '' },
  sms: { n: tx('SMS'), f: [['t', tx('Nummer'), 'tel'], ['b', tx('Text'), 'area']], g: v => v.t ? `SMSTO:${v.t.replace(/[^\d+]/g, '')}:${v.b}` : '', nfc: v => v.t ? `sms:${v.t.replace(/[^\d+]/g, '')}?body=${encodeURIComponent(v.b)}` : '' },
  geo: { n: tx('Standort'), f: [['a', tx('Breite'), 2, '51.5366'], ['o', tx('Länge'), 2, '9.9268']], g: v => v.a && v.o ? `geo:${v.a.replace(',', '.')},${v.o.replace(',', '.')}` : '' },
  event: { n: tx('Kalendertermin'), f: [['s', tx('Titel')], ['l', tx('Ort')], ['a', tx('Beginn'), 'datetime-local'], ['e', tx('Ende'), 'datetime-local'], ['d', tx('Beschreibung'), 'area']], g: v => v.s && v.a ? ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NFC QR Barcode//DE', 'BEGIN:VEVENT', 'UID:' + day(v.a) + '-' + Core.xor(U(v.s)) + '@nfcqrbarcode', 'DTSTAMP:' + day(v.a), 'SUMMARY:' + v.s, v.l && 'LOCATION:' + v.l, 'DTSTART:' + day(v.a), 'DTEND:' + day(v.e || v.a), v.d && 'DESCRIPTION:' + v.d.replace(/\n/g, '\\n'), 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n') : '' },
  giro: { n: tx('SEPA-Überweisung (GiroCode)'), f: [['n', tx('Empfänger')], ['i', 'IBAN'], ['b', tx('Betrag in Euro'), 2, '12,50'], ['bic', tx('BIC (freiwillig)'), 2], ['z', tx('Verwendungszweck')]], g: v => { const i = v.i.replace(/\s/g, '').toUpperCase(); if (!v.n || !i) return ''; if (!iban(i)) throw new Error(tx('Die IBAN stimmt nicht (Prüfziffer).')); const a = parseFloat(v.b.replace(',', '.')); return ['BCD', '002', '1', 'SCT', v.bic, v.n.slice(0, 70), i, a ? 'EUR' + a.toFixed(2) : '', '', '', v.z.slice(0, 140)].join('\n'); } },
  gs1: { n: tx('GS1-Daten'), f: [['t', tx('Daten mit Bezeichnern in Klammern'), 'area', '[01]09501101530003[17]271231[10]ABC123']], g: v => v.t },
  file: { n: tx('Beliebige Datei'), file: '*/*' },
  segs: { n: tx('Mehrere Zeichensätze (ECI-Abschnitte)') }
};
const iban = i => /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(i) && [...(i.slice(4) + i.slice(0, 4)).replace(/[A-Z]/g, c => c.charCodeAt(0) - 55)].reduce((r, d) => (r * 10 + +d) % 97, 0) === 1;
/* Kontakt von Hand anlegen: beliebig viele Nummern, Mails, Anschriften und Webadressen, je mit Art oder eigenem Namen.
   Eingaben bleiben bis zum Schließen der App im Speicher, damit sie beim Wechsel zwischen Code und NFC nicht verloren gehen. */
let vcState = null;
const OWN = ['own', tx('Eigener Name …')], KA = {
  tels: { n: tx('Telefon'), add: tx('Telefonnummer'), t: [['CELL', tx('mobil')], ['HOME', tx('privat')], ['WORK', tx('dienstlich')], ['WORK,FAX', tx('Fax dienstlich')], ['HOME,FAX', tx('Fax privat')], OWN], f: [['v', tx('Nummer'), 'tel']] },
  mails: { n: tx('E-Mail'), add: tx('E-Mail-Adresse'), t: [['HOME', tx('privat')], ['WORK', tx('dienstlich')], OWN], f: [['v', tx('Adresse'), 'email']] },
  adrs: { n: tx('Anschrift'), add: tx('Anschrift'), t: [['HOME', tx('privat')], ['WORK', tx('dienstlich')], OWN], f: [['street', tx('Straße und Hausnummer')], ['zip', tx('PLZ'), 'text', 1], ['city', tx('Ort'), 'text', 1], ['country', tx('Land')]] },
  urls: { n: tx('Web'), add: tx('Webadresse'), t: [['', tx('ohne Angabe')], ['HOME', tx('privat')], ['WORK', tx('dienstlich')]], f: [['v', tx('Adresse'), 'url']] } // eigene Namen sieht die Norm bei URL nicht vor
};
/* Anschrift zwischen Einzelfeldern und einem mehrzeiligen Feld umstellen */
function oneField(x, on) {
  const all = ['box', 'ext', 'street', 'city', 'region', 'zip', 'country'], t = Core.adrText(all.map(k => x[k])) || x.fmt || ''; for (const k of all) x[k] = ''; if (x.one === 'fmt' || on) x.fmt = '';
  if (on) { x.one = 'street'; x.street = t; return; }
  x.one = ''; const l = t.split('\n').map(y => y.trim()).filter(Boolean), z = l.findIndex(y => /^(?:[A-Z]{1,2}-)?\d{4,5}\s+\S/.test(y)); if (z < 0) { x.street = l.join('\n'); return; }
  const m = l[z].match(/^((?:[A-Z]{1,2}-)?\d{4,5})\s+(.*)$/); x.street = l.slice(0, z).join('\n'); x.zip = m[1]; x.city = m[2]; x.country = l.slice(z + 1).join(', ');
}
function contactForm(box, onchange) {
  const st = vcState || { top: {}, tels: [{ t: 'CELL' }], mails: [{ t: 'HOME' }], adrs: [], urls: [] }; vcState = st;
  const size = h('p', { class: 'meta', 'aria-live': 'polite' });
  const text = () => { const o = { ...st.top }, any = ['first', 'last', 'title', 'bday', 'org', 'role', 'note'].some(k => st.top[k]); let some = any; for (const k in KA) { o[k] = st[k].map(x => ({ ...x, t: x.t === 'own' ? '' : x.t, own: x.t === 'own' ? x.own : '' })); some = some || st[k].some(x => ['v', 'fmt', 'box', 'ext', 'street', 'city', 'region', 'zip', 'country'].some(f => x[f])); } return some || (st.extra || []).length ? Core.makeVcard({ ...o, org: o.org || '', extra: st.extra, ver: st.ver }) : ''; };
  const ch = () => { const t = text(); size.textContent = t ? tx`Kontakt: ${kb(U(t).length)}` : ''; onchange(); };
  const inp = (o, k, l, type = 'text') => { const area = type === 'area' || /\n/.test(o[k] || ''), i = area ? h('textarea') : h('input', { type, autocomplete: 'off', autocapitalize: type === 'url' || type === 'email' ? 'none' : null }); i.value = o[k] || ''; const fit = () => { if (area) i.rows = Math.min(12, i.value.split('\n').length + 1); }; fit(); i.addEventListener('input', () => { o[k] = i.value; fit(); ch(); }); return h('label', { class: 'f' }, l, i); };
  const draw = focus => {
    const T = st.top, k = [h('div', { class: 'two' }, inp(T, 'first', tx('Vorname')), inp(T, 'last', tx('Nachname')), inp(T, 'title', tx('Titel')), inp(T, 'bday', tx('Geburtstag'), 'date')), inp(T, 'org', tx('Firma')), inp(T, 'role', tx('Funktion'))];
    for (const g in KA) { const G = KA[g];
      st[g].forEach((x, i) => {
        const own = inp(x, 'own', tx('Eigener Name')), ty = sel(G.t.some(t => t[0] === x.t) ? G.t : [...G.t, x.t === 'own' ? OWN : [x.t, x.t ? x.t.replace(/"/g, '').split(',').map(t => (G.t.find(q => q[0] === t) || [])[1] || t).join(', ') : tx('ohne Angabe')]], x.t); own.hidden = x.t !== 'own'; ty.onchange = () => { x.t = ty.value; own.hidden = x.t !== 'own'; ch(); if (!own.hidden) own.querySelector('input').focus(); };
        const nr = st[g].length > 1 ? ' ' + (i + 1) : '', two = h('div', { class: 'two' }), one = []; if (g !== 'adrs' || !x.one) for (const f of G.f) { const e = inp(x, f[0], f[1], f[2]); if (f[3]) two.append(e); else one.push(e); }
        if (g === 'adrs') { const more = { box: tx('Postfach'), ext: tx('Zusatz'), region: tx('Bundesland') };
          if (x.one) { one.push(inp(x, x.one, tx('Anschrift, wie sie erscheinen soll'), 'area')); for (const [k, l] of [...G.f.map(f => [f[0], f[1]]), ...Object.entries(more)]) if (k !== x.one && x[k]) one.push(inp(x, k, l)); }
          else for (const k in more) if (x[k]) one.push(inp(x, k, more[k]));
          if (x.fmt && x.one !== 'fmt') one.push(inp(x, 'fmt', tx('Anschrift als Etikett'), 'area'));
          if (!x.prop) { const c = h('input', { type: 'checkbox' }); c.checked = !!x.one; c.onchange = () => { oneField(x, c.checked); draw(); ch(); }; one.push(h('label', { class: 'ck' }, c, h('span', {}, tx('In einem Feld mit eigenen Zeilenumbrüchen'), h('small', {}, tx('Die Kontakte-App zeigt sie dann genau so an. Für Navi und andere Programme sind Einzelfelder besser.'))))); } }
        const card = h('fieldset', { class: 'grp', 'data-g': g }, h('legend', {}, G.n + nr), h('div', { class: 'grph' }, h('label', { class: 'f' }, tx('Art'), ty), h('button', { 'aria-label': tx`${G.n}${nr} entfernen`, onclick: () => { st[g].splice(i, 1); draw(); ch(); } }, tx('Entfernen'))), own, one[0], two.children.length ? two : null, one.slice(1)); k.push(card); });
    }
    k.push(h('div', { class: 'row' }, Object.keys(KA).map(g => h('button', { onclick: () => { const used = st[g].map(x => x.t), free = KA[g].t.find(t => t[0] && !used.includes(t[0])); st[g].push({ t: free ? free[0] : KA[g].t[0][0] }); draw(g); ch(); } }, '+ ' + KA[g].add))));
    const nam = l => [...new Set(l.map(n => n === 'PHOTO' ? tx('Foto') : VF[n] || n))].filter(n => !/^X-(AB)?LABEL$/i.test(n)).join(', ');
    k.push(inp(T, 'note', tx('Notiz'), 'area'));
    if ((st.extra || []).length) k.push(h('p', { class: 'hint' }, tx('Bleibt unverändert dabei: ') + nam(st.extra.map(x => x.name)) + ', ' + kb(U(st.extra.map(x => x.line).join('\r\n')).length)), h('button', { onclick: () => { st.extra = []; draw(); ch(); } }, tx('Diese Angaben weglassen')));
    if ((st.lost || []).length) k.push(h('p', { class: 'err' }, tx('Lässt sich nicht übernehmen: ') + nam(st.lost)));
    k.push(size, h('div', { class: 'row' }, h('button', { onclick: () => { const t = text(); if (!t) return toast(tx('Noch nichts eingetragen')); save(([st.top.first, st.top.last].filter(Boolean).join(' ') || st.top.org || tx('Kontakt')).replace(/[^\p{L}\p{N} ._-]/gu, '') + '.vcf', 'text/x-vcard', U(t)); } }, tx('Als VCF speichern')), h('button', { onclick: e => { if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = tx('Wirklich alles leeren?'); return; } Object.assign(st, { top: {}, tels: [{ t: 'CELL' }], mails: [{ t: 'HOME' }], adrs: [], urls: [], extra: [], lost: [] }); draw(); ch(); } }, tx('Leeren'))));
    box.replaceChildren(...k); if (focus) { const c = [...box.querySelectorAll(`[data-g=${focus}]`)].pop(); c.scrollIntoView({ block: 'center' }); }
  };
  draw(); ch(); return { get: () => ({ text: text() }) };
}
/* Gelesenen Kontakt ändern. Ohne save: neuer Code oder Chip; mit save: zurück an die aufrufende Stelle */
function editContact(text, save) {
  save = save || Box.editing(text);
  const old = vcState, st = Core.editCard(text); if (!st) return toast(tx('Der Kontakt lässt sich nicht bearbeiten'));
  vcState = st; const box = h('div'), er = h('p', { class: 'err', role: 'alert' }), f = contactForm(box, () => { er.textContent = ''; }); vcState = old;
  const use = (n, fn, p) => h('button', { class: p ? 'pri' : '', onclick: () => { const t = f.get().text; if (!t) { er.textContent = tx('Der Kontakt ist leer.'); return; } closeDlg(); fn(t); } }, n);
  ask(h('h2', {}, tx('Kontakt bearbeiten')), box, er, h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen')), save ? use(tx('Übernehmen'), save, 1) : [use(tx('Als QR-Code'), t => { vcState = st; go('make'); setSym(58, 'contact'); }, 1), use(tx('Auf NFC-Chip'), toNfc, 1)]));
}
/* Baut die Maske; get() liefert {text} oder {bytes} */
function buildForm(box, kind, onchange, preset) {
  const F = FORMS[kind], v = {}; box.replaceChildren();
  if (F.file) {
    let raw = preset || null, slim = false; const info = h('div');
    const cur = () => { if (!raw) return null; if (kind !== 'vcf' || !slim) return raw.bytes; return U(Core.slimVcf(Core.decodeText(raw.bytes))); };
    const draw = () => { info.replaceChildren(); if (!raw) return; const n = raw.bytes.length;
      if (kind === 'vcf') { const t = Core.decodeText(raw.bytes), c = Core.parseVcf(t); const sn = U(Core.slimVcf(t)).length;
        info.append(h('p', {}, h('strong', {}, c.length === 1 ? c[0].name : c.length + tx(' Kontakte')), `, ${kb(cur().length)}`)); if (!c.length) info.append(h('p', { class: 'err' }, tx('Das sieht nicht nach einer Kontaktdatei aus.')));
        if (sn < n - 200) { const i = h('input', { type: 'checkbox' }); i.checked = slim; i.onchange = () => { slim = i.checked; draw(); onchange(); }; info.append(h('label', { class: 'ck' }, i, h('span', {}, tx('Fotos, Logos und Schlüssel weglassen'), h('small', {}, tx`spart ${kb(n - sn)}, das Original bleibt unverändert`)))); } }
      else info.append(h('p', {}, h('strong', {}, raw.name), ', ' + kb(n))); };
    box.append(h('div', { class: 'row' }, h('button', { onclick: async () => { const f = await pickFile(F.file); if (f) { raw = f; slim = false; draw(); onchange(); } } }, kind === 'vcf' ? tx('VCF-Datei auswählen') : tx('Datei auswählen'))), info); draw();
    return { get: () => { const b = cur(); return { bytes: b || new Uint8Array(0), name: raw && raw.name, mime: raw && raw.type }; } };
  }
  if (kind === 'contact') return contactForm(box, onchange);
  if (kind === 'segs') {
    const list = h('div'), rows = []; const add = (e = 3, t = '') => { const s = sel(ECIS.slice(2), e), i = h('input', { type: 'text', 'aria-label': tx('Text des Abschnitts') }); i.value = t; const r = { s, i }; rows.push(r); s.onchange = i.oninput = onchange; list.append(h('div', { style: 'margin-bottom:12px' }, s, i)); };
    list.className = 'f'; add(3, ''); add(7, ''); box.append(list, h('button', { onclick: () => add(26) }, tx('Abschnitt hinzufügen')));
    return { get: () => ({ segs: rows.filter(r => r.i.value).map(r => ({ bytes: U(r.i.value), eci: +r.s.value })) }) };
  }
  let two = null;
  for (const [k, l, t, ex] of F.f) {
    let i;
    if (Array.isArray(t)) i = sel(t); else if (t === 'area') i = h('textarea', { placeholder: ex }); else i = h('input', { type: typeof t === 'string' ? (t === 'check' ? 'checkbox' : t) : 'text', placeholder: ex, autocomplete: 'off', autocapitalize: t === 'url' || t === 'email' ? 'none' : null });
    v[k] = i; i.addEventListener('input', onchange);
    if (t === 'check') box.append(h('label', { class: 'ck' }, i, h('span', {}, l))); else { const e = h('label', { class: 'f' }, l, i); if (t === 2) { if (!two) { two = h('div', { class: 'two' }); box.append(two); } two.append(e); if (two.children.length === 2) two = null; } else { two = null; box.append(e); if (t === 'area' || t === 'url') box.append(h('div', { class: 'row paste' }, h('button', { type: 'button', onclick: () => paste(i, t === 'url' || (preset != null && i.value === preset && k === F.f[0][0])) }, tx('Aus Zwischenablage einfügen')))); } }
  }
  if (preset != null) v[F.f[0][0]].value = preset;
  const vals = () => { const o = {}; for (const k in v) o[k] = v[k].type === 'checkbox' ? v[k].checked : v[k].value; return o; };
  return { get: () => ({ text: F.g(vals()), nfc: F.nfc ? F.nfc(vals()) : null, vals: vals() }) };
}
function sel(o, val) { const s = h('select', {}, o.map(([v, t]) => h('option', { value: v }, t))); if (val != null) s.value = val; return s; }

/* ================= Erstellen ================= */
const CAP = { HRT: 1, ECI: 16, GS1: 32, QZ: 128, FIXED: 256, INIT: 512, FULL: 1024, SA: 4096 };
const byId = {}; SYMS.forEach(([g, l]) => { $('#sym').append(h('optgroup', { label: g }, l.map(s => { byId[s.id] = s; s.g = g; return h('option', { value: s.id }, s.n); }))); });
/* Standard: nur QR-Codes, die jedes Handy versteht. Expertenmodus: alles. */
const SIMPLE = ['text', 'url', 'contact', 'vcf', 'wifi', 'mail', 'tel', 'sms', 'geo', 'event', 'giro'], PDF = [55, 56, 84]; let adv = false;
let cur = null, form = null, opt = {}, prim = null, parts = [], pi = 0, playT = null, jobs = null, mkT = 0;
const is2d = s => /^(QR|Weitere)/.test(s.g);
/* Welche Inhalte kann ein Code? Ein typisches Beispiel je Inhalt wird wirklich erzeugt; was scheitert, steht nicht zur Wahl. */
const PROBE = { url: 'https://www.beispiel.de/seite/12345', contact: 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Müller;Jörg;;;\r\nFN:Jörg Müller\r\nTEL;TYPE=CELL:+491701234567\r\nEMAIL:joerg@beispiel.de\r\nEND:VCARD\r\n', vcf: 'Kontaktdatei ä\r\n'.repeat(19), wifi: 'WIFI:T:WPA;S:Mein Netz;P:geheim1234567;;', mail: 'mailto:info@beispiel.de?subject=Anfrage', tel: 'tel:+491701234567', sms: 'SMSTO:+491701234567:Hallo, bin da', geo: 'geo:51.5366,9.9268', event: 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//NFC QR Barcode//DE\r\nBEGIN:VEVENT\r\nUID:20270101T100000-12@nfcqrbarcode\r\nDTSTAMP:20270101T100000\r\nSUMMARY:Übung\r\nDTSTART:20270101T100000\r\nDTEND:20270101T110000\r\nEND:VEVENT\r\nEND:VCALENDAR' };
const kindCache = {};
function kindsFor(id, cap) {
  if (kindCache[id]) return kindCache[id]; if (id === 143) return ['text']; // UPNQR nimmt nur den slowenischen Zahlschein
  const M = Core.M, can = (segs, mode) => { try { Core.encode({ id, segs, mode }); return true; } catch (e) { return false; } }, one = (b, mode) => can([{ bytes: b }], mode), r = ['text'];
  for (const k of ['url', 'contact', 'vcf', 'wifi', 'mail', 'tel', 'sms', 'geo', 'event']) if (one(U(PROBE[k]), M.UNI)) r.push(k);
  if (id === 58) r.push('giro'); // GiroCode ist nur als QR-Code festgelegt
  if (cap & CAP.GS1 && one(U('[01]09501101530003[17]271231[10]ABC123'), M.GS1)) r.push('gs1');
  if (one(Uint8Array.from({ length: 256 }, (_, i) => i), M.DATA)) r.push('file');
  if (cap & CAP.ECI && can([{ bytes: U(tx('Größe')), eci: 3 }, { bytes: U('Привет'), eci: 7 }], M.UNI)) r.push('segs');
  return kindCache[id] = r;
}
function setSym(id, kind, preset) {
  cur = byId[id]; $('#sym').value = id; $('#symhint').textContent = adv && cur.h || ''; const cap = Core.cap(+id), full = is2d(cur) && !cur.ex, K = $('#kind');
  let ks = cur.gs1only ? ['gs1'] : full ? kindsFor(+id, cap) : ['text']; if (!adv) ks = ks.filter(k => SIMPLE.includes(k) || cur.gs1only);
  const keep = kind || K.value; K.replaceChildren(...ks.map(k => h('option', { value: k }, FORMS[k].n))); K.value = ks.includes(keep) ? keep : ks[0]; $('#kindw').hidden = ks.length < 2;
  $('#pgw').hidden = +cur.id !== 58; buildOpts(cap); if (preset === KEEP && K.value === keep) make(); else setKind(preset === KEEP ? null : preset);
}
/* Farben: alle dunkel genug für weißen Grund */
const COLS = [['#000000', tx('Schwarz')], ['#0B3D91', tx('Blau')], ['#00695C', tx('Petrol')], ['#1B6B2F', tx('Grün')], ['#5D4037', tx('Braun')], ['#B3261E', tx('Rot')], ['#8A1538', tx('Weinrot')], ['#5B2A86', tx('Violett')]]; let col = COLS[0][0];
function drawCols() { $$('#cols button').forEach(b => { const on = b.dataset.c === col && !ov('fg'); b.setAttribute('aria-checked', on); b.tabIndex = b.dataset.c === col ? 0 : -1; }); }
COLS.forEach(([c, n], i) => { const pick = j => { col = COLS[j][0]; if (opt.fg) opt.fg.value = ''; make(); $$('#cols button')[j].focus(); }; $('#cols').append(h('button', { type: 'button', role: 'radio', 'data-c': c, 'aria-label': n, title: n, onclick: () => pick(i), onkeydown: e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); pick((i + d + COLS.length) % COLS.length); } } }, h('i', { style: 'background:' + c }))); });
const hex = (v, n) => { const m = String(v).trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i); if (!m) throw new Error(n + tx(': bitte als Hexwert eingeben, zum Beispiel #0B3D91.')); return '#' + (m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]).toUpperCase(); };
const KEEP = {}; // Eingaben stehen lassen
function setAdv(on, first) {
  adv = !!on; $('#adv').checked = adv; $('#b-lock').hidden = !adv; if (!adv && nmode === 'lock') { nmode = 'read'; lockOk = false; done = null; } $('#symw').hidden = !adv; $('#mkh').textContent = adv ? tx('Code erstellen') : tx('QR-Code erstellen'); $$('#mkact .adv').forEach(e => e.hidden = !adv);
  if (!first) { if (N && N.setAdvanced) N.setAdvanced(adv); if (cur) setSym(adv ? cur.id : 58, null, +cur.id === 58 ? KEEP : null); }
}
$('#adv').onchange = e => setAdv(e.target.checked);
function setKind(preset) {
  const k = $('#kind').value; form = buildForm($('#form'), k, later, preset != null ? preset : cur.data || (cur.ex && k !== 'file' ? cur.ex : null)); prim = null;
  if (cur.prim) { prim = h('input', { type: 'text', autocomplete: 'off' }); if (cur.ex && !cur.primOpt) prim.value = cur.ex; prim.oninput = later; $('#form').append(h('label', { class: 'f' }, cur.prim, prim)); }
  make();
}
$('#sym').onchange = e => setSym(e.target.value); $('#kind').onchange = () => setKind();
/* Verschlüsseln läuft nebenher; das Ergebnis bleibt, solange Inhalt und Kennwort gleich sind (Farbe oder Größe ändern den Code dann nicht) */
let pgc = {}, pgT = 0, pgRun = '';
const pgOn = () => !$('#pgw').hidden && $('#pg-on').checked;
function startPgp(key, d, k, pw) {
  pgRun = key; clearTimeout(pgT);
  pgT = setTimeout(async () => {
    let out = '', err = ''; try { out = await Pgp.encrypt(d.bytes ? { bytes: d.bytes, name: d.name || (k === 'vcf' ? tx('Kontakt.vcf') : '') } : { text: d.text }, pw); } catch (e) { err = e.message; }
    if (pgRun === key) { pgc = { key, out, err }; make(); }
  }, 350);
}
const pgSave = () => { if (pgOn()) Mem.save($('#pg-pw').value); };
$('#pg-pw').onchange = pgSave;
$('#pg-on').onchange = () => { $('#pg-box').hidden = !$('#pg-on').checked; if ($('#pg-on').checked) { if (!$('#pg-pw').value) { $('#pg-pw').value = Mem.load(); pgVis(Mem.show()); if ($('#pg-pw').value) toast(MEMO); } } if (!$('#pg-on').checked) { $('#pg-pw').value = ''; $('#pg-hint').textContent = ''; pgc = {}; pgRun = ''; clearTimeout(pgT); } make(); };
const pgVis = on => { $('#pg-pw').type = on ? 'text' : 'password'; $('#pg-show').textContent = on ? tx('Verbergen') : tx('Anzeigen'); };
$('#pg-show').onclick = () => pgVis($('#pg-pw').type === 'password');
$('#pg-sug').onclick = () => { $('#pg-pw').value = Pgp.suggest(); pgVis(true); make(); };
const later = () => { clearTimeout(mkT); mkT = setTimeout(make, 180); };
function buildOpts(cap) {
  opt = {}; const b = $('#optform'); b.replaceChildren();
  const S = (k, l, o, v) => { const e = sel(o, v); e.onchange = later; opt[k] = e; const f = h('label', { class: 'f' }, l, e); b.append(f); return f; }, C = (k, l, s, on) => { const e = h('input', { type: 'checkbox' }); e.checked = !!on; e.onchange = later; opt[k] = e; b.append(h('label', { class: 'ck' }, e, h('span', {}, l, s && h('small', {}, s)))); }, I = (k, l, t = 'text', ph) => { const e = h('input', { type: t, placeholder: ph, inputmode: t === 'number' ? 'numeric' : null }); e.oninput = later; opt[k] = e; const f = h('label', { class: 'f' }, l, e); b.append(f); return f; };
  const px = () => S('px', tx('Bildgröße (PNG)'), [[4, tx('Klein, 4 Pixel je Modul')], [10, tx('Mittel, 10 Pixel je Modul')], [20, tx('Groß, 20 Pixel je Modul')], [40, tx('Druck, 40 Pixel je Modul')]], 10);
  const tempo = () => S('tempo', tx('Tempo bei mehreren Codes (Abspielen und GIF)'), [[50, tx('Schnell, 0,5 Sekunden je Code')], [80, tx('0,8 Sekunden')], [110, tx('Normal, 1,1 Sekunden')], [150, tx('1,5 Sekunden')], [200, tx('2 Sekunden')], [300, tx('Langsam, 3 Sekunden')]], 110);
  const split = l => S('split', l, [['auto', tx('Automatisch, wenn der Inhalt nicht passt')], ['no', tx('Nie')], ...Array.from({ length: 15 }, (_, i) => [i + 2, (i + 2) + tx(' Codes')])]);
  if (!adv && cur.qr) { split(tx('Auf mehrere Codes aufteilen')); tempo(); px(); return; }
  (cur.f || []).forEach(([k, l, o]) => S(k, l, o));
  if (cap & CAP.ECI) S('eci', tx('Zeichensatz'), ECIS, +cur.id === 58 ? 'raw' : 'auto');
  if (cap & CAP.FULL) C('full', tx('Kanji-/Hanzi-Verdichtung auch für andere Daten'), tx('Kann den Code etwas kleiner machen.'));
  if (cur.qr) { split(tx('Auf mehrere Codes aufteilen (Structured Append)')); I('aim', tx('FNC1 an zweiter Stelle: Anwendungskennung'), 'text', tx('leer, 00 bis 99 oder ein Buchstabe')); }
  if (cur.qr) tempo();
  else if (cap & CAP.SA) { const d = h('div', { class: 'two' }); d.append(I('sai', tx('Teil Nummer'), 'number'), I('sac', tx('von insgesamt'), 'number')); b.append(d); I('said', tx('Kennung der Reihe (freiwillig)')); }
  if (cap & CAP.INIT) C('init', tx('Leserprogrammierung'), tx('Kennzeichnet den Code als Einstellbefehl für einen Scanner.'));
  if (is2d(cur) || +cur.id === 20 || +cur.id === 60) C('esc', tx('Steuerzeichen als \\-Folgen eingeben'), tx('Zum Beispiel \\G für GS, \\R für RS, \\E für EOT, \\x1B, \\u00E4.'));
  if (cap & CAP.HRT) C('hrt', tx('Klartext unter dem Code'), '', true);
  if (!(cap & CAP.FIXED)) I('height', tx('Höhe in Modulbreiten (leer = nach Norm)'), 'number');
  if (+cur.id !== 144) { const d = h('div', { class: 'two' }); d.append(I('fg', tx('Eigene Farbe'), 'text', '#0B3D91'), I('bg', tx('Hintergrund'), 'text', '#FFFFFF')); b.append(d); }
  C('quiet', tx('Ruhezone nach Norm'), tx('Der helle Rand gehört zum Code. Ohne ihn lesen viele Scanner nicht.'), true);
  S('rot', tx('Drehung'), [[0, tx('Keine')], [90, '90°'], [180, '180°'], [270, '270°']]);
  px();
}
const ov = k => opt[k] ? (opt[k].type === 'checkbox' ? opt[k].checked : opt[k].value) : '';
function make() {
  stopPlay(); drawCols(); $('#cols').hidden = +cur.id === 144; parts = []; jobs = null; pi = 0; const msg = $('#mkmsg'); msg.className = 'mkmsg';
  try {
    const M = Core.M, k = $('#kind').value, d = form.get(), base = { id: +cur.id, mode: M.UNI, wsx: 0, wsy: 0, hrt: ov('hrt') !== false && !!ov('hrt') };
    ['o1', 'o2'].forEach(x => { if (ov(x) !== '') base[x] = +ov(x); });
    let o3 = ov('o3') !== '' ? +ov('o3') : 0; if (ov('mask') !== '') o3 += (+ov('mask') + 1) << 8; if (ov('full')) o3 += 200; if (ov('dm') !== '') o3 += +ov('dm'); if (o3) base.o3 = o3;
    base.out = (!opt.quiet || ov('quiet') ? 0x800 : 0x1000) | (ov('init') ? 0x10 : 0); if (ov('height')) base.height = +ov('height'); base.rot = +ov('rot');
    if (+cur.id !== 144) { // Ultracode hat eigene Farben
      base.fg = ov('fg') ? hex(ov('fg'), tx('Eigene Farbe')) : col; base.bg = ov('bg') ? hex(ov('bg'), tx('Hintergrund')) : '#FFFFFF';
      const w = Core.colorCheck(base.fg, base.bg); if (w) throw new Error(w);
    }
    if (prim && prim.value) base.primary = prim.value;
    if (ov('aim')) { const a = ov('aim').trim(); if (/^\d{1,2}$/.test(a)) base.aim = +a; else if (/^[A-Za-z]$/.test(a)) base.aim = a.charCodeAt(0) + 100; else throw new Error(tx('Anwendungskennung: 00 bis 99 oder ein einzelner Buchstabe.')); }
    let segs = d.segs, eci = ov('eci') || (+cur.id === 58 ? 'raw' : 'auto'), raw = null;
    if (k === 'giro' && eci === 'auto') eci = 'raw'; // der GiroCode kündigt im Inhalt selbst UTF-8 an
    if (eci === 'auto' && PDF.includes(+cur.id) && k !== 'file' && !segs && (d.bytes || U(d.text || '')).some(x => x > 127)) eci = '26'; // ohne Kennung raten viele Leser bei PDF417 falsch
    if (k === 'gs1' && !cur.gs1only) base.mode = M.GS1; else if (d.bytes) { raw = d.bytes; base.mode = M.DATA; if (k === 'vcf' && eci === '26') segs = [{ bytes: raw, eci: 26 }]; }
    else if (eci === 'raw' && !segs) { raw = U(d.text); base.mode = M.DATA; }
    if (pgOn()) {
      if (segs || k === 'gs1' || ov('esc')) throw new Error(tx('Verschlüsseln geht nicht zusammen mit GS1, ECI-Abschnitten oder \\-Folgen.'));
      const plain = d.bytes || U(d.text || ''), pw = $('#pg-pw').value; $('#pg-hint').textContent = pw ? Pgp.weak(pw) || tx('Ohne das Kennwort ist der Inhalt verloren, also sicher aufbewahren und getrennt vom Code weitergeben. Namen, Sprüche und Geburtstage sind leicht zu erraten.') : '';
      if (plain.length) {
        if (!pw) throw new Error(tx('Bitte ein Kennwort eingeben.'));
        const key = pw + '\u0000' + k + '\u0000' + Core.b64enc(plain);
        if (pgc.key !== key) { startPgp(key, d, k, pw); $('#cv').hidden = true; msg.textContent = tx('Wird verschlüsselt …'); $('#mkinfo').textContent = ''; $('#mkact').hidden = $('#pager').hidden = $('#mkmulti').hidden = true; return; }
        if (pgc.err) throw new Error(pgc.err); raw = U(pgc.out); base.mode = M.DATA; eci = 'raw';
      }
    }
    if (ov('esc')) base.mode |= M.ESC;
    if (!segs) segs = [{ bytes: raw || U(d.text || ''), eci: /^\d+$/.test(eci) ? +eci : 0 }];
    if (!segs.length || !segs[0].bytes.length) { $('#cv').hidden = true; msg.textContent = d.bytes ? tx('Noch keine Datei gewählt.') : tx('Der Code erscheint hier, sobald oben etwas eingetragen ist.'); $('#mkinfo').textContent = ''; $('#mkact').hidden = $('#pager').hidden = $('#mkmulti').hidden = true; return; }
    const sp = ov('split') || (cur.qr && !adv ? 'auto' : '');
    const single = () => { jobs = [Object.assign({}, base, { segs, sa: ov('sac') > 1 ? { index: +ov('sai') || 1, count: +ov('sac'), id: ov('said') } : null })]; parts = jobs.map(j => Core.encode(j)); };
    const multi = n => { if (d.segs || k === 'gs1' || ov('aim') || ov('esc')) throw new Error(tx('Aufteilen geht nur mit einfachem Inhalt, nicht mit Abschnitten, GS1, FNC1 oder \\-Folgen.'));
      const b = segs[0].bytes, e = eci === '26' ? 26 : 0, mb = Object.assign({}, base, { mode: M.DATA }); jobs = []; const enc = Core.encode; parts = Core.splitQR(mb, b, e, n); const id = Core.xor(b); jobs = { mb, b, e, n: parts.length, id }; };
    if (sp === 'auto') { try { single(); } catch (e) { if (e.code !== 5 || d.segs || k === 'gs1') throw e; multi(0); } } else if (+sp > 1) multi(+sp); else single();
    showPart();
  } catch (e) { parts = []; $('#cv').hidden = true; msg.className = 'mkmsg bad'; msg.textContent = e.message; $('#mkinfo').textContent = ''; $('#mkact').hidden = $('#pager').hidden = $('#mkmulti').hidden = true; }
}
const raster = (r, k) => { const c = h('canvas'); c.width = r.w; c.height = r.h; c.getContext('2d').putImageData(new ImageData(r.rgba, r.w, r.h), 0, 0); if (k === 1) return c; const z = h('canvas'); z.width = r.w * k; z.height = r.h * k; const x = z.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(c, 0, 0, z.width, z.height); return z; };
function showPart() {
  const r = parts[pi], c = $('#cv'), k = Math.max(1, Math.floor(640 / Math.max(r.w, r.h))), z = raster(r, k); c.width = z.width; c.height = z.height; c.getContext('2d').drawImage(z, 0, 0); c.hidden = false; $('#mkmsg').textContent = '';
  c.style.width = Math.min(480, r.w * Math.max(1, Math.floor(480 / Math.max(r.w, r.h))), innerWidth - 64) + 'px';
  const qr = cur.qr || +cur.id === 97, inf = [];
  if (cur.qr) inf.push(tx`Version ${(r.cols - 17) / 4}`);
  inf.push(is2d(cur) ? tx`${r.cols} × ${r.rows} Module` : tx`${r.cols} Module breit`); if (r.eci) inf.push('ECI ' + r.eci); if (r.warn && !/ECI/.test(r.warn)) inf.push(r.warn);
  const mi = $('#mkinfo'), show = a => { mi.textContent = adv ? a.join(' · ') : a.includes(tx('lesbar')) ? tx('Der Code wurde geprüft und ist lesbar.') : ''; }; show(inf);
  const fg = (Array.isArray(jobs) ? jobs[0] : jobs.mb).fg || '', tip = [parts.length > 1 && tx`Der Inhalt ist auf ${parts.length} Codes verteilt. Diese App setzt sie wieder zusammen, viele andere lesen nur einen davon.`, parseInt(fg.slice(1, 3), 16) >= 128 && tx('Für Handys ist diese Farbe gut lesbar. Handscanner mit rotem Licht sehen Rottöne aber oft nicht.')].filter(Boolean);
  $('#b-nfc').hidden = !pgOn(); $('#mkmulti').hidden = !tip.length; $('#mkmulti').textContent = tip.join(' ');
  if (/QR/.test(cur.n) && !playT && !(+ov('rot'))) readImg(new ImageData(r.rgba, r.w, r.h), { formats: ['QRCode', 'MicroQRCode', 'RMQRCode'], maxNumberOfSymbols: 1 }).then(q => { if (parts[pi] !== r || !q.length) return; const m = (q[0].extra || '').match(/"DataMask":(\d)/); show([...inf, tx('Fehlerkorrektur ') + q[0].ecLevel, ...(m ? [tx('Maske ') + m[1]] : []), tx('lesbar')]); }).catch(() => {}); $('#mkact').hidden = false; const m = parts.length > 1; $('#pager').hidden = $('#b-sheet').hidden = $('#b-gif').hidden = !m; $('#pg-t').textContent = tx`Teil ${pi + 1} von ${parts.length}`;
}
const step = n => { pi = (pi + n + parts.length) % parts.length; showPart(); };
$('#pg-p').onclick = () => { stopPlay(); step(-1); }; $('#pg-n').onclick = () => { stopPlay(); step(1); };
function stopPlay() { clearInterval(playT); playT = null; $('#pg-play').textContent = tx('Abspielen'); }
$('#pg-play').onclick = () => { if (playT) return stopPlay(); playT = setInterval(() => step(1), (+ov('tempo') || 110) * 10); $('#pg-play').textContent = tx('Anhalten'); };
const png = c => new Promise(r => c.toBlob(async b => r(new Uint8Array(await b.arrayBuffer())), 'image/png'));
$('#pg-pw').oninput = later;
const symName = () => tx('Code ') + cur.n.replace(/[^\w-]+/g, ' ').trim();
/* Der fertige Code als Datei: [Name, Typ, Inhalt] */
async function codeFile(x) {
  const nm = symName() + (parts.length > 1 && x !== 'sheet' && x !== 'gif' ? tx` Teil ${pi + 1}` : ''), px = +ov('px'), fit = r => Math.max(1, Math.min(Math.round(px / 2), Math.floor(8000 / Math.max(r.w, r.h)))); // Zint liefert 2 Pixel je Modul
  if (x === 'png') return [nm + '.png', 'image/png', await png(raster(parts[pi], fit(parts[pi])))];
  if (x === 'svg' || x === 'eps') { let j; if (Array.isArray(jobs)) j = jobs[0]; else { const cs = Core.cutParts(jobs.b, jobs.n); j = Object.assign({}, jobs.mb, { segs: [{ bytes: cs[pi], eci: jobs.e }], sa: { index: pi + 1, count: jobs.n, id: jobs.id } }); } const r = Core.encode(Object.assign({}, j, { file: x })); return [nm + '.' + x, x === 'svg' ? 'image/svg+xml' : 'application/postscript', r.data]; }
  if (x === 'gif') { const big = Math.max(...parts.map(p => Math.max(p.w, p.h))); return [nm + tx(' Animation.gif'), 'image/gif', Core.gif(parts, Math.max(1, Math.min(Math.round(px / 2), Math.floor(1600 / big))), +ov('tempo') || 110, jobs.mb.fg, jobs.mb.bg)]; }
  /* sheet */ const k = 3, w = Math.max(...parts.map(p => p.w)) * k, cols = Math.min(4, Math.ceil(Math.sqrt(parts.length))), rows = Math.ceil(parts.length / cols), g = 60, c = h('canvas'); c.width = cols * (w + g) + g; c.height = rows * (w + g + 40) + g; const q = c.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, c.width, c.height); q.fillStyle = '#000'; q.font = '32px sans-serif'; q.textAlign = 'center'; parts.forEach((p, i) => { const X = g + (i % cols) * (w + g), Y = g + Math.floor(i / cols) * (w + g + 40); q.drawImage(raster(p, k), X, Y); q.fillText(`${i + 1} / ${parts.length}`, X + w / 2, Y + w + 36); }); return [nm + tx(' Blatt.png'), 'image/png', await png(c)];
}
function printCode(sharing) { // Rechteckige Module gehen in einfacher Auflösung, Klartext, Punkte und Sechsecke brauchen mehr
  const s = { scale: cur.qr ? 1 : 5 }, rs = Array.isArray(jobs) ? jobs.map(j => Core.encode(Object.assign({}, j, s))) : Core.splitQR(Object.assign({}, jobs.mb, s), jobs.b, jobs.e, jobs.n); Druck.open(rs, symName(), (Array.isArray(jobs) ? jobs[0] : jobs.mb).bg, sharing);
}
/* Format vor dem Teilen wählen: im Expertenmodus immer, sonst nur bei mehrteiligen Codes, weil ein Teil allein nichts nützt */
function askShare() {
  const m = parts.length > 1, all = [['sheet', tx('Alle auf ein Blatt'), tx('Alle Teile in einem PNG')], ['gif', tx('Animation (GIF)'), tx('Alle Teile nacheinander')]], L = !adv ? [...all, ['png', tx('Nur diesen Teil (PNG)'), tx`Teil ${pi + 1} von ${parts.length}`]] : [['png', 'PNG', tx('Bild, geht in jeder App')], ['svg', 'SVG', tx('Beliebig vergrößerbar, für Zeichenprogramme')], ['eps', 'EPS', tx('Für Druckereien und Satzprogramme')], ['pdf', 'PDF', tx('Blatt A4 mit fester Größe in Millimetern')], ...(m ? all : [])];
  ask(h('h2', {}, tx('Teilen als')), m && adv ? h('p', { class: 'hint' }, tx`PNG, SVG und EPS enthalten nur den angezeigten Teil ${pi + 1}.`) : null, h('div', { class: 'fmt' }, L.map(([x, a, b]) => h('button', { 'data-f': x, onclick: async () => { closeDlg(); try { if (x === 'pdf') printCode(true); else share(...await codeFile(x)); } catch (e) { toast(e.message); } } }, h('strong', {}, a), h('small', {}, b)))), h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen'))));
}
$('#mkact').onclick = async e => {
  pgSave();
  const x = e.target.dataset.x; if (!x || !parts.length) return;
  if (x === 'nfc') return toNfc(pgc.out);
  try { if (x === 'print') printCode(); else if (x === 'share') { if (adv || parts.length > 1) askShare(); else share(...await codeFile('png')); } else save(...await codeFile(x)); } catch (er) { toast(er.message); }
};
function toMake(text) { go('make'); const k = /^BEGIN:VCARD/i.test(text) ? 'vcf' : 'text'; setSym(58, k, k === 'vcf' ? { name: tx('Kontakt.vcf'), bytes: U(text) } : text); }

/* ================= NFC ================= */
let nmode = 'read', recs = [], armed = false, nres = null, prog = null, nerr = '', lockOk = false, done = null, needFmt = false, mayFormat = false, ninfo = '', againT = null;
const CHIPS = [['NTAG213', 142], ['ICODE SLIX2', 308], ['NTAG215', 492], ['NTAG216', 868], ['NTAG I2C 2k', 1868], ['ST25DV16K', 2036], ['DESFire 4K', 4094], ['DESFire 8K', 7676], ['ST25DV64K', 8180]];
const wave = () => { const d = h('div'); d.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8.5a8 8 0 0 1 0 7M10 6a13 13 0 0 1 0 12M14 3.5a18 18 0 0 1 0 17"/></svg>'; return d.firstChild; };
function nfcStatus() { const s = N ? N.nfcState() : 'none', o = $('#nfcoff'); o.hidden = s === 'on'; o.replaceChildren(s === 'off' ? tx('NFC ist ausgeschaltet.') : tx('Dieses Gerät meldet kein NFC. In einem gesicherten Bereich wie Samsungs Secure Folder kann NFC gesperrt sein.'), s === 'off' ? h('div', { class: 'row' }, h('button', { onclick: () => N.nfcSettings() }, tx('NFC-Einstellungen'))) : ''); return s; }
$$('.seg button').forEach(b => b.onclick = () => { nerr = ''; nres = null; done = null; armed = false; lockOk = false; needFmt = false; mayFormat = false; nfcMode(b.dataset.m); });
/* Wer die Seite oder die Betriebsart verlässt, schreibt nicht ungewollt weiter */
function disarm() { armed = false; lockOk = false; mayFormat = false; needFmt = false; nenc = null; }
function nfcMode(m) { if (m !== 'write' && !reading) disarm(); nmode = m; clearTimeout(againT); ninfo = ''; $$('.seg button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); nfcStatus(); prog = null; arm(); drawNfc(); }
let reading = false; // Leser arbeitet gerade, nicht neu einstellen
function arm() { if (!N || reading) return; if (nmode === 'read') N.nfc('read', ''); else if (nmode === 'write' && armed) N.nfc(mayFormat ? 'format' : 'write', Core.b64enc(ndef())); else if (nmode === 'lock' && lockOk) N.nfc('lock', ''); else N.nfc('idle', ''); }
const ndef = () => Core.buildNdef(nenc || recs.map(r => r.rec));
/* Verschlüsselt auf den Chip: jeder Eintrag wird eine eigene PGP-Nachricht. Schon verschlüsselte Einträge bleiben, wie sie sind. */
let nenc = null, npg = { on: false, pw: '', show: false, busy: false };
const isPgp = r => { const d = Core.describe(r.rec); return !!d.pgp || d.text != null && Pgp.is(d.text); };
const pgpRec = b => Core.rec.mime(Pgp.MIME, b);
/** Ganzer PGP-Textblock -> platzsparender Eintrag, sonst null */
function pgpEntry(t) { if (Core.classify(t || '').kind !== 'pgp') return null; const b = Pgp.dearmor(t); return b && b.length ? { rec: pgpRec(b), title: tx('Verschlüsselte Nachricht'), sub: kb(b.length) } : null; }
async function lockRecs(pw) {
  const out = [];
  for (const r of recs) {
    if (isPgp(r)) { out.push(r.rec); continue; } const d = Core.describe(r.rec);
    out.push(pgpRec(await Pgp.encrypt(d.text == null ? { bytes: r.rec.payload, name: Box.fname() + '.' + (d.ext || 'bin') } : /vcard/.test(d.mime || '') ? { bytes: r.rec.payload, name: tx('Kontakt.vcf') } : { text: d.text }, pw, true)));
  }
  return out;
}
function pgBox() {
  const on = h('input', { type: 'checkbox' }), box = h('div'); on.checked = npg.on;
  const inner = () => {
    if (!npg.on) return box.replaceChildren();
    const pw = h('input', { type: npg.show ? 'text' : 'password', autocomplete: 'new-password', autocapitalize: 'none', spellcheck: 'false' }), hint = h('p', { class: 'hint' }), sh = h('button', { type: 'button' }); pw.value = npg.pw;
    const upd = () => { pw.type = npg.show ? 'text' : 'password'; sh.textContent = npg.show ? tx('Verbergen') : tx('Anzeigen'); hint.textContent = npg.pw ? Pgp.weak(npg.pw) || tx('Ohne das Kennwort ist der Inhalt verloren, also sicher aufbewahren.') : ''; };
    pw.oninput = () => { npg.pw = pw.value; upd(); }; pw.onchange = () => Mem.save(npg.pw); sh.onclick = () => { npg.show = !npg.show; upd(); }; upd();
    box.replaceChildren(h('label', { class: 'f' }, tx('Kennwort'), pw), h('div', { class: 'row' }, sh, h('button', { type: 'button', onclick: () => { npg.pw = pw.value = Pgp.suggest(); npg.show = true; upd(); } }, tx('Vorschlagen'))), hint);
  };
  on.onchange = () => { npg = { on: on.checked, pw: on.checked ? Mem.load() : '', show: Mem.show(), busy: false }; if (npg.pw) toast(MEMO); drawNfc(); }; inner();
  return h('fieldset', { class: 'grp' }, h('legend', {}, tx('Verschlüsselung')), h('label', { class: 'ck' }, on, h('span', {}, tx('Mit Kennwort verschlüsseln'), h('small', {}, tx('Der Chip lässt sich dann nur mit dem Kennwort und dieser App oder einer PGP-App lesen.')))), box);
}
async function startWrite() {
  nerr = ''; nenc = null; const enc = npg.on && recs.some(r => !isPgp(r));
  if (enc) {
    if (!npg.pw) { nerr = tx('Bitte ein Kennwort eingeben.'); return drawNfc(); } if (npg.busy) return; npg.busy = true; drawNfc();
    try { const list = recs, x = await lockRecs(npg.pw); if (list !== recs || nmode !== 'write' || page !== 'nfc') return; nenc = x; Mem.save(npg.pw); } catch (e) { nerr = e.message; return; } finally { npg.busy = false; if (!nenc) drawNfc(); }
  }
  armed = true; arm(); drawNfc();
}
window.onNfc = e => {
  for (const k of ['err', 'error', 'type']) if (typeof e[k] === 'string') e[k] = Lang.msg(e[k]);
  if (e.ev === 'more') { if (nres && nres.uid === e.uid) { for (const k of ['type', 'cap', 'ro', 'pw', 'unsure']) nres[k] = e[k]; if (page === 'nfc' && nmode === 'read') drawNfc(); } return; } // Angaben zum schon gelesenen Chip
  if (page !== 'nfc') { // Karte beim Scannen angelegt: gleich hier lesen
    if (e.mode !== 'read' && e.ev !== 'prog' || page === 'make') return; if (dlg.open) closeDlg(); nres = null; done = null; armed = false; lockOk = false; needFmt = false; mayFormat = false; nmode = 'read'; reading = true; go('nfc'); reading = false;
  }
  if (e.ev === 'prog') { prog = e; const p = $('#nprog'); if (p) { p.max = e.total; p.value = e.done; $('#nprogt').textContent = tx`${kb(e.done)} von ${kb(e.total)}`; } else drawNfc(); return; }
  clearTimeout(againT);
  if (e.ev === 'again') { // der Leser schaltet um; nur melden, wenn danach nichts kommt
    againT = setTimeout(() => { prog = null; ninfo = tx('Karte bitte kurz abheben und noch einmal anlegen.'); drawNfc(); }, 2500); return;
  }
  if (e.ev === 'retry') { // Kontakt abgerissen, der Leser setzt von selbst neu an
    prog = { done: 0, total: 1 }; ninfo = tx('Kontakt kurz abgerissen, die App setzt neu an. Handy bitte ruhig liegen lassen.'); drawNfc();
    againT = setTimeout(() => { prog = null; ninfo = ''; nerr = e.err; if (e.mode !== 'read') { armed = false; mayFormat = false; arm(); } drawNfc(); }, 3000); return;
  }
  if (e.ev === 'begin') { nerr = ''; ninfo = ''; prog = { done: 0, total: 1 }; return drawNfc(); }
  prog = null; ninfo = ''; if (N) N.buzz();
  if (e.needFormat) { needFmt = true; armed = false; arm(); nerr = ''; return drawNfc(); }
  if (e.err) { nerr = e.err; if (e.mode !== 'read') { armed = false; mayFormat = false; lockOk = false; arm(); } return drawNfc(); } // nie von selbst weiterschreiben
  nerr = '';
  if (e.mode === 'read') { nres = e; try { e.bytes = Core.b64dec(e.ndef || ''); e.recs = e.bytes.length ? Core.parseNdef(e.bytes) : []; if (e.recs.length === 1 && e.recs[0].tnf === 0) e.recs = []; } catch (x) { e.recs = []; nerr = x.message; } }
  else { done = e; armed = false; mayFormat = false; lockOk = false; arm(); }
  drawNfc();
};
const tapBox = (t, s) => h('div', { class: 'tap live' }, wave(), h('h2', {}, t), prog ? h('div', {}, h('progress', { id: 'nprog', max: prog.total, value: prog.done }), h('div', { class: 'meta', id: 'nprogt' }, tx('Verbunden, Handy ruhig halten …'))) : h('p', { class: 'hint' }, s));
function nfcLog() { const t = N && N.nfcLog ? N.nfcLog() : tx('Kein Protokoll vorhanden.'); ask(h('h2', {}, tx('NFC-Protokoll')), h('p', { class: 'hint' }, tx('Nur Ablauf und Kartentechnik, keine Seriennummern und keine Inhalte. Es wird nicht gespeichert.')), h('pre', { class: 'grid wrap', style: 'max-height:50vh;overflow:auto' }, t), h('div', { class: 'row' }, h('button', { class: 'pri', onclick: () => copy(t) }, tx('Kopieren')), h('button', { onclick: closeDlg }, tx('Schließen')))); }
function drawNfc() {
  const B = $('#nfcbody'), k = []; if (nerr) k.push(h('p', { class: 'err', role: 'alert' }, nerr), h('div', { class: 'row' }, h('button', { onclick: nfcLog }, tx('Protokoll zeigen')))); if (ninfo) k.push(h('p', { class: 'note', role: 'status' }, ninfo));
  if (nmode === 'read') { k.push(tapBox(tx('Chip oder Fahrkarte an die Rückseite halten'), tx('Große Inhalte brauchen ein paar Sekunden. Das Handy so lange aufgelegt lassen.'))); if (nres) k.push(...tagCards(nres)); }
  if (nmode === 'write') {
    if (done) k.push(h('div', { class: 'res' }, h('h2', { class: 'ok' }, done.unverified ? tx('Geschrieben') : tx('Geschrieben und gegengelesen')), h('p', {}, tx`${kb(done.written)} auf ${done.type}${done.cap > 0 ? tx` (Platz für ${kb(done.cap)})` : ''}.${done.formattedNow ? tx(' Der Chip wurde dabei eingerichtet.') : ''}`), h('div', { class: 'row' }, h('button', { class: 'pri', onclick: () => { done = null; armed = true; arm(); drawNfc(); } }, tx('Nächsten Chip beschreiben')), h('button', { onclick: () => { done = null; recs = []; npg = { on: false, pw: '', show: false, busy: false }; drawNfc(); } }, tx('Neuer Inhalt')))));
    else if (needFmt) k.push(h('div', { class: 'res' }, h('h2', {}, tx('Nichts geschrieben')), h('p', {}, tx('Diese Karte ist nicht für NDEF eingerichtet. Das ist bei Firmen-, Zutritts-, Hotel- und Kantinenkarten normal. Solche Karten bitte nicht einrichten, sie könnten danach nicht mehr funktionieren.')), h('div', { class: 'row' }, h('button', { class: 'pri', onclick: () => { needFmt = false; drawNfc(); } }, tx('Anderen Chip nehmen')), h('button', { onclick: () => ask(h('h2', {}, tx('Leeren Chip einrichten?')), h('p', {}, tx('Nur bei einem eigenen, leeren Chip fortfahren. Vorhandene Daten einer Firmen- oder Zutrittskarte können dabei verloren gehen.')), h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen')), h('button', { class: 'pri', onclick: () => { closeDlg(); needFmt = false; mayFormat = true; armed = true; arm(); drawNfc(); } }, tx('Chip ist leer, einrichten')))) }, tx('Chip ist leer')))));
    else if (armed) k.push(tapBox(tx('Jetzt den Chip anlegen'), tx`${kb(ndef().length)} werden ${nenc ? tx('verschlüsselt ') : ''}geschrieben. Der bisherige Inhalt wird überschrieben.`), h('div', { class: 'row' }, h('button', { onclick: () => { armed = false; mayFormat = false; nerr = ''; arm(); drawNfc(); } }, tx('Abbrechen'))));
    else {
      nenc = null; k.push(Box.entry(), h('h2', {}, tx('Inhalt für den Chip'))); if (!recs.length) k.push(h('p', { class: 'hint' }, tx('Noch leer. Ein Chip kann mehrere Einträge tragen, viele Handys werten nur den ersten aus.')));
      recs.forEach((r, i) => k.push(h('div', { class: 'item' }, h('div', {}, r.title, h('small', {}, r.sub)), isVc(r.rec) && h('button', { onclick: () => editContact(Core.decodeText(r.rec.payload), t => { recs[i] = mkRec('vcf', { bytes: U(t) }); drawNfc(); }), 'aria-label': r.title + tx(' bearbeiten') }, tx('Bearbeiten')), h('button', { onclick: () => { recs.splice(i, 1); drawNfc(); }, 'aria-label': r.title + tx(' entfernen') }, tx('Entfernen')))));
      if (recs.length) { const open = recs.some(r => !isPgp(r)), enc = npg.on && open, n = enc ? recs.reduce((s, r) => s + (isPgp(r) ? r.rec.payload.length + 40 : r.rec.payload.length + 160), 0) : ndef().length, c = CHIPS.find(x => x[1] >= n); k.push(h('p', { class: 'meta' }, (enc ? tx`Verschlüsselt höchstens etwa ${kb(n)}. ` : tx`Zusammen ${kb(n)}. `) + (c ? tx`Passt auf ${c[0]} oder größer.` : tx('Dafür braucht es einen Chip mit mehr als 8 KB, etwa DESFire EV3 16K.')))); if (open) k.push(pgBox()); }
      k.push(h('div', { class: 'row' }, h('button', { onclick: addRec }, tx('Eintrag hinzufügen')), recs.length > 0 && Box.btn({ nd: Core.b64enc(Core.buildNdef(recs.map(r => r.rec))) }), h('button', { class: 'pri', disabled: !recs.length || npg.busy, onclick: startWrite }, npg.busy ? tx('Wird verschlüsselt …') : tx('Auf Chip schreiben'))));
    }
  }
  if (nmode === 'lock') {
    if (done) k.push(h('p', { class: 'ok' }, tx('Der Chip ist jetzt dauerhaft schreibgeschützt.')));
    else if (lockOk) k.push(tapBox(tx('Chip zum Sperren anlegen'), tx('Danach lässt sich der Inhalt nie wieder ändern.')), h('div', { class: 'row' }, h('button', { onclick: () => { lockOk = false; arm(); drawNfc(); } }, tx('Abbrechen'))));
    else k.push(h('p', {}, tx('Sperren macht einen Chip dauerhaft schreibgeschützt. Das lässt sich nicht rückgängig machen, auch nicht mit einer anderen App.')), h('div', { class: 'row' }, h('button', { class: 'pri', onclick: () => ask(h('h2', {}, tx('Wirklich dauerhaft sperren?')), h('p', {}, tx('Der nächste angelegte Chip wird für immer schreibgeschützt. Vorher am besten einmal auslesen.')), h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen')), h('button', { class: 'pri', onclick: () => { closeDlg(); lockOk = true; nerr = ''; arm(); drawNfc(); } }, tx('Ja, sperren')))) }, tx('Chip sperren'))));
  }
  B.replaceChildren(...k);
}
function kaCards(e) {
  const q = e.ka, b = Core.b64dec, t = Tickets.chipcard({ dir: b(q.dir), app: b(q.app), log: b(q.log), tickets: q.tickets.map(b) }), txt = t.sections.map(s => s.title + '\n' + s.rows.map(x => x[0] + ': ' + x[1]).join('\n')).join('\n\n');
  return [h('article', { class: 'res' }, h('h2', {}, tx('Fahrkarte')), h('p', { class: 'fmt' }, tx('Chipkarte, eTicket nach VDV-KA')), t.empty && h('p', {}, tx('Auf der Karte ist keine Fahrkarte gespeichert.')), t.sections.map(s => h('div', { style: 'margin-bottom:14px' }, h('h3', {}, s.title), tbl(s.rows))),
    t.log.length ? h('details', {}, h('summary', {}, tx`Logbuch der Karte (${t.log.length})`), h('p', { class: 'hint' }, tx('Vorgänge wie Ausgabe und Kontrollen, die die Karte selbst gespeichert hat.')), tbl(t.log)) : '', h('details', {}, h('summary', {}, tx('Alle Felder')), h('pre', { class: 'grid wrap' }, t.raw)),
    h('p', { class: 'hint', style: 'margin-top:10px' }, tx('Nur gelesen, nicht auf Echtheit geprüft.')), h('div', { class: 'row' }, h('button', { onclick: () => copy(txt, true) }, tx('Kopieren'))))];
}
function recCards(l) {
  return l.map(r => { const d = Core.describe(r); if (d.pgp) return h('article', { class: 'res' }, h('h2', {}, d.title), h('p', { class: 'fmt' }, kb(d.size)), pgpView(Pgp.armor(r.payload)));
    const isT = d.text != null, info = isT ? Core.classify(d.text) : { kind: 'bin' }, b = isT ? U(d.text) : r.payload; let a = actions(d.text || '', /vcard/.test(d.mime || '') ? r.payload : b, info, isT); if (!isT) a = h('div', { class: 'row' }, h('button', { onclick: () => save(Box.fname() + '.' + (d.ext || 'bin'), d.mime || 'application/octet-stream', r.payload) }, tx('Speichern')), h('button', { onclick: () => share(Box.fname() + '.' + (d.ext || 'bin'), d.mime || 'application/octet-stream', r.payload) }, tx('Teilen')));
    if (info.kind === 'pgp') return h('article', { class: 'res' }, h('h2', {}, info.label), h('p', { class: 'fmt' }, kb(d.size)), pgpView(d.text));
    const v = /^image\//.test(d.mime || '') ? h('img', { src: `data:${d.mime};base64,${Core.b64enc(r.payload)}`, style: 'max-width:100%;border-radius:6px', alt: tx('Bild vom Chip') }) : contentView(d.text || '', b, info, isT); return h('article', { class: 'res' }, h('h2', {}, d.title), h('p', { class: 'fmt' }, kb(d.size)), v, a); });
}
function tagCards(e) {
  const c = recCards(e.recs);
  if (e.ka) { try { c.push(...kaCards(e)); } catch (x) { c.push(h('p', { class: 'err' }, tx('Die Fahrkarte ist erkannt, lässt sich aber nicht deuten: ') + x.message)); } }
  if (!c.length && !nerr) c.push(h('p', {}, e.formatted ? tx('Der Chip ist leer.') : tx('Auf dem Chip sind keine NDEF-Daten.') + (/MifareClassic|IsoDep/.test(e.techs) ? tx(' Das ist bei Firmen-, Zutritts- und Kantinenkarten normal. Solche Karten bitte nicht beschreiben.') : e.raw || e.canFormat ? tx(' Er lässt sich beim Schreiben einrichten.') : '')));
  const used = e.bytes ? e.bytes.length : 0;
  c.push(h('article', { class: 'res' }, h('h2', {}, tx('Chip')), h('table', {}, [[tx('Art'), e.type], [tx('Seriennummer'), e.uid], [tx('Speicher'), e.cap > 0 ? tx`${used} von ${e.cap} Byte belegt` : ''], [tx('Schreibschutz'), e.formatted && e.ro != null ? (e.pw ? tx('ja, mit Kennwort') : e.ro ? tx('ja') : e.unsure ? tx('nicht erkennbar') : tx('nein')) : ''], [tx('Techniken'), e.techs]].filter(x => x[1]).map(x => h('tr', {}, h('td', {}, x[0]), h('td', {}, x[1])))),
    e.recs.length ? h('div', { class: 'row' }, h('button', { onclick: () => { recs = e.recs.map(r => { const d = Core.describe(r); return { rec: r, title: d.title, sub: kb(d.size) }; }); nres = null; nfcMode('write'); } }, tx('Inhalt auf anderen Chip kopieren')), Box.btn({ nd: Core.b64enc(Core.buildNdef(e.recs)) })) : ''));
  return c;
}
const NK = ['contact', 'vcf', 'url', 'text', 'wifi', 'tel', 'mail', 'sms', 'geo', 'event', 'file', 'app'];
FORMS.app = { n: tx('Android-App starten'), f: [['p', tx('Paketname'), 'text', 'de.beispiel.app']], g: v => v.p };
const isVc = r => r.tnf === 2 && /vcard/i.test(Core.decodeText(r.type)) && Core.parseVcf(Core.decodeText(r.payload)).length === 1;
function addRec() {
  const s = sel(NK.map(k => [k, FORMS[k].n])), box = h('div'), er = h('p', { class: 'err' }); let f = buildForm(box, NK[0], () => {}); s.onchange = () => { er.textContent = ''; f = buildForm(box, s.value, () => {}); };
  ask(h('h2', {}, tx('Eintrag hinzufügen')), h('label', { class: 'f' }, tx('Art'), s), box, er, h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen')), h('button', { class: 'pri', onclick: () => {
    const k = s.value, d = f.get(); if (d.bytes ? !d.bytes.length : !d.text) { er.textContent = tx('Bitte zuerst etwas eintragen oder auswählen.'); return; } if (k === 'wifi' && d.vals.a === 'WEP') { er.textContent = tx('WEP lässt sich nicht auf NFC-Chips ablegen.'); return; } recs.push(k === 'text' && pgpEntry(d.text) || mkRec(k, d)); closeDlg(); nfcMode('write'); } }, tx('Hinzufügen'))));
}
function mkRec(k, d) {
  const R = Core.rec, T = (rec, sub) => ({ rec, title: FORMS[k].n, sub });
  if (k === 'vcf' || k === 'contact') { const b = d.bytes || U(d.text), c = Core.parseVcf(Core.decodeText(b)); return T(R.mime('text/vcard', b), `${c.length === 1 ? c[0].name : c.length + tx(' Kontakte')}, ${kb(b.length)}`); }
  if (k === 'text') return T(R.text(d.text), d.text); if (k === 'app') return T(R.app(d.text), d.text); if (k === 'wifi') return T(R.wifi(d.vals.s, d.vals.p, d.vals.a === 'nopass' ? 'open' : 'mixed'), d.vals.s);
  if (k === 'event') return T(R.mime('text/calendar', U(d.text)), d.vals.s); if (k === 'file') return T(R.mime(d.mime || 'application/octet-stream', d.bytes), `${d.name}, ${kb(d.bytes.length)}`);
  const u = d.nfc || d.text; return T(R.uri(u), u);
}
function toNfc(text) {
  const c = Core.classify(text); let r = pgpEntry(text); if (r) { /* fertig */ } else if (c.kind === 'vcard') r = mkRec('vcf', { bytes: U(text) }); else if (c.kind === 'wifi') r = mkRec('wifi', { vals: { s: c.ssid, p: c.pass, a: c.sec === tx('offen') ? 'nopass' : c.sec } });
  else if (c.kind === 'url' || (c.kind === 'uri' && !/^(smsto|matmsg):/i.test(text))) r = mkRec('url', { text: text.trim() }); else r = mkRec('text', { text });
  recs = [r]; done = null; armed = false; needFmt = false; mayFormat = false; nerr = ''; nmode = 'write'; go('nfc');
}

/* ================= Aus anderen Apps ================= */
window.onIncoming = () => {
  const s = N && N.incoming(); if (!s) return; const o = JSON.parse(s); if (o.err) return toast(Lang.msg(o.err)); const b = Core.b64dec(o.data);
  if (/^image\//.test(o.mime)) { go('scan'); return scanBlob(new Blob([b], { type: o.mime })); }
  const t = Core.decodeText(b), c = Core.classify(t);
  ask(h('h2', {}, c.kind === 'vcard' ? (c.cards.length === 1 ? c.cards[0].name : c.cards.length + tx(' Kontakte')) : c.label), h('p', { class: 'meta' }, kb(b.length)), h('div', { class: 'row' }, h('button', { class: 'pri', onclick: () => { closeDlg(); toMake(t); } }, tx('Als QR-Code')), h('button', { class: 'pri', onclick: () => { closeDlg(); toNfc(t); } }, tx('Auf NFC-Chip'))), h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen'))));
};

/* ================= Info ================= */
const VERSION = '2.1';
/* Impressum und Datenschutzerklärung liegen als eigene Dateien bei: impressum.html, datenschutz.html, dazu je Sprache impressum.en.html … */
async function legal(name, title) {
  const get = async f => { const r = await fetch(f); if (!r.ok) throw new Error(); return r.text(); }; let s; try { s = await get(Lang.cur === 'de' ? name + '.html' : `${name}.${Lang.cur}.html`); } catch (e) { s = await get(name + '.html'); }
  const b = h('div', { class: 'legal' }); b.innerHTML = s; ask(h('h2', {}, title), b, h('div', { class: 'row' }, h('button', { class: 'pri', onclick: closeDlg }, tx('Schließen')))); $('#dlg').scrollTop = 0;
}
const langSel = h('select', { onchange: e => { if (N && N.setLang) N.setLang(e.target.value); location.reload(); } }, h('option', { value: '' }, tx('Wie das Handy')), ...Object.entries(LANGS).map(([k, n]) => h('option', { value: k }, n))); langSel.value = LANGS[Lang.want] ? Lang.want : '';
const LIC = [tx('Zint 2.15 – Copyright © Robin Stuart und Mitwirkende, BSD-3-Clause. Für FNC1 an zweiter Stelle angepasst.'), tx('zxing-cpp – ZXing-Autoren und Mitwirkende, Apache-Lizenz 2.0.'), tx('zxing-wasm – Ze-Zheng Wu, MIT-Lizenz.'), tx('OpenPGP.js – OpenPGP.js-Mitwirkende, LGPL-3.0-Lizenz.'), tx('dosipas-ts – Théophile Helleboid, MIT-Lizenz (mit asn1-per-ts, MIT).'), tx('Feldaufbau der DB-Tickets nach uic-918-3, MIT-Lizenz.'), tx('Feldaufbau der Chipkarten nach parse-vdv-chipcard, Christian Zietz, MIT-Lizenz.'), tx('Bahnhofsnamen: Deutsche Bahn, Open Data, CC BY 4.0 (über db-stations).')].join('\n');
$('#p-info').append(h('h1', {}, tx('NFC QR Barcode')), h('p', {}, tx`Version ${VERSION}. QR-Codes, Barcodes, Fahrkarten und NFC in einer App.`), h('label', { class: 'f' }, tx('Sprache'), langSel), h('h2', {}, tx('Datenschutz')), h('p', {}, tx('Die App hat keine Internet-Berechtigung, führt keinen Verlauf und enthält weder Werbung noch Auswertung. Aufgehoben wird nur, was von Hand in der NFC-Datenbank gespeichert wird, und das verschlüsselt. Ein Kennwort merkt sie sich nur, wenn das eingeschaltet ist, und dann verschlüsselt über den Schlüsselspeicher von Android. Die Kamera läuft nur auf der Seite „Scannen“. NFC ist an, solange die App im Vordergrund ist, damit Android die Karte nicht an eine andere App gibt.')), h('p', {}, tx('Beim Teilen und beim Übernehmen in Kontakte oder Kalender bekommt die gewählte App den Inhalt. Eine dafür nötige Zwischendatei liegt im geschützten Bereich dieser App und wird beim nächsten Teilen oder beim nächsten Start gelöscht.')), h('div', { class: 'row' }, h('button', { onclick: () => legal('datenschutz', tx('Datenschutzerklärung')) }, tx('Datenschutzerklärung')), h('button', { onclick: () => legal('impressum', tx('Impressum')) }, tx('Impressum')), h('button', { onclick: nfcLog }, tx('NFC-Protokoll'))),
  h('h2', {}, tx('Verschlüsselte Inhalte')), h('p', {}, tx('QR-Codes und NFC-Einträge lassen sich mit einem Kennwort verschlüsseln (OpenPGP, AES-256). Lesen kann sie jede App, die OpenPGP mit Kennwort beherrscht. Wer das Kennwort vergisst, kommt nicht mehr an den Inhalt, auch der Entwickler kann dann nicht helfen. Für Notfalldaten ist das nichts, die müssen Ersthelfer ohne Kennwort lesen können.')),
  h('h2', {}, tx('Große Kontakte auf NFC')), h('p', {}, tx('NFC QR Barcode liest Typ 2, Typ 4 und Typ 5 blockweise direkt vom Chip, auch mit langen Längenangaben. Nach dem Schreiben wird der Inhalt gegengelesen. Damit Anschriften in den Kontakten mehrzeilig ankommen, zuerst diese App öffnen, dann den Chip auflegen und „In Kontakte übernehmen“ wählen.')),
  h('h2', {}, tx('Große Kontakte als QR-Code')), h('p', {}, tx('Was nicht in einen QR-Code passt, wird nach Norm auf bis zu 16 Codes verteilt. NFC QR Barcode setzt sie beim Scannen wieder zusammen. Viele andere Apps können das nicht und zeigen dann nur Bruchstücke.')),
  h('h2', {}, tx('Fahrkarten')), h('p', {}, tx('Die App liest Codes nach UIC 918.3 und UIC 918.9, auch dynamische, und auf der Seite „NFC“ eTicket-Chipkarten nach VDV-KA. Sie prüft keine Unterschrift und keine Echtheit und verändert keine Karte. Barcodes im VDV-Format der Verkehrsverbünde erkennt sie, kann den Inhalt aber ohne die Schlüssel des VDV eTicket Service nicht zeigen.')),
  h('h2', {}, tx('Was nicht geht')), h('p', {}, tx('SQRC, iQR und Frame QR gehören Denso Wave und sind nicht offengelegt. QR-Codes nach dem alten Modell 1 kann die App lesen, aber nicht erstellen. Einige seltene Zint-Codes lassen sich erstellen, aber nicht scannen, zum Beispiel Han Xin, DotCode, Grid Matrix, Ultracode und die Postcodes.')),
  h('h2', {}, tx('Quelltext')), h('p', {}, tx('Freie Software unter der GPL-3.0, ohne Gewähr. Quelltext und Fehlermeldungen: github.com/bahnrat/NFC-QR-Barcode-ReaderAndWriter')),
  h('h2', {}, tx('Verwendete Bibliotheken')), h('p', { class: 'txt' }, LIC), h('p', { class: 'meta' }, tx('QR Code ist eine eingetragene Marke von DENSO WAVE INCORPORATED.')));

/* ================= Start ================= */
let zxReady = false;
const zxLoad = ZXingWASM.prepareZXingModule({ overrides: { locateFile: p => p.endsWith('.wasm') ? 'zxing_reader.wasm' : p }, fireImmediately: true }).then(() => { zxReady = true; });
zxLoad.catch(e => camMsg(tx('Der Leser konnte nicht geladen werden: ') + e.message));
const zLoad = ZintModule().then(m => { Core.useZint(m); setAdv(N && N.advanced && N.advanced(), true); setSym(58, 'text'); });
go('home'); Promise.all([zxLoad, zLoad]).then(() => { document.body.dataset.ready = '1'; window.onIncoming(); });
