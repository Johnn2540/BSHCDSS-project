// Serve matching PDF.js modules and assets locally; run during every build.
const fs = require('node:fs/promises');
const path = require('node:path');

async function main() {
  const source = path.dirname(require.resolve('pdfjs-dist/package.json'));
  const version = require('pdfjs-dist/package.json').version;
  const destination = path.join(__dirname, '..', 'public', 'vendor', 'pdfjs', version);
  await fs.mkdir(destination, { recursive: true });
  for (const [from, to] of [
    ['build/pdf.min.mjs', 'pdf.mjs'], ['build/pdf.worker.min.mjs', 'pdf.worker.mjs'],
    ['web/pdf_viewer.mjs', 'pdf_viewer.mjs'], ['web/pdf_viewer.css', 'pdf_viewer.css'], ['LICENSE', 'LICENSE'],
  ]) await fs.copyFile(path.join(source, from), path.join(destination, to));
  for (const directory of ['cmaps', 'standard_fonts', 'iccs', 'wasm', 'web/images']) {
    await fs.cp(path.join(source, directory), path.join(destination, path.basename(directory)), { recursive: true });
  }
  console.log('Prepared local PDF reader assets.');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
