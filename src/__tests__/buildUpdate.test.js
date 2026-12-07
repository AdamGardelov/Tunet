import { describe, expect, it, vi } from 'vitest';
import { currentEntryScript, entryScriptOf, watchForNewBuild } from '../utils/buildUpdate';

const page = (entry) => {
  const doc = document.implementation.createHTMLDocument('t');
  const script = doc.createElement('script');
  script.setAttribute('type', 'module');
  script.setAttribute('src', `./${entry}`);
  doc.head.appendChild(script);
  Object.defineProperty(doc, 'visibilityState', { value: 'visible', configurable: true });
  return doc;
};
const html = (entry) => `<html><script type="module" src="./${entry}"></script></html>`;
const fakeWindow = () => {
  const listeners = {};
  return {
    location: { href: 'http://x/ingress/abc/' },
    setInterval: vi.fn(() => 1),
    clearInterval: vi.fn(),
    addEventListener: (type, fn) => (listeners[type] = fn),
    removeEventListener: vi.fn(),
    listeners,
  };
};

describe('build update', () => {
  it('reads the entry script from html and from the page', () => {
    expect(entryScriptOf(html('assets/index-AbC_12.js'))).toBe('assets/index-AbC_12.js');
    expect(entryScriptOf('<html></html>')).toBeNull();
    expect(currentEntryScript(page('assets/index-old.js'))).toBe('assets/index-old.js');
  });

  it('reloads when the app comes back and a new version is installed', async () => {
    const doc = page('assets/index-old.js');
    const reload = vi.fn();
    watchForNewBuild({
      doc,
      win: fakeWindow(),
      reload,
      fetchIndex: async () => html('assets/index-new.js'),
    });
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it('stays put when the version is the same or the check fails', async () => {
    const doc = page('assets/index-same.js');
    const reload = vi.fn();
    const fetchIndex = vi
      .fn()
      .mockResolvedValueOnce(html('assets/index-same.js'))
      .mockRejectedValueOnce(new Error('offline'));
    watchForNewBuild({ doc, win: fakeWindow(), reload, fetchIndex });
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(fetchIndex).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(fetchIndex).toHaveBeenCalledTimes(2));
    expect(reload).not.toHaveBeenCalled();
  });
});
