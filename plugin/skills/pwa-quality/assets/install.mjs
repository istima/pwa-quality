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
