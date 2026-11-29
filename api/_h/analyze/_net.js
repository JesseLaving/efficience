/* Garde-fou réseau pour les routes qui vont chercher une URL fournie par
   l'utilisateur (audit de site). Sans lui, la fonction serveur irait lire
   n'importe quelle adresse à sa demande — y compris des adresses internes ou
   de métadonnées d'hébergeur, invisibles depuis Internet.

   Limite assumée : le contrôle porte sur le nom fourni, pas sur l'adresse
   finalement résolue ni sur les redirections suivies. Il écarte l'abus
   direct, pas un nom de domaine public pointant délibérément vers l'interne. */

const PRIVATE_V4 = [
  /^0\./, /^10\./, /^127\./, /^169\.254\./, /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, // CGNAT 100.64.0.0/10
];

/** Vrai si le nom d'hôte désigne manifestement une machine publique. */
export function isPublicHostname(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h) return false;
  if (h === 'localhost' || h.endsWith('.localhost')) return false;
  if (/\.(local|internal|lan|home|intranet|corp)$/.test(h)) return false;
  // IPv6 littérale : boucle locale, lien local, adresses privées uniques, IPv4 mappée.
  if (h.includes(':')) {
    if (h === '::' || h === '::1') return false;
    if (/^f[cd]/.test(h) || /^fe[89ab]/.test(h)) return false;
    // IPv4 mappée en IPv6. L'analyseur d'URL la réécrit en hexadécimal
    // (::ffff:127.0.0.1 devient ::ffff:7f00:1) : on reconvertit les 32 derniers
    // bits en IPv4 pointée pour lui appliquer les mêmes règles.
    const dotted = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h);
    if (dotted) return isPublicHostname(dotted[1]);
    const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h);
    if (hex) {
      const hi = parseInt(hex[1], 16), lo = parseInt(hex[2], 16);
      return isPublicHostname(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return true;
  }
  // IPv4 littérale, y compris les écritures entières ou hexadécimales
  // (http://2130706433/ vaut 127.0.0.1) que l'analyseur d'URL normalise déjà.
  if (/^\d+(\.\d+){3}$/.test(h)) return !PRIVATE_V4.some((re) => re.test(h));
  // Un nom sans point n'existe que sur un réseau local.
  return h.includes('.');
}

/** URL http(s) vers un hôte public, normalisée — ou null. */
export function publicHttpUrl(raw) {
  let u = String(raw || '').trim();
  if (!u) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = 'https://' + u;
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    return isPublicHostname(parsed.hostname) ? parsed.toString() : null;
  } catch {
    return null;
  }
}
