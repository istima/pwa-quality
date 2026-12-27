// Create once, early in the document, before rendering an installation entry.
// Host owns translations, policy, eligibility, cooldown, help dialog and focus.
// No persistence, telemetry, service worker registration or automatic prompts.
export function createInstallController(win = window) {
  const mode = win.matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)');
  let pending, busy = false, installedSignal = false, disposed = false;
  const listeners = new Set();
  const standalone = () => mode.matches || win.navigator.standalone === true;
  function state() {
    if (disposed || !win.isSecureContext || standalone() || installedSignal) return 'hidden';
    return busy ? 'busy' : pending ? 'native' : 'help';
  }
  function notify() { for (const fn of listeners) fn(state()); }
  function offer(event) {
    if (!win.isSecureContext || standalone() || typeof event.prompt !== 'function') return;
    event.preventDefault();
    pending = event;
    installedSignal = false;
    notify();
  }
  function installed() { pending = null; installedSignal = true; notify(); }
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
      const event = pending;
      pending = null;
      busy = true;
      try {
        const result = event.prompt();
        notify();
        const choice = (await result) ?? (await event.userChoice);
        return ['accepted','dismissed'].includes(choice?.outcome) ? choice.outcome : 'unknown';
      } catch {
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
