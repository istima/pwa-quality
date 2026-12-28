# Installation UX and traction

**Choose the moment.** Offer a return to the thing just saved. Examples include the next review after completing a lesson or reopening an edited film. Keep a permanent, unobtrusive route in settings when useful. Never block first use, registration, payment, an unfinished form, or a sensitive entry. Use project typography, theme, safe areas and translations. Reserve space for optional UI. Test the core action without any install support.

**Interaction.** Give one concrete benefit and an honest offline limit. Make the primary action say exactly what happens. “Add to Home Screen” can trigger an actual system dialog. “How to add an icon” opens instructions. Show no invented progress or success. A contextual hint has a visible dismissal and a product-defined cooldown. A reasonable pilot starts with one exposure after value and a full return cycle after dismissal. Do not repeat prompts automatically. Do not require notifications to use the app. Ask about notifications only after a person explicitly enables a relevant reminder. Keep sensitive names and details off shared screens and notifications.

**Give the browser the first click.** Show **Install** when the site can request a system dialog. Otherwise offer **How to add an icon** as a secondary text action in settings. Keep instructions closed until the person asks. If a prompt becomes available while help is open, close help and focus Install. A dismissal, failed request or unknown result must never open another dialog.

Use the [controller](../assets/install.mjs) once per document, outside components that remount. Set it up early, before the browser offers installation. Only intercept an offer if the person can reach the button. Preserve browser behavior in the control group of an experiment.

| Available route | What to do |
|---|---|
| Secure top-level page with `navigator.install` and a verified manifest ID | Call `navigator.install()` directly in the click handler. A resolved promise means the browser installed **or opened** the app. Never count it as a confirmed new installation. |
| Captured `beforeinstallprompt` | Use the event once. Report acceptance or dismissal separately from a later `appinstalled` signal. |
| Neither mechanism | Keep help optional. For Android and desktop, verify menu labels and mention bookmarks if installation is unavailable. On [iPhone and iPad](#iphone-and-ipad-installation), adapt the steps to the browser. In an embedded view offer a clean link to a full browser. |
| Standalone, minimal UI or title bar overlay | Hide installation controls. Test the app’s actual display mode. Media playback can also trigger fullscreen. |
| Old or removed installation | Recheck on the next page load. A stale storage flag cannot establish whether the app is installed. |

## Wire up the controls

This example uses the [reader manifest](engineering.md#launch-contract). Verify that the document links to the intended manifest and that it explicitly declares a stable, same-origin `id`. Pass that value as `manifestId`. This setting enables the current-page API on supported browsers. The controller never downloads a manifest or forwards a URL to `install()`. If the ID is unverified, omit the option. The captured event still works.

Use the project’s secondary text style for the help button. Replace the sample desktop steps with device-specific instructions and a recovery path for unsaved work. Keep the dialog’s close action and a persistent focus target.

```html
<button id="install" type="button" hidden>Install</button>
<button id="how" type="button" class="secondary" aria-haspopup="dialog" hidden>How to add an icon</button>
<p id="result" role="status"></p>
<a id="continue" href="/reader/saved/">Continue reading</a>
<dialog id="help" aria-labelledby="title">
  <h2 id="title">Add an icon</h2>
  <p>Save your work first. Look for Install in the browser menu. If it’s missing, bookmark the page.</p>
  <form method="dialog"><button>Close</button></form>
</dialog>
```

```js
import {createInstallController} from './install.mjs';
const app = createInstallController(window, {manifestId: '/reader/'});
const button = document.querySelector('#install');
const how = document.querySelector('#how');
const help = document.querySelector('#help');
const next = document.querySelector('#continue');
const status = document.querySelector('#result');

const unsubscribe = app.subscribe(mode => {
  const active = mode === 'hidden' ? next : mode === 'help' ? how : button;
  const closing = help.open && active !== how;
  const restore = closing || [button, how].includes(document.activeElement);
  if (closing) help.close();
  active.hidden = false;
  if (restore && document.activeElement !== active) active.focus();
  button.hidden = active !== button;
  how.hidden = active !== how;
  button.setAttribute('aria-disabled', String(mode === 'busy'));
});
how.onclick = () => {
  if (app.state() === 'help' && !help.open) help.showModal();
};
button.onclick = async () => {
  if (app.state() !== 'native') return;
  status.textContent = '';
  const result = await app.request();
  if (result === 'installed-or-opened') status.textContent = 'App installed or opened.';
  if (result === 'accepted') status.textContent = 'Installation requested.';
  if (result === 'error' || result === 'unknown') status.textContent = 'Could not confirm installation.';
};
// On teardown remove both handlers, call unsubscribe() and app.dispose().
```

Keep the label stable while the browser decides. A second request returns `busy`. On `AbortError` the controller returns `aborted` and leaves Web Install available for another click. After other Web Install errors it offers the saved prompt, if any, on the **next** click. Test both APIs together, each alone, no support, late offers, menu installation, keyboard focus, Escape and rapid taps. Check target sizes, 200% text, reduced motion, high contrast, landscape and narrow screens.

[Chrome installation guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/pwa/install-web-app) · [MDN prompt guidance](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt) · [WAI dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

Android's appinstalled event can precede completion of the WebAPK. Observe successful standalone return separately. On iOS, do not assume IndexedDB or localStorage transfers with cookies. Test a first launch, recovery path and independent consent in the installed context before promising continuity. [Launch detection](https://web.dev/learn/pwa/detection) · [WebKit storage behavior](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/) · [Apple instructions](https://support.apple.com/guide/iphone/iphea86e5236/ios)

## iPhone and iPad installation

First distinguish a browser tab, an in-app view and an existing installation. Test the actual distribution browser and language. A site can guide the person to the browser's Share menu. It cannot inspect the menu or promise that a particular action will appear. A page's own Share button can open a different sheet. Never call it an installation button. Label manual help “How to add an icon”.

Call `iosInstallHelp(navigator)` from the [controller module](../assets/install.mjs) only when manual help is requested. If you know the view is embedded, pass `{userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, embedded: true}`. Keep detection on the device. The return value selects copy only. Let people switch instructions if their browser reports a compatibility version.

| Route | First usable step | If the action is missing |
|---|---|---|
| `safari-share` | Use Safari’s Share control. Scroll through actions, select Add to Home Screen and tap Add. | Look for Edit Actions at the bottom. A page menu can contain Share on some versions. Avoid fixed toolbar positions. |
| `chrome-share` | In [Chrome for iPhone](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DiOS&hl=en), tap Share beside the address bar, choose Add to Home Screen and tap Add. | If the browser lacks this action, copy a clean link and paste it into Safari. Give the Safari steps. |
| `open-safari` | On [iOS 16.3 and earlier](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable#mobile), guide third-party browser users to Safari first. | Give a visible, selectable public URL if clipboard permission is denied. |
| `browser-share` | From [iOS 16.4](https://webkit.org/blog/13878/), third-party browsers can expose the Home Screen action. Try the browser's Share control if present. | Provide the same Safari fallback. An unknown version is not a guarantee. |
| `external-browser` | Open a normal browser before following its instructions. | Make a safe URL available without requiring an “Open in Safari” action. |

Use `showWebAppSwitchHint` only for an optional “Open as Web App” hint on [iOS 26 and later](https://webkit.org/blog/17333/). On iPhone X with iOS 16 there is no such switch. The product manifest and actual launch determine the experience. Compare [Apple's Russian labels](https://support.apple.com/ru-ru/guide/iphone/iphea86e5236/ios) with [Chrome's Russian help](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DiOS&hl=ru). The user may see «На экран „Домой“» or «Добавить на главный экран».

**Before switching browsers**, offer [guest recovery](offline.md) above the instructions. Explain how to save unsynced work and whether a new sign-in is needed. Copy only on an explicit tap, using the approved public origin and an allowlisted localized path. Supply a selectable copy if writing to the clipboard fails. Never transfer a private path, callback code or account identifier.

**Test the branch independently of its translation table.** Exercise Chrome just below and at 16.4, an iPhone X on 16.7, Safari, a current iPhone, an embedded view and a denied clipboard. Assert the first named browser, action, order, absence of irrelevant controls, safe URL and access to saved work. Then record the OS build, browser build, system language and actual Share menu on a device, add the icon and confirm an independent launch. Mark unobserved system steps unverified. A viewport or user-agent fixture proves only the site's behavior.
