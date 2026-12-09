import { memo } from 'react';
import SparkLine from '../charts/SparkLine';
import { Zap, Utensils, WashingMachine } from '../../icons';
import { getIconComponent } from '../../icons';
import { useHomeAssistantMeta } from '../../contexts';
import useNordpoolPrices from '../../hooks/useNordpoolPrices';
import { cheapestWindow, localDateKey } from '../../utils/nordpoolPrices';

const RUN_ICONS = { utensils: Utensils, washing: WashingMachine, zap: Zap };
const clock = (date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

/** "Nu–02:15", "22:15–02:15", "i natt 01:30–05:30" or "i morgon 13:00–15:30". */
function describeWindow(window, now, translate) {
  const end = clock(window.end);
  if (window.startsNow) return `${translate('nordpool.run.now')}–${end}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow = localDateKey(window.start) === localDateKey(tomorrow);
  // After midnight but before morning reads as tonight when said in the afternoon or evening.
  const isTonight = isTomorrow && window.start.getHours() < 6 && now.getHours() >= 12;
  const prefix = isTonight
    ? `${translate('nordpool.run.tonight')} `
    : isTomorrow
      ? `${translate('nordpool.run.tomorrow')} `
      : '';
  return `${prefix}${clock(window.start)}–${end}`;
}

/**
 * What a run costs, from the energy it uses (kWh) and the average price over
 * it plus any fixed extra per kWh (grid fee, tax), or null without energy.
 */
export function runCost(item, window, extraPerKwh = 0) {
  const kwh = Number(item?.kwh);
  if (!(kwh > 0) || !window) return null;
  const extra = Number(extraPerKwh);
  return kwh * (window.avg + (Number.isFinite(extra) ? extra : 0));
}

/** The cheapest time to run each of the household's machines. */
function RunSuggestions({ items, prices, decimals, currency, translate, dense, extraPerKwh }) {
  const now = new Date();
  const rows = items
    .map((item) => ({
      item,
      window: cheapestWindow(prices, item.hours, {
        now,
        from: item.from,
        until: item.until,
        step: item.step,
        maxDelay: item.maxDelay,
      }),
    }))
    .filter((row) => row.window);
  if (!rows.length) return null;
  return (
    <div className={`${dense ? 'mt-3' : 'mt-4'} flex flex-col gap-1.5`} data-testid="nordpool-run">
      {rows.map(({ item, window }) => {
        const RowIcon = RUN_ICONS[item.icon] || Zap;
        return (
          <div
            key={item.id || item.name}
            className="flex items-center gap-2.5 rounded-xl border px-3 py-2"
            style={{ backgroundColor: 'var(--glass-bg)', borderColor: 'var(--glass-border)' }}
          >
            <RowIcon className="h-4 w-4 shrink-0 text-amber-400" style={{ strokeWidth: 1.75 }} />
            <span className="w-12 shrink-0 truncate text-sm font-semibold text-[var(--text-primary)]">
              {item.name}
            </span>
            {Number(item.step) > 0 ? (
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span
                  className={`truncate text-sm font-semibold tabular-nums ${window.startsNow ? 'text-[var(--status-success-fg)]' : 'text-[var(--text-primary)]'}`}
                  data-testid="nordpool-run-delay"
                >
                  {window.startsNow
                    ? translate('nordpool.run.startNow')
                    : translate('nordpool.run.delay').replace(
                        '{hours}',
                        window.delayHours.toLocaleString(undefined, { maximumFractionDigits: 1 })
                      )}
                </span>
                <span className="truncate text-xs text-[var(--text-muted)] tabular-nums">
                  {describeWindow(window, now, translate)}
                </span>
              </span>
            ) : (
              <span
                className={`min-w-0 flex-1 truncate text-sm tabular-nums ${window.startsNow ? 'font-semibold text-[var(--status-success-fg)]' : 'text-[var(--text-secondary)]'}`}
              >
                {describeWindow(window, now, translate)}
              </span>
            )}
            {(() => {
              const cost = runCost(item, window, extraPerKwh);
              return cost === null ? (
                <span className="shrink-0 text-xs text-[var(--text-muted)] tabular-nums">
                  {window.avg.toFixed(decimals)} {currency}
                </span>
              ) : (
                <span
                  className="shrink-0 text-sm font-semibold text-[var(--text-primary)] tabular-nums"
                  title={`${item.kwh} kWh · ${window.avg.toFixed(decimals)} ${currency}/kWh`}
                >
                  ≈ {cost.toFixed(2)} {currency}
                </span>
              );
            })()}
          </div>
        );
      })}
    </div>
  );
}

const GenericNordpoolCard = memo(
  /** @param {any} props */ function GenericNordpoolCard({
    cardId,
    dragProps,
    controls,
    cardStyle,
    editMode,
    entity,
    customNames,
    customIcons,
    onOpen,
    isMobile,
    t,
    settings = {},
    conn = null,
  }) {
    const { haConfig } = useHomeAssistantMeta();
    const translate = t || ((key) => key);
    const currency = settings?.currency || haConfig?.currency || 'kr';

    const { fullPriceData, currentPriceIndex, currentPrice, priceStats } = useNordpoolPrices(
      entity,
      conn
    );

    if (!entity) return null;

    const name = customNames?.[cardId] || entity.attributes?.friendly_name || cardId;
    const decimals = settings.decimals ?? 2;
    const Icon = customIcons?.[cardId] ? getIconComponent(customIcons[cardId]) || Zap : Zap;
    const isDenseMobile = isMobile && settings.size !== 'small';
    const runItems = Array.isArray(settings.runSuggestions)
      ? settings.runSuggestions.filter((item) => item && Number(item.hours) > 0)
      : [];

    // Determine price level
    let levelText = translate('power.level.normal');
    let levelTone = 'normal';
    let levelColor = 'text-[var(--accent-color)]';

    if (!Number.isNaN(currentPrice) && priceStats.avg > 0) {
      if (currentPrice >= priceStats.avg * 1.4) {
        levelText = translate('power.level.veryHigh');
        levelTone = 'high';
        levelColor = 'text-[var(--status-error-fg)]';
      } else if (currentPrice >= priceStats.avg * 1.15) {
        levelText = translate('power.level.high');
        levelTone = 'warn';
        levelColor = 'text-orange-400';
      } else if (currentPrice <= priceStats.avg * 0.9) {
        levelText = translate('power.level.low');
        levelTone = 'low';
        levelColor = 'text-[var(--status-success-fg)]';
      }
    }

    // Format price display
    const priceDisplay = currentPrice > 0 ? currentPrice.toFixed(decimals) : '0';

    if (settings.size === 'small') {
      let indicatorClass = 'bg-[var(--accent-color)] ring-[var(--accent-color)]';
      if (levelTone === 'high') {
        indicatorClass =
          'bg-[var(--status-error-fg)] ring-[var(--status-error-fg)]/30 shadow-[0_0_0_0.375rem_var(--status-error-bg)]';
      } else if (levelTone === 'warn') {
        indicatorClass = 'bg-orange-400 ring-orange-400/30 shadow-orange-500/40';
      } else if (levelTone === 'low') {
        indicatorClass =
          'bg-[var(--status-success-fg)] ring-[var(--status-success-fg)]/30 shadow-[0_0_0_0.375rem_var(--status-success-bg)]';
      }

      return (
        <div
          key={cardId}
          {...dragProps}
          data-haptic={editMode ? undefined : 'card'}
          onClick={(e) => {
            e.stopPropagation();
            if (!editMode && onOpen) onOpen();
          }}
          className={`glass-texture touch-feedback group relative flex h-full items-center justify-between gap-4 overflow-hidden rounded-3xl border p-4 pl-5 font-sans transition-colors duration-500 ${!editMode ? 'cursor-pointer active:scale-[0.98]' : 'cursor-move'}`}
          style={cardStyle}
        >
          {controls}

          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-[var(--glass-bg)] text-amber-400 transition-transform duration-500 group-hover:scale-110">
              <Icon className="h-6 w-6 stroke-[1.5px]" />
            </div>

            <div className="flex min-w-0 flex-col">
              <div className="mb-1.5 flex items-center gap-2">
                <p className="truncate text-xs leading-none font-bold tracking-widest text-[var(--text-secondary)] uppercase opacity-70">
                  {name}
                </p>
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full shadow-sm ring-2 ${indicatorClass}`}
                  title={levelText}
                  aria-label={levelText}
                />
              </div>
              <div className="flex items-baseline gap-1 leading-none">
                <span className="text-xl font-bold text-[var(--text-primary)]">{priceDisplay}</span>
                <span className="text-xs font-medium text-[var(--text-muted)]">{currency}</span>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        key={cardId}
        {...dragProps}
        data-haptic={editMode ? undefined : 'card'}
        onClick={(e) => {
          e.stopPropagation();
          if (!editMode && onOpen) onOpen();
        }}
        className={`glass-texture touch-feedback group relative flex h-full flex-col justify-between overflow-hidden rounded-3xl border font-sans transition-colors duration-500 ${isDenseMobile ? 'p-5' : 'p-7'} ${!editMode ? 'cursor-pointer active:scale-[0.98]' : 'cursor-move'}`}
        style={runItems.length ? { ...cardStyle, minHeight: 'var(--card-base-height)' } : cardStyle}
      >
        {controls}
        <div className={`relative z-10 ${isDenseMobile ? 'pb-16' : 'pb-20'}`}>
          <div className="flex items-start justify-between">
            <div
              className={`text-amber-400 transition-transform duration-500 group-hover:scale-110 ${isDenseMobile ? 'rounded-xl p-2.5' : 'rounded-2xl p-3'}`}
              style={{ backgroundColor: 'rgba(217, 119, 6, 0.1)' }}
            >
              <Icon
                className={isDenseMobile ? 'h-4 w-4' : 'h-5 w-5'}
                style={{ strokeWidth: 1.5 }}
              />
            </div>
            {isDenseMobile ? (
              <div className="flex items-end gap-1 leading-none">
                <span className="text-2xl leading-none font-light text-[var(--text-primary)]">
                  {String(priceDisplay)}
                </span>
                <span className="text-[11px] font-medium text-[var(--text-muted)]">{currency}</span>
              </div>
            ) : (
              <div
                className="flex items-center gap-1.5 rounded-full border px-3 py-1"
                style={{ backgroundColor: 'var(--glass-bg)', borderColor: 'var(--glass-border)' }}
              >
                <span className={`text-xs font-bold tracking-widest uppercase ${levelColor}`}>
                  {levelText}
                </span>
              </div>
            )}
          </div>
          <div className={isDenseMobile ? 'mt-3' : 'mt-2'}>
            <p
              className={`${isDenseMobile ? 'mb-1 text-[10px]' : 'mb-0.5 text-xs'} leading-none font-bold text-[var(--text-secondary)] uppercase opacity-60`}
              style={{ letterSpacing: '0.05em' }}
            >
              {name}
            </p>
            {isDenseMobile ? (
              <span className={`text-[10px] font-bold tracking-widest uppercase ${levelColor}`}>
                {levelText}
              </span>
            ) : (
              <div className="mt-2 flex items-baseline gap-1 leading-none">
                <span className="text-4xl leading-none font-thin text-[var(--text-primary)]">
                  {String(priceDisplay)}
                </span>
                <span className="ml-1 text-base font-medium text-[var(--text-muted)]">
                  {currency}
                </span>
              </div>
            )}
          </div>
          {runItems.length > 0 && (
            <RunSuggestions
              items={runItems}
              prices={fullPriceData}
              decimals={decimals}
              currency={currency}
              translate={translate}
              dense={isDenseMobile}
              extraPerKwh={settings.extraPerKwh}
            />
          )}
        </div>
        <div className="absolute inset-x-0 bottom-0">
          <SparkLine
            data={fullPriceData}
            currentIndex={currentPriceIndex}
            height={isDenseMobile ? 72 : 84}
            variant={settings.graphStyle === 'bar' ? 'bar' : 'line'}
          />
        </div>
      </div>
    );
  }
);

export default GenericNordpoolCard;
