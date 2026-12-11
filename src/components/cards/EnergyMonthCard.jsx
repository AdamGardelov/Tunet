import { memo } from 'react';
import { Zap } from '../../icons';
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

/**
 * This month's energy per meter (Home Assistant utility meters with a
 * monthly cycle), largest first, with the cost at a fixed price per kWh and
 * last month's total from each meter's `last_period`.
 */
export function energyMonthRows(entities, items) {
  return (items || [])
    .map((item, index) => {
      const entity = entities?.[item.entityId];
      const kwh = Number(entity?.state);
      const last = Number(entity?.attributes?.last_period);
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

function EnergyMonthCard({
  cardId,
  entities,
  settings,
  dragProps,
  controls,
  cardStyle,
  editMode,
  t,
  locale = 'sv-SE',
  now = 0,
}) {
  const items = Array.isArray(settings?.items) ? settings.items : [];
  const rows = energyMonthRows(entities, items);
  const price = Number(settings?.pricePerKwh);
  const hasPrice = Number.isFinite(price) && price > 0;
  const currency = settings?.currency || 'kr';
  const totalKwh = rows.reduce((sum, row) => sum + row.kwh, 0);
  const lastKwh = rows.reduce((sum, row) => sum + row.lastKwh, 0);
  const today = now ? new Date(now) : new Date();
  const previous = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const money = (kwh) => `${formatDecimal(kwh * price, locale)} ${currency}`;
  const energy = (kwh) =>
    `${Number(kwh).toLocaleString(locale || 'sv-SE', { maximumFractionDigits: kwh < 10 ? 2 : 1 })} kWh`;

  if (rows.length === 0 && !editMode) return null;

  return (
    <section
      key={cardId}
      {...dragProps}
      data-testid="energy-month-card"
      aria-label={t('energyMonth.title')}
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
          <span className="text-[13px] font-semibold text-[var(--text-secondary)]">
            {t('energyMonth.title')}
          </span>
          <span className="text-xs text-[var(--text-muted)]">
            {fill(t('energyMonth.soFar'), { month: monthName(today, locale) })}
          </span>
        </span>
        <span className="ml-auto flex flex-col items-end">
          <span className="text-[26px] leading-tight font-light text-[var(--text-primary)] tabular-nums">
            {hasPrice ? formatDecimal(totalKwh * price, locale) : formatDecimal(totalKwh, locale)}{' '}
            <span className="text-xs text-[var(--text-muted)]">{hasPrice ? currency : 'kWh'}</span>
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
      </div>
      {rows.length === 0 ? (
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
        </>
      )}
    </section>
  );
}

export default memo(EnergyMonthCard);
