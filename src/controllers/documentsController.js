// Every viewer, inline file request and download checks the same document permissions.
//   PUBLIC + published  -> anyone
//   TUTORS + published  -> logged-in tutors and admins
//   unpublished         -> administrators and delegated content administrators

const createError = require('http-errors');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { prisma } = require('../lib/db');
const { documentDownload } = require('../services/storage');
const { permissionsFor } = require('../services/permissions');
const sections = require('../config/tutorSections');
const pdfjsVersion = require('pdfjs-dist/package.json').version;

async function authorisedDocument(req, res) {
  res.set('Cache-Control', 'private, no-store');
  const doc = await prisma.document.findUnique({
    where: { id: req.params.id },
    select: { id: true, title: true, description: true, category: true, filePublicId: true,
      fileName: true, mimeType: true, fileSize: true, audience: true, isPublished: true, portalSection: true },
  });
  if (!doc) throw createError(404, 'Document not found');

  const role = req.user && req.user.role;
  const allowed =
    permissionsFor(req.user).manageContent || (doc.isPublished && (doc.audience === 'PUBLIC' || (doc.audience === 'TUTORS' && role === 'TUTOR')));

  if (!allowed) {
    if (!req.user && doc.isPublished && doc.audience === 'TUTORS') {
      req.session.returnTo = req.originalUrl;
      req.flash('info', 'Please log in to access this document.');
      res.redirect('/login');
      return null;
    }
    throw createError(404, 'Document not found'); // don't reveal that it exists
  }

  return doc;
}

function requirePdf(doc) {
  if (doc.mimeType !== 'application/pdf' || !/\.pdf$/i.test(doc.fileName || '')) {
    throw createError(415, 'This document is not available as a PDF yet.');
  }
}

async function view(req, res) {
  const doc = await authorisedDocument(req, res);
  if (!doc) return;
  requirePdf(doc);
  const section = sections.find((entry) => entry.value === doc.portalSection) || sections[0];
  res.render('public/document', {
    layout: 'document', title: doc.title, document: doc, pdfjsVersion,
    backUrl: req.user ? section.href : '/curriculum#document-library',
    backLabel: req.user ? `Back to ${section.label.toLowerCase()}` : 'Back to documents',
  });
}

async function download(req, res) {
  const doc = await authorisedDocument(req, res);
  if (!doc) return;
  const target = documentDownload(doc.filePublicId);
  if (!target) throw createError(404, 'Document file not available');

  if (target.path) return res.download(target.path, doc.fileName || 'document');
  res.redirect(target.url);
}

// Keep PDF bytes on the app's origin. Signed storage URLs never appear in the viewer,
// and replacing/unpublishing a file takes effect on every new request.
async function content(req, res) {
  const doc = await authorisedDocument(req, res);
  if (!doc) return;
  requirePdf(doc);
  const target = documentDownload(doc.filePublicId, { attachment: false });
  if (!target) throw createError(404, 'Document file not available');
  res.type('application/pdf');
  res.set('Content-Disposition', `inline; filename="document.pdf"; filename*=UTF-8''${encodeURIComponent(doc.fileName).replace(/['()*]/g, character => '%' + character.charCodeAt(0).toString(16))}`);
  if (target.path) return res.sendFile(target.path, { cacheControl: false });

  const controller = new AbortController();
  const abort = () => controller.abort();
  res.on('close', abort);
  const timeout = setTimeout(abort, 45000);
  try {
    const upstream = await fetch(target.url, { signal: controller.signal });
    if (!upstream.ok || !upstream.body) {
      await upstream.body?.cancel();
      throw createError(upstream.status === 404 ? 404 : 502, 'The PDF could not be loaded. Please try again.');
    }
    // PDF.js can stream the full response; omit range support for private remote storage.
    const length = upstream.headers.get('content-length');
    if (length && /^\d+$/.test(length) && !upstream.headers.has('content-encoding')) res.set('Content-Length', length);
    await pipeline(Readable.fromWeb(upstream.body), res);
  } catch (error) {
    if (res.destroyed) return;
    if (error.status) throw error;
    throw createError(502, 'The PDF could not be loaded. Please try again.');
  } finally {
    clearTimeout(timeout);
    res.off('close', abort);
  }
}

module.exports = { download, view, content };
