import { memo, useEffect, useState } from 'react';
import { ChevronDown, Zap } from '../../icons';
import { getStatistics } from '../../services/haClient';
import { formatDecimal } from '../../utils/laundry';

// Calm, distinct colours for the bar; picked in order of the items.
const COLORS = ['#7ab0e0', '#e3bf6a', '#6cc0b0', '#c49be8', '#e88f7a', '#9fb0c2'];

const fill = (template, values = {}) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template
  );

const monthName = (date, locale) => {
  const name = date.toLocaleString(locale, { month: 'long' });
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/** Start of the month `offset` months from the month of `date`, in ms. */
const monthStart = (date, offset = 0) =>
  new Date(date.getFullYear(), date.getMonth() + offset, 1).getTime();

/**
 * Each item's use per month from Home Assistant's long-term statistics:
 * `{ [entityId]: { [monthStartMs]: kWh } }`.
 */
export async function loadMonthlyEnergy(conn, items, today = new Date(), months = 12) {
  return loadEnergy(
    conn,
    items,
    new Date(monthStart(today, -(months - 1))),
    new Date(monthStart(today, 1)),
    'month',
    monthStart
  );
}

/** Start of the day `offset` days from the day of `date`, in ms. */
const dayStart = (date, offset = 0) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();

/**
 * Each item's use per day for the last `days` days, from the statistics:
 * `{ [entityId]: { [dayStartMs]: kWh } }`.
 */
export async function loadDailyEnergy(conn, items, today = new Date(), days = 14) {
  return loadEnergy(
    conn,
    items,
    new Date(dayStart(today, -(days - 1))),
    new Date(dayStart(today, 1)),
    'day',
    dayStart
  );
}

/**
 * Days, newest first, each with its total and each item's part, from
 * `loadDailyEnergy`. A day without any statistics (the sensor did not
 * report) has `total: null`.
 */
export function energyDayRows(items, daily, today = new Date(), days = 14) {
  return Array.from({ length: days }, (_, index) => dayStart(today, -index)).map((start) => {
    const parts = (items || []).map((item, index) => ({
      entityId: item.entityId,
      name: item.name || item.entityId,
      color: item.color || COLORS[index % COLORS.length],
      kwh: daily?.[item.entityId]?.[start] ?? null,
    }));
    const known = parts.some((part) => part.kwh !== null);
    return {
      start,
      parts: parts.map((part) => ({ ...part, kwh: part.kwh || 0 })),
      total: known ? parts.reduce((sum, part) => sum + (part.kwh || 0), 0) : null,
    };
  });
}

async function loadEnergy(conn, items, start, end, period, keyOf) {
  const result = {};
  await Promise.all(
    (items || []).map(async (item) => {
      const stats = await getStatistics(conn, {
        start,
        end,
        statisticId: item.entityId,
        period,
      });
      result[item.entityId] = {};
      stats.forEach((row) => {
        const at = typeof row.start === 'number' ? row.start : Date.parse(row.start);
        const date = new Date(at);
        const key = keyOf(date);
        const change = Number(row.change);
        if (Number.isFinite(change)) result[item.entityId][key] = Math.max(change, 0);
      });
    })
  );
  return result;
}

/**
 * Months with any use, newest first, each with its total and each item's
 * part, from `loadMonthlyEnergy`.
 */
export function energyHistoryRows(items, monthly) {
  const months = new Set();
  Object.values(monthly || {}).forEach((byMonth) =>
    Object.keys(byMonth).forEach((key) => months.add(Number(key)))
  );
  return [...months]
    .sort((a, b) => b - a)
    .map((start) => {
      const parts = (items || []).map((item, index) => ({
        entityId: item.entityId,
        name: item.name || item.entityId,
        color: item.color || COLORS[index % COLORS.length],
        kwh: monthly?.[item.entityId]?.[start] || 0,
      }));
      return { start, parts, total: parts.reduce((sum, part) => sum + part.kwh, 0) };
    })
    .filter((month) => month.total > 0);
}

/**
 * This month's energy per meter, largest first, with the cost at a fixed
 * price per kWh and last month's total. From Home Assistant utility meters
 * with a monthly cycle (the state, and `last_period`), or, with `monthly`
 * from `loadMonthlyEnergy`, from the statistics of any energy sensor.
 */
export function energyMonthRows(entities, items, monthly = null, today = new Date()) {
  const thisMonth = monthStart(today);
  const lastMonth = monthStart(today, -1);
  return (items || [])
    .map((item, index) => {
      const entity = entities?.[item.entityId];
      const byMonth = monthly?.[item.entityId];
      const kwh = byMonth ? (byMonth[thisMonth] ?? 0) : Number(entity?.state);
      const last = byMonth ? (byMonth[lastMonth] ?? 0) : Number(entity?.attributes?.last_period);
      return {
        ...item,
        name: item.name || entity?.attributes?.friendly_name || item.entityId,
        color: item.color || COLORS[index % COLORS.length],
        kwh: Number.isFinite(kwh) ? kwh : 0,
        lastKwh: Number.isFinite(last) ? last : 0,
        known: Number.isFinite(kwh),
      };
    })
    .sort((a, b) => b.kwh - a.kwh);
}

/** What each item draws right now, in watts, largest first. */
export function energyLiveRows(entities, items) {
  return (items || [])
    .map((item, index) => {
      // `powerEntityId`: the item's power sensor, for what it draws right now.
      const watts = Number(entities?.[item.powerEntityId]?.state);
      return {
        ...item,
        name: item.name || entities?.[item.entityId]?.attributes?.friendly_name || item.entityId,
        color: item.color || COLORS[index % COLORS.length],
        watts: Number.isFinite(watts) ? Math.max(watts, 0) : null,
      };
    })
    .sort((a, b) => (b.watts ?? -1) - (a.watts ?? -1));
}

function EnergyMonthCard({
  cardId,
  entities,
  settings,
  dragProps,
  controls,
  cardStyle,
  editMode,
  conn = null,
  t,
  locale = 'sv-SE',
  now = 0,
}) {
  const items = Array.isArray(settings?.items) ? settings.items : [];
  // `source: 'statistics'`: the items are any energy sensors, read month by
  // month from the statistics; `history`: a tap shows the months.
  const fromStatistics = settings?.source === 'statistics';
  const wantsHistory = fromStatistics || Boolean(settings?.history);
  const [monthly, setMonthly] = useState(null);
  const [daily, setDaily] = useState(null);
  const itemsKey = items.map((item) => item.entityId).join(',');
  useEffect(() => {
    if (!wantsHistory || !conn || !itemsKey) return undefined;
    let cancelled = false;
    const load = () => {
      loadMonthlyEnergy(conn, items)
        .then((result) => {
          if (!cancelled) setMonthly(result);
        })
        .catch(() => {});
      loadDailyEnergy(conn, items)
        .then((result) => {
          if (!cancelled) setDaily(result);
        })
        .catch(() => {});
    };
    load();
    const timer = setInterval(load, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conn, wantsHistory, itemsKey]);
  const today = now ? new Date(now) : new Date();
  const rows = energyMonthRows(entities, items, fromStatistics ? monthly : null, today);
  const price = Number(settings?.pricePerKwh);
  const hasPrice = Number.isFinite(price) && price > 0;
  const currency = settings?.currency || 'kr';
  const totalKwh = rows.reduce((sum, row) => sum + row.kwh, 0);
  const lastKwh = rows.reduce((sum, row) => sum + row.lastKwh, 0);
  const previous = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const money = (kwh) => `${formatDecimal(kwh * price, locale)} ${currency}`;
  const energy = (kwh) =>
    `${Number(kwh).toLocaleString(locale || 'sv-SE', { maximumFractionDigits: kwh < 10 ? 2 : 1 })} kWh`;

  // A tap on the card switches between this month and what each item draws
  // now, or, without power sensors, the months before.
  const [view, setView] = useState('month');
  // The list of items is folded away by default: the bar and its legend show
  // the split, a tap on "Visa uttag" shows each item.
  const [open, setOpen] = useState(false);
  const liveRows = energyLiveRows(entities, items);
  const hasLive = liveRows.some((row) => row.watts !== null);
  const historyRows = energyHistoryRows(items, monthly);
  const hasHistory = !hasLive && wantsHistory && historyRows.length > 0;
  const dayRows = daily ? energyDayRows(items, daily, today) : [];
  const hasDays = !hasLive && wantsHistory && dayRows.some((day) => day.total !== null);
  const views = [
    'month',
    ...(hasLive ? ['live'] : []),
    ...(hasDays ? ['days'] : []),
    ...(hasHistory ? ['history'] : []),
  ];
  const showLive = view === 'live' && hasLive && !editMode;
  const showHistory = view === 'history' && hasHistory && !editMode;
  const showDays = view === 'days' && hasDays && !editMode;
  const currentView = showLive ? 'live' : showHistory ? 'history' : showDays ? 'days' : 'month';
  const viewLabel = {
    month: t('energyMonth.viewMonth'),
    live: t('energyMonth.now'),
    days: t('energyMonth.viewDays'),
    history: t('energyMonth.byMonth'),
  };
  const monthLabel = (start) => {
    const date = new Date(start);
    const name = monthName(date, locale);
    return date.getFullYear() === today.getFullYear() ? name : `${name} ${date.getFullYear()}`;
  };
  const dayLabel = (start) => {
    if (start === dayStart(today)) return t('energyMonth.today');
    if (start === dayStart(today, -1)) return t('energyMonth.yesterday');
    const text = new Date(start).toLocaleDateString(locale || 'sv-SE', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    // "tors 10 dec." → "Tors 10 dec"
    const clean = text.replace(/\./g, '');
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  };
  const periodRows = showDays ? dayRows : historyRows;
  const periodLabel = showDays ? dayLabel : monthLabel;
  const maxPeriod = periodRows.reduce((max, row) => Math.max(max, row.total || 0), 0);
  const totalWatts = liveRows.reduce((sum, row) => sum + (row.watts || 0), 0);
  const watts = (value) => `${Math.round(value).toLocaleString(locale || 'sv-SE')} W`;
  const perHour = (value) => `${formatDecimal((value / 1000) * price, locale)} ${currency}/h`;
  const foldable = !editMode && rows.length > 1;
  const listShown = !foldable || open;
  const legend = (list) => (
    <div className="flex flex-wrap gap-x-3 gap-y-1.5" data-testid="energy-legend">
      {list.map((row) => (
        <span
          key={row.entityId}
          className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]"
        >
          <span
            className="h-2 w-2 shrink-0 rounded-[2px]"
            style={{ backgroundColor: row.color }}
            aria-hidden="true"
          />
          {row.name}
        </span>
      ))}
    </div>
  );
  const foldButton = foldable && (
    <button
      type="button"
      data-testid="energy-fold"
      aria-expanded={open}
      onClick={(event) => {
        event.stopPropagation();
        setOpen((value) => !value);
      }}
      className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] text-[13px] font-semibold text-[var(--text-secondary)] transition-transform active:scale-[0.98]"
    >
      {open ? t('energyMonth.showLess') : t('energyMonth.showItems')}
      <ChevronDown
        className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
        aria-hidden="true"
      />
    </button>
  );

  const title = settings?.title || t('energyMonth.title');

  if ((rows.length === 0 || (fromStatistics && !monthly)) && !editMode) return null;

  return (
    <section
      key={cardId}
      {...dragProps}
      data-testid="energy-month-card"
      data-view={currentView}
      aria-label={title}
      className={`relative flex h-full flex-col gap-3 overflow-hidden rounded-3xl border p-4 font-sans ${editMode ? 'cursor-move' : ''}`}
      style={cardStyle}
    >
      {controls}
      <div className="flex items-center gap-2.5">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: 'var(--status-warning-bg)', color: 'var(--status-warning-fg)' }}
        >
          <Zap className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-[13px] font-semibold text-[var(--text-secondary)]">{title}</span>
          {showLive ? (
            <span className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <span
                className="h-1.5 w-1.5 animate-pulse rounded-full"
                style={{ backgroundColor: 'var(--status-success-fg)' }}
                aria-hidden="true"
              />
              {t('energyMonth.now')}
            </span>
          ) : showHistory || showDays ? (
            <span className="text-xs text-[var(--text-muted)]">
              {showDays ? t('energyMonth.byDay') : t('energyMonth.byMonth')}
            </span>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">
              {fill(t('energyMonth.soFar'), { month: monthName(today, locale) })}
            </span>
          )}
        </span>
        {showLive ? (
          <span className="ml-auto flex flex-col items-end">
            <span className="text-[26px] leading-tight font-light text-[var(--text-primary)] tabular-nums">
              {Math.round(totalWatts).toLocaleString(locale || 'sv-SE')}{' '}
              <span className="text-xs text-[var(--text-muted)]">W</span>
            </span>
            {hasPrice && (
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {perHour(totalWatts)}
              </span>
            )}
          </span>
        ) : (
          <span className="ml-auto flex flex-col items-end">
            <span className="text-[26px] leading-tight font-light text-[var(--text-primary)] tabular-nums">
              {hasPrice ? formatDecimal(totalKwh * price, locale) : formatDecimal(totalKwh, locale)}{' '}
              <span className="text-xs text-[var(--text-muted)]">
                {hasPrice ? currency : 'kWh'}
              </span>
            </span>
            {lastKwh > 0 && (
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {fill(t('energyMonth.previous'), {
                  month: monthName(previous, locale).slice(0, 3).toLowerCase(),
                  value: hasPrice ? money(lastKwh) : energy(lastKwh),
                })}
              </span>
            )}
          </span>
        )}
      </div>
      {!editMode && views.length > 1 && (
        <div
          role="group"
          aria-label={title}
          className="flex self-start rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg)] p-0.5"
        >
          {views.map((name) => {
            const active = currentView === name;
            return (
              <button
                key={name}
                type="button"
                data-testid={`energy-view-${name}`}
                aria-pressed={active}
                onClick={(event) => {
                  event.stopPropagation();
                  setView(name);
                }}
                className={`min-h-8 rounded-full px-3 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--glass-bg-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {viewLabel[name]}
              </button>
            );
          })}
        </div>
      )}
      {showHistory || showDays ? (
        <ul
          className={`flex flex-col ${showDays ? 'gap-2' : 'gap-2.5'}`}
          data-testid={showDays ? 'energy-days' : 'energy-history'}
        >
          {periodRows.map((month) => (
            <li
              key={month.start}
              data-testid={showDays ? 'energy-day-row' : 'energy-history-row'}
              className="flex flex-col gap-1.5"
            >
              <span className="flex items-baseline gap-2.5">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text-primary)]">
                  {periodLabel(month.start)}
                </span>
                {month.total === null ? (
                  <span className="text-xs text-[var(--text-muted)]">
                    {t('energyMonth.noData')}
                  </span>
                ) : (
                  <>
                    <span className="text-xs text-[var(--text-muted)] tabular-nums">
                      {energy(month.total)}
                    </span>
                    {hasPrice && (
                      <span className="w-[4.75rem] text-right text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                        {money(month.total)}
                      </span>
                    )}
                  </>
                )}
              </span>
              <span
                className="flex h-2 gap-[2px] overflow-hidden rounded-full"
                style={{
                  width: `${maxPeriod > 0 ? ((month.total || 0) / maxPeriod) * 100 : 0}%`,
                }}
                role="img"
                aria-label={month.parts
                  .filter((part) => part.kwh > 0)
                  .map((part) => `${part.name} ${energy(part.kwh)}`)
                  .join(', ')}
              >
                {month.parts
                  .filter((part) => part.kwh > 0)
                  .map((part) => (
                    <span
                      key={part.entityId}
                      style={{ flex: part.kwh, backgroundColor: part.color }}
                    />
                  ))}
              </span>
            </li>
          ))}
        </ul>
      ) : showLive ? (
        <>
          {totalWatts > 0 && (
            <div
              role="img"
              aria-label={liveRows
                .filter((row) => row.watts > 0)
                .map((row) => `${row.name} ${Math.round((row.watts / totalWatts) * 100)} %`)
                .join(', ')}
              className="flex h-2.5 gap-[3px] overflow-hidden rounded-full"
              data-testid="energy-live-bar"
            >
              {liveRows
                .filter((row) => row.watts > 0)
                .map((row) => (
                  <span
                    key={row.entityId}
                    className="transition-[flex-grow] duration-700"
                    style={{ flex: row.watts, backgroundColor: row.color }}
                  />
                ))}
            </div>
          )}
          {!listShown && legend(liveRows)}
          {listShown && (
            <ul className="flex flex-col gap-2">
              {liveRows.map((row) => (
                <li
                  key={row.entityId}
                  data-testid="energy-live-row"
                  className="flex items-center gap-2.5"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                    style={{ backgroundColor: row.color }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text-primary)]">
                    {row.name}
                  </span>
                  {hasPrice && row.watts !== null && (
                    <span className="text-xs text-[var(--text-muted)] tabular-nums">
                      {perHour(row.watts)}
                    </span>
                  )}
                  <span className="w-[4.75rem] text-right text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                    {row.watts === null ? '–' : watts(row.watts)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {foldButton}
        </>
      ) : rows.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">{t('energyMonth.empty')}</p>
      ) : (
        <>
          {totalKwh > 0 && (
            <div
              role="img"
              aria-label={rows
                .filter((row) => row.kwh > 0)
                .map((row) => `${row.name} ${Math.round((row.kwh / totalKwh) * 100)} %`)
                .join(', ')}
              className="flex h-2.5 gap-[3px] overflow-hidden rounded-full"
              data-testid="energy-month-bar"
            >
              {rows
                .filter((row) => row.kwh > 0)
                .map((row) => (
                  <span key={row.entityId} style={{ flex: row.kwh, backgroundColor: row.color }} />
                ))}
            </div>
          )}
          {!listShown && legend(rows)}
          {listShown && (
            <ul className="flex flex-col gap-2">
              {rows.map((row) => (
                <li
                  key={row.entityId}
                  data-testid="energy-month-row"
                  className="flex items-center gap-2.5"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                    style={{ backgroundColor: row.color }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text-primary)]">
                    {row.name}
                  </span>
                  <span className="text-xs text-[var(--text-muted)] tabular-nums">
                    {energy(row.kwh)}
                  </span>
                  {hasPrice && (
                    <span className="w-[4.75rem] text-right text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                      {money(row.kwh)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {foldButton}
        </>
      )}
    </section>
  );
}

export default memo(EnergyMonthCard);
