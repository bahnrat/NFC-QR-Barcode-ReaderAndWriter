/* Sprachen. Der deutsche Text im Programm ist zugleich der Schlüssel; die Übersetzungen liegen in sprachen/*.js.
   Neue Sprache: sprachen/en.js kopieren (zum Beispiel fr.js), rechts übersetzen, hier und in index.html eintragen.
   {} steht für eingesetzte Werte in der Reihenfolge des Originals, {1}, {2} … für eine andere Reihenfolge. */
const LANGS = { de: 'Deutsch', en: 'English' }, DICT = { de: null };
const Lang = (() => {
  const want = typeof window !== 'undefined' && window.Native && Native.lang ? Native.lang() : '', sys = (typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.language || 'de').slice(0, 2).toLowerCase();
  const cur = LANGS[want] ? want : LANGS[sys] ? sys : 'en', miss = new Set();
  const get = k => { const d = DICT[cur]; if (!d) return null; const v = d[k]; if (v == null) miss.add(k); return v == null ? null : v; };
  /* tx('Text') oder tx`Text mit ${wert}` */
  function t(s, ...v) {
    if (typeof s === 'string') { const r = get(s); return r == null ? s : r; }
    const k = s.join('{}'); let i = 0; return (get(k) ?? k).replace(/\{(\d*)\}/g, (_, n) => String(v[n ? n - 1 : i++]));
  }
  /* Meldungen aus dem Java-Teil: ganz, mit Zahlen als Platzhalter, sonst satzweise. Unbekanntes (etwa von Android) bleibt stehen. */
  function msg(s) {
    if (!s || !DICT[cur]) return s; const one = x => { const d = DICT[cur]; if (d[x] != null) return d[x]; const n = x.match(/\d+/g); if (!n) return null; let i = 0; const r = d[x.replace(/\d+/g, '{}')]; return r == null ? null : r.replace(/\{\}/g, () => n[i++]); };
    const w = one(s); if (w != null) return w; return s.split(/(?<=\.) /).map(x => one(x.trim()) ?? x).join(' ');
  }
  /* Feste Texte der Grundseite */
  function page(root) {
    document.documentElement.lang = cur; if (!DICT[cur]) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode()); ) { const k = n.data.trim(); if (/[a-zäöü]{2}|^NFC$/.test(k) && n.parentNode.nodeName !== 'SCRIPT') n.data = n.data.replace(k, () => t(k)); }
    for (const e of root.querySelectorAll('[aria-label]')) e.setAttribute('aria-label', t(e.getAttribute('aria-label')));
  }
  return { t, msg, page, cur, want, miss, loc: { de: 'de-DE', en: 'en-GB' }[cur] || cur };
})();
const tx = Lang.t;
if (typeof module !== 'undefined') module.exports = { tx, Lang, DICT, LANGS };
