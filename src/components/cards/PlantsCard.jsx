import { memo } from 'react';
import { ChevronRight, Leaf, Sprout } from '../../icons';
import { PLANT_ICON_PATHS, plantIconName } from './plantIcons';

const fill = (template, values = {}) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template
  );

const DEFAULTS = { minMoisture: 15, maxMoisture: 60, minConductivity: 350, minLight: 1000 };

/** Worst first: the order a plant's needs are shown in, and the tiles are sorted by. */
const SEVERITY = ['thirsty', 'offline', 'wet', 'food', 'dark', 'battery', 'ok'];

const TONES = {
  thirsty: 'error',
  offline: null,
  wet: 'warning',
  food: 'warning',
  dark: 'warning',
  battery: 'warning',
  ok: 'success',
};

const toneStyle = (status) => {
  const tone = TONES[status];
  if (!tone) {
    return { fg: 'var(--text-muted)', bg: 'var(--card-bg)', border: 'var(--card-border)' };
  }
  return {
    fg: `var(--status-${tone}-fg)`,
    bg: `var(--status-${tone}-bg)`,
    border: `var(--status-${tone}-border)`,
  };
};

/** A sensor's value, or a fixed one from the settings (for trying the card out). */
const readNumber = (entities, id, fixed) => {
  if (!id) return Number.isFinite(fixed) ? fixed : undefined;
  const value = Number(entities?.[id]?.state);
  return Number.isFinite(value) ? value : null;
};

/**
 * Each plant's readings and what it needs most. A reading is undefined when
 * the plant has no such sensor and null when the sensor does not answer.
 * Light only counts while the sun is up, so every plant is not "too dark"
 * at night.
 */
export function plantRows(entities, items) {
  const sun = entities?.['sun.sun'];
  const sunUp = sun ? sun.state === 'above_horizon' : true;
  const rows = (items || []).map((item, index) => {
    const limits = { ...DEFAULTS, ...item };
    const moisture = readNumber(entities, item.moistureEntityId, item.moisture);
    const conductivity = readNumber(entities, item.conductivityEntityId, item.conductivity);
    const light = readNumber(entities, item.illuminanceEntityId, item.illuminance);
    const battery = readNumber(entities, item.batteryEntityId, item.battery);
    const lightOk = light == null || !sunUp ? null : light >= limits.minLight;
    const foodOk = conductivity == null ? null : conductivity >= limits.minConductivity;
    let status = 'ok';
    if (moisture == null) status = 'offline';
    else if (moisture < limits.minMoisture) status = 'thirsty';
    else if (moisture > limits.maxMoisture) status = 'wet';
    else if (foodOk === false) status = 'food';
    else if (lightOk === false) status = 'dark';
    else if (battery != null && battery < 10) status = 'battery';
    return {
      key: item.moistureEntityId || `${item.name}-${index}`,
      name: item.name || entities?.[item.moistureEntityId]?.attributes?.friendly_name || '',
      room: item.room || '',
      icon: plantIconName(item),
      moisture,
      maxMoisture: limits.maxMoisture,
      lightOk,
      hasLight: light !== undefined,
      foodOk,
      hasFood: conductivity !== undefined,
      status,
    };
  });
  return rows.sort(
    (a, b) =>
      SEVERITY.indexOf(a.status) - SEVERITY.indexOf(b.status) ||
      (a.moisture ?? 0) - (b.moisture ?? 0)
  );
}

const joinNames = (names, and) =>
  names.length > 1
    ? `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`
    : names[0];

/**
 * What the plants need, grouped by need, worst first: [{ status, names }].
 */
export function plantNeeds(rows) {
  const groups = new Map();
  rows
    .filter((row) => row.status !== 'ok')
    .forEach((row) => {
      if (!groups.has(row.status)) groups.set(row.status, []);
      groups.get(row.status).push(row.name);
    });
  return [...groups.entries()].map(([status, names]) => ({ status, names }));
}

/**
 * For the home page: one row that only shows while a plant needs something,
 * like the laundry when a machine is done. Tapping it opens the plants page.
 */
function PlantsAlert({ cardId, rows, title, dragProps, controls, cardStyle, editMode, onOpen, t }) {
  const needs = plantNeeds(rows);
  if (needs.length === 0 && !editMode) return null;
  const [first, ...rest] = needs;
  const tone = first ? toneStyle(first.status) : toneStyle('ok');
  const line = (need) => `${t(`plants.${need.status}`)}: ${joinNames(need.names, t('plants.and'))}`;
  const canOpen = Boolean(onOpen) && !editMode;
  return (
    <section
      key={cardId}
      {...dragProps}
      data-testid="plants-alert"
      aria-label={title}
      className={`relative flex h-full flex-col overflow-hidden rounded-3xl border px-4 py-1 font-sans ${editMode ? 'cursor-move' : ''}`}
      style={cardStyle}
    >
      {controls}
      <div className="flex min-h-[4.25rem] items-center gap-3 py-3">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
          style={{ backgroundColor: tone.bg, color: tone.fg }}
        >
          <Leaf className="h-[22px] w-[22px] stroke-[1.8px]" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-tight font-semibold text-[var(--text-primary)]">
            {title}
          </span>
          {first ? (
            <>
              <span
                className="mt-0.5 block truncate text-[13px] leading-tight font-semibold"
                style={{ color: tone.fg }}
              >
                {line(first)}
              </span>
              {rest.map((need) => (
                <span
                  key={need.status}
                  className="mt-0.5 block truncate text-xs leading-tight text-[var(--text-muted)]"
                >
                  {line(need)}
                </span>
              ))}
            </>
          ) : (
            <span className="mt-0.5 block truncate text-xs leading-tight text-[var(--text-muted)]">
              {t('plants.allGood')}
            </span>
          )}
        </span>
        {canOpen && (
          <button
            type="button"
            onClick={onOpen}
            aria-label={t('plants.showLabel')}
            className="flex h-11 shrink-0 items-center gap-1 rounded-2xl border px-3.5 text-sm font-semibold transition-colors active:scale-95"
            style={{ color: tone.fg, backgroundColor: tone.bg, borderColor: tone.border }}
          >
            {t('plants.show')}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * Plants: a line on how many need something, and a tile per plant with its
 * icon, a soil moisture bar and what it needs most.
 */
function PlantsCard({
  cardId,
  entities,
  settings,
  items,
  dragProps,
  controls,
  cardStyle,
  editMode,
  onOpen,
  t,
}) {
  const rows = plantRows(entities, items ?? settings?.items);
  const needs = rows.filter((row) => row.status !== 'ok').length;
  const title = settings?.title || t('plants.title');

  if (settings?.layout === 'alert') {
    return (
      <PlantsAlert
        cardId={cardId}
        rows={rows}
        title={title}
        dragProps={dragProps}
        controls={controls}
        cardStyle={cardStyle}
        editMode={editMode}
        onOpen={onOpen}
        t={t}
      />
    );
  }

  const statusLabel = (status) => t(`plants.${status}`);

  return (
    <section
      key={cardId}
      {...dragProps}
      data-testid="plants-card"
      aria-label={title}
      className={`relative flex h-full flex-col gap-3 overflow-hidden rounded-3xl border p-4 font-sans ${editMode ? 'cursor-move' : ''}`}
      style={cardStyle}
    >
      {controls}
      <div className="flex items-center gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
          style={{ backgroundColor: 'var(--status-success-bg)', color: 'var(--status-success-fg)' }}
        >
          <Leaf className="h-5 w-5 stroke-[1.8px]" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-tight font-semibold text-[var(--text-primary)]">
            {title}
          </span>
          <span className="mt-0.5 block truncate text-xs leading-tight text-[var(--text-muted)]">
            {rows.length === 0
              ? t('plants.empty')
              : needs > 0
                ? fill(t('plants.needCount'), { count: needs, total: rows.length })
                : t('plants.allGood')}
          </span>
        </span>
        {rows.length > 0 && (
          <span className="text-[26px] leading-none font-light text-[var(--text-primary)] tabular-nums">
            {rows.length - needs}
            <span className="ml-1 text-xs font-normal text-[var(--text-muted)]">
              {t('plants.okCount')}
            </span>
          </span>
        )}
      </div>
      {rows.length > 0 && (
        <ul className="grid grid-cols-2 gap-2.5">
          {rows.map((row) => {
            const tone = toneStyle(row.status);
            const iconPath = row.icon ? PLANT_ICON_PATHS[row.icon] : null;
            const scale = Math.max(80, row.maxMoisture + 20);
            const share = row.moisture == null ? 0 : Math.min(1, Math.max(0, row.moisture / scale));
            return (
              <li
                key={row.key}
                data-testid="plant-tile"
                data-status={row.status}
                data-icon={row.icon || 'none'}
                className="flex min-w-0 flex-col gap-2.5 rounded-[20px] border p-3"
                style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--card-border)' }}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px]"
                    style={{ backgroundColor: tone.bg, color: tone.fg }}
                  >
                    {iconPath ? (
                      <svg width="24" height="24" viewBox="0 0 512 512" aria-hidden="true">
                        <path fill="currentColor" fillRule="evenodd" d={iconPath} />
                      </svg>
                    ) : (
                      <Sprout className="h-5 w-5 stroke-[1.8px]" aria-hidden="true" />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm leading-tight font-semibold text-[var(--text-primary)]">
                      {row.name}
                    </span>
                    {row.room && (
                      <span className="mt-0.5 truncate text-[11px] leading-tight text-[var(--text-muted)]">
                        {row.room}
                      </span>
                    )}
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="relative block h-1.5 flex-1 overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--card-border)' }}
                    role="img"
                    aria-label={
                      row.moisture == null
                        ? statusLabel('offline')
                        : fill(t('plants.moisture'), { value: Math.round(row.moisture) })
                    }
                  >
                    <span
                      className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700"
                      style={{ width: `${share * 100}%`, backgroundColor: tone.fg }}
                      aria-hidden="true"
                    />
                  </span>
                  <span className="w-8 text-right text-xs text-[var(--text-secondary)] tabular-nums">
                    {row.moisture == null ? '–' : `${Math.round(row.moisture)}%`}
                  </span>
                </span>
                <span
                  className="self-start rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap"
                  style={{ color: tone.fg, backgroundColor: tone.bg, borderColor: tone.border }}
                >
                  {statusLabel(row.status)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default memo(PlantsCard);
