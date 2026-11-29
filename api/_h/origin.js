/* Build the public origin (scheme://host) of the current request.
   Prefers the proxy-forwarded host so it resolves to whatever domain the
   user is actually visiting — behind Vercel's custom domains as well as the
   raw *.vercel.app URL — and falls back to the plain Host header.

   Use it anywhere an absolute URL must point back at the current domain
   (OAuth redirect URIs, link-preview URLs). Building these from the live
   request instead of a hardcoded domain means adding or switching a domain
   never requires a code change — and login/callback always agree on the
   exact same redirect_uri, which OAuth requires. */
export function originFrom(req) {
  const h = (req && req.headers) || {};
  const proto = String(h['x-forwarded-proto'] || 'https').split(',')[0].trim() || 'https';
  const host = String(h['x-forwarded-host'] || h.host || '').split(',')[0].trim();
  return `${proto}://${host}`;
}

/* Origines supplémentaires autorisées à recevoir un retour OAuth, en plus du
   domaine de la requête : OAUTH_RETURN_ORIGINS, liste séparée par des virgules
   (ex. « https://exemple.github.io »). Vide par défaut. */
function extraReturnOrigins(env = process.env) {
  return String(env.OAUTH_RETURN_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

/* URL de retour d'un flux OAuth, VALIDÉE.

   Les callbacks renvoient le jeton d'accès (et parfois de rafraîchissement)
   dans le fragment de cette URL. Or elle arrive par le paramètre `return`,
   transporté dans un `state` non signé : sans contrôle, un lien du type
   /api/meta/login?return=https://site-pirate.example suffisait à faire livrer
   le jeton d'un utilisateur à un tiers — sur le vrai domaine de l'app, avec le
   vrai écran de consentement, donc sans rien de suspect à l'écran.

   N'est acceptée qu'une URL http(s) dont l'origine est celle de la requête ou
   figure dans OAUTH_RETURN_ORIGINS. Tout le reste retombe sur la racine de
   l'app : la connexion aboutit quand même, au bon endroit. */
export function safeReturn(req, candidate, env = process.env) {
  const origin = originFrom(req);
  const fallback = `${origin}/`;
  if (typeof candidate !== 'string' || !candidate) return fallback;
  let u;
  try { u = new URL(candidate); } catch { return fallback; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return fallback;
  // Identifiants dans l'URL (https://app@pirate.example) : jamais légitime ici.
  if (u.username || u.password) return fallback;
  if (u.origin === origin || extraReturnOrigins(env).includes(u.origin)) return u.toString();
  /* Développement local : le serveur de dev sert en http://localhost, alors
     qu'originFrom suppose https faute d'en-tête de proxy. Un retour vers la
     même machine, sur le même port, reste acceptable quel que soit le schéma —
     personne d'autre que l'utilisateur n'y écoute. */
  const reqHost = origin.replace(/^https?:\/\//, '');
  if (u.host === reqHost && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(u.host)) return u.toString();
  return fallback;
}

/* Lit `state` (base64url d'un JSON { ret, kind }) sans jamais lever, et valide
   l'URL de retour. Point de passage unique des quatre callbacks OAuth. */
export function readOAuthState(req, rawState, env = process.env) {
  let parsed = {};
  try { parsed = JSON.parse(Buffer.from(String(rawState || ''), 'base64url').toString()) || {}; } catch { /* state absent ou illisible */ }
  return {
    ret: safeReturn(req, parsed.ret, env),
    kind: typeof parsed.kind === 'string' ? parsed.kind : null,
  };
}
