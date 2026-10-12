const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const bytes = Buffer.from('%PDF-1.4\nPDF delivery fixture\n%%EOF');
let doc, target, directory, server, upstream, base;
const dbPath = require.resolve('../src/lib/db');
const storagePath = require.resolve('../src/services/storage');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
  prisma: { document: { findUnique: async () => doc } },
} };
require.cache[storagePath] = { id: storagePath, filename: storagePath, loaded: true, exports: {
  documentDownload: () => target,
} };
const documents = require('../src/controllers/documentsController');

test.before(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bshcdss-pdf-delivery-'));
  await fs.writeFile(path.join(directory, 'document.pdf'), bytes);
  const app = express();
  app.use((req, res, next) => { req.session = {}; req.flash = () => {}; next(); });
  app.get('/documents/:id/content', documents.content);
  app.use((error, req, res, next) => res.status(error.status || 500).type('text').send(error.message));
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
});
test.beforeEach(() => {
  doc = { id: 'guide', fileName: 'Guide & learning.pdf', mimeType: 'application/pdf', audience: 'PUBLIC', isPublished: true, filePublicId: 'test' };
  target = { path: path.join(directory, 'document.pdf') };
});
test.after(async () => {
  await new Promise(resolve => server.close(resolve));
  if (upstream) await new Promise(resolve => upstream.close(resolve));
  await fs.unlink(path.join(directory, 'document.pdf'));
  await fs.rmdir(directory);
});

test('local PDF delivery has inline disposition, correct bytes and no shared caching', async () => {
  const response = await fetch(base + '/documents/guide/content');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/pdf');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.match(response.headers.get('content-disposition'), /^inline;.*Guide%20%26%20learning.pdf/);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
});

test('remote PDF bytes stream through the protected route and storage errors return a useful status', async () => {
  const app = express();
  app.get('/pdf', (req, res) => res.type('application/octet-stream').send(bytes));
  app.get('/unavailable', (req, res) => res.sendStatus(404));
  upstream = app.listen(0, '127.0.0.1');
  await new Promise(resolve => upstream.once('listening', resolve));
  const origin = 'http://127.0.0.1:' + upstream.address().port;
  target = { url: origin + '/pdf' };
  let response = await fetch(base + '/documents/guide/content');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/pdf');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  target = { url: origin + '/unavailable' };
  response = await fetch(base + '/documents/guide/content');
  assert.equal(response.status, 404);
  assert.match(await response.text(), /could not be loaded/);
});

test('unpublished files and non-PDF files cannot be read through the inline route', async () => {
  doc.isPublished = false;
  assert.equal((await fetch(base + '/documents/guide/content')).status, 404);
  doc.isPublished = true; doc.mimeType = 'text/html';
  assert.equal((await fetch(base + '/documents/guide/content')).status, 415);
});
