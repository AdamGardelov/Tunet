/**
 * Washer and dryer status from Home Assistant helpers.
 *
 * Each machine is a set of helpers kept up to date by an automation that
 * watches a power plug: `input_select.<id>_status` (idle | running | done),
 * `input_datetime.<id>_start`, `input_datetime.<id>_klar` and
 * `input_number.<id>_kwh` (what the last run used).
 */

export const LAUNDRY_STATES = ['idle', 'running', 'done'];

const isLaundryStatus = (entity) => {
  const options = entity?.attributes?.options;
  return (
    Array.isArray(options) &&
    options.length === LAUNDRY_STATES.length &&
    LAUNDRY_STATES.every((state) => options.includes(state))
  );
};

/** Machines found from their status helpers, when none are set up by hand. */
export function discoverLaundryMachines(entities) {
  return Object.keys(entities || {})
    .filter((id) => /^input_select\.[a-z0-9_]+_status$/.test(id) && isLaundryStatus(entities[id]))
    .sort()
    .map((id) => {
      const key = id.slice('input_select.'.length, -'_status'.length);
      const friendly = String(entities[id]?.attributes?.friendly_name || key);
      return { id: key, name: friendly.replace(/\s+status$/i, '') };
    });
}

export const timeOf = (entity) => {
  if (!entity) return null;
  const stamp = Number(entity.attributes?.timestamp);
  if (Number.isFinite(stamp) && stamp > 0) return stamp * 1000;
  const parsed = Date.parse(String(entity.state || '').replace(' ', 'T'));
  return Number.isFinite(parsed) ? parsed : null;
};

/** Is this machine a dryer? Then it gets the dryer icon. */
export const isDryer = (machine) => /tork|dry/i.test(`${machine?.id} ${machine?.name}`);

/** The current state of each machine, with the times and energy to show. */
export function laundryStatus(entities, machines) {
  return (machines || []).map((machine) => {
    const status = entities?.[`input_select.${machine.id}_status`]?.state;
    const kwh = Number(entities?.[`input_number.${machine.id}_kwh`]?.state);
    return {
      ...machine,
      state: LAUNDRY_STATES.includes(status) ? status : 'idle',
      startedAt: timeOf(entities?.[`input_datetime.${machine.id}_start`]),
      doneAt: timeOf(entities?.[`input_datetime.${machine.id}_klar`]),
      kwh: Number.isFinite(kwh) ? kwh : null,
    };
  });
}

/** "42 min" or "1 h 12 min" from milliseconds. */
export function formatDuration(ms) {
  const minutes = Math.max(0, Math.round((Number(ms) || 0) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** "07:48" in local time. */
export const formatClock = (ms) => {
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

/** "0,94" with the locale's decimal sign. */
export const formatDecimal = (value, locale = 'sv-SE') =>
  Number(value).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * The bed linen reminder: `lastEntityId` is when the linen was last changed,
 * `dueEntityId` when the next change is due (both input_datetime helpers).
 * Due once that time has passed.
 */
export function bedLinenStatus(entities, bedLinen, now = Date.now()) {
  if (!bedLinen?.dueEntityId) return null;
  const dueAt = timeOf(entities?.[bedLinen.dueEntityId]);
  if (dueAt === null) return null;
  return {
    dueAt,
    lastAt: bedLinen.lastEntityId ? timeOf(entities?.[bedLinen.lastEntityId]) : null,
    due: now >= dueAt,
  };
}

/** "4 dec" in the given locale. */
export const formatShortDate = (ms, locale = 'sv-SE') =>
  new Date(ms).toLocaleDateString(locale, { day: 'numeric', month: 'short' }).replace('.', '');
