# Installable web app

Visitors can install the public website on Android, iPhone, iPad, Windows, macOS, Linux and ChromeOS. It opens in its own window with the project's icon.

## How the offer behaves

| Situation | Behaviour |
|---|---|
| First visit, browser can install | Card appears after 5 seconds, without taking focus. It waits while a menu, dialog or form field is in use. |
| Closed or ignored | Returns on a later visit after 1 day, then 7 days, then every 30 days. |
| Any time installing is possible | **Install app** in the footer opens the card. |
| Installed | The card never opens by itself again in that browser. If the app is removed, the footer link returns in browsers that report it. |
| Login, password and access-request pages | No automatic card. |
| Browser storage blocked | No automatic card, because a refusal could not be remembered. The footer link works. |

Chrome, Edge, Samsung Internet and similar browsers open their own confirmation after **Install**. Safari has no install button for websites, so iPhone, iPad and Mac (Safari 17+) visitors see the steps instead. Safari also does not tell a website that it has been added to the Home Screen; **I've added it** records that. Browsers inside other apps (Facebook, Instagram) and browsers that cannot install see nothing.

The record is the `bshcdss-install` entry in the browser's local storage: `{ shown, at, installed }`. Clearing browsing data resets it.

## Parts

- `src/controllers/pwaController.js`: `/manifest.webmanifest` (names from Site settings) and `/offline`, both served before sessions.
- `public/service-worker.js`: shows the offline page when a page visit fails. It stores only that page and its icon. **Never cache other pages in it**: they contain form tokens, sign-in state and live content.
- `public/js/pwa.js`, `src/views/partials/install-app.hbs` and the `.install-*` styles: the card. Loaded by the public layout only.
- `public/images/brand/app-icon-*.png`: icons made from the seal. The `maskable` versions keep it inside Android's safe zone.

`vercel.json` serves `/service-worker.js` with `no-store` so Cloudflare never holds an old copy. Change `VERSION` in that file when the offline page or its icon changes.

## Checks

`npm run check:pwa` runs the cases above in Chrome against an isolated fixture. The final confirmation window and the iPhone steps need a real device.

## Removing it

Do not simply delete `public/service-worker.js`. Replace it with a worker that calls `self.registration.unregister()` on `activate`, and keep that in place for a few months so existing devices pick it up.
