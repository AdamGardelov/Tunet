// Tunet runs inside Home Assistant as an add-on page (ingress). That page is
// served from the same address as Home Assistant, so Tunet may reach the frame
// around it. On a phone, Home Assistant puts a title bar with a menu button
// above the add-on; these helpers hide that bar and open the menu instead.

export const HIDE_HA_HEADER_STORAGE_KEY = 'tunet_hide_ha_header';

const MARK = 'data-tunet-hidden';

/** @typedef {any} HostWindow */

export function readHideHaHeader() {
  try {
    return localStorage.getItem(HIDE_HA_HEADER_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * The iframe Home Assistant shows Tunet in, or null when Tunet runs on its own.
 * @param {HostWindow} [win]
 */
export function getHostFrame(win = globalThis.window) {
  try {
    return win?.frameElement ?? null;
  } catch {
    return null;
  }
}

/**
 * Whether Tunet is shown inside Home Assistant.
 * @param {HostWindow} [win]
 */
export function isInsideHomeAssistant(win = globalThis.window) {
  return Boolean(getHostFrame(win));
}

function findHeader(frame) {
  const root = frame?.getRootNode?.();
  if (!root?.querySelector) return null;
  const header = root.querySelector('.header');
  return header && header !== frame && !header.contains(frame) ? header : null;
}

function hide(frame) {
  const header = findHeader(frame);
  if (header && header.getAttribute(MARK) !== 'true') {
    header.setAttribute(MARK, 'true');
    header.style.setProperty('display', 'none', 'important');
  }
  if (frame.getAttribute(MARK) !== 'true') {
    frame.setAttribute(MARK, 'true');
    frame.style.setProperty('height', '100%', 'important');
  }
}

function show(frame) {
  const root = frame?.getRootNode?.();
  root?.querySelectorAll?.(`[${MARK}]`).forEach((el) => {
    el.removeAttribute(MARK);
    el.style.removeProperty('display');
    el.style.removeProperty('height');
  });
  if (frame?.getAttribute?.(MARK)) {
    frame.removeAttribute(MARK);
    frame.style.removeProperty('height');
  }
}

/**
 * Hide Home Assistant's title bar above Tunet, and keep it hidden when Home
 * Assistant draws it again (for example after turning the phone). Returns a
 * function that shows the bar again. Does nothing outside Home Assistant.
 * @param {any} [win]
 */
export function hideHaHeader(win = globalThis.window) {
  const frame = getHostFrame(win);
  if (!frame) return () => {};
  try {
    hide(frame);
    const root = frame.getRootNode();
    const Observer = win.parent?.MutationObserver || win.MutationObserver;
    const observer = Observer ? new Observer(() => hide(frame)) : null;
    observer?.observe(root, { childList: true, subtree: true });
    return () => {
      observer?.disconnect();
      show(frame);
    };
  } catch {
    return () => {};
  }
}

/**
 * Open Home Assistant's side menu, as its own menu button does.
 * @param {HostWindow} [win]
 */
export function openHaMenu(win = globalThis.window) {
  const frame = getHostFrame(win);
  if (!frame) return false;
  try {
    const Event = win.parent?.CustomEvent || win.CustomEvent;
    frame.dispatchEvent(new Event('hass-toggle-menu', { bubbles: true, composed: true }));
    return true;
  } catch {
    return false;
  }
}
