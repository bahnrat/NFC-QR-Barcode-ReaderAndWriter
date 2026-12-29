/* NFC-Datenbank: gelesene Inhalte von Hand aufheben und später auf Chips schreiben. Gespeichert wird nur in der App (Box.java), immer verschlüsselt;
   mit Kennwort kommt OpenPGP darüber. Von selbst landet hier nichts. */
const Box = (() => {
  const MAX = 100, LIMIT = 2e6; let items = null, pw = '', cur = null, away = 0, line = Promise.resolve();
  const raw = () => N && N.boxLoad ? N.boxLoad() : (Box.mem || ''), store = s => N && N.boxSave ? N.boxSave(s) : (Box.mem = s, true);
  /* 'offen', 'zu' (Kennwort nötig) oder 'defekt' */
  function state() {
    if (items) return 'offen'; const s = raw(); if (s === '!') return 'defekt'; if (s.startsWith('PGP:')) return 'zu';
    try { items = s ? JSON.parse(s).items : []; return 'offen'; } catch (e) { return 'defekt'; }
  }
  async function unlock(p) { const d = await Pgp.decrypt(Pgp.armor(Core.b64dec(raw().slice(4))), p); items = JSON.parse(Core.decodeText(d.bytes)).items; pw = p; }
  function shut() { if (pw) { items = null; pw = ''; cur = null; if (page === 'box') { closeDlg(); draw(); } } }
  /* Änderungen nacheinander; erst wenn gespeichert ist, gilt der neue Stand */
  const put = (change, p) => line = line.then(async () => {
    if (!items) { toast(tx('Die Datenbank hat sich inzwischen geschlossen')); return false; } const use = p == null ? pw : p, next = change(items.slice()), s = JSON.stringify({ v: 1, items: next });
    if (next.length > MAX || s.length > LIMIT) { toast(tx('Die Datenbank ist voll')); return false; }
    let out = !next.length && !use ? '' : s; if (use) out = 'PGP:' + Core.b64enc(await Pgp.encrypt({ text: s }, use, true));
    if (!store(out)) { toast(tx('Speichern in der Datenbank hat nicht geklappt')); return false; } items = next; pw = use; return true;
  }).catch(() => { toast(tx('Speichern in der Datenbank hat nicht geklappt')); return false; });

  const rc = r => { const d = Core.describe(r); return { rec: r, title: d.title, sub: kb(d.size) }; };
  const list = it => Core.parseNdef(Core.b64dec(it.nd)), bytes = it => it.nd ? Core.b64dec(it.nd).length : U(it.x).length;
  const day = t => new Date(t).toLocaleDateString(Lang.loc, { day: '2-digit', month: '2-digit', year: 'numeric' });
  function guess(it) {
    let t = it.x, title = tx('Text'); if (it.nd) { const d = Core.describe(list(it)[0]); t = d.pgp ? '' : d.text; title = d.pgp ? tx('Verschlüsselte Nachricht') : d.title; } if (!t) return title;
    const c = Core.classify(t); if (c.kind === 'vcard' && c.cards.length) return c.cards.length === 1 ? c.cards[0].name || tx('Kontakt') : c.cards.length + tx(' Kontakte'); if (c.kind === 'wifi') return tx('WLAN ') + c.ssid; if (c.kind !== 'text' && c.kind !== 'url' && c.label) return c.label;
    const s = t.trim().split(/\r?\n/)[0]; return s.length > 40 ? s.slice(0, 39) + '…' : s || title;
  }
  const kindOf = it => { if (it.nd) { const l = list(it); return l.length > 1 ? l.length + tx(' Einträge') : Core.describe(l[0]).title; } return Core.classify(it.x).label || tx('Text'); };

  /* Kennwortfrage; then läuft, sobald die Datenbank offen ist */
  function open(then) {
    const s = state(); if (s === 'offen') return then(); if (s === 'defekt') { go('box'); return; }
    const f = h('input', { type: Mem.show() ? 'text' : 'password', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' }), er = h('p', { class: 'err', role: 'alert' }), b = h('button', { class: 'pri' }, tx('Öffnen'));
    b.onclick = async () => { if (!f.value) return; b.disabled = true; er.textContent = ''; try { await unlock(f.value); closeDlg(); then(); } catch (e) { er.textContent = tx('Das Kennwort stimmt nicht.'); b.disabled = false; f.select(); } };
    f.onkeydown = e => { if (e.key === 'Enter') b.click(); }; ask(h('h2', {}, tx('NFC-Datenbank öffnen')), h('label', { class: 'f' }, tx('Kennwort der Datenbank'), f), er, h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen')), b));
  }
  function name(title, val, ok) {
    const i = h('input', { type: 'text', value: val, maxlength: 60 }), b = h('button', { class: 'pri', onclick: () => { const v = i.value.trim(); if (v) { closeDlg(); ok(v); } else i.focus(); } }, tx('Speichern')); i.onkeydown = e => { if (e.key === 'Enter') b.click(); };
    ask(h('h2', {}, title), h('label', { class: 'f' }, tx('Name'), i), h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen')), b)); i.select();
  }
  /* it: {nd} mit der NDEF-Nachricht eines Chips oder {x} mit dem Text eines Codes */
  const add = it => open(() => name(tx('In NFC-Datenbank speichern'), guess(it), async n => { if (await put(l => [{ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n, t: Date.now(), ...it }, ...l])) toast(tx('In der NFC-Datenbank gespeichert')); if (page === 'box') draw(); }));
  const change = (id, f) => put(l => l.map(x => x.id === id ? { ...x, ...f(x) } : x)).then(() => draw());
  const btn = it => h('button', { onclick: () => add(it) }, tx('In NFC-Datenbank'));

  function write(it) { if (!it.nd) return toNfc(it.x); recs = list(it).map(rc); done = null; armed = false; needFmt = false; mayFormat = false; nerr = ''; nmode = 'write'; go('nfc'); }
  /* Aus der geöffneten Datenbank heraus bearbeitet: zurück an dieselbe Stelle */
  function editing(text) {
    const it = page === 'box' && items && items.find(x => x.id === cur); if (!it) return null;
    return t => change(it.id, x => { if (!x.nd) return { x: t, t: Date.now() }; const l = list(x), i = l.findIndex(r => isVc(r) && Core.decodeText(r.payload) === text); if (i < 0) return {}; l[i] = mkRec('vcf', { bytes: U(t) }).rec; return { nd: Core.b64enc(Core.buildNdef(l)), t: Date.now() }; });
  }
  /* Neues Kennwort zweimal abfragen; todo bekommt es und läuft, solange der Dialog noch steht */
  function newPw(title, text, label, todo, no) {
    const T = Mem.show() ? 'text' : 'password', f = () => h('input', { type: T, autocomplete: 'new-password', autocapitalize: 'none', spellcheck: 'false' }), a = f(), b = f(), er = h('p', { class: 'err', role: 'alert' });
    const ok = h('button', { class: 'pri', onclick: async () => { if (a.value.length < 8) { er.textContent = tx('Bitte mindestens 8 Zeichen.'); return; } if (a.value !== b.value) { er.textContent = tx('Die beiden Eingaben sind verschieden.'); return; } ok.disabled = true; er.textContent = ''; try { await todo(a.value); } catch (e) { toast(tx('Das hat nicht geklappt')); } closeDlg(); } }, label);
    ask(h('h2', {}, title), h('p', {}, text), h('label', { class: 'f' }, tx('Kennwort'), a), h('label', { class: 'f' }, tx('Noch einmal'), b), er, h('div', { class: 'row' }, h('button', { onclick: () => { closeDlg(); if (no) no(); } }, tx('Abbrechen')), ok));
  }
  const protect = () => newPw(tx('Datenbank mit Kennwort schützen'), tx('Ohne dieses Kennwort kommt niemand mehr an die Datenbank, auch du nicht. Es wird nirgends gemerkt.'), tx('Schützen'), async p => { const r = await put(l => l, p); draw(); if (r) toast(tx('Die Datenbank ist jetzt mit Kennwort geschützt')); }, draw);

  /* Sicherung: alle Einträge in einer Datei, als gewöhnliche OpenPGP-Nachricht mit Kennwort */
  const backup = () => newPw(tx('Datenbank sichern'), tx`${items.length === 1 ? tx('Der Eintrag kommt') : tx`Alle ${items.length} Einträge kommen`} in eine Datei, verschlüsselt mit diesem Kennwort. Ohne das Kennwort ist die Sicherung wertlos, also gut aufheben.`, tx('Sichern'), async p => {
    const d = new Date(), z = x => String(x).padStart(2, '0'), s = JSON.stringify({ art: 'NFC QR Barcode Datenbank', v: 1, items }); save(tx`NFC-Datenbank ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.pgp`, 'application/octet-stream', U(await Pgp.encrypt({ text: s }, p)));
  });
  /* Nur annehmen, was wirklich ein Eintrag ist; Kennungen neu vergeben */
  function valid(t) {
    let o; try { o = JSON.parse(t); } catch (e) { return null; } if (!o || !Array.isArray(o.items)) return null;
    return o.items.map(x => { if (!x || typeof x.n !== 'string') return null; const r = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), n: x.n.slice(0, 60) || tx('Ohne Namen'), t: Number.isFinite(x.t) && Math.abs(x.t) < 8e15 ? x.t : Date.now() };
      if (typeof x.x === 'string' && x.x) return { ...r, x: x.x }; if (typeof x.nd !== 'string') return null; try { const l = Core.parseNdef(Core.b64dec(x.nd)); if (!l.length) return null; l.forEach(Core.describe); return { ...r, nd: x.nd }; } catch (e) { return null; } });
  }
  async function restore() {
    const f = await pickFile('*/*'); if (!f) return; const t = f.bytes.length < 8e6 ? Core.decodeText(f.bytes) : ''; if (!Pgp.is(t)) return ask(h('h2', {}, tx('Keine Sicherung')), h('p', {}, tx('Diese Datei ist keine Sicherung der Datenbank.')), h('div', { class: 'row' }, h('button', { class: 'pri', onclick: closeDlg }, tx('Schließen'))));
    const i = h('input', { type: Mem.show() ? 'text' : 'password', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' }), er = h('p', { class: 'err', role: 'alert' }), b = h('button', { class: 'pri' }, tx('Wiederherstellen'));
    b.onclick = async () => {
      if (!i.value) return; b.disabled = true; er.textContent = ''; let d; try { d = await Pgp.decrypt(t, i.value); } catch (e) { er.textContent = tx('Das Kennwort stimmt nicht, oder die Datei ist beschädigt.'); b.disabled = false; i.select(); return; }
      const all = valid(Core.decodeText(d.bytes)); if (!all) { er.textContent = tx('Das ist eine verschlüsselte Datei, aber keine Sicherung der Datenbank.'); b.disabled = false; return; }
      const good = all.filter(Boolean); let n = 0; const r = await put(l => { const have = new Set(l.map(x => JSON.stringify([x.n, x.x, x.nd]))), add = good.filter(x => { const k = JSON.stringify([x.n, x.x, x.nd]); return !have.has(k) && have.add(k); }); n = add.length; return [...l, ...add].sort((a, b) => b.t - a.t); });
      closeDlg(); draw(); if (r) toast(tx`${n} ${n === 1 ? tx('Eintrag') : tx('Einträge')} wiederhergestellt` + (good.length > n ? tx`, ${good.length - n} schon vorhanden` : '') + (all.length > good.length ? tx`, ${all.length - good.length} unlesbar` : ''));
    };
    i.onkeydown = e => { if (e.key === 'Enter') b.click(); }; open(() => ask(h('h2', {}, tx('Datenbank wiederherstellen')), h('p', {}, tx('Die Einträge kommen zu den vorhandenen dazu, nichts wird überschrieben.')), h('label', { class: 'f' }, tx('Kennwort der Sicherung'), i), er, h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen')), b)));
  }
  /* Dateiname beim Speichern: aus der Datenbank heraus der Name des Eintrags */
  const fname = () => { const it = page === 'box' && items && items.find(x => x.id === cur); return it && it.n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^[. ]+|[. ]+$/g, '') || tx('Inhalt'); };
  const wipe = () => ask(h('h2', {}, tx('Ganze Datenbank löschen?')), h('p', {}, tx('Alle Einträge sind danach weg. Das lässt sich nicht rückgängig machen.')), h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen')), h('button', { class: 'pri', onclick: () => { closeDlg(); if (store('')) { items = null; pw = ''; cur = null; } else toast(tx('Löschen hat nicht geklappt')); draw(); } }, tx('Alles löschen'))));

  function draw() {
    const B = $('#p-box'), s = state(), k = [h('h1', {}, tx('NFC-Datenbank'))], it = s === 'offen' && items.find(x => x.id === cur);
    if (!it) k.push(h('div', { class: 'row' }, h('button', { onclick: () => Box.back() }, tx('Zurück zu „Schreiben“'))));
    if (s === 'defekt') k.push(h('p', { class: 'err' }, tx('Die Datenbank lässt sich auf diesem Handy nicht öffnen. Hilft auch ein Neustart nicht, bleibt nur, sie zu löschen.')), h('div', { class: 'row' }, h('button', { onclick: wipe }, tx('Datenbank löschen'))));
    else if (s === 'zu') k.push(h('p', {}, tx('Die Datenbank ist mit einem Kennwort geschützt.')), h('div', { class: 'row' }, h('button', { class: 'pri', onclick: () => open(draw) }, tx('Öffnen'))), h('p', { class: 'hint' }, tx('Kennwort vergessen? Dann lässt sie sich nur noch löschen.')), h('div', { class: 'row' }, h('button', { onclick: wipe }, tx('Datenbank löschen'))));
    else if (it) {
      k.push(h('div', { class: 'row' }, h('button', { onclick: () => { cur = null; draw(); } }, tx('Zurück zur Liste'))), h('h2', {}, it.n), h('p', { class: 'meta' }, `${kindOf(it)}, ${kb(bytes(it))}, ${day(it.t)}`),
        h('div', { class: 'row' }, h('button', { class: 'pri', onclick: () => write(it) }, tx('Auf Chip schreiben')), h('button', { onclick: () => name(tx('Umbenennen'), it.n, n => change(it.id, () => ({ n }))) }, tx('Umbenennen')), h('button', { onclick: () => ask(h('h2', {}, tx('Eintrag löschen?')), h('p', {}, it.n), h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen')), h('button', { class: 'pri', onclick: () => { closeDlg(); put(l => l.filter(x => x.id !== it.id)).then(r => { if (r) cur = null; draw(); }); } }, tx('Löschen')))) }, tx('Löschen'))));
      if (it.nd) k.push(...recCards(list(it))); else { const c = Core.classify(it.x), b = U(it.x); k.push(h('article', { class: 'res' }, h('h2', {}, c.label), c.kind === 'pgp' ? pgpView(it.x) : [contentView(it.x, b, c, true), actions(it.x, b, c, true)])); }
    } else {
      cur = null; if (!items.length) k.push(h('p', {}, tx('Noch leer. Nach dem Lesen eines Chips oder Codes auf „In NFC-Datenbank“ tippen. Von hier lässt sich der Inhalt jederzeit auf neue Chips schreiben.')));
      for (const x of items) k.push(h('div', { class: 'item' }, h('div', {}, x.n, h('small', {}, `${kindOf(x)}, ${kb(bytes(x))}, ${day(x.t)}`)), h('button', { 'aria-label': x.n + tx(' öffnen'), onclick: () => { cur = x.id; draw(); $('main').scrollTop = 0; } }, tx('Öffnen'))));
      const c = h('input', { type: 'checkbox' }); c.checked = !!pw; c.onchange = () => { if (c.checked) return protect(); put(l => l, '').then(r => { if (r) toast(tx('Der Kennwortschutz ist aus')); draw(); }); };
      k.push(h('div', { class: 'exp' }, h('label', { class: 'ck' }, c, h('span', {}, tx('Mit Kennwort schützen'), h('small', {}, pw ? tx('Schließt sich beim Beenden der App und wenn sie über eine Minute im Hintergrund ist.') : tx('Fragt beim Öffnen der Datenbank nach einem eigenen Kennwort.'))))));
      k.push(h('div', { class: 'row' }, items.length > 0 && h('button', { onclick: backup }, tx('Datenbank sichern')), h('button', { onclick: restore }, tx('Wiederherstellen'))));
      if (pw || items.length) k.push(h('div', { class: 'row' }, pw && h('button', { onclick: shut }, tx('Jetzt abschließen')), items.length && h('button', { onclick: wipe }, tx('Alles löschen'))));
      k.push(h('p', { class: 'hint' }, tx('Die Datenbank liegt nur auf diesem Handy und ist immer verschlüsselt. Beim Deinstallieren der App ist sie weg. „Datenbank sichern“ legt vorher alles in eine Datei, auch für ein neues Handy.')));
    }
    B.replaceChildren(...k.filter(Boolean));
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else if (away && Date.now() - away > 60000) shut(); });
  const entry = () => h('button', { class: 'dbb', onclick: () => go('box') }, h('strong', {}, tx('NFC-Datenbank')), h('small', {}, tx('Gespeicherten Datensatz auf Tag schreiben')));
  return { btn, entry, draw, editing, fname, back: () => { if (page !== 'box') return false; if (cur) { cur = null; draw(); } else { nmode = 'write'; go('nfc'); } return true; }, enter: () => { cur = null; draw(); } };
})();
