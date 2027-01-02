# Installable web app

Visitors can install the public website on Android, iPhone, iPad, Windows, macOS, Linux and ChromeOS. It opens in its own window with the project's icon.

## How the offer behaves

| Situation | Behaviour |
|---|---|
| First visit, browser can install | Card appears after about 3 seconds (4 on Android without an install signal), without taking focus. It waits while a menu, dialog or form field is in use. |
| Declined (Not now, X, Escape, or cancelled in the browser's own window) | Returns on a later visit after 1 day, then 7 days, then every 30 days. |
| Left unanswered | Offered again on the next page. |
| Any time installing is possible | **Install app** in the footer opens the card. |
| Installed | The card does not open by itself while the app is installed. |
| App removed from the device | Chrome, Edge and similar browsers: the card is offered again on the next visit, as if for the first time (not within 2 minutes of installing). Safari and browsers without an install signal never report a removal, so visitors there use the footer link. |
| Login, password and access-request pages | No automatic card. |
| Browser storage blocked | No automatic card, because a refusal could not be remembered. The footer link works. |

Chrome, Edge, Samsung Internet and similar browsers open their own confirmation after **Install**. Safari has no install button for websites, so iPhone, iPad and Mac (Safari 17+) visitors see the steps instead. Safari also does not tell a website that it has been added to the Home Screen; **I've added it** records that. Android browsers that send no install signal, or send it late, also get steps; the card switches to the **Install** button if the signal arrives. Browsers inside other apps (Facebook, Instagram) are told to open the page in a real browser. Desktop browsers that cannot install, such as Firefox, see nothing.

The record is the `bshcdss-install` entry in the browser's local storage: `{ declined, declinedAt, installed, installedAt, byHand }`. Clearing browsing data resets it.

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
