const content = require('../services/content');

// Installable web app: names come from Site settings, like the rest of the site.
async function manifest(req, res) {
  const site = await content.getSite();
  const icon = (file, size, purpose) => ({ src: `/images/brand/${file}-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose });
  res.set('Cache-Control', 'public, max-age=300');
  res.type('application/manifest+json').send(JSON.stringify({
    id: '/',
    name: site.shortName,
    short_name: site.shortName,
    description: site.tagline || site.fullName,
    lang: 'en',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: '#000000',
    background_color: '#FFFFFF',
    categories: ['education', 'government'],
    icons: [
      icon('app-icon', 192, 'any'),
      icon('app-icon', 512, 'any'),
      icon('app-icon-maskable', 192, 'maskable'),
      icon('app-icon-maskable', 512, 'maskable'),
    ],
  }));
}

// Saved on the device by the service worker and shown when a page can't be reached.
// It must stay self-contained: no session, and no stylesheet or script.
async function offline(req, res) {
  const site = await content.getSite();
  res.set('X-Robots-Tag', 'noindex');
  res.set('Cache-Control', 'no-cache');
  res.render('public/offline', { layout: false, site });
}

module.exports = { manifest, offline };
