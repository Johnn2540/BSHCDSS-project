import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import catalogue from '../src/data/curriculumDocuments.js';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const entry of catalogue) {
  const filename = entry.fileName.replace(/\.docx?$/i, '.pdf');
  const bytes = await fs.readFile(path.join(root, 'documents', 'pdf', filename));
  const loading = getDocument({ data: new Uint8Array(bytes), isEvalSupported: false });
  const pdf = await loading.promise;
  let characters = 0;
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const text = await page.getTextContent();
    characters += text.items.reduce((sum, item) => sum + (item.str?.length || 0), 0);
    page.cleanup();
  }
  if (!pdf.numPages || characters < 100) throw new Error('Empty PDF export: ' + filename);
  console.log(`Valid PDF: ${entry.title} (${pdf.numPages} pages, ${characters} text characters, ${bytes.length} bytes)`);
  await loading.destroy();
}
