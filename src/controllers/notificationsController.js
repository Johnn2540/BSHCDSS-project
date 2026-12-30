const createError = require('http-errors');
const notifications = require('../services/notifications');
const content = require('../services/content');
const { setPageSeo } = require('../services/seo');
const { noticePath, noticeIdFromParam } = require('../services/notices');
const { articleData, noticeListData, modifiedAt } = require('../services/structuredData');
const { noticeCards } = require('./publicController');

async function feed(req, res) {
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Robots-Tag', 'noindex');
  let query;
  try { query = notifications.parseQuery(req.query); }
  catch { return res.status(400).json({ error: 'Invalid notification request.' }); }
  try { return res.json(await notifications.getPublicNotifications(query)); }
  catch (error) {
    console.error('Public notifications could not be loaded:', error.message);
    return res.status(503).json({ error: 'Notifications are temporarily unavailable.' });
  }
}

async function page(req, res) {
  let query;
  try { query = notifications.parseQuery({ page: req.query.page }); }
  catch { throw createError(400, 'Choose a valid announcements page.'); }
  const [pageContent, feed] = await Promise.all([
    content.getPage('announcements'), notifications.getPublicNotifications(query),
  ]);
  if (query.page > 1 && !feed.items.length) throw createError(404, 'That announcements page could not be found.');
  setPageSeo(req, res, { path: '/announcements', page: pageContent, pageNumber: query.page, structured: noticeListData(feed.items) });
  res.render('public/announcements', {
    title: pageContent.title, metaDescription: pageContent.summary, page: pageContent, feed: { ...feed, items: noticeCards(feed.items) },
    previousPage: query.page > 1 ? query.page - 1 : null,
    nextPage: feed.hasMore ? query.page + 1 : null,
  });
}

// One announcement on its own page, so it can be linked to, shared and found in search.
async function notice(req, res) {
  const id = noticeIdFromParam(req.params.slug);
  const item = id && await content.getPublicAnnouncement(id);
  if (!item) throw createError(404, 'That announcement could not be found.');
  const path = noticePath(item);
  if (req.path !== path) return res.redirect(301, path);
  const pageContent = await content.getPage('announcements');
  setPageSeo(req, res, {
    path, page: { title: item.title, description: item.body },
    parent: { name: pageContent.title, path: '/announcements' },
    structured: articleData(item),
    article: { publishedAt: new Date(item.publishedAt).toISOString(), modifiedAt: modifiedAt(item) },
  });
  res.render('public/announcement', { title: item.title, metaDescription: item.body, page: pageContent, notice: item });
}

module.exports = { feed, page, notice };
