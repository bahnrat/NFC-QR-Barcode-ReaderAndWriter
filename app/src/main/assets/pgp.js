/* Ohne lang.js (Tests in Node) bleibt der deutsche Text stehen */
if (typeof tx === 'undefined') globalThis.tx = (s, ...v) => typeof s === 'string' ? s : s.reduce((a, x, i) => a + v[i - 1] + x);
/* Verschlüsseln mit Kennwort nach OpenPGP (OpenPGP.js, LGPL-3.0). Keine eigene Kryptographie, keine Schlüsselpaare.
   Kennwörter werden nirgends gespeichert. */
(function (root) {
let lib = null;
const load = () => lib = lib || new Promise((ok, no) => {
  if (root.openpgp) return ok(root.openpgp);
  const s = document.createElement('script'); s.src = 'openpgp.js'; s.onload = () => ok(root.openpgp); s.onerror = () => { lib = null; no(new Error(tx('Die Verschlüsselung fehlt.'))); }; document.head.append(s);
}).then(o => {
  // Einstellungen, die auch GnuPG und die üblichen Apps verstehen; Verdichtung hält die Codes klein
  Object.assign(o.config, { aeadProtect: false, preferredSymmetricAlgorithm: o.enums.symmetric.aes256, preferredCompressionAlgorithm: o.enums.compression.zlib, showVersion: false, showComment: false }); return o;
});
const RE = /-----BEGIN PGP MESSAGE-----[\s\S]+?-----END PGP MESSAGE-----/;
const is = t => RE.test(t);
/** data: {text} oder {bytes, name} -> Textblock, mit bin die kürzere Binärform */
async function encrypt(data, pw, bin) {
  const o = await load(), message = await o.createMessage(data.bytes ? { binary: data.bytes, filename: data.name || '' } : { text: data.text });
  if (bin) return new Uint8Array(await o.encrypt({ message, passwords: [pw], format: 'binary' }));
  return (await o.encrypt({ message, passwords: [pw], format: 'armored' })).trim() + '\n';
}
/* Für Chips: Binärform spart ein Drittel. Andere Apps bekommen wieder den üblichen Textblock. */
const MIME = 'application/pgp-encrypted';
const armor = b => '-----BEGIN PGP MESSAGE-----\n\n' + Core.b64enc(b).replace(/(.{64})(?=.)/g, '$1\n') + '\n-----END PGP MESSAGE-----\n';
function dearmor(t) {
  const m = t.match(RE); if (!m) return null; const l = m[0].split(/\r?\n/).slice(1, -1), i = l.findIndex(x => !x.trim());
  try { return Core.b64dec(l.slice(i + 1).filter(x => !/^=[A-Za-z0-9+/]{4}$/.test(x.trim())).join('').replace(/\s/g, '')); } catch (e) { return null; }
}
/** 'kennwort', 'schluessel' (für einen PGP-Schlüssel bestimmt) oder Fehler */
async function kind(t) {
  const o = await load(); let m; try { m = await o.readMessage({ armoredMessage: t.match(RE)[0] }); } catch (e) { throw new Error(tx('Die Nachricht ist beschädigt oder unvollständig.')); }
  return m.packets.filterByTag(o.enums.packet.symEncryptedSessionKey).length ? 'kennwort' : m.packets.filterByTag(o.enums.packet.publicKeyEncryptedSessionKey).length ? 'schluessel' : tx('offen');
}
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
/** Sieht die Eingabe wie ein vorgeschlagenes Kennwort aus, das klein oder ohne Bindestriche getippt wurde? Dann die richtige Schreibweise, sonst '' */
function tidy(pw) {
  const s = pw.replace(/[\s\-–—]/g, '').toUpperCase(); if (s.length < 10 || s.length % 5 || [...s].some(c => !ABC.includes(c))) return '';
  const r = s.replace(/(.{5})(?=.)/g, '$1-'); return r === pw ? '' : r;
}
async function decrypt(t, pw) {
  try { return await open(t, pw); } catch (e) { const p = tidy(pw); if (!p) throw e; try { return await open(t, p); } catch (x) { throw e; } }
}
async function open(t, pw) {
  const o = await load(), message = await o.readMessage({ armoredMessage: t.match(RE)[0] });
  try { const m = (await message.decrypt(undefined, [pw])).unwrapCompressed(), l = m.packets.findPacket(o.enums.packet.literalData); let bytes = new Uint8Array(m.getLiteralData());
    // Als Text gekennzeichnete Nachrichten tragen nach Norm immer CR LF; zurück zu den üblichen Zeilenenden
    if (l.format !== o.enums.literal.binary) bytes = bytes.filter((x, i) => !(x === 13 && bytes[i + 1] === 10));
    return { bytes, name: l.getFilename() || '' };
  }
  catch (e) { throw new Error(tx('Das Kennwort stimmt nicht, oder die Nachricht wurde verändert.')); }
}
/** 25 Zeichen ohne Verwechslungsgefahr (kein 0/O, 1/I/L), rund 120 Bit */
function suggest() {
  const r = [], b = new Uint8Array(1);
  while (r.length < 25) { crypto.getRandomValues(b); if (b[0] < 248) r.push(ABC[b[0] % 31]); }
  return r.join('').replace(/(.{5})(?=.)/g, '$1-');
}
/** Hinweis zu schwachen Kennwörtern, '' wenn gut */
function weak(pw) {
  const n = [...pw].length, u = new Set(pw).size;
  if (n < 12) return tx('Kurz: Den Code kann jeder abfotografieren und in Ruhe durchprobieren. Besser sind mindestens 12 Zeichen oder vier zufällige Wörter.');
  if (u < 6 || /^\d+$/.test(pw)) return tx('Leicht zu erraten. Besser verschiedene Zeichen oder vier zufällige Wörter nehmen.');
  if (/^[^\d\s]+[\d\W_]{0,8}$/.test(pw) && !tidy(pw + ' ') && !/^[A-Z2-9]{5}-/.test(pw)) return tx('Ein Wort mit Zahl oder Zeichen dahinter wird beim Durchprobieren früh erraten. Besser sind vier zufällige Wörter oder „Vorschlagen“.'); return '';
}
root.Pgp = { MIME, armor, dearmor, is, tidy, encrypt, decrypt, kind, suggest, weak };
})(window);
