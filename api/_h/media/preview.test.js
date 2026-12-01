import { describe, expect, it } from 'vitest';
import handler, { escapeHtml, safeImageUrl } from './preview.js';

function call(query) {
  const res = {
    statusCode: 0, headers: {}, body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(b) { this.body = b || ''; },
  };
  handler({ query, url: '/api/media/preview' }, res);
  return res;
}

describe('page d’aperçu publique', () => {
  it('échappe tout ce qui pourrait ouvrir une balise ou un attribut', () => {
    expect(escapeHtml(`<script>"x"&'y'</script>`)).toBe('&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;');
  });

  it('n’exécute pas un script glissé dans le titre', () => {
    // Avant : seul le guillemet double était échappé, et le titre était
    // recopié dans <title> et <h1> — un lien piégé exécutait du code sur
    // l'origine de l'app.
    const res = call({ img: 'https://cdn.exemple.fr/a.png', title: '</title><script>alert(document.cookie)</script>' });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('<script>');
    expect(res.body).toContain('&lt;script&gt;');
  });

  it('ne laisse pas l’URL d’image sortir de son attribut', () => {
    const res = call({ img: 'https://cdn.exemple.fr/a.png?x="><script>alert(1)</script>' });
    expect(res.body).not.toContain('<script>');
    expect(res.body).not.toMatch(/src="[^"]*"><script/);
  });

  it('refuse tout ce qui n’est pas une URL http(s)', () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,<script>1</script>', 'httpx://a', 'pas une url', 'http']) {
      expect(safeImageUrl(bad), bad).toBeNull();
      expect(call({ img: bad }).statusCode, bad).toBe(400);
    }
    expect(safeImageUrl('https%3A%2F%2Fcdn.exemple.fr%2Fa.png')).toBe('https://cdn.exemple.fr/a.png');
  });

  it('interdit toute exécution de script par en-tête', () => {
    const res = call({ img: 'https://cdn.exemple.fr/a.png' });
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('garde les balises Open Graph dont LinkedIn a besoin', () => {
    const res = call({ img: 'https://cdn.exemple.fr/a.png', title: 'À la une' });
    expect(res.body).toContain('<meta property="og:image" content="https://cdn.exemple.fr/a.png">');
    expect(res.body).toContain('<meta property="og:title" content="À la une">');
  });
});
