/**
 * Reload Tunet when a new version has been installed. The Home Assistant
 * phone app keeps the page alive in the background for days, so without
 * this a new release only shows after a manual reload.
 *
 * The check compares the entry script named in a fresh index.html with the
 * one this page runs. A new version is only applied when the app comes back
 * to the foreground, never in the middle of use.
 */

const ENTRY_SCRIPT = /assets\/index-[\w-]+\.js/;
const CHECK_EVERY_MS = 15 * 60 * 1000;

/** The entry script ("assets/index-abc123.js") named in an HTML document. */
export function entryScriptOf(html) {
  return String(html || '').match(ENTRY_SCRIPT)?.[0] || null;
}

/** The entry script this page was loaded with. */
export function currentEntryScript(doc = globalThis.document) {
  const scripts = Array.from(doc?.querySelectorAll?.('script[src]') || []);
  for (const script of scripts) {
    const found = entryScriptOf(script.getAttribute('src'));
    if (found) return found;
  }
  return null;
}

/**
 * @param {{ fetchIndex?: () => Promise<string>, reload?: () => void, doc?: any, win?: any }} [deps]
 * @returns {() => void} stop
 */
export function watchForNewBuild(deps = {}) {
  const win = deps.win || globalThis.window;
  const doc = deps.doc || globalThis.document;
  const reload = deps.reload || (() => win.location.reload());
  const fetchIndex =
    deps.fetchIndex ||
    (() =>
      fetch(new URL('./index.html', win.location.href).toString(), { cache: 'no-store' }).then(
        (res) => (res.ok ? res.text() : '')
      ));

  const running = currentEntryScript(doc);
  if (!running || !win || !doc) return () => {};

  let newBuildReady = false;
  let checking = false;

  const check = async () => {
    if (checking || newBuildReady) return newBuildReady;
    checking = true;
    try {
      const latest = entryScriptOf(await fetchIndex());
      if (latest && latest !== running) newBuildReady = true;
    } catch {
      // Offline or Home Assistant restarting: try again later.
    } finally {
      checking = false;
    }
    return newBuildReady;
  };

  const onVisible = async () => {
    if (doc.visibilityState !== 'visible') return;
    if (await check()) reload();
  };

  const timer = win.setInterval(check, CHECK_EVERY_MS);
  doc.addEventListener('visibilitychange', onVisible);
  win.addEventListener('pageshow', onVisible);
  return () => {
    win.clearInterval(timer);
    doc.removeEventListener('visibilitychange', onVisible);
    win.removeEventListener('pageshow', onVisible);
  };
}
