// Where a person is, for the people card on the phone: a place name, the
// distance from home and since when. Everything is worked out from what Home
// Assistant already has; no position leaves the house.

const EARTH_RADIUS_KM = 6371;

const toRadians = (degrees) => (degrees * Math.PI) / 180;

const isCoordinate = (value) => typeof value === 'number' && Number.isFinite(value);

/** Great-circle distance in km between two points, or null when one is missing. */
export function distanceKm(lat1, lon1, lat2, lon2) {
  if (![lat1, lon1, lat2, lon2].every(isCoordinate)) return null;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** A person's distance from the home zone in km, or null without a position. */
export function distanceFromHomeKm(person, entities) {
  const home = entities?.['zone.home']?.attributes;
  const attrs = person?.attributes;
  if (!home || !attrs) return null;
  return distanceKm(attrs.latitude, attrs.longitude, home.latitude, home.longitude);
}

/** "850 m", "4,2 km", "37 km" in the given locale. */
export function formatDistance(km, locale) {
  if (!isCoordinate(km)) return '';
  if (km < 1) {
    const metres = Math.max(50, Math.round((km * 1000) / 50) * 50);
    return `${metres.toLocaleString(locale)} m`;
  }
  const digits = km < 10 ? 1 : 0;
  return `${km.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })} km`;
}

const normalize = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

/** The named zone a person is in (not home), e.g. the cabin, or null. */
export function personZoneName(person, entities) {
  const state = normalize(person?.state);
  if (!state || state === 'home' || state === 'not_home' || state === 'unknown') return null;
  const match = Object.entries(entities || {}).find(
    ([id, zone]) =>
      id.startsWith('zone.') &&
      (normalize(id.split('.')[1]) === state ||
        normalize(zone?.attributes?.friendly_name) === state)
  );
  return match ? match[1].attributes?.friendly_name || person.state : person.state;
}

/**
 * The phone's own street-level place: the companion app's geocoded location
 * sensor next to the person's tracker (device_tracker.x → sensor.x_geocoded_location).
 */
export function geocodedPlace(person, entities) {
  const trackers = [
    person?.attributes?.source,
    ...(Array.isArray(person?.attributes?.device_trackers)
      ? person.attributes.device_trackers
      : []),
  ].filter((id) => typeof id === 'string' && id.startsWith('device_tracker.'));
  for (const tracker of trackers) {
    const sensor = entities?.[`sensor.${tracker.split('.')[1]}_geocoded_location`];
    if (!sensor || ['unknown', 'unavailable', ''].includes(String(sensor.state))) continue;
    const a = sensor.attributes || {};
    const street = a.Thoroughfare || a.thoroughfare;
    const town = a.Locality || a.locality || a['Sub Locality'] || a.SubLocality;
    const parts = [street || a.Name || a.name, town].filter(Boolean);
    const unique = parts.filter((part, index) => parts.indexOf(part) === index);
    if (unique.length) return unique.join(', ');
    const firstLine = String(sensor.state).split('\n')[0].trim();
    if (firstLine) return firstLine;
  }
  return null;
}

const sameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/** "16:40" today, "igår 16:40" yesterday, "8 dec." before that. */
export function formatSince(value, now, locale, yesterdayLabel) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const today = now instanceof Date ? now : new Date();
  if (sameDay(date, today)) return time;
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (sameDay(date, yesterday)) return `${yesterdayLabel} ${time}`;
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}
