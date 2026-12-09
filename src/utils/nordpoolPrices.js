/**
 * Electricity prices for the Nordpool card and its popup, from either the
 * Nord Pool integration built into Home Assistant (prices come from its
 * nordpool.get_prices_for_date action) or the older Nordpool add-on from
 * HACS (prices are in the sensor's attributes).
 *
 * A price is { start, end, value }, with start and end as ISO times and
 * value in the currency per kWh.
 */

const asNumber = (value) => {
  const number = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(number) ? number : null;
};

/** True when the sensor carries its own price list (the HACS add-on). */
export const hasAttributePrices = (entity) => {
  const attrs = entity?.attributes || {};
  return Array.isArray(attrs.raw_today) || Array.isArray(attrs.today);
};

/** "YYYY-MM-DD" for the local day of `date`. */
export const localDateKey = (date) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** Spreads a list of prices evenly over the local day that starts at `dayStart`. */
function spreadOverDay(values, dayStart) {
  if (!values.length) return [];
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);
  const step = (dayEnd.getTime() - dayStart.getTime()) / values.length;
  return values
    .map((value, index) => ({
      start: new Date(dayStart.getTime() + index * step).toISOString(),
      end: new Date(dayStart.getTime() + (index + 1) * step).toISOString(),
      value: asNumber(value),
    }))
    .filter((price) => price.value !== null);
}

const fromRaw = (list) =>
  (Array.isArray(list) ? list : [])
    .map((item) => ({
      start: item?.start ? new Date(item.start).toISOString() : null,
      end: item?.end ? new Date(item.end).toISOString() : null,
      value: asNumber(item?.value ?? item?.price),
    }))
    .filter((price) => price.start && price.end && price.value !== null);

/** Prices from the HACS add-on's attributes, today followed by tomorrow when known. */
export function pricesFromAttributes(entity, now = new Date()) {
  const attrs = entity?.attributes || {};
  const tomorrowValid = attrs.tomorrow_valid === true;
  if (Array.isArray(attrs.raw_today)) {
    return [...fromRaw(attrs.raw_today), ...(tomorrowValid ? fromRaw(attrs.raw_tomorrow) : [])];
  }
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return [
    ...spreadOverDay(Array.isArray(attrs.today) ? attrs.today : [], today),
    ...(tomorrowValid && Array.isArray(attrs.tomorrow)
      ? spreadOverDay(attrs.tomorrow, tomorrow)
      : []),
  ];
}

/**
 * Prices from nordpool.get_prices_for_date, which answers per area in the
 * currency per MWh.
 */
export function pricesFromServiceResponse(response, area) {
  const body = response?.response ?? response?.service_response ?? response;
  const list = body?.[area] ?? Object.values(body || {}).find(Array.isArray) ?? [];
  return fromRaw(list).map((price) => ({ ...price, value: price.value / 1000 }));
}

/** Index of the price that covers `now`, or -1. */
export function findCurrentPriceIndex(prices, now = new Date()) {
  const time = now.getTime();
  return prices.findIndex(
    (price) => time >= new Date(price.start).getTime() && time < new Date(price.end).getTime()
  );
}

/** Lowest, highest and average price over the local day of `now`. */
export function priceStatsForDay(prices, now = new Date()) {
  const key = localDateKey(now);
  const sameDay = prices.filter((price) => localDateKey(new Date(price.start)) === key);
  const values = (sameDay.length ? sameDay : prices).map((price) => price.value);
  if (!values.length) return { min: 0, max: 0, avg: 0 };
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    avg: values.reduce((sum, value) => sum + value, 0) / values.length,
  };
}

/** Area and currency of a built-in Nord Pool sensor, from its registry entry. */
export function nordpoolSourceOf(registryEntry, entity) {
  if (!registryEntry || registryEntry.platform !== 'nordpool') return null;
  const area = String(registryEntry.unique_id || '').split('-')[0];
  const unit = String(entity?.attributes?.unit_of_measurement || '');
  const currency = unit.split('/')[0] || undefined;
  if (!area || !registryEntry.config_entry_id) return null;
  return { configEntryId: registryEntry.config_entry_id, area, currency };
}

const minutesOfDay = (date) => date.getHours() * 60 + date.getMinutes();
const parseClock = (value) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''));
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

/** True when `date` starts inside from–until ("HH:MM"; until is exclusive and may pass midnight). */
export function startsWithinHours(date, from, until) {
  const start = parseClock(from);
  const end = parseClock(until);
  if (start === null || end === null) return true;
  const minute = minutesOfDay(date);
  return start <= end ? minute >= start && minute < end : minute >= start || minute < end;
}

/** Time-weighted average price over [start, end), or null if a part has no price. */
function averageOver(prices, startTime, endTime) {
  let covered = 0;
  let sum = 0;
  for (const price of prices) {
    const from = Math.max(startTime, new Date(price.start).getTime());
    const to = Math.min(endTime, new Date(price.end).getTime());
    if (to > from) {
      covered += to - from;
      sum += price.value * (to - from);
    }
  }
  return covered >= endTime - startTime - 1000 ? sum / covered : null;
}

/**
 * The cheapest time to run something for `hours`, within the prices that are
 * known. With `step` (hours) the start is a delay the machine can be set to:
 * now, or a whole number of steps from now, up to `maxDelay` hours. Without
 * it the run may start now or at any later price change.
 *
 * @param {Array<{ start: string, end: string, value: number }>} prices
 * @param {number} hours
 * @param {{ now?: Date, from?: string, until?: string, step?: number, maxDelay?: number }} [options]
 * @returns {{ start: Date, end: Date, avg: number, startsNow: boolean, delayHours: number } | null}
 */
export function cheapestWindow(
  prices,
  hours,
  { now = new Date(), from, until, step, maxDelay } = {}
) {
  const length = Number(hours) * 3600 * 1000;
  if (!prices.length || !(length > 0)) return null;
  const nowTime = now.getTime();
  const lastEnd = Math.max(...prices.map((price) => new Date(price.end).getTime()));
  const stepMs = Number(step) > 0 ? Number(step) * 3600 * 1000 : null;
  const maxDelayMs = Number(maxDelay) > 0 ? Number(maxDelay) * 3600 * 1000 : Infinity;
  const starts = [];
  if (stepMs) {
    for (
      let delay = 0;
      delay <= maxDelayMs && nowTime + delay + length <= lastEnd;
      delay += stepMs
    ) {
      starts.push(nowTime + delay);
    }
  } else {
    starts.push(
      nowTime,
      ...prices
        .map((price) => new Date(price.start).getTime())
        .filter((time) => time > nowTime && time - nowTime <= maxDelayMs)
    );
  }
  let best = null;
  for (const startTime of starts) {
    if (!startsWithinHours(new Date(startTime), from, until)) continue;
    const avg = averageOver(prices, startTime, startTime + length);
    if (avg === null) continue;
    if (!best || avg < best.avg - 1e-9) {
      best = { start: new Date(startTime), end: new Date(startTime + length), avg };
    }
  }
  if (!best) return null;
  const delayHours = Math.round(((best.start.getTime() - nowTime) / 3600000) * 100) / 100;
  return { ...best, startsNow: delayHours === 0, delayHours };
}

/**
 * True for prices in a Norwegian area, the only place the electricity
 * subsidy (strømstøtte) in the popup applies.
 */
export function isNorwegianPrice(entity) {
  const attrs = entity?.attributes || {};
  const unit = String(attrs.unit_of_measurement || attrs.unit || '');
  return (
    attrs.currency === 'NOK' ||
    /^NOK\b/i.test(unit) ||
    /^NO\d$/i.test(String(attrs.region || attrs.area || '')) ||
    /_no[1-5](_|$)/i.test(String(entity?.entity_id || ''))
  );
}
