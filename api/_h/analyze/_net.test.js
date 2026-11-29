import { describe, expect, it } from 'vitest';
import { isPublicHostname, publicHttpUrl } from './_net.js';

describe('garde-fou réseau de l’audit de site', () => {
  it('accepte un site public, avec ou sans schéma', () => {
    expect(publicHttpUrl('exemple.fr')).toBe('https://exemple.fr/');
    expect(publicHttpUrl('  http://www.exemple.fr/page?x=1 ')).toBe('http://www.exemple.fr/page?x=1');
    expect(publicHttpUrl('https://8.8.8.8/')).toBe('https://8.8.8.8/');
  });

  it('refuse la machine locale et les réseaux privés', () => {
    for (const interne of [
      'localhost', 'http://localhost:3000', '127.0.0.1', '10.0.0.5', '192.168.1.1',
      '172.16.0.1', '172.31.255.255', '169.254.169.254', '0.0.0.0', '100.64.0.1',
      'http://[::1]/', 'http://[fd00::1]/', 'http://[fe80::1]/', 'http://[::ffff:127.0.0.1]/',
      'serveur.local', 'base.internal', 'intranet',
    ]) {
      expect(publicHttpUrl(interne), interne).toBeNull();
    }
  });

  it('ne se laisse pas contourner par une écriture exotique de 127.0.0.1', () => {
    // L'analyseur d'URL ramène ces formes à l'IPv4 pointée avant le contrôle.
    for (const ruse of ['http://2130706433/', 'http://0x7f000001/', 'http://127.1/', 'http://0177.0.0.1/']) {
      expect(publicHttpUrl(ruse), ruse).toBeNull();
    }
  });

  it('refuse les schémas non web et les identifiants dans l’URL', () => {
    for (const bad of ['file:///etc/passwd', 'ftp://exemple.fr', 'gopher://exemple.fr', 'https://user:pass@exemple.fr/', '']) {
      expect(publicHttpUrl(bad), bad).toBeNull();
    }
  });

  it('laisse passer les plages voisines qui sont bien publiques', () => {
    expect(isPublicHostname('172.15.0.1')).toBe(true);
    expect(isPublicHostname('172.32.0.1')).toBe(true);
    expect(isPublicHostname('100.63.0.1')).toBe(true);
    expect(isPublicHostname('11.0.0.1')).toBe(true);
  });
});
