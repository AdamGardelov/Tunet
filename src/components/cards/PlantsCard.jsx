import { Fragment, memo, useState } from 'react';
import {
  Battery,
  ChevronDown,
  ChevronRight,
  Droplets,
  Leaf,
  Sprout,
  Sun,
  Thermometer,
  X,
} from '../../icons';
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
    const temperature = readNumber(entities, item.temperatureEntityId, item.temperature);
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
      minMoisture: limits.minMoisture,
      maxMoisture: limits.maxMoisture,
      light,
      minLight: limits.minLight,
      lightOk,
      sunUp,
      conductivity,
      minConductivity: limits.minConductivity,
      foodOk,
      temperature,
      battery,
      status,
    };
  });
  return rows.sort(
    (a, b) =>
      SEVERITY.indexOf(a.status) - SEVERITY.indexOf(b.status) ||
      (a.moisture ?? 0) - (b.moisture ?? 0)
  );
}

function PlantIcon({ icon, className = 'h-5 w-5' }) {
  const path = icon ? PLANT_ICON_PATHS[icon] : null;
  if (!path) return <Sprout className={`${className} stroke-[1.8px]`} aria-hidden="true" />;
  return (
    <svg className={className} viewBox="0 0 512 512" aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" d={path} />
    </svg>
  );
}

/**
 * Everything the sensor knows about one plant, under its row of tiles:
 * moisture against its good range, light, nutrients, temperature, battery.
 */
function PlantDetails({ row, locale, onClose, t }) {
  const tone = toneStyle(row.status);
  const number = (value) => Math.round(value).toLocaleString(locale);
  const metrics = [
    {
      key: 'moisture',
      Icon: Droplets,
      label: t('plants.moistureLabel'),
      value: row.moisture == null ? '–' : `${number(row.moisture)} %`,
      note: fill(t('plants.range'), { min: row.minMoisture, max: row.maxMoisture }),
      bad: row.status === 'thirsty' || row.status === 'wet',
    },
    row.light !== undefined && {
      key: 'light',
      Icon: Sun,
      label: t('plants.light'),
      value: row.light == null ? '–' : `${number(row.light)} lx`,
      note: row.sunUp
        ? fill(t('plants.atLeast'), { value: `${number(row.minLight)} lx` })
        : t('plants.night'),
      bad: row.lightOk === false,
    },
    row.conductivity !== undefined && {
      key: 'food',
      Icon: Sprout,
      label: t('plants.nutrition'),
      value: row.conductivity == null ? '–' : `${number(row.conductivity)} µS/cm`,
      note: fill(t('plants.atLeast'), { value: number(row.minConductivity) }),
      bad: row.foodOk === false,
    },
    row.temperature !== undefined && {
      key: 'temperature',
      Icon: Thermometer,
      label: t('plants.temperature'),
      value:
        row.temperature == null
          ? '–'
          : `${row.temperature.toLocaleString(locale, { maximumFractionDigits: 1 })}°`,
      note: null,
      bad: false,
    },
    row.battery !== undefined && {
      key: 'battery',
      Icon: Battery,
      label: t('plants.battery'),
      value: row.battery == null ? '–' : `${number(row.battery)} %`,
      note: null,
      bad: row.status === 'battery',
    },
  ].filter(Boolean);
  return (
    <li
      data-testid="plant-details"
      className="col-span-2 flex flex-col gap-3 rounded-[20px] border p-3"
      style={{ backgroundColor: 'var(--card-bg)', borderColor: tone.border }}
    >
      <span className="flex items-center gap-2">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px]"
          style={{ backgroundColor: tone.bg, color: tone.fg }}
        >
          <PlantIcon icon={row.icon} className="h-6 w-6" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] leading-tight font-semibold text-[var(--text-primary)]">
            {row.name}
          </span>
          <span
            className="mt-0.5 truncate text-xs leading-tight font-semibold"
            style={{ color: tone.fg }}
          >
            {t(`plants.${row.status}`)}
          </span>
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('plants.close')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-[var(--text-secondary)] transition-colors hover:bg-[var(--glass-bg-hover)] active:scale-95"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </span>
      <span className="grid grid-cols-2 gap-1.5">
        {metrics.map(({ key, Icon, label, value, note, bad }) => (
          <span
            key={key}
            data-testid="plant-metric"
            className="flex min-w-0 flex-col gap-0.5 rounded-2xl px-3 py-2.5"
            style={{ backgroundColor: 'var(--glass-bg)' }}
          >
            <span className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </span>
            <span
              className="truncate text-[15px] font-semibold tabular-nums"
              style={{ color: bad ? tone.fg : 'var(--text-primary)' }}
            >
              {value}
            </span>
            {note && <span className="truncate text-[11px] text-[var(--text-muted)]">{note}</span>}
          </span>
        ))}
      </span>
    </li>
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
  locale = 'sv-SE',
  t,
}) {
  const [openKey, setOpenKey] = useState(null);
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
          {rows.map((row, index) => {
            const tone = toneStyle(row.status);
            const scale = Math.max(80, row.maxMoisture + 20);
            const share = row.moisture == null ? 0 : Math.min(1, Math.max(0, row.moisture / scale));
            const open = openKey === row.key;
            // The details open under the row of two tiles the plant is in.
            const openRow = rows.findIndex((other) => other.key === openKey);
            const detailsHere = openRow !== -1 && Math.min(openRow | 1, rows.length - 1) === index;
            return (
              <Fragment key={row.key}>
                <li
                  className="min-w-0"
                  data-testid="plant-tile"
                  data-status={row.status}
                  data-icon={row.icon || 'none'}
                >
                  <button
                    type="button"
                    onClick={() => !editMode && setOpenKey(open ? null : row.key)}
                    disabled={editMode}
                    aria-expanded={open}
                    aria-label={fill(t('plants.details'), { name: row.name })}
                    className="flex h-full w-full min-w-0 flex-col gap-2.5 rounded-[20px] border p-3 text-left transition-colors hover:bg-[var(--glass-bg-hover)] active:scale-[0.98] disabled:active:scale-100"
                    style={{
                      backgroundColor: 'var(--card-bg)',
                      borderColor: open ? tone.border : 'var(--card-border)',
                    }}
                  >
                    <span className="flex w-full min-w-0 items-center gap-2">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px]"
                        style={{ backgroundColor: tone.bg, color: tone.fg }}
                      >
                        <PlantIcon icon={row.icon} className="h-6 w-6" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm leading-tight font-semibold text-[var(--text-primary)]">
                          {row.name}
                        </span>
                        {row.room && (
                          <span className="mt-0.5 truncate text-[11px] leading-tight text-[var(--text-muted)]">
                            {row.room}
                          </span>
                        )}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </span>
                    <span className="flex w-full items-center gap-1.5">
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
                  </button>
                </li>
                {detailsHere && (
                  <PlantDetails
                    row={rows[openRow]}
                    locale={locale}
                    onClose={() => setOpenKey(null)}
                    t={t}
                  />
                )}
              </Fragment>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default memo(PlantsCard);
