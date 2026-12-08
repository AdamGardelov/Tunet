/**
 * Things to sort out at home, read from Home Assistant: flat batteries,
 * worn vacuum parts, warnings (such as the car's tyre pressure), updates, repairs and
 * devices that stopped responding. Pure: the card supplies the states, the
 * registries and the open repairs.
 */

export const LOW_BATTERY_PCT = 20;
export const URGENT_BATTERY_PCT = 10;
/**
 * Vacuum parts count down hours of cleaning, not clock time, so 100 hours can
 * last months. A part shows up in its last tenth or so (typical Roborock life:
 * filter 150 h, main brush 300 h, side brush 200 h, sensors cleaned every 30 h).
 */
const PART_WARNING_HOURS = [
  { match: /sensor/i, hours: 3 },
  { match: /huvudborst|main.?brush/i, hours: 30 },
  { match: /sidoborst|side.?brush/i, hours: 20 },
  { match: /filter/i, hours: 15 },
];
export const DEFAULT_PART_WARNING_HOURS = 10;
/** @param {string} text */
export const partWarningHours = (text) =>
  PART_WARNING_HOURS.find(({ match }) => match.test(text))?.hours ?? DEFAULT_PART_WARNING_HOURS;

// Phones, tablets and the car charge on their own; they are not a battery to change.
const NOT_REPLACEABLE =
  /iphone|ipad|phone|telefon|(^|[^a-z])tab([^a-z]|$)|tablet|ev[_ -]?batter|ev-batteri/i;
const PART_TIME_LEFT = /(tid_kvar|time_left|remaining|_left$|_kvar$)/i;
const HOUR_FACTOR = { s: 1 / 3600, min: 1 / 60, h: 1, d: 24 };
/**
 * Devices with one of these Home Assistant labels may go offline without it
 * being a problem, such as lamps at a cabin where the power is switched off.
 * Their batteries are still watched.
 */
export const IGNORE_OFFLINE_LABELS = new Set(['ignorera_offline', 'ignore_offline']);
// Battery level as words, e.g. a smoke detector's "low" / "middle" / "high".
const BATTERY_WORDS = /batter/i;
const LOW_BATTERY_WORDS = new Set(['low', 'critical', 'empty', 'låg']);

const nameOf = (entity) => entity?.attributes?.friendly_name || entity?.entity_id || '';
const numberOf = (entity) => {
  const value = Number.parseFloat(entity?.state);
  return Number.isFinite(value) ? value : null;
};

/** "Kontor tak Batteri" → "Kontor tak". */
export const batteryDeviceName = (name) =>
  name.replace(/[\s:–-]*(battery( level| status| state)?|batteri(nivå|status)?)$/i, '').trim() ||
  name;

/** "Dammit Återstående tid för filtret" → { device: 'Dammit', part: 'filtret' }. */
export function splitPartName(name) {
  const sv = name.match(/^(.*?)\s*Återstående tid för\s+(.+)$/i);
  if (sv) return { device: sv[1].trim(), part: sv[2].trim() };
  const en = name.match(/^(.*?)\s+(.+?)\s+(time\s+)?(left|remaining)$/i);
  if (en) return { device: en[1].trim(), part: en[2].trim() };
  return { device: '', part: name };
}

/** Hours of cleaning left, as shown. @param {number} hours */
export const describeTimeLeft = (hours) =>
  hours <= 0 ? { unit: 'now', count: 0 } : { unit: 'usage', count: Math.max(1, Math.round(hours)) };

/**
 * @typedef {{
 *   key: string,
 *   kind: 'battery' | 'part' | 'problem' | 'update' | 'repairs' | 'offline',
 *   urgent: boolean,
 *   title: { key: string, vars?: Record<string, any> },
 *   detail?: { key: string, vars?: Record<string, any> } | null,
 *   entityId?: string,
 * }} HomeTask
 */

/**
 * @param {Record<string, any>} entities
 * @param {{
 *   entityRegistry?: any[] | null,
 *   deviceRegistry?: any[] | null,
 *   repairs?: any[] | null,
 * }} [options]
 * @returns {HomeTask[]}
 */
export function buildHomeTasks(entities, options = {}) {
  const { entityRegistry = null, deviceRegistry = null, repairs = null } = options;
  const registryById = new Map((entityRegistry || []).map((entry) => [entry.entity_id, entry]));
  const isIgnored = (entityId) => {
    const entry = registryById.get(entityId);
    return Boolean(entry && (entry.hidden_by || entry.disabled_by));
  };
  const all = Object.values(entities || {}).filter(
    (entity) => entity?.entity_id && !isIgnored(entity.entity_id)
  );
  /** @type {HomeTask[]} */
  const tasks = [];

  // Batteries to change.
  all.forEach((entity) => {
    const { entity_id: id, attributes: attrs = {} } = entity;
    if (NOT_REPLACEABLE.test(`${id} ${nameOf(entity)}`)) return;
    const device = batteryDeviceName(nameOf(entity));
    if (
      id.startsWith('sensor.') &&
      attrs.device_class === 'enum' &&
      BATTERY_WORDS.test(`${id} ${nameOf(entity)}`) &&
      LOW_BATTERY_WORDS.has(String(entity.state).toLowerCase())
    ) {
      tasks.push({
        key: `battery:${id}`,
        kind: 'battery',
        urgent: false,
        title: { key: 'homeTasks.battery', vars: { name: device } },
        detail: { key: 'homeTasks.batteryLow' },
        entityId: id,
      });
      return;
    }
    if (attrs.device_class !== 'battery') return;
    if (id.startsWith('sensor.') && attrs.unit_of_measurement === '%') {
      const pct = numberOf(entity);
      if (pct === null || pct > LOW_BATTERY_PCT) return;
      tasks.push({
        key: `battery:${id}`,
        kind: 'battery',
        urgent: pct <= URGENT_BATTERY_PCT,
        title: { key: 'homeTasks.battery', vars: { name: device } },
        detail: { key: 'homeTasks.percent', vars: { pct: Math.round(pct) } },
        entityId: id,
      });
    } else if (id.startsWith('binary_sensor.') && entity.state === 'on') {
      tasks.push({
        key: `battery:${id}`,
        kind: 'battery',
        urgent: false,
        title: { key: 'homeTasks.battery', vars: { name: device } },
        detail: { key: 'homeTasks.batteryLow' },
        entityId: id,
      });
    }
  });

  // Vacuum filters and brushes.
  all.forEach((entity) => {
    const { entity_id: id, attributes: attrs = {} } = entity;
    if (!id.startsWith('sensor.') || !PART_TIME_LEFT.test(id)) return;
    const factor = HOUR_FACTOR[attrs.unit_of_measurement];
    const value = numberOf(entity);
    if (!factor || value === null) return;
    const hours = value * factor;
    if (hours > partWarningHours(`${id.split('.')[1]} ${nameOf(entity)}`)) return;
    const { device, part } = splitPartName(nameOf(entity));
    const left = describeTimeLeft(hours);
    tasks.push({
      key: `part:${id}`,
      kind: 'part',
      urgent: hours <= 0,
      // Sensors are cleaned, filters and brushes replaced.
      title: /sensor/i.test(part)
        ? {
            key: device ? 'homeTasks.cleanPart' : 'homeTasks.cleanPartOnly',
            vars: { device, part },
          }
        : device
          ? { key: 'homeTasks.part', vars: { device, part } }
          : { key: 'homeTasks.partOnly', vars: { part } },
      detail: { key: `homeTasks.left.${left.unit}`, vars: { count: left.count } },
      entityId: id,
    });
  });

  // Warnings: tyre pressure, fluids and anything else reporting a problem.
  all.forEach((entity) => {
    if (
      entity.entity_id.startsWith('binary_sensor.') &&
      entity.attributes?.device_class === 'problem' &&
      entity.state === 'on'
    ) {
      tasks.push({
        key: `problem:${entity.entity_id}`,
        kind: 'problem',
        urgent: true,
        title: { key: 'homeTasks.problem', vars: { name: nameOf(entity) } },
        detail: null,
        entityId: entity.entity_id,
      });
    }
  });

  // Updates.
  all.forEach((entity) => {
    const attrs = entity.attributes || {};
    if (!entity.entity_id.startsWith('update.') || entity.state !== 'on') return;
    if (attrs.skipped_version && attrs.skipped_version === attrs.latest_version) return;
    const name = (attrs.title || nameOf(entity)).replace(/\s*(update|uppdatering)$/i, '').trim();
    tasks.push({
      key: `update:${entity.entity_id}:${attrs.latest_version || ''}`,
      kind: 'update',
      urgent: false,
      title: { key: 'homeTasks.update', vars: { name } },
      detail:
        attrs.installed_version && attrs.latest_version
          ? {
              key: 'homeTasks.versions',
              vars: { from: attrs.installed_version, to: attrs.latest_version },
            }
          : null,
      entityId: entity.entity_id,
    });
  });

  // Open repairs in Home Assistant.
  const openRepairs = (repairs || []).filter((issue) => !issue.ignored && !issue.dismissed_version);
  if (openRepairs.length > 0) {
    tasks.push({
      key: `repairs:${openRepairs
        .map((issue) => `${issue.domain}.${issue.issue_id}`)
        .sort()
        .join(',')}`,
      kind: 'repairs',
      urgent: openRepairs.some((issue) => ['error', 'critical'].includes(issue.severity)),
      title: { key: 'homeTasks.repairs' },
      detail: { key: 'homeTasks.repairsCount', vars: { count: openRepairs.length } },
    });
  }

  // Devices where nothing responds any more (a phone with a few unsupported
  // sensors still works). Needs the registries to know what is one device.
  if (entityRegistry && deviceRegistry) {
    const deviceNames = new Map(
      deviceRegistry.map((device) => [device.id, device.name_by_user || device.name || ''])
    );
    const mayBeOff = new Set(
      deviceRegistry
        .filter((device) => (device.labels || []).some((label) => IGNORE_OFFLINE_LABELS.has(label)))
        .map((device) => device.id)
    );
    const byDevice = new Map();
    all.forEach((entity) => {
      const deviceId = registryById.get(entity.entity_id)?.device_id;
      if (!deviceId || mayBeOff.has(deviceId)) return;
      if (!byDevice.has(deviceId)) byDevice.set(deviceId, []);
      byDevice.get(deviceId).push(entity);
    });
    const offline = [];
    byDevice.forEach((list, deviceId) => {
      if (list.every((entity) => entity.state === 'unavailable')) {
        offline.push({ id: deviceId, name: deviceNames.get(deviceId) || nameOf(list[0]) });
      }
    });
    if (offline.length > 0) {
      offline.sort((a, b) => a.name.localeCompare(b.name));
      const names = offline.map((device) => device.name);
      tasks.push({
        key: `offline:${offline
          .map((device) => device.id)
          .sort()
          .join(',')}`,
        kind: 'offline',
        urgent: false,
        title:
          offline.length === 1
            ? { key: 'homeTasks.offlineOne', vars: { name: names[0] } }
            : { key: 'homeTasks.offline', vars: { count: offline.length } },
        detail:
          offline.length === 1
            ? null
            : {
                key: offline.length > 3 ? 'homeTasks.namesMore' : 'homeTasks.names',
                vars: { names: names.slice(0, 3).join(', '), more: offline.length - 3 },
              },
      });
    }
  }

  const order = ['problem', 'battery', 'part', 'repairs', 'update', 'offline'];
  return tasks.sort(
    (a, b) => Number(b.urgent) - Number(a.urgent) || order.indexOf(a.kind) - order.indexOf(b.kind)
  );
}

/**
 * When a put-aside task shows again: a time (ms), or null when it stays away
 * until it is done. Older saves only hold when it was put aside.
 */
export const snoozedUntil = (entry) =>
  entry && typeof entry === 'object' && Number.isFinite(entry.until) ? entry.until : null;

/** Whether a task with this saved entry is still put aside at `now`. */
export const isPutAside = (entry, now = Date.now()) => {
  if (!entry) return false;
  const until = snoozedUntil(entry);
  return until === null || until > now;
};

/** Drop tasks the user has put aside, until they are done or their time is up. */
export const visibleHomeTasks = (tasks, dismissed, now = Date.now()) =>
  tasks.filter((task) => !(dismissed && isPutAside(dismissed[task.key], now)));

export const SNOOZE_HOUR = 7;

/** When "tomorrow" or "in a week" is: that morning, at seven. */
export function snoozeTime(choice, now = new Date()) {
  const days = choice === 'week' ? 7 : 1;
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, SNOOZE_HOUR);
  return at.getTime();
}
