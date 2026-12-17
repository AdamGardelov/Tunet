/**
 * Screensaver settings for a wall-mounted screen: after some minutes without
 * a touch the dashboard gives way to a large clock, and between the night
 * hours that clock is dimmed. Kept per device (and in its profile).
 */

export const SCREENSAVER_STORAGE_KEY = 'tunet_screensaver';

export const DEFAULT_SCREENSAVER = Object.freeze({
  enabled: false,
  afterMinutes: 5,
  nightFrom: 22,
  nightTo: 6,
});

const hour = (value, fallback) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
};

/** @param {any} raw */
export function normalizeScreensaver(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const minutes = Number(src.afterMinutes);
  return {
    enabled: src.enabled === true,
    afterMinutes:
      Number.isFinite(minutes) && minutes >= 1
        ? Math.min(60, Math.round(minutes))
        : DEFAULT_SCREENSAVER.afterMinutes,
    nightFrom: hour(src.nightFrom, DEFAULT_SCREENSAVER.nightFrom),
    nightTo: hour(src.nightTo, DEFAULT_SCREENSAVER.nightTo),
  };
}

export function readScreensaver() {
  try {
    const raw = globalThis.localStorage?.getItem(SCREENSAVER_STORAGE_KEY);
    return normalizeScreensaver(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeScreensaver(null);
  }
}

/**
 * Whether the time falls in the night window; the window may pass midnight
 * (22 → 6). Equal hours mean no night.
 * @param {Date} date
 * @param {number} from
 * @param {number} to
 */
export function isNightTime(date, from, to) {
  const h = date.getHours();
  if (from === to) return false;
  return from < to ? h >= from && h < to : h >= from || h < to;
}
