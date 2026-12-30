// Public web address of an announcement: /announcements/<words-from-the-title>-<id>.
// Only the id is used to find the notice, so old links survive a title edit (they redirect).
const { slugify } = require('../admin/fields');

function noticePath({ id, title }) {
  return `/announcements/${slugify(title)}-${id}`;
}

function noticeIdFromParam(param) {
  const match = /^(?:[a-z0-9]+-)*([a-z0-9]{20,40})$/.exec(String(param || ''));
  return match ? match[1] : null;
}

module.exports = { noticePath, noticeIdFromParam };
