/* Ablage: gelesene Inhalte von Hand aufheben und später auf Chips schreiben. Gespeichert wird nur in der App (Box.java), immer verschlüsselt;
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
    if (!items) return false; const use = p == null ? pw : p, next = change(items.slice()), s = JSON.stringify({ v: 1, items: next });
    if (next.length > MAX || s.length > LIMIT) { toast('Die Ablage ist voll'); return false; }
    let out = !next.length && !use ? '' : s; if (use) out = 'PGP:' + Core.b64enc(await Pgp.encrypt({ text: s }, use, true));
    if (!store(out)) { toast('Speichern in der Ablage hat nicht geklappt'); return false; } items = next; pw = use; return true;
  }).catch(() => { toast('Speichern in der Ablage hat nicht geklappt'); return false; });

  const rc = r => { const d = Core.describe(r); return { rec: r, title: d.title, sub: kb(d.size) }; };
  const list = it => Core.parseNdef(Core.b64dec(it.nd)), bytes = it => it.nd ? Core.b64dec(it.nd).length : U(it.x).length;
  const day = t => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  function guess(it) {
    let t = it.x, title = 'Text'; if (it.nd) { const d = Core.describe(list(it)[0]); t = d.pgp ? '' : d.text; title = d.pgp ? 'Verschlüsselte Nachricht' : d.title; } if (!t) return title;
    const c = Core.classify(t); if (c.kind === 'vcard' && c.cards.length) return c.cards.length === 1 ? c.cards[0].name || 'Kontakt' : c.cards.length + ' Kontakte'; if (c.kind === 'wifi') return 'WLAN ' + c.ssid; if (c.kind !== 'text' && c.kind !== 'url' && c.label) return c.label;
    const s = t.trim().split(/\r?\n/)[0]; return s.length > 40 ? s.slice(0, 39) + '…' : s || title;
  }
  const kindOf = it => { if (it.nd) { const l = list(it); return l.length > 1 ? l.length + ' Einträge' : Core.describe(l[0]).title; } return Core.classify(it.x).label || 'Text'; };

  /* Kennwortfrage; then läuft, sobald die Ablage offen ist */
  function open(then) {
    const s = state(); if (s === 'offen') return then(); if (s === 'defekt') { go('box'); return; }
    const f = h('input', { type: Mem.show() ? 'text' : 'password', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' }), er = h('p', { class: 'err', role: 'alert' }), b = h('button', { class: 'pri' }, 'Öffnen');
    b.onclick = async () => { if (!f.value) return; b.disabled = true; er.textContent = ''; try { await unlock(f.value); closeDlg(); then(); } catch (e) { er.textContent = 'Das Kennwort stimmt nicht.'; b.disabled = false; f.select(); } };
    f.onkeydown = e => { if (e.key === 'Enter') b.click(); }; ask(h('h2', {}, 'Ablage öffnen'), h('label', { class: 'f' }, 'Kennwort der Ablage', f), er, h('div', { class: 'row' }, h('button', { onclick: closeDlg }, 'Abbrechen'), b));
  }
  function name(title, val, ok) {
    const i = h('input', { type: 'text', value: val, maxlength: 60 }), b = h('button', { class: 'pri', onclick: () => { const v = i.value.trim(); if (v) { closeDlg(); ok(v); } else i.focus(); } }, 'Speichern'); i.onkeydown = e => { if (e.key === 'Enter') b.click(); };
    ask(h('h2', {}, title), h('label', { class: 'f' }, 'Name', i), h('div', { class: 'row' }, h('button', { onclick: closeDlg }, 'Abbrechen'), b)); i.select();
  }
  /* it: {nd} mit der NDEF-Nachricht eines Chips oder {x} mit dem Text eines Codes */
  const add = it => open(() => name('In die Ablage legen', guess(it), async n => { if (await put(l => [{ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n, t: Date.now(), ...it }, ...l])) toast('Liegt in der Ablage'); if (page === 'box') draw(); }));
  const change = (id, f) => put(l => l.map(x => x.id === id ? { ...x, ...f(x) } : x)).then(() => draw());
  const btn = it => h('button', { onclick: () => add(it) }, 'In Ablage');

  function write(it) { if (!it.nd) return toNfc(it.x); recs = list(it).map(rc); done = null; armed = false; needFmt = false; mayFormat = false; nerr = ''; nmode = 'write'; go('nfc'); }
  /* Aus der geöffneten Ablage heraus bearbeitet: zurück an dieselbe Stelle */
  function editing(text) {
    const it = page === 'box' && items && items.find(x => x.id === cur); if (!it) return null;
    return t => change(it.id, x => { if (!x.nd) return { x: t, t: Date.now() }; const l = list(x), i = l.findIndex(r => isVc(r) && Core.decodeText(r.payload) === text); if (i < 0) return {}; l[i] = mkRec('vcf', { bytes: U(t) }).rec; return { nd: Core.b64enc(Core.buildNdef(l)), t: Date.now() }; });
  }
  function protect() {
    const T = Mem.show() ? 'text' : 'password', a = h('input', { type: T, autocomplete: 'new-password', autocapitalize: 'none', spellcheck: 'false' }), b = h('input', { type: T, autocomplete: 'new-password', autocapitalize: 'none', spellcheck: 'false' }), er = h('p', { class: 'err', role: 'alert' });
    const ok = h('button', { class: 'pri', onclick: async () => { if (a.value.length < 8) { er.textContent = 'Bitte mindestens 8 Zeichen.'; return; } if (a.value !== b.value) { er.textContent = 'Die beiden Eingaben sind verschieden.'; return; } ok.disabled = true; const r = await put(l => l, a.value); closeDlg(); draw(); if (r) toast('Die Ablage ist jetzt mit Kennwort geschützt'); } }, 'Schützen');
    ask(h('h2', {}, 'Ablage mit Kennwort schützen'), h('p', {}, 'Ohne dieses Kennwort kommt niemand mehr an die Ablage, auch du nicht. Es wird nirgends gemerkt.'), h('label', { class: 'f' }, 'Kennwort', a), h('label', { class: 'f' }, 'Noch einmal', b), er, h('div', { class: 'row' }, h('button', { onclick: () => { closeDlg(); draw(); } }, 'Abbrechen'), ok));
  }
  const wipe = () => ask(h('h2', {}, 'Ganze Ablage löschen?'), h('p', {}, 'Alle Einträge sind danach weg. Das lässt sich nicht rückgängig machen.'), h('div', { class: 'row' }, h('button', { onclick: closeDlg }, 'Abbrechen'), h('button', { class: 'pri', onclick: () => { closeDlg(); if (store('')) { items = null; pw = ''; cur = null; } else toast('Löschen hat nicht geklappt'); draw(); } }, 'Alles löschen')));

  function draw() {
    const B = $('#p-box'), s = state(), k = [h('h1', {}, 'Ablage')], it = s === 'offen' && items.find(x => x.id === cur);
    if (s === 'defekt') k.push(h('p', { class: 'err' }, 'Die Ablage lässt sich auf diesem Handy nicht öffnen. Hilft auch ein Neustart nicht, bleibt nur, sie zu löschen.'), h('div', { class: 'row' }, h('button', { onclick: wipe }, 'Ablage löschen')));
    else if (s === 'zu') k.push(h('p', {}, 'Die Ablage ist mit einem Kennwort geschützt.'), h('div', { class: 'row' }, h('button', { class: 'pri', onclick: () => open(draw) }, 'Öffnen')), h('p', { class: 'hint' }, 'Kennwort vergessen? Dann lässt sie sich nur noch löschen.'), h('div', { class: 'row' }, h('button', { onclick: wipe }, 'Ablage löschen')));
    else if (it) {
      k.push(h('div', { class: 'row' }, h('button', { onclick: () => { cur = null; draw(); } }, 'Zurück zur Liste')), h('h2', {}, it.n), h('p', { class: 'meta' }, `${kindOf(it)}, ${kb(bytes(it))}, ${day(it.t)}`),
        h('div', { class: 'row' }, h('button', { class: 'pri', onclick: () => write(it) }, 'Auf Chip schreiben'), h('button', { onclick: () => name('Umbenennen', it.n, n => change(it.id, () => ({ n }))) }, 'Umbenennen'), h('button', { onclick: () => ask(h('h2', {}, 'Eintrag löschen?'), h('p', {}, it.n), h('div', { class: 'row' }, h('button', { onclick: closeDlg }, 'Abbrechen'), h('button', { class: 'pri', onclick: () => { closeDlg(); put(l => l.filter(x => x.id !== it.id)).then(r => { if (r) cur = null; draw(); }); } }, 'Löschen'))) }, 'Löschen')));
      if (it.nd) k.push(...recCards(list(it))); else { const c = Core.classify(it.x), b = U(it.x); k.push(h('article', { class: 'res' }, h('h2', {}, c.label), c.kind === 'pgp' ? pgpView(it.x) : [contentView(it.x, b, c, true), actions(it.x, b, c, true)])); }
    } else {
      cur = null; if (!items.length) k.push(h('p', {}, 'Noch leer. Nach dem Lesen eines Chips oder Codes auf „In Ablage“ tippen. Von hier lässt sich der Inhalt jederzeit auf neue Chips schreiben.'));
      for (const x of items) k.push(h('div', { class: 'item' }, h('div', {}, x.n, h('small', {}, `${kindOf(x)}, ${kb(bytes(x))}, ${day(x.t)}`)), h('button', { 'aria-label': x.n + ' öffnen', onclick: () => { cur = x.id; draw(); $('main').scrollTop = 0; } }, 'Öffnen')));
      const c = h('input', { type: 'checkbox' }); c.checked = !!pw; c.onchange = () => { if (c.checked) return protect(); put(l => l, '').then(r => { if (r) toast('Der Kennwortschutz ist aus'); draw(); }); };
      k.push(h('div', { class: 'exp' }, h('label', { class: 'ck' }, c, h('span', {}, 'Mit Kennwort schützen', h('small', {}, pw ? 'Schließt sich beim Beenden der App und wenn sie über eine Minute im Hintergrund ist.' : 'Fragt beim Öffnen der Ablage nach einem eigenen Kennwort.')))));
      if (pw || items.length) k.push(h('div', { class: 'row' }, pw && h('button', { onclick: shut }, 'Jetzt abschließen'), items.length && h('button', { onclick: wipe }, 'Alles löschen')));
      k.push(h('p', { class: 'hint' }, 'Die Ablage liegt nur auf diesem Handy und ist immer verschlüsselt. Beim Deinstallieren der App ist sie weg, Wichtiges deshalb zusätzlich mit „Speichern“ als Datei sichern.'));
    }
    B.replaceChildren(...k.filter(Boolean));
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else if (away && Date.now() - away > 60000) shut(); });
  return { btn, draw, editing, back: () => { if (page !== 'box' || !cur) return false; cur = null; draw(); return true; }, enter: () => { cur = null; draw(); } };
})();
