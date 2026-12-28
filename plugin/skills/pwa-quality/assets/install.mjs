// Create once, early in the document, before rendering an installation entry.
// Host owns translations, policy, eligibility, cooldown, help dialog and focus.
// Supply manifestId only after verifying the linked manifest's explicit id.
// No persistence, telemetry, service worker registration or automatic prompts.
export function createInstallController(win = window, {manifestId} = {}) {
  const mode = win.matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)');
  let pending, busy = false, finished = false, disposed = false;
  let webInstall = supportsWebInstall(win, manifestId);
  const listeners = new Set();
  const standalone = () => mode.matches || win.navigator.standalone === true;
  function state() {
    if (disposed || !win.isSecureContext || standalone() || finished) return 'hidden';
    return busy ? 'busy' : webInstall || pending ? 'native' : 'help';
  }
  function notify() { for (const fn of listeners) fn(state()); }
  function offer(event) {
    if (state() === 'hidden' || (win.top && win.top !== win) || typeof event.prompt !== 'function') return;
    event.preventDefault();
    pending = event;
    notify();
  }
  function installed() { pending = null; finished = true; notify(); }
  function changed() { if (standalone()) pending = null; notify(); }
  win.addEventListener('beforeinstallprompt', offer);
  win.addEventListener('appinstalled', installed);
  mode.addEventListener('change', changed);
  return {
    state,
    subscribe(fn) {
      if (disposed) throw new Error('Controller was disposed');
      listeners.add(fn); fn(state());
      return () => listeners.delete(fn);
    },
    // Call synchronously on the user's click. A second click cannot reuse the event.
    async request() {
      if (state() !== 'native') return state();
      busy = true;
      try {
        if (webInstall) {
          // No URL arguments. The browser checks the current document's manifest.
          const result = win.navigator.install();
          if (typeof result?.then !== 'function') {
            webInstall = false;
            return 'unknown';
          }
          notify();
          await result;
          pending = null;
          finished = true;
          return 'installed-or-opened';
        }
        const event = pending;
        pending = null;
        const result = event.prompt();
        notify();
        const choice = (await result) ?? (await event.userChoice);
        // Acceptance ends this offer but does not confirm installation.
        if (choice?.outcome === 'accepted') {
          finished = true;
          pending = null;
          return 'accepted';
        }
        return choice?.outcome === 'dismissed' ? 'dismissed' : 'unknown';
      } catch (error) {
        if (error?.name === 'AbortError') return 'aborted';
        // Preserve any captured offer for a fresh gesture. Never invoke both APIs.
        webInstall = false;
        return 'error';
      } finally { busy = false; notify(); }
    },
    dispose() {
      disposed = true;
      pending = null;
      win.removeEventListener('beforeinstallprompt', offer);
      win.removeEventListener('appinstalled', installed);
      mode.removeEventListener('change', changed);
      notify();
      listeners.clear();
    }
  };
}

function supportsWebInstall(win, id) {
  if (!win.isSecureContext || win.top !== win || typeof win.navigator.install !== 'function' ||
      typeof id !== 'string' || !id.trim()) return false;
  try {
    const url = new URL(id, win.location.origin);
    return ['https:', 'http:'].includes(url.protocol) && url.origin === win.location.origin &&
      !url.username && !url.password;
  } catch {
    return false;
  }
}

// Content hints only. Run after the controller selects manual help. Host apps
// can supply their own webview signal. A page cannot inspect the Share menu.
export function iosInstallHelp({userAgent = '', maxTouchPoints = 0, embedded = false} = {}) {
  const ua = userAgent;
  if (!/iPhone|iPad|iPod/i.test(ua) && !(/Macintosh/i.test(ua) && maxTouchPoints > 1)) return null;
  const version = /\bOS (\d+)[_.](\d+)/i.exec(ua);
  const major = Number(version?.[1]);
  const old = major < 16 || (major === 16 && Number(version[2]) < 4);
  const chrome = /CriOS\//i.test(ua);
  const other = /FxiOS|EdgiOS|OPiOS|YaBrowser|DuckDuckGo|GSA\//i.test(ua);
  const safari = !chrome && !other && /Version\/\d+.*Safari\//i.test(ua);
  const inApp = embedded || /Instagram|Telegram|Threads|FBAN|FBAV|Bytedance/i.test(ua)
    || (!chrome && !other && !safari && /AppleWebKit/i.test(ua));
  const route = inApp ? 'external-browser' : safari ? 'safari-share' :
    old ? 'open-safari' : chrome ? 'chrome-share' : 'browser-share';
  const safariVersion = Number(/Version\/(\d+)/i.exec(ua)?.[1]);
  return {
    route,
    offerSafariLink: route !== 'safari-share',
    showWebAppSwitchHint: !inApp && (major >= 26 || (safari && safariVersion >= 26))
  };
}
