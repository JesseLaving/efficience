import { afterEach, describe, expect, it, vi } from 'vitest';
import { SESSION_TTL_S, makeSession, makeUnsubToken, readSession, verifyUnsubToken } from './db.js';

const cookie = (t) => `autre=1; session=${t}; theme=clair`;
const DAY = 86_400_000;

afterEach(() => vi.unstubAllEnvs());

describe('session signée', () => {
  it('relit la session qu’elle a émise', () => {
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'secret-de-test');
    const s = readSession(cookie(makeSession({ userId: 7, email: 'a@exemple.fr' })));
    expect(s.userId).toBe(7);
    expect(s.email).toBe('a@exemple.fr');
  });

  it('expire d’elle-même, même si le cookie a été copié ailleurs', () => {
    // Le Max-Age du cookie ne protège que le navigateur honnête : c'est
    // l'échéance SIGNÉE qui borne la durée de vie d'un jeton recopié.
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'secret-de-test');
    const t0 = Date.now();
    const token = makeSession({ userId: 7 }, t0);
    expect(readSession(cookie(token), t0 + 29 * DAY)).not.toBeNull();
    expect(readSession(cookie(token), t0 + SESSION_TTL_S * 1000 + 1000)).toBeNull();
  });

  it('refuse un jeton sans échéance, émis avant ce contrôle', async () => {
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'secret-de-test');
    const crypto = await import('node:crypto');
    const payload = Buffer.from(JSON.stringify({ userId: 7 })).toString('base64url');
    const sig = crypto.createHmac('sha256', 'secret-de-test').update(payload).digest('hex');
    expect(readSession(cookie(`${payload}.${sig}`))).toBeNull();
  });

  it('refuse un contenu modifié après signature', () => {
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'secret-de-test');
    const [, sig] = makeSession({ userId: 7 }).split('.');
    const forged = Buffer.from(JSON.stringify({ userId: 1, exp: 9_999_999_999 })).toString('base64url');
    expect(readSession(cookie(`${forged}.${sig}`))).toBeNull();
  });

  it('refuse une session signée avec un autre secret', () => {
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'secret-A');
    const token = makeSession({ userId: 7 });
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'secret-B');
    expect(readSession(cookie(token))).toBeNull();
  });

  it('ne lève jamais sur un cookie absent ou abîmé', () => {
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'secret-de-test');
    for (const c of [undefined, '', 'session=', 'session=abc', 'session=a.b', 'session=é.é', 'x=1']) {
      expect(readSession(c), String(c)).toBeNull();
    }
  });

  it('en production, n’authentifie personne tant qu’aucun secret n’est configuré', () => {
    // Avec le secret de repli du dépôt, n'importe qui pourrait fabriquer la
    // session de n'importe quel compte.
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'secret-de-test');
    const token = makeSession({ userId: 7 });
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', '');
    vi.stubEnv('CRON_SECRET', '');
    vi.stubEnv('VERCEL', '1');
    expect(readSession(cookie(token))).toBeNull();
    expect(() => makeSession({ userId: 7 })).toThrow(/Secret de session/);
  });
});

describe('lien de désinscription', () => {
  it('vérifie le jeton de l’adresse, sans tenir compte de la casse', () => {
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'secret-de-test');
    const t = makeUnsubToken(3, 'Camille@Exemple.fr');
    expect(verifyUnsubToken(3, 'camille@exemple.fr', t)).toBe(true);
    expect(verifyUnsubToken(4, 'camille@exemple.fr', t)).toBe(false);
    expect(verifyUnsubToken(3, 'autre@exemple.fr', t)).toBe(false);
  });

  it('répond faux — sans planter — sur un jeton malformé', () => {
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'secret-de-test');
    const good = makeUnsubToken(3, 'a@exemple.fr');
    // Même longueur en caractères, pas en octets : timingSafeEqual levait.
    const multi = 'é'.repeat(good.length);
    for (const t of ['', null, undefined, 'court', multi, 42]) {
      expect(verifyUnsubToken(3, 'a@exemple.fr', t), String(t)).toBe(false);
    }
  });
});
