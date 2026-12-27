/* Verschlüsseln mit Kennwort nach OpenPGP (OpenPGP.js, LGPL-3.0). Keine eigene Kryptographie, keine Schlüsselpaare.
   Kennwörter werden nirgends gespeichert. */
(function (root) {
let lib = null;
const load = () => lib = lib || new Promise((ok, no) => {
  if (root.openpgp) return ok(root.openpgp);
  const s = document.createElement('script'); s.src = 'openpgp.js'; s.onload = () => ok(root.openpgp); s.onerror = () => { lib = null; no(new Error('Die Verschlüsselung fehlt.')); }; document.head.append(s);
}).then(o => {
  // Einstellungen, die auch GnuPG und die üblichen Apps verstehen; Verdichtung hält die Codes klein
  Object.assign(o.config, { aeadProtect: false, preferredSymmetricAlgorithm: o.enums.symmetric.aes256, preferredCompressionAlgorithm: o.enums.compression.zlib, showVersion: false, showComment: false }); return o;
});
const RE = /-----BEGIN PGP MESSAGE-----[\s\S]+?-----END PGP MESSAGE-----/;
const is = t => RE.test(t);
/** data: {text} oder {bytes, name} -> Textblock */
async function encrypt(data, pw) {
  const o = await load(), message = await o.createMessage(data.bytes ? { binary: data.bytes, filename: data.name || '' } : { text: data.text });
  return (await o.encrypt({ message, passwords: [pw], format: 'armored' })).trim() + '\n';
}
/** 'kennwort', 'schluessel' (für einen PGP-Schlüssel bestimmt) oder Fehler */
async function kind(t) {
  const o = await load(); let m; try { m = await o.readMessage({ armoredMessage: t.match(RE)[0] }); } catch (e) { throw new Error('Die Nachricht ist beschädigt oder unvollständig.'); }
  return m.packets.filterByTag(o.enums.packet.symEncryptedSessionKey).length ? 'kennwort' : m.packets.filterByTag(o.enums.packet.publicKeyEncryptedSessionKey).length ? 'schluessel' : 'offen';
}
async function decrypt(t, pw) {
  const o = await load(), message = await o.readMessage({ armoredMessage: t.match(RE)[0] });
  try { const m = (await message.decrypt(undefined, [pw])).unwrapCompressed(), l = m.packets.findPacket(o.enums.packet.literalData); let bytes = new Uint8Array(m.getLiteralData());
    // Als Text gekennzeichnete Nachrichten tragen nach Norm immer CR LF; zurück zu den üblichen Zeilenenden
    if (l.format !== o.enums.literal.binary) bytes = bytes.filter((x, i) => !(x === 13 && bytes[i + 1] === 10));
    return { bytes, name: l.getFilename() || '' };
  }
  catch (e) { throw new Error('Das Kennwort stimmt nicht, oder die Nachricht wurde verändert.'); }
}
/** 25 Zeichen ohne Verwechslungsgefahr (kein 0/O, 1/I/L), rund 120 Bit */
function suggest() {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', r = []; const b = new Uint8Array(1);
  while (r.length < 25) { crypto.getRandomValues(b); if (b[0] < 248) r.push(A[b[0] % 31]); }
  return r.join('').replace(/(.{5})(?=.)/g, '$1-');
}
/** Hinweis zu schwachen Kennwörtern, '' wenn gut */
function weak(pw) {
  const n = [...pw].length, u = new Set(pw).size;
  if (n < 12) return 'Kurz: Den Code kann jeder abfotografieren und in Ruhe durchprobieren. Besser sind mindestens 12 Zeichen oder vier zufällige Wörter.';
  if (u < 6 || /^\d+$/.test(pw)) return 'Leicht zu erraten. Besser verschiedene Zeichen oder vier zufällige Wörter nehmen.'; return '';
}
root.Pgp = { is, encrypt, decrypt, kind, suggest, weak };
})(window);
