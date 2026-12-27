# Installation UX and traction

**Choose the moment.** Offer a return to the thing just saved. Examples include the next review after completing a lesson or reopening an edited film. Keep a permanent, unobtrusive route in settings when useful. Never block first use, registration, payment, an unfinished form, or a sensitive entry. Use project typography, theme, safe areas and translations. Reserve space for optional UI. Test the core action without any install support.

**Interaction.** Give one concrete benefit and an honest offline limit. Make the primary action say exactly what happens. “Add to Home Screen” can trigger an actual system dialog. “How to add an icon” opens instructions. Show no invented progress or success. A contextual hint has a visible dismissal and a product-defined cooldown. A reasonable pilot starts with one exposure after value and a full return cycle after dismissal. Do not repeat prompts automatically. Do not require notifications to use the app. Ask about notifications only after a person explicitly enables a relevant reminder. Keep sensitive names and details off shared screens and notifications.

**Implement.** Subscribe early at document scope. Use the [controller](../assets/install.mjs) once per page, outside remounting components. It consumes a captured browser event before awaiting the result. Use native prompt interception only if you provide a reachable installation action. Do not suppress browser UI on a control arm unless the experiment explicitly tests that change. The host owns translations, consent, eligibility, dismissal and placement.

```js
import {createInstallController} from './install.mjs';
const app = createInstallController();
const button = document.querySelector('#install');
const help = document.querySelector('#help'); // <dialog> with labelled close button
const next = document.querySelector('#continue'); // persistent focusable action
const unsubscribe = app.subscribe(mode => {
  if (mode === 'hidden') {
    if (help.open) help.close();
    if (document.activeElement === button) next.focus();
  }
  button.hidden = mode === 'hidden';
  button.setAttribute('aria-disabled', String(mode === 'busy'));
  button.textContent = mode === 'help' ? 'How to add an icon' : 'Add to Home Screen';
});
button.onclick = async () => {
  const result = await app.request();
  if (app.state() === 'hidden') return;
  if (result === 'help' || result === 'error' || result === 'unknown') help.showModal();
  // Dismissal ends the interaction. No second dialog after acceptance.
};
help.addEventListener('close', () => (button.hidden ? next : button).focus());
// On final teardown remove handlers, unsubscribe() and app.dispose().
```

Use a native button initially hidden, a labelled dialog with an explicit close action, Escape and focus restoration. If a dialog closes because the trigger disappeared, focus a stable next action. For a passive help link prefer inline details. Status messages must be readable by assistive technology. Check target sizes, keyboard order, 200% text, reduced motion, high contrast, landscape, narrow text and overflow. [WAI dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

| Situation | Action |
|---|---|
| Event available | Call prompt in the original user gesture. Never reuse the event. Separate accepted, dismissed, error and subsequent appinstalled signal |
| Event absent or in embedded viewer | Keep the site working. Offer optional platform help and a clean canonical URL. Never copy auth, campaign, archive or checkout tokens |
| iPhone or iPad | Follow the [browser-specific instructions](#iphone-and-ipad-installation). Verify the Share menu, language, hidden actions and iPad desktop mode |
| Android or desktop without prompt | Mention the browser menu if it provides installation or a shortcut. Verify exact device labels. Offer a bookmark as fallback |
| Standalone, minimal UI or title bar overlay | Hide redundant installation UI. Test the actual display mode declared by the app. Fullscreen alone can also mean ordinary media playback |
| Old app, removed app or storage restriction | Recompute capabilities. Do not permanently suppress help solely on a stale local flag |

Chrome's [Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/pwa/install-web-app) covers evolving installation APIs. Treat `navigator.install()` and `<install>` as optional experiments only with explicit project support, feature detection, a tested fallback and current device verification. An API may open an existing app. Avoid inferring a fresh installation. [MDN prompt guidance](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt) · [Promoting installation](https://web.dev/articles/promote-install)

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
