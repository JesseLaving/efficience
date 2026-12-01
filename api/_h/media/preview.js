/* Simple preview page for sharing images on platforms that require og:image metadata.
   Usage: /api/preview?img=<encoded-url>&title=<optional-title>
   LinkedIn will scrape og:image and create a rich preview. */

/* Échappement HTML complet. La page est PUBLIQUE (LinkedIn doit pouvoir la
   lire) et servie sur l'origine de l'app, où les jetons des réseaux vivent en
   localStorage : le moindre paramètre recopié tel quel — un `title` contenant
   <script>, par exemple — donnait à un lien piégé la main sur ces jetons. */
export function escapeHtml(v) {
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* N'accepte qu'une vraie URL http(s) : `javascript:` ou `data:` placés dans un
   attribut src/content n'ont rien à faire ici. Renvoie null sinon. */
export function safeImageUrl(raw) {
  let value = String(raw || '');
  try { value = decodeURIComponent(value); } catch { /* déjà décodée */ }
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function getParam(req, name) {
  if (req.query && req.query[name] != null) return req.query[name];
  try { return new URL(req.url, 'http://x').searchParams.get(name); } catch { return null; }
}

export default function handler(req, res) {
  const img = getParam(req, 'img');
  const title = getParam(req, 'title') || 'Visuel Efficience';

  if (!img) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<h1>Image URL required</h1><p>Use ?img=&lt;url&gt;&amp;title=&lt;optional&gt;</p>');
    return;
  }

  const imageUrl = safeImageUrl(img);
  if (!imageUrl) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<h1>Invalid image URL</h1>');
    return;
  }

  const escapedTitle = escapeHtml(String(title).slice(0, 100));
  const escapedImg = escapeHtml(imageUrl);

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapedTitle}</title>
  <meta property="og:title" content="${escapedTitle}">
  <meta property="og:image" content="${escapedImg}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:description" content="Visuel partagé via Efficience">
  <meta property="og:type" content="article">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${escapedImg}">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 20px; background: #f5f5f5; }
    .container { max-width: 800px; margin: 0 auto; background: white; border-radius: 8px; padding: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
    img { max-width: 100%; height: auto; border-radius: 4px; margin: 20px 0; }
    h1 { margin: 0 0 10px 0; font-size: 24px; color: #333; }
    p { color: #666; margin: 10px 0; }
    .back-link { display: inline-block; margin-top: 20px; padding: 10px 16px; background: #0a66c2; color: white; text-decoration: none; border-radius: 4px; font-size: 14px; }
    .back-link:hover { background: #054399; }
  </style>
</head>
<body>
  <div class="container">
    <h1>${escapedTitle}</h1>
    <p>Visuel partagé via Efficience Marketing</p>
    <img src="${escapedImg}" alt="${escapedTitle}">
    <p>Ce visuel a été généré et est prêt à être partagé.</p>
    <a href="https://www.linkedin.com/feed/" class="back-link">Retour à LinkedIn</a>
  </div>
</body>
</html>`;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Ceinture et bretelles : même si un échappement venait à manquer un jour,
  // la page n'a le droit d'exécuter aucun script.
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src https: http:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.end(html);
}
