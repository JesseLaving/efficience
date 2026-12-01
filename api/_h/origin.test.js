import { describe, expect, it } from 'vitest';
import { originFrom, readOAuthState, safeReturn } from './origin.js';

const req = (host = 'app.exemple.fr', extra = {}) => ({ headers: { host, ...extra } });
const state = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

describe('origine publique de la requête', () => {
  it('préfère l’hôte transmis par le proxy', () => {
    expect(originFrom(req('interne.vercel.app', { 'x-forwarded-host': 'app.exemple.fr' }))).toBe('https://app.exemple.fr');
  });
});

describe('URL de retour OAuth', () => {
  it('accepte une URL de la même origine, chemin et fragment compris', () => {
    expect(safeReturn(req(), 'https://app.exemple.fr/')).toBe('https://app.exemple.fr/');
    expect(safeReturn(req(), 'https://app.exemple.fr/efficience/#x')).toBe('https://app.exemple.fr/efficience/#x');
  });

  it('refuse un domaine tiers : c’est là que partirait le jeton', () => {
    // Le lien /api/meta/login?return=https://pirate.example livrait le jeton
    // de la victime à un tiers, après un consentement parfaitement légitime.
    expect(safeReturn(req(), 'https://pirate.example/collecte')).toBe('https://app.exemple.fr/');
  });

  it('ne se laisse pas tromper par un domaine qui ressemble au bon', () => {
    for (const piege of [
      'https://app.exemple.fr.pirate.example/',
      'https://app.exemple.fr@pirate.example/',
      'https://pirate.example/?https://app.exemple.fr/',
      'https://pirate.example/#https://app.exemple.fr/',
      '//pirate.example/',
      'https:pirate.example',
    ]) {
      expect(safeReturn(req(), piege), piege).toBe('https://app.exemple.fr/');
    }
  });

  it('refuse les schémas qui exécuteraient du code ou liraient un fichier', () => {
    for (const piege of ['javascript:alert(1)', 'data:text/html,<script>1</script>', 'file:///etc/passwd']) {
      expect(safeReturn(req(), piege), piege).toBe('https://app.exemple.fr/');
    }
  });

  it('retombe sur la racine quand rien d’exploitable n’est fourni', () => {
    for (const vide of [undefined, null, '', 42, {}, 'pas une url']) {
      expect(safeReturn(req(), vide)).toBe('https://app.exemple.fr/');
    }
  });

  it('accepte une origine supplémentaire déclarée par l’exploitant', () => {
    const env = { OAUTH_RETURN_ORIGINS: 'https://copie.github.io/, https://autre.exemple.fr' };
    expect(safeReturn(req(), 'https://copie.github.io/efficience/', env)).toBe('https://copie.github.io/efficience/');
    expect(safeReturn(req(), 'https://non-declaree.github.io/', env)).toBe('https://app.exemple.fr/');
  });

  it('laisse fonctionner le développement local en http', () => {
    expect(safeReturn(req('localhost:5173'), 'http://localhost:5173/')).toBe('http://localhost:5173/');
    // …sans ouvrir une porte : un autre port ou une autre machine restent refusés.
    expect(safeReturn(req('localhost:5173'), 'http://localhost:9999/')).toBe('https://localhost:5173/');
    expect(safeReturn(req(), 'http://app.exemple.fr/')).toBe('https://app.exemple.fr/');
  });
});

describe('lecture du state OAuth', () => {
  it('rend l’URL validée et le type de flux', () => {
    const s = state({ ret: 'https://app.exemple.fr/#a', kind: 'auth' });
    expect(readOAuthState(req(), s)).toEqual({ ret: 'https://app.exemple.fr/#a', kind: 'auth' });
  });

  it('neutralise un state forgé de toutes pièces', () => {
    // Le state n'est pas signé : n'importe qui peut en fabriquer un et
    // l'injecter dans l'URL d'autorisation du fournisseur.
    const s = state({ ret: 'https://pirate.example/', kind: 'youtube' });
    expect(readOAuthState(req(), s).ret).toBe('https://app.exemple.fr/');
  });

  it('ne lève jamais sur un state absent ou corrompu', () => {
    for (const s of [undefined, '', '%%%', state('chaîne'), state(null), state([1, 2])]) {
      expect(readOAuthState(req(), s)).toEqual({ ret: 'https://app.exemple.fr/', kind: null });
    }
  });
});
