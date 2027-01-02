// Installable website: registers the offline helper and offers to install the site.
//  - The card never opens by itself once the site is installed.
//  - If the app is removed from the device, the card is offered again as if for the first time.
//  - If it is declined it returns on a later visit: after 1 day, then 7, then every 30.
//  - If it is left unanswered it is offered again on the next page.
//  - "Install app" in the footer opens it at any time while installing is possible.
(function () {
  'use strict';

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/service-worker.js', { updateViaCache: 'none' }).catch(function () {});
    });
  }

  var card = document.querySelector('[data-install-card]');
  var link = document.querySelector('[data-install-open]');
  if (!card || !link) return;

  var KEY = 'bshcdss-install';
  var DAY = 24 * 60 * 60 * 1000;
  var WAIT_DAYS = [1, 7, 30];
  var FIRST_DELAY = 2500;
  var ANDROID_DELAY = 4000; // leaves time for the browser's own install button
  var INSTALL_SETTLE = 2 * 60 * 1000; // Android can take a moment to finish installing
  var acceptBtn = card.querySelector('[data-install-accept]');
  var doneBtn = card.querySelector('[data-install-done]');
  var installEvent = null;
  var timer = null;
  var openedFromLink = false;
  var steps = manualSteps();

  // ─── What this browser remembers ───────────────────────────────────────────
  // Returns null when storage is blocked; the card then never opens by itself, as a refusal couldn't be remembered.
  function read() {
    try {
      var saved = JSON.parse(window.localStorage.getItem(KEY) || '{}');
      return saved && typeof saved === 'object' ? saved : {};
    } catch (error) {
      return error instanceof SyntaxError ? {} : null;
    }
  }
  function save(changes) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(Object.assign(read() || {}, changes)));
      return true;
    } catch (error) {
      return false;
    }
  }
  function due() {
    var saved = read();
    if (!saved || saved.installed) return false;
    var declined = Number(saved.declined) || 0;
    if (!declined) return true;
    var elapsed = Date.now() - (Number(saved.declinedAt) || 0);
    // A negative gap means the device clock was changed; don't let that silence the card for years.
    return elapsed < 0 || elapsed >= WAIT_DAYS[Math.min(declined, WAIT_DAYS.length) - 1] * DAY;
  }

  function decline() {
    save({ declined: (Number((read() || {}).declined) || 0) + 1, declinedAt: Date.now() });
    close();
  }

  // ─── Where we are running ──────────────────────────────────────────────────
  function runningAsApp() {
    return navigator.standalone === true ||
      window.matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)').matches;
  }
  // Which written steps fit this browser, for when it gives us no install button. Safari never does, and
  // several Android browsers don't either (or only late, on a slow connection).
  function manualSteps() {
    var ua = navigator.userAgent;
    var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); // iPads describe themselves as Macs
    var android = /Android/.test(ua);
    // Browsers built into other apps (Facebook, Instagram...) can't install anything.
    if ((ios || android) && /FBA[NV]|FB_IAB|Instagram|Line\/|GSA\/|; wv\)/.test(ua)) return 'inapp';
    if (ios) return /Safari\//.test(ua) ? 'ios' : 'inapp';
    if (android) return 'android';
    var macSafari = /Macintosh/.test(ua) && /Version\/(\d+)[\d.]* Safari\//.exec(ua);
    return macSafari && Number(macSafari[1]) >= 17 ? 'mac' : null; // Add to Dock arrived in Safari 17
  }

  // ─── The card ──────────────────────────────────────────────────────────────
  function busy() {
    var active = document.activeElement;
    return document.hidden ||
      Boolean(document.querySelector('dialog[open], .drawer.is-open')) ||
      Boolean(document.fullscreenElement) ||
      Boolean(active && active.matches('input, textarea, select, iframe, video'));
  }
  // The one-tap button when the browser provides it, otherwise the written steps.
  function showOptions() {
    acceptBtn.hidden = !installEvent;
    doneBtn.hidden = Boolean(installEvent) || !steps || steps === 'inapp';
    card.querySelectorAll('[data-install-steps]').forEach(function (list) {
      list.hidden = Boolean(installEvent) || list.getAttribute('data-install-steps') !== steps;
    });
    link.hidden = !installEvent && !steps;
  }
  function open(fromLink) {
    window.clearTimeout(timer);
    openedFromLink = fromLink;
    card.hidden = false;
    if (fromLink) card.focus({ preventScroll: true });
  }
  function close() {
    if (card.hidden) return;
    var hadFocus = card.contains(document.activeElement);
    card.hidden = true;
    if (hadFocus && openedFromLink && !link.hidden) link.focus({ preventScroll: true });
  }
  function offer(wait) {
    showOptions();
    // Never interrupt someone signing in or asking for an account.
    if (/^\/(login|forgot-password|reset-password|request-tutor-access)(\/|$)/.test(window.location.pathname)) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(function attempt() {
      if (!card.hidden || !due()) return;
      if (busy()) { timer = window.setTimeout(attempt, 3000); return; }
      // Only open if an answer can be remembered.
      if (save({})) open(false);
    }, wait);
  }
  function rememberInstalled(byHand) {
    save({ installed: true, installedAt: Date.now(), byHand: byHand });
  }
  // The install signal is only sent while the app is not on the device, so getting it after an install means
  // the app was removed: start afresh. Safari gives no such signal, hence the lasting footer link there.
  function forgetIfRemoved() {
    var saved = read();
    if (!saved || !saved.installed) return;
    var elapsed = Date.now() - (Number(saved.installedAt) || 0);
    if (elapsed >= 0 && elapsed < INSTALL_SETTLE) return;
    save({ installed: false, installedAt: 0, byHand: false, declined: 0, declinedAt: 0 });
  }
  function installed() {
    window.clearTimeout(timer);
    rememberInstalled(false);
    installEvent = null;
    close();
    link.hidden = true;
  }

  link.addEventListener('click', function () { open(true); });
  card.querySelectorAll('[data-install-dismiss]').forEach(function (button) {
    button.addEventListener('click', decline);
  });
  card.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { event.stopPropagation(); decline(); }
  });
  doneBtn.addEventListener('click', function () {
    window.clearTimeout(timer);
    rememberInstalled(true);
    close();
  });

  acceptBtn.addEventListener('click', function () {
    var event = installEvent;
    if (!event) return;
    installEvent = null; // each event can be used once; the browser sends another if it is declined
    close();
    showOptions();
    Promise.resolve(event.prompt()).then(function () { return event.userChoice; }).then(function (choice) {
      if (choice && choice.outcome === 'accepted') installed();
      else decline();
    }).catch(function () {});
  });

  if (runningAsApp()) {
    if (!(read() || {}).installed) rememberInstalled(false);
    return;
  }

  // Chrome, Edge, Samsung Internet and others: sent only while the site is not installed.
  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    installEvent = event;
    forgetIfRemoved();
    offer(FIRST_DELAY);
  });
  window.addEventListener('appinstalled', installed);

  var saved = read() || {};
  if (steps && (!saved.installed || saved.byHand)) offer(steps === 'android' ? ANDROID_DELAY : FIRST_DELAY);
})();
