/* POST /api/spaces/logout — clear the session cookie. */
import { json } from './_util.js';

export default function handler(req, res) {
  // Mêmes attributs qu'à la pose : certains navigateurs ignorent l'effacement
  // d'un cookie Secure/HttpOnly s'ils ne sont pas répétés.
  res.setHeader('Set-Cookie', 'session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  json(res, 200, { ok: true });
}
