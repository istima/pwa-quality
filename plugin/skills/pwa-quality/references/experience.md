# Installation UX and traction · December 2026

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
| Safari on iPhone | Share, Add to Home Screen, enable Open as Web App if available, Add. Check OS language, hidden share actions and iPad desktop mode |
| Android or desktop without prompt | Mention the browser menu if it provides installation or a shortcut. Verify exact device labels. Offer a bookmark as fallback |
| Standalone, minimal UI or title bar overlay | Hide redundant installation UI. Test the actual display mode declared by the app. Fullscreen alone can also mean ordinary media playback |
| Old app, removed app or storage restriction | Recompute capabilities. Do not permanently suppress help solely on a stale local flag |

Chrome's [Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/pwa/install-web-app) covers evolving installation APIs. Treat `navigator.install()` and `<install>` as optional experiments only with explicit project support, feature detection, a tested fallback and current device verification. An API may open an existing app. Avoid inferring a fresh installation. [MDN prompt guidance](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt) · [Promoting installation](https://web.dev/articles/promote-install)

Android's appinstalled event can precede completion of the WebAPK. Observe successful standalone return separately. On iOS, do not assume IndexedDB or localStorage transfers with cookies. Test a first launch, recovery path and independent consent in the installed context before promising continuity. [Launch detection](https://web.dev/learn/pwa/detection) · [WebKit storage behavior](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/) · [Apple instructions](https://support.apple.com/guide/iphone/iphea86e5236/ios)
