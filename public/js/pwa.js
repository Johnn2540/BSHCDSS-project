// Installable website: registers the offline helper and offers to install the site.
//  - The card never opens by itself once the site is installed.
//  - If it is closed or ignored it returns on a later visit: after 1 day, then 7, then every 30.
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
  var FIRST_DELAY = 5000;
  var acceptBtn = card.querySelector('[data-install-accept]');
  var doneBtn = card.querySelector('[data-install-done]');
  var installEvent = null;
  var timer = null;
  var openedFromLink = false;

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
    var shown = Number(saved.shown) || 0;
    if (!shown) return true;
    var elapsed = Date.now() - (Number(saved.at) || 0);
    // A negative gap means the device clock was changed; don't let that silence the card for years.
    return elapsed < 0 || elapsed >= WAIT_DAYS[Math.min(shown, WAIT_DAYS.length) - 1] * DAY;
  }

  // ─── Where we are running ──────────────────────────────────────────────────
  function runningAsApp() {
    return navigator.standalone === true ||
      window.matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)').matches;
  }
  // Safari can't be asked to install: visitors add the site themselves, so they get the steps instead.
  function manualSteps() {
    var ua = navigator.userAgent;
    var touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1; // iPads describe themselves as Macs
    if (/iPhone|iPad|iPod/.test(ua) || touchMac) {
      // Browsers built into other apps (Facebook, Instagram...) can't add to the Home Screen.
      var realBrowser = /Safari\//.test(ua) && /Version\/|CriOS|FxiOS|EdgiOS/.test(ua) && !/FBA[NV]|Instagram|Line\/|GSA\//.test(ua);
      return realBrowser ? 'ios' : null;
    }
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
  function offer() {
    link.hidden = false;
    // Never interrupt someone signing in or asking for an account.
    if (/^\/(login|forgot-password|reset-password|request-tutor-access)(\/|$)/.test(window.location.pathname)) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(function attempt() {
      if (!card.hidden || !due()) return;
      if (busy()) { timer = window.setTimeout(attempt, 3000); return; }
      // Counted when shown, so moving to another page without answering doesn't bring it straight back.
      if (save({ shown: (Number((read() || {}).shown) || 0) + 1, at: Date.now() })) open(false);
    }, FIRST_DELAY);
  }
  function installed() {
    window.clearTimeout(timer);
    save({ installed: true });
    installEvent = null;
    close();
    link.hidden = true;
  }

  link.addEventListener('click', function () { open(true); });
  card.querySelectorAll('[data-install-dismiss]').forEach(function (button) {
    button.addEventListener('click', close);
  });
  card.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
  });
  doneBtn.addEventListener('click', installed);

  acceptBtn.addEventListener('click', function () {
    var event = installEvent;
    if (!event) return;
    installEvent = null; // each event can be used once; the browser sends another if it is declined
    close();
    link.hidden = true;
    Promise.resolve(event.prompt()).then(function () { return event.userChoice; }).then(function (choice) {
      if (choice && choice.outcome === 'accepted') installed();
    }).catch(function () {});
  });

  if (runningAsApp()) { save({ installed: true }); return; }

  // Chrome, Edge, Samsung Internet and others: sent only while the site is not installed.
  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    installEvent = event;
    acceptBtn.hidden = false;
    offer();
  });
  window.addEventListener('appinstalled', installed);

  var steps = manualSteps();
  if (steps && !(read() || {}).installed) {
    card.querySelector('[data-install-steps="' + steps + '"]').hidden = false;
    doneBtn.hidden = false;
    offer();
  }
})();
