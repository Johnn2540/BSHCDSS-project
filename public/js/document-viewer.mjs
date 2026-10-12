const root = document.querySelector('[data-pdf-reader]');
if (root) {
  const status = root.querySelector('[data-pdf-status]');
  const error = root.querySelector('[data-pdf-error]');
  const container = root.querySelector('#pdf-container');
  const pageInput = root.querySelector('[data-pdf-page]');
  const previous = root.querySelector('[data-pdf-prev]');
  const next = root.querySelector('[data-pdf-next]');
  const zoom = root.querySelector('[data-pdf-zoom]');
  const query = root.querySelector('[data-pdf-query]');
  const matches = root.querySelector('[data-pdf-matches]');
  try {
    const assets = root.dataset.pdfAssets;
    const pdfjs = await import(`${assets}/pdf.mjs`);
    const { EventBus, PDFViewer, PDFLinkService, PDFFindController } = await import(`${assets}/pdf_viewer.mjs`);
    pdfjs.GlobalWorkerOptions.workerSrc = `${assets}/pdf.worker.mjs`;
    const eventBus = new EventBus();
    const linkService = new PDFLinkService({ eventBus, externalLinkTarget: 2, externalLinkRel: 'noopener noreferrer nofollow' });
    const findController = new PDFFindController({ eventBus, linkService });
    const viewer = new PDFViewer({ container, viewer: root.querySelector('#pdf-pages'),
      eventBus, linkService, findController, enableScripting: false });
    linkService.setViewer(viewer);
    const syncPages = () => {
      pageInput.value = viewer.currentPageNumber;
      previous.disabled = viewer.currentPageNumber <= 1;
      next.disabled = viewer.currentPageNumber >= viewer.pagesCount;
    };
    eventBus.on('pagesinit', () => {
      root.querySelectorAll('.pdf-toolbar button, .pdf-toolbar input, .pdf-toolbar select').forEach(control => { control.disabled = false; });
      root.querySelector('[data-pdf-total]').textContent = viewer.pagesCount;
      pageInput.max = viewer.pagesCount;
      viewer.currentScaleValue = 'page-width';
      syncPages();
    });
    eventBus.on('pagerendered', ({ error: renderError }) => {
      if (renderError) { error.hidden = false; }
      else { status.hidden = true; container.setAttribute('aria-busy', 'false'); }
    });
    eventBus.on('pagechanging', syncPages);
    eventBus.on('scalechanging', ({ scale, presetValue }) => {
      zoom.querySelector('[data-custom-zoom]')?.remove();
      const value = presetValue || String(scale);
      if (![...zoom.options].some(option => option.value === value)) {
        const option = new Option(Math.round(scale * 100) + '%', value);
        option.dataset.customZoom = '';
        zoom.add(option);
      }
      zoom.value = value;
    });
    eventBus.on('updatefindmatchescount', ({ matchesCount }) => {
      matches.textContent = matchesCount.total ? `${matchesCount.current}/${matchesCount.total}` : '';
    });
    eventBus.on('updatefindcontrolstate', ({ state }) => {
      if (state === 1) matches.textContent = 'No matches';
      if (!query.value) matches.textContent = '';
    });
    previous.addEventListener('click', () => { viewer.currentPageNumber = Math.max(1, viewer.currentPageNumber - 1); });
    next.addEventListener('click', () => { viewer.currentPageNumber = Math.min(viewer.pagesCount, viewer.currentPageNumber + 1); });
    pageInput.addEventListener('change', () => {
      const requested = Number(pageInput.value);
      if (Number.isInteger(requested)) viewer.currentPageNumber = Math.max(1, Math.min(viewer.pagesCount, requested));
      syncPages();
    });
    zoom.addEventListener('change', () => { viewer.currentScaleValue = zoom.value; });
    root.querySelector('[data-pdf-zoom-out]').addEventListener('click', () => { viewer.currentScale = Math.max(.25, viewer.currentScale / 1.2); });
    root.querySelector('[data-pdf-zoom-in]').addEventListener('click', () => { viewer.currentScale = Math.min(4, viewer.currentScale * 1.2); });
    const find = (backward = false, again = false) => {
      eventBus.dispatch('find', { source: root, type: again ? 'again' : '', query: query.value.trim(),
        caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: backward, matchDiacritics: false });
    };
    let searchTimeout;
    query.addEventListener('input', () => { clearTimeout(searchTimeout); searchTimeout = setTimeout(() => find(), 200); });
    root.querySelector('[data-pdf-search]').addEventListener('submit', event => { event.preventDefault(); clearTimeout(searchTimeout); find(false, true); });
    root.querySelector('[data-pdf-find-prev]').addEventListener('click', () => find(true, true));
    root.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') { event.preventDefault(); query.focus(); query.select(); }
      if (event.key === 'Escape' && document.activeElement === query) { query.value = ''; find(); container.focus(); }
    });
    new ResizeObserver(() => {
      if (viewer.pagesCount && ['page-width', 'page-fit'].includes(viewer.currentScaleValue)) viewer.currentScaleValue = viewer.currentScaleValue;
      viewer.update();
    }).observe(container);
    const loading = pdfjs.getDocument({ url: root.dataset.pdfUrl, isEvalSupported: false, disableRange: true,
      cMapUrl: `${assets}/cmaps/`, cMapPacked: true, standardFontDataUrl: `${assets}/standard_fonts/`,
      iccUrl: `${assets}/iccs/`, wasmUrl: `${assets}/wasm/` });
    loading.onPassword = () => { loading.destroy(); status.hidden = true; error.hidden = false; container.setAttribute('aria-busy', 'false'); };
    loading.onProgress = ({ loaded, total }) => {
      if (total) status.textContent = `Loading document… ${Math.min(100, Math.round(loaded / total * 100))}%`;
    };
    const pdf = await loading.promise;
    viewer.setDocument(pdf);
    linkService.setDocument(pdf);
    findController.setDocument(pdf);
  } catch (failure) {
    console.error('PDF reader could not load the document:', failure.message);
    status.hidden = true;
    error.hidden = false;
    container.setAttribute('aria-busy', 'false');
  }
}
