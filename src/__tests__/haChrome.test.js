import { describe, expect, it, vi } from 'vitest';
import { hideHaHeader, openHaMenu, isInsideHomeAssistant } from '../utils/haChrome';

// Home Assistant's add-on page: a shadow root with a title bar and the iframe.
function makeHost() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  const header = document.createElement('div');
  header.className = 'header';
  const frame = document.createElement('iframe');
  root.append(header, frame);
  const win = { frameElement: frame, parent: window, MutationObserver, CustomEvent };
  return { root, header, frame, win };
}

describe('Home Assistant title bar', () => {
  it('does nothing when Tunet runs on its own', () => {
    const win = { frameElement: null };
    expect(isInsideHomeAssistant(win)).toBe(false);
    expect(() => hideHaHeader(win)()).not.toThrow();
    expect(openHaMenu(win)).toBe(false);
  });

  it('hides the bar, gives Tunet the full height and shows it again', () => {
    const { header, frame, win } = makeHost();
    expect(isInsideHomeAssistant(win)).toBe(true);
    const restore = hideHaHeader(win);
    expect(header.style.display).toBe('none');
    expect(frame.style.height).toBe('100%');
    restore();
    expect(header.style.display).toBe('');
    expect(frame.style.height).toBe('');
  });

  it('hides a bar that Home Assistant draws again', async () => {
    const { root, header, win } = makeHost();
    const restore = hideHaHeader(win);
    header.remove();
    const again = document.createElement('div');
    again.className = 'header';
    root.prepend(again);
    await new Promise((r) => setTimeout(r, 0));
    expect(again.style.display).toBe('none');
    restore();
  });

  it('opens the menu the way the menu button does', () => {
    const { frame, win } = makeHost();
    const onToggle = vi.fn();
    frame.addEventListener('hass-toggle-menu', onToggle);
    expect(openHaMenu(win)).toBe(true);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
