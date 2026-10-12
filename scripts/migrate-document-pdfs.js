// Replace existing Word attachments with validated PDF exports, preserving CMS edits.
// Originals remain in storage so the prior attachments can be restored if needed.
require('dotenv').config({ quiet: true });
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { prisma, pool } = require('../src/lib/db');
const { uploadFile, documentDownload, destroyFile } = require('../src/services/storage');
const catalogue = require('../src/data/curriculumDocuments');
const dryRun = process.argv.includes('--dry-run');
const hash = buffer => crypto.createHash('sha256').update(buffer).digest('hex');

async function storedBytes(publicId, title) {
  const target = documentDownload(publicId);
  if (target?.path) return fs.readFile(target.path);
  if (!target?.url) throw new Error(`Stored attachment unavailable: ${title}`);
  const response = await fetch(target.url, { signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error(`Stored attachment unavailable: ${title} (${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}

async function main() {
  const documents = await prisma.document.findMany();
  const pending = [];
  for (const doc of documents) {
    if (doc.mimeType === 'application/pdf' && /\.pdf$/i.test(doc.fileName)) continue;
    const source = catalogue.find(entry => entry.id === doc.id || entry.fileName === doc.fileName);
    if (!source || source.fileName !== doc.fileName) {
      throw new Error(`A PDF export is needed for the current attachment: ${doc.title}. No files changed.`);
    }
    const fileName = source.fileName.replace(/\.docx?$/i, '.pdf');
    const buffer = await fs.readFile(path.join(__dirname, '..', 'documents', 'pdf', fileName));
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-' || !buffer.subarray(-1024).includes(Buffer.from('%%EOF'))) {
      throw new Error(`Invalid or incomplete PDF: ${fileName}`);
    }
    pending.push({ doc, file: { originalname: fileName, mimetype: 'application/pdf', buffer, size: buffer.length } });
    console.log(`${dryRun ? 'Would replace' : 'Validated'}: ${doc.title} (${buffer.length} bytes)`);
  }
  if (dryRun || !pending.length) {
    console.log(`${pending.length} attachments ${dryRun ? 'ready for conversion; no changes made' : 'need replacing'}.`);
    return;
  }
  for (const { doc } of pending) {
    const source = await fs.readFile(path.join(__dirname, '..', 'documents', 'Collection of Curriculum Designs in Different Subject Areas', doc.fileName));
    if (hash(await storedBytes(doc.filePublicId, doc.title)) !== hash(source)) {
      throw new Error(`The current attachment has changed: ${doc.title}. Export the current version before replacing it.`);
    }
    console.log(`Original verified: ${doc.title}`);
  }
  const artifactDir = path.join(__dirname, '..', '.artifacts');
  await fs.mkdir(artifactDir, { recursive: true });
  const backup = path.join(artifactDir, 'document-pdf-backup-' + Date.now() + '.json');
  await fs.writeFile(backup, JSON.stringify(pending.map(({ doc }) => ({ id: doc.id, fileUrl: doc.fileUrl,
    filePublicId: doc.filePublicId, fileName: doc.fileName, mimeType: doc.mimeType, fileSize: doc.fileSize })), null, 2));
  const uploads = [];
  let committed = false;
  try {
    // Verify the entire uploaded collection before switching any download references.
    for (const item of pending) {
      const stored = await uploadFile(item.file, { folder: 'documents', kind: 'document' });
      uploads.push({ ...item, stored });
      const actual = await storedBytes(stored.publicId, item.doc.title);
      if (hash(actual) !== hash(item.file.buffer)) throw new Error(`Stored PDF differs from its export: ${item.doc.title}`);
      console.log(`Uploaded and verified: ${item.doc.title}`);
    }
    await prisma.$transaction(async tx => {
      for (const { doc, file, stored } of uploads) {
        const result = await tx.document.updateMany({ where: { id: doc.id, filePublicId: doc.filePublicId, updatedAt: doc.updatedAt },
          data: { fileUrl: stored.url, filePublicId: stored.publicId, fileName: file.originalname,
            mimeType: 'application/pdf', fileSize: stored.bytes } });
        if (result.count !== 1) throw new Error(`Document changed during conversion: ${doc.title}. Please retry.`);
      }
    }, { timeout: 60000 });
    committed = true;
    require('../src/services/content').clearCache();
    console.log(`Replaced ${uploads.length} attachments with PDFs. Titles, descriptions, sections and permissions preserved. Originals retained; backup: ${path.relative(process.cwd(), backup)}`);
  } finally {
    if (!committed) await Promise.all(uploads.map(({ stored }) => destroyFile(stored.publicId, 'document')));
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); await pool.end(); });
