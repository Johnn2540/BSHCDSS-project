// Installable-app checks in real Chrome against an isolated fixture (no database, no accounts).
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createFixture } = require('./fixtures/publicNotifications');

const ARTIFACTS = path.join(__dirname, '../.artifacts');
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const DAY = 86400000;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pending = new Map();
let server, chrome, ws, base, nextId = 0;

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error('Timed out: ' + method)); }, 15000);
    pending.set(id, { resolve, reject, timeout });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(fn, ...args) {
  const result = await send('Runtime.evaluate', { expression: `(${fn})(${args.map((a) => JSON.stringify(a)).join(',')})`, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function until(check, label) {
  const start = Date.now();
  while (Date.now() - start < 15000) { if (await check()) return; await delay(60); }
  throw new Error('Timed out: ' + label);
}
async function go(route = '/') {
  await send('Page.navigate', { url: base + route });
  await until(() => evaluate((url) => location.href === url && document.readyState === 'complete', base + route).catch(() => false), 'load ' + route);
}
// Chrome's own event can't be triggered on demand, so pages receive an equivalent one.
const offerInstall = (outcome) => evaluate((result) => {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  event.prompt = () => { window.__prompted = (window.__prompted || 0) + 1; return Promise.resolve(); };
  event.userChoice = Promise.resolve({ outcome: result });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}, outcome);
const view = () => evaluate(() => {
  const card = document.querySelector('[data-install-card]');
  const box = card.getBoundingClientRect();
  const shown = (selector) => Boolean(document.querySelector(selector).getClientRects().length);
  return {
    open: shown('[data-install-card]'), link: shown('[data-install-open]'), install: shown('[data-install-accept]'), done: shown('[data-install-done]'),
    android: shown('[data-install-steps="android"]'), inapp: shown('[data-install-steps="inapp"]'),
    ios: shown('[data-install-steps="ios"]'), mac: shown('[data-install-steps="mac"]'),
    inside: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
    overflow: document.documentElement.scrollWidth > innerWidth + 1, focusInside: card.contains(document.activeElement),
    saved: JSON.parse(localStorage.getItem('bshcdss-install') || '{}'), prompted: window.__prompted || 0, errors: window.__errors,
  };
});
const click = (selector) => evaluate((s) => document.querySelector(s).click(), selector);
const setSaved = (value) => evaluate((v) => localStorage.setItem('bshcdss-install', JSON.stringify(v)), value);
const waitOpen = () => until(async () => (await view()).open, 'install card');
const staysClosed = async (label) => { await delay(350); assert.equal((await view()).open, false, label); };
const size = (width, height = 800) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 });
async function shot(name) {
  await delay(480);
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  await fs.writeFile(path.join(ARTIFACTS, `pwa-${name}.png`), Buffer.from(data, 'base64'));
}

async function main() {
  await fs.mkdir(ARTIFACTS, { recursive: true });
  const app = createFixture();
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const serverPort = server.address().port;
  base = 'http://127.0.0.1:' + serverPort;

  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'bshcdss-pwa-check-'));
  chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking', '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let target;
  await until(async () => {
    try {
      const port = (await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((page) => page.type === 'page');
    } catch {}
    return Boolean(target);
  }, 'browser start');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  ws.addEventListener('message', (message) => {
    const result = JSON.parse(message.data), command = pending.get(result.id);
    if (!command) return;
    clearTimeout(command.timeout); pending.delete(result.id);
    if (result.error) command.reject(new Error(result.error.message)); else command.resolve(result.result);
  });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  // Shorten only the card's own waits; ignore Chrome's real event so each case is controlled.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__errors = [];
    addEventListener('error', (e) => { if (e.message) __errors.push(e.message); });
    addEventListener('unhandledrejection', (e) => __errors.push(String(e.reason)));
    addEventListener('beforeinstallprompt', (e) => { if (e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); } });
    const realTimeout = setTimeout;
    window.setTimeout = (fn, ms, ...rest) => realTimeout(fn, [2500, 3000, 4000].includes(ms) ? 60 : ms, ...rest);` });

  // Chrome's own verdict on the manifest, icons and page
  await size(1280); await go();
  const manifest = await send('Page.getAppManifest');
  assert.deepEqual(manifest.errors, []);
  const parsed = JSON.parse(manifest.data);
  assert.equal(parsed.name, 'BSHCDSS');
  const installability = (await send('Page.getInstallabilityErrors')).installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
  assert.deepEqual(installability, []);
  await staysClosed('no card or link when the browser cannot install');
  assert.equal((await view()).link, false);
  console.log('PASS Chrome reports the site as installable; nothing shows without browser support');

  for (const width of [320, 390, 768, 1440]) {
    await size(width); await evaluate(() => localStorage.removeItem('bshcdss-install')); await go();
    assert.equal(await offerInstall('dismissed'), true); await waitOpen();
    await delay(450);
    const state = await view();
    assert(state.inside && !state.overflow && state.install && !state.ios && !state.mac && !state.done, `${width}: card fits ${JSON.stringify(state)}`);
    assert.equal(state.focusInside, false, 'focus is not taken');
    assert.deepEqual(state.errors, []);
    if (width === 390 || width === 1440) await shot(String(width));
  }
  console.log('PASS card fits at 320, 390, 768 and 1440 px without taking focus');

  await go('/about'); await offerInstall('dismissed'); await waitOpen();
  await setSaved({ shown: 1, at: Date.now() }); await go(); await offerInstall('dismissed'); await waitOpen();
  console.log('PASS left unanswered: offered again on the next page (also for records from the first release)');

  await click('[data-install-dismiss]');
  assert.equal((await view()).open, false);
  await go('/about'); await offerInstall('dismissed'); await staysClosed('not repeated in the same visit');
  assert.equal((await view()).link, true, 'footer link remains');
  await click('[data-install-open]');
  let state = await view();
  assert(state.open && state.focusInside, 'footer link opens the card');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  state = await view();
  assert.equal(state.open, false);
  assert(await evaluate(() => document.activeElement.hasAttribute('data-install-open')), 'focus returns to the link');
  for (const [declined, days] of [[1, 1], [2, 7], [3, 30], [9, 30]]) {
    await setSaved({ declined, declinedAt: Date.now() - days * DAY + 60000 }); await go(); await offerInstall('dismissed'); await staysClosed(`${declined}: too early`);
    await setSaved({ declined, declinedAt: Date.now() - days * DAY - 1000 }); await go(); await offerInstall('dismissed'); await waitOpen();
  }
  console.log('PASS declined: quiet for 1, 7 then 30 days, returns afterwards, footer link always works');

  await click('[data-install-accept]'); await delay(50);
  state = await view();
  assert(state.prompted === 1 && state.saved.declined === 10 && !state.saved.installed && !state.open, 'declining the browser prompt is not an install');
  await offerInstall('accepted'); await click('[data-install-open]'); await click('[data-install-accept]');
  await until(async () => (await view()).saved.installed === true, 'install remembered');
  assert.equal((await view()).link, false);
  await go('/about'); await staysClosed('installed');
  await offerInstall('accepted'); await staysClosed('installed: never opens by itself again');
  await setSaved({ installed: true, installedAt: Date.now() - 180000, declined: 3, declinedAt: Date.now() });
  await go(); await staysClosed('still installed: no signal, no card');
  await offerInstall('dismissed'); await waitOpen();
  assert.equal((await view()).saved.installed, false, 'removed from the device: offered again');
  await click('[data-install-dismiss]');
  assert.equal((await view()).saved.declined, 1, 'waiting periods start afresh');
  await setSaved({ installed: true }); await go(); await offerInstall('dismissed'); await waitOpen();
  console.log('PASS removed app: offered again on the next visit, including older records');
  await evaluate(() => localStorage.clear()); await go();
  await evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  assert.equal((await view()).saved.installed, true, 'installed from the browser menu');
  console.log('PASS installed: never prompts again, including installs from the browser menu');

  await size(390); await evaluate(() => localStorage.clear()); await go();
  await click('[data-drawer-open]'); await offerInstall('dismissed'); await staysClosed('waits while the menu is open');
  await click('[data-drawer-close]'); await waitOpen();
  console.log('PASS waits for open menus');

  for (const [name, userAgent, kind, width] of [['iphone', IPHONE, 'ios', 390], ['mac', MAC_SAFARI, 'mac', 1280], ['android', ANDROID, 'android', 360], ['instagram', INSTAGRAM, 'inapp', 320]]) {
    await size(width); await send('Emulation.setUserAgentOverride', { userAgent });
    await evaluate(() => localStorage.clear()); await go();
    await waitOpen(); await shot(name); state = await view();
    assert(state[kind] && state.link && state.done === (kind !== 'inapp') && !state.install && state.inside && !state.overflow, name + ' steps');
    if (kind === 'inapp') continue;
    if (kind === 'android') {
      await offerInstall('dismissed'); state = await view();
      assert(state.open && state.install && !state.android && !state.done, 'a late install signal switches to the button');
      await go(); await waitOpen();
    }
    await click('[data-install-done]'); await go(); await staysClosed(name + ' already added');
    assert.equal((await view()).link, true, name + ': footer link stays for reinstalling');
  }
  await send('Emulation.setUserAgentOverride', { userAgent: '' });
  console.log('PASS iPhone, Android and Mac Safari steps; late Android signal; in-app browsers sent to a real browser');

  const blocked = await send('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError')}})" });
  await go(); await offerInstall('dismissed'); await delay(350);
  assert.deepEqual(await evaluate(() => [document.querySelector('[data-install-card]').hidden, document.querySelector('[data-install-open]').hidden, __errors.length]), [true, false, 0]);
  await send('Page.removeScriptToEvaluateOnNewDocument', blocked);
  console.log('PASS blocked storage: no automatic card, link still works');

  // Offline: stop the server for real, then bring it back.
  await until(() => evaluate(() => Boolean(navigator.serviceWorker.controller)), 'service worker');
  assert.deepEqual(await evaluate(async () => {
    const names = await caches.keys();
    return (await Promise.all(names.map(async (n) => (await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname)))).flat().sort();
  }), ['/images/brand/app-icon-192.png', '/offline'], 'only the offline page and icon are stored');
  server.closeAllConnections(); await new Promise((resolve) => server.close(resolve));
  await go('/about');
  await until(() => evaluate(() => document.title.startsWith('You are offline') && document.querySelector('img').naturalWidth > 0), 'offline page');
  await shot('offline');
  server = app.listen(serverPort, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  await click('main a');
  await until(() => evaluate(() => location.pathname === '/about' && Boolean(document.querySelector('[data-install-card]'))).catch(() => false), 'recovery');
  console.log('PASS offline page, and Try again restores the requested page');
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
  for (const command of pending.values()) clearTimeout(command.timeout);
  if (ws) ws.close();
  if (chrome) chrome.kill();
  if (server) { server.closeAllConnections(); server.close(); }
});
