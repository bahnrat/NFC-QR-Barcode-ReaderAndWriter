'use strict';
/* Drucken: zeichnet A4-Seiten als PDF aus Flächen (nicht als Bild), damit die Breite auf den Millimeter stimmt. Den Rest erledigt Android. */
const Druck = (() => {
  const PW = 210, PH = 297, RAND = 10, GAP = 5, CAP = 5, PT = 72 / 25.4, f2 = n => +n.toFixed(3);
  /* Zerlegt ein Bild in Rechtecke je Farbe; gleiche Zeilen werden zusammengefasst. bg = Hintergrund, der frei bleibt */
  function shapes(r, bg) {
    const p = new Uint32Array(r.rgba.buffer.slice(r.rgba.byteOffset, r.rgba.byteOffset + 4 * r.w * r.h)), W = r.w, H = r.h, m = new Map(); let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let y = 0; y < H; ) {
      let n = 1; same: while (y + n < H) { for (let x = 0; x < W; x++) if (p[(y + n) * W + x] !== p[y * W + x]) break same; n++; }
      for (let x = 0; x < W; ) { const c = p[y * W + x]; let e = x + 1; while (e < W && p[y * W + e] === c) e++;
        if (c !== bg) { if (!m.has(c)) m.set(c, []); m.get(c).push(`${x} ${H - y - n} ${e - x} ${n} re`); x0 = Math.min(x0, x); x1 = Math.max(x1, e); y0 = Math.min(y0, y); y1 = Math.max(y1, y + n); }
        x = e; }
      y += n;
    }
    return { w: W, h: H, m, x0, x1, y0, y1 };
  }
  const rgb = c => [c & 255, c >> 8 & 255, c >> 16 & 255].map(v => f2(v / 255)).join(' '), pack = s => { const v = [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)); return (255 << 24 | v[2] << 16 | v[1] << 8 | v[0]) >>> 0; };
  const draw = (s, bg) => (bg !== 0xffffffff ? `${rgb(bg)} rg 0 0 ${s.w} ${s.h} re f\n` : '') + [...s.m].map(([c, l]) => `${rgb(c)} rg\n${l.join('\n')}\nf\n`).join('');
  /* Beschriftung als Flächen: So geht jede Schrift, die das Handy kennt */
  function label(t) {
    const c = document.createElement('canvas'), F = '64px sans-serif'; let q = c.getContext('2d'); q.font = F; c.width = Math.min(4000, Math.ceil(q.measureText(t).width) + 8); c.height = 88; q = c.getContext('2d', { willReadFrequently: true });
    q.fillStyle = '#fff'; q.fillRect(0, 0, c.width, c.height); q.fillStyle = '#000'; q.font = F; q.fillText(t, 4, 66); const d = q.getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) { const v = d[i] < 128 ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    return shapes({ w: c.width, h: c.height, rgba: d }, 0xffffffff);
  }
  /* Aufteilung: w = Breite des Codes ohne hellen Rand in mm */
  /* Manche Drucker verkleinern jede Seite etwas. f gleicht das aus: Die Seite wird um f vergrößert, der Rand wächst mit, damit nichts abgeschnitten wird */
  const rand = f => Math.max(RAND, PH / 2 * (1 - 1 / f) + 4), LINE = 150, factor = m => m >= 130 && m <= 165 ? LINE / m : 1;
  function plan(codes, w, cap, f = 1) {
    const R = rand(f);
    const k = w / Math.max(...codes.map(s => s.x1 - s.x0)), cw = Math.max(...codes.map(s => s.w)) * k, ch = Math.max(...codes.map(s => s.h)) * k + (cap ? CAP : 0);
    const cols = Math.floor((PW - 2 * R + GAP) / (cw + GAP) + 1e-6), rows = Math.floor((PH - 2 * R + GAP) / (ch + GAP) + 1e-6); return { k, cw, ch, cols, rows, per: Math.max(0, cols * rows) };
  }
  const zip = async b => { if (typeof CompressionStream === 'undefined') return null; return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); };
  /* codes: Ergebnis von shapes; caps: Beschriftung je Code ('' = keine); n = Anzahl je Code */
  async function pdf(codes, caps, w, n, bg, f = 1) {
    const hasCap = caps.some(Boolean), g = plan(codes, w, hasCap, f), R = rand(f); if (!g.per) throw new Error(tx('So breit passt der Code nicht auf das Blatt.'));
    const out = [], pos = []; let len = 0; const add = b => { if (typeof b === 'string') b = Core.utf8(b); out.push(b); len += b.length; }, obj = (i, s) => { pos[i] = len; add(`${i} 0 obj\n${s}\nendobj\n`); };
    const stream = async (i, dict, s) => { const raw = Core.utf8(s), z = await zip(raw), b = z || raw; pos[i] = len; add(`${i} 0 obj\n<<${dict}/Length ${b.length}${z ? '/Filter/FlateDecode' : ''}>>\nstream\n`); add(b); add('\nendstream\nendobj\n'); };
    add('%PDF-1.4\n'); add(new Uint8Array([37, 226, 227, 207, 211, 10])); let id = 3; const names = [], form = async (nm, s, b) => { const i = id++; await stream(i, `/Type/XObject/Subtype/Form/BBox[-1 -1 ${s.w + 1} ${s.h + 1}]/Resources<<>>`, draw(s, b)); names.push(`/${nm} ${i} 0 R`); };
    const L = caps.map(c => c ? label(c) : null); for (let i = 0; i < codes.length; i++) { await form('C' + i, codes[i], bg); if (L[i]) await form('T' + i, L[i], 0xffffffff); }
    const all = []; for (let c = 0; c < n; c++) codes.forEach((_, i) => all.push(i)); const kids = [], cols = Math.min(g.cols, all.length), left = (PW - cols * g.cw - (cols - 1) * GAP) / 2;
    const put = (nm, x, y, k) => `q ${f2(k * PT * 1000) / 1000} 0 0 ${f2(k * PT * 1000) / 1000} ${f2(x * PT)} ${f2((PH - y) * PT)} cm /${nm} Do Q\n`; // x, y = linke untere Ecke in mm von oben links
    for (let a = 0; a < all.length; a += g.per) {
      let s = ''; all.slice(a, a + g.per).forEach((i, j) => { const X = left + (j % cols) * (g.cw + GAP), Y = R + Math.floor(j / cols) * (g.ch + GAP), c = codes[i], w1 = c.w * g.k, h1 = c.h * g.k; s += put('C' + i, X + (g.cw - w1) / 2, Y + h1, g.k);
        const t = L[i]; if (t) { const tk = Math.min(4.4 / t.h, g.cw / t.w); s += put('T' + i, X + (g.cw - t.w * tk) / 2, Y + h1 + CAP, tk); } });
      const ci = id++, pi = id++; await stream(ci, '', f === 1 ? s : `q ${f.toFixed(5)} 0 0 ${f.toFixed(5)} ${f2((1 - f) * PW / 2 * PT)} ${f2((1 - f) * PH / 2 * PT)} cm\n${s}Q\n`); obj(pi, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${f2(PW * PT)} ${f2(PH * PT)}]/Contents ${ci} 0 R/Resources<</XObject<<${names.join('')}>>>>>>`); kids.push(pi + ' 0 R');
    }
    obj(1, '<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None>>>>'); obj(2, `<</Type/Pages/Count ${kids.length}/Kids[${kids.join(' ')}]>>`);
    const x = len; add(`xref\n0 ${id}\n0000000000 65535 f \n` + Array.from({ length: id - 1 }, (_, i) => String(pos[i + 1]).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${id}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`);
    return { bytes: Core.concat(...out), pages: kids.length };
  }
  /* Prüfblatt: eine Linie von 150 mm mit Strichen an den Enden */
  const ruler = () => pdf([{ w: LINE * 10, h: 80, m: new Map([[0xff000000, [`0 38 ${LINE * 10} 4 re`, '0 0 4 80 re', `${LINE * 10 - 4} 0 4 80 re`]]]), x0: 0, x1: LINE * 10, y0: 0, y1: 80 }], [tx`Diese Linie soll ${LINE} mm lang sein, von Außenkante zu Außenkante.`], LINE, 1, 0xffffffff);
  const send = (name, d) => { if (!N) dl(name + '.pdf', 'application/pdf', d.bytes); else if (!N.print(name, Core.b64enc(d.bytes), d.pages)) toast(tx('Drucken ist auf diesem Gerät nicht möglich')); };
  let lastW = '', calMem = '';
  const cal = v => { const has = N && N.printCal; if (v == null) return has ? N.printCal() : calMem; if (has) N.setPrintCal(v); else calMem = v; };
  /* rs: Ergebnisse von Core.encode, bg: Hintergrundfarbe #RRGGBB, sharing: PDF teilen statt drucken */
  function open(rs, name, bg, sharing) {
    const b = pack(bg || '#FFFFFF'), codes = rs.map(r => shapes(r, b)), mod = Math.max(...rs.map(r => r.cols)), flat = codes[0].h < codes[0].w / 2;
    const std = Math.min(180, Math.max(30, Math.ceil(mod * (flat ? .33 : .5)))), num = (v, max) => h('input', { type: 'number', inputmode: 'decimal', min: 1, max, value: v });
    const w = num(parseFloat(lastW) >= mod * .3 ? lastW : std, 190), n = num(1, 500), t = h('input', { type: 'text', maxlength: 60 }), info = h('p', { class: 'hint' }), er = h('p', { class: 'err' }), ok = h('button', { class: 'pri' }, sharing ? tx('Teilen') : tx('Drucken'));
    const mess = h('input', { type: 'number', inputmode: 'decimal', min: 130, max: 165, step: .5, placeholder: LINE, value: sharing ? '' : cal() }), mt = h('p', { class: 'hint' }), mv = () => parseFloat(String(mess.value).replace(',', '.')), F = () => sharing ? 1 : factor(mv());
    const mshow = () => { const m = mv(), bad = mess.value !== '' && !(m >= 130 && m <= 165); mt.textContent = bad ? tx('Bitte einen Wert zwischen 130 und 165 mm eintragen.') : F() !== 1 ? tx`Der Drucker druckt mit ${(100 / F()).toLocaleString(Lang.loc, { maximumFractionDigits: 1 })} % der Größe. Die App gleicht das ab jetzt aus.` : tx('Kein Ausgleich nötig oder noch nicht gemessen.'); if (!bad) cal(m === LINE ? '' : mess.value); };
    mess.addEventListener('input', () => { mshow(); upd(); });
    const calBox = sharing ? '' : h('details', { class: 'cal' }, h('summary', {}, tx('Maß stimmt auf dem Papier nicht?')), h('p', { class: 'hint' }, tx('Manche Drucker verkleinern jede Seite ein wenig. Prüfblatt drucken, die Linie mit dem Lineal messen und den Wert eintragen. Die App merkt ihn sich. Bei einem anderen Drucker neu messen.')), h('div', { class: 'row' }, h('button', { type: 'button', onclick: async () => send(tx('Prüfblatt'), await ruler()) }, tx('Prüfblatt drucken'))), h('label', { class: 'f' }, tx('Gemessene Länge in mm'), mess), mt);
    const caps = () => rs.map((_, i) => [t.value.trim(), rs.length > 1 ? tx`Teil ${i + 1} von ${rs.length}` : ''].filter(Boolean).join(' · ')), val = () => ({ W: parseFloat(String(w.value).replace(',', '.')), C: Math.floor(+n.value) }), layout = W => plan(codes, W, caps().some(Boolean), F());
    let full = false; const fill = () => { const g = val().W >= 5 && layout(val().W); if (g && g.per) n.value = Math.max(1, Math.floor(g.per / rs.length)); };
    const upd = () => { if (full) fill(); const { W, C } = val(); er.textContent = info.textContent = ''; ok.disabled = true; if (!(W >= 5)) { er.textContent = tx('Bitte mindestens 5 mm Breite angeben.'); return; } const g = layout(W); if (!g.per) { er.textContent = tx('So breit passt der Code nicht auf das Blatt.'); return; } if (!(C >= 1 && C <= 500)) { er.textContent = tx('Bitte eine Anzahl von 1 bis 500 angeben.'); return; }
      ok.disabled = false; const s = Math.ceil(C * rs.length / g.per); info.textContent = (s === 1 ? tx`Auf ein Blatt A4 passen ${g.per} Codes dieser Größe.` : tx`${g.per} Codes je Blatt, zusammen ${s} Blätter A4.`) + (W / mod < .3 ? ' ' + tx`Sehr fein gedruckt. Ab etwa ${Math.ceil(mod * .4)} mm Breite liest es sich leichter.` : ''); };
    n.addEventListener('input', () => { full = false; }); [w, n, t].forEach(e => e.addEventListener('input', upd)); w.addEventListener('input', () => { lastW = w.value; });
    ok.onclick = async () => { const { W, C } = val(); ok.disabled = true; try { const d = await pdf(codes, caps(), W, C, b, F()); closeDlg(); if (sharing) share(name + '.pdf', 'application/pdf', d.bytes); else send(name, d); } catch (e) { er.textContent = e.message; ok.disabled = false; } };
    ask(h('h2', {}, sharing ? tx('Als PDF teilen') : tx('Drucken')), h('div', { class: 'two' }, h('label', { class: 'f' }, tx('Breite in mm'), w), h('label', { class: 'f' }, rs.length > 1 ? tx('Anzahl je Teil') : tx('Anzahl'), n)), h('label', { class: 'f' }, tx('Beschriftung (freiwillig)'), t), info, er,
      h('p', { class: 'hint' }, sharing ? tx('Die Breite gilt für den Code ohne hellen Rand. Beim Drucken nichts anpassen oder skalieren, dann stimmt sie.') : tx('Die Breite gilt für den Code ohne hellen Rand. Damit sie stimmt, im Druckfenster A4 wählen und nichts anpassen oder skalieren.')),
      calBox, h('div', { class: 'row' }, h('button', { onclick: closeDlg }, tx('Abbrechen')), h('button', { onclick: () => { full = true; upd(); } }, tx('Blatt füllen')), ok)); mshow(); upd();
  }
  return { open, pdf, shapes, plan, pack, ruler };
})();
