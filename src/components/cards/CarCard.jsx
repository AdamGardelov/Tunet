import { useEffect, useRef, useState, memo } from 'react';
import { getIconComponent } from '../../icons';
import { Car, Flame, Fuel, Lock, MapPin, Plug, Unlock, WifiOff, Zap } from '../../icons';
import { useConfig, useHomeAssistantMeta } from '../../contexts';
import {
  convertValueByKind,
  formatUnitValue,
  getDisplayUnitForKind,
  getEffectiveUnitMode,
} from '../../utils';

/* ─── Helpers (pure, no React) ─── */

const getSafeState = (entities, id) => {
  const state = id ? entities[id]?.state : null;
  if (!state || state === 'unavailable' || state === 'unknown') return null;
  return state;
};

const getNumberState = (entities, id) => {
  const state = getSafeState(entities, id);
  if (state === null) return null;
  const value = parseFloat(state);
  return Number.isFinite(value) ? value : null;
};

const formatValue = (num) => {
  if (num === null || num === undefined) return null;
  const strVal = String(num).replace(',', '.');
  const parsed = parseFloat(strVal);
  if (isNaN(parsed)) return num;
  return Math.round(parsed * 10) / 10;
};

// Cloud car integrations poll slowly, so show when the data is from: just the
// time for today, otherwise the date as well.
const formatUpdatedAt = (value, now = new Date()) => {
  if (!value || ['unavailable', 'unknown'].includes(String(value).toLowerCase())) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) return time;
  return `${date.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`;
};

/* ─── CarCard ─── */

/** @param {any} props */
const CarCard = ({
  cardId,
  dragProps,
  controls,
  cardStyle,
  entities,
  editMode,
  cardSettings,
  settingsKey,
  customNames,
  customIcons,
  getS,
  getEntityImageUrl,
  onOpen,
  isMobile,
  t,
}) => {
  const cardRef = useRef(null);
  const [isNarrowLargeCard, setIsNarrowLargeCard] = useState(false);
  const { unitsMode } = useConfig();
  const { haConfig } = useHomeAssistantMeta();

  useEffect(() => {
    const element = cardRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return;

    const updateByWidth = (width) => {
      setIsNarrowLargeCard((prev) => {
        if (prev) return width < 336;
        return width < 316;
      });
    };

    updateByWidth(element.clientWidth);

    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect?.width ?? element.clientWidth;
      updateByWidth(width);
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const settings = cardSettings[settingsKey] || cardSettings[cardId] || {};
  const {
    batteryId,
    rangeId,
    locationId,
    chargingId,
    chargingStateId,
    pluggedId,
    climateId,
    fuelLevelId,
    lockId,
    lastUpdatedId,
    imageUrl,
  } = settings;
  const effectiveChargingId = chargingStateId || chargingId;
  const availabilityEntityIds = [
    settings.anchorEntityId,
    settings.apiStatusId,
    batteryId,
    rangeId,
    locationId,
    effectiveChargingId,
    pluggedId,
    climateId,
  ].filter(Boolean);
  const hasEntitySnapshot = entities && Object.keys(entities).length > 0;
  const isUnavailable =
    hasEntitySnapshot &&
    availabilityEntityIds.length > 0 &&
    availabilityEntityIds.every((id) => {
      const state = entities[id]?.state;
      return !state || ['unavailable', 'unknown'].includes(String(state).toLowerCase());
    });

  const batteryValue = getNumberState(entities, batteryId);
  const rangeValue = getNumberState(entities, rangeId);
  const effectiveUnitMode = getEffectiveUnitMode(unitsMode, haConfig);
  const sourceRangeUnitRaw = rangeId ? entities[rangeId]?.attributes?.unit_of_measurement : '';
  const sourceRangeUnit = typeof sourceRangeUnitRaw === 'string' ? sourceRangeUnitRaw.trim() : '';
  const useSourceRangeUnit = unitsMode === 'follow_ha' && !!sourceRangeUnit;
  const rangeUnit = useSourceRangeUnit
    ? sourceRangeUnit
    : getDisplayUnitForKind('length', effectiveUnitMode);
  const displayRangeValue = useSourceRangeUnit
    ? rangeValue
    : convertValueByKind(rangeValue, {
        kind: 'length',
        fromUnit: sourceRangeUnit || 'km',
        unitMode: effectiveUnitMode,
      });
  // A zero/negative range next to a charged battery is almost always a stale
  // sensor, so hide it rather than showing a misleading "0 km".
  const hasRange = displayRangeValue !== null && Number(displayRangeValue) > 0;
  const locationLabel = locationId ? getS(locationId) : null;

  const chargingState = getSafeState(entities, effectiveChargingId);
  const pluggedState = getSafeState(entities, pluggedId);
  const climateEntity = climateId ? entities[climateId] : null;

  const isCharging = chargingState === 'on' || chargingState === 'charging';
  const isPlugged = pluggedState === 'on' || pluggedState === 'plugged' || pluggedState === 'true';
  // Fuel can be mapped as a level (%) or, on many PHEVs, as a range (km).
  const fuelValue = getNumberState(entities, fuelLevelId);
  const fuelUnitRaw = fuelLevelId ? entities[fuelLevelId]?.attributes?.unit_of_measurement : '';
  const fuelUnit = typeof fuelUnitRaw === 'string' && fuelUnitRaw.trim() ? fuelUnitRaw.trim() : '%';
  const fuelText =
    fuelValue === null
      ? null
      : fuelUnit === '%'
        ? `${formatValue(fuelValue)}%`
        : `${formatUnitValue(fuelValue, { fallback: '--' })} ${fuelUnit}`;
  const lockState = getSafeState(entities, lockId);
  const isLocked = lockState === 'locked' || lockState === 'locking';
  const isUnlocked = lockState !== null && !isLocked;
  const updatedAtText = lastUpdatedId ? formatUpdatedAt(entities[lastUpdatedId]?.state) : null;
  const isHtg = climateEntity && !['off', 'unavailable', 'unknown'].includes(climateEntity.state);
  const resolvedImageUrl = imageUrl
    ? getEntityImageUrl
      ? getEntityImageUrl(imageUrl)
      : imageUrl
    : null;

  const name = customNames[cardId] || t('car.defaultName');
  const Icon = customIcons[cardId] ? getIconComponent(customIcons[cardId]) || Car : Car;
  const sizeSetting = cardSettings[settingsKey]?.size || cardSettings[cardId]?.size;
  const isSmall = sizeSetting === 'small';
  const isDenseMobile = isMobile && !isSmall;
  const useCompactMetrics = isDenseMobile || isNarrowLargeCard;
  const openCard = () => {
    if (!editMode && !isUnavailable) onOpen();
  };
  const handleKeyDown = (event) => {
    if (editMode || isUnavailable || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    onOpen();
  };

  if (isSmall) {
    return (
      <div
        key={cardId}
        {...dragProps}
        role={editMode ? undefined : 'button'}
        tabIndex={editMode || isUnavailable ? -1 : 0}
        aria-disabled={!editMode && isUnavailable ? true : undefined}
        data-haptic={editMode || isUnavailable ? undefined : 'card'}
        onClick={(e) => {
          e.stopPropagation();
          openCard();
        }}
        onKeyDown={handleKeyDown}
        className={`glass-texture group relative flex h-full items-center justify-between gap-4 overflow-hidden rounded-3xl border p-4 pl-5 font-sans transition-all duration-500 ${editMode ? 'cursor-move' : isUnavailable ? 'cursor-default' : 'touch-feedback cursor-pointer active:scale-[0.98]'}`}
        style={{
          ...cardStyle,
          backgroundColor: isHtg ? 'rgba(249, 115, 22, 0.06)' : 'var(--card-bg)',
          borderColor: editMode
            ? 'rgba(59, 130, 246, 0.2)'
            : isHtg
              ? 'rgba(249, 115, 22, 0.2)'
              : 'var(--card-border)',
        }}
      >
        {controls}
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <div
            className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl transition-all group-hover:scale-110 ${isCharging ? 'bg-[var(--status-success-bg)] text-[var(--status-success-fg)]' : 'bg-[color-mix(in_srgb,var(--cat-car)_16%,transparent)] text-[var(--cat-car)]'}`}
          >
            <Icon className="h-6 w-6 stroke-[1.5px]" />
          </div>
          <div className="flex min-w-0 flex-col">
            <p className="mb-1.5 truncate text-sm leading-none font-semibold text-[var(--text-primary)]">
              {name}
            </p>
            <div className="flex min-w-0 items-center gap-3 text-sm leading-tight">
              {isUnavailable ? (
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
                  <WifiOff className="h-3.5 w-3.5 shrink-0" />
                  {t('status.unavailable')}
                </span>
              ) : (
                <>
                  <span
                    className={`flex items-center gap-1 font-bold ${isCharging ? 'text-[var(--status-success-fg)]' : 'text-[var(--text-primary)]'}`}
                    title={t('car.battery')}
                  >
                    {(fuelText || isCharging) && (
                      <Zap
                        className={`h-3.5 w-3.5 shrink-0 ${isCharging ? 'animate-pulse' : 'text-[var(--text-muted)]'}`}
                        fill={isCharging ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    )}
                    {batteryValue !== null ? `${formatValue(batteryValue)}%` : '--'}
                  </span>
                  {fuelText ? (
                    <span
                      className="flex items-center gap-1 font-bold text-[var(--text-primary)]"
                      title={t('car.fuel')}
                    >
                      <Fuel
                        className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                      {fuelText}
                    </span>
                  ) : (
                    hasRange && (
                      <span className="text-xs text-[var(--text-secondary)]">
                        {formatUnitValue(displayRangeValue, { fallback: '--' })} {rangeUnit}
                      </span>
                    )
                  )}
                </>
              )}
            </div>
          </div>
        </div>
        {!isUnavailable && (lockState || locationLabel || updatedAtText || isPlugged || isHtg) && (
          <div className="flex shrink-0 flex-col items-end gap-1.5 text-right">
            <div className="flex items-center gap-2">
              {isHtg && (
                <Flame className="h-3.5 w-3.5 text-orange-400" aria-label={t('car.heating')} />
              )}
              {isPlugged && (
                <Plug
                  className="h-3.5 w-3.5 text-[var(--status-success-fg)]"
                  aria-label={t('car.pluggedIn')}
                />
              )}
              {isLocked && (
                <Lock
                  className="h-3.5 w-3.5 text-[var(--text-secondary)]"
                  aria-label={t('car.locked')}
                />
              )}
              {isUnlocked && (
                <span className="flex items-center gap-1 text-xs font-semibold text-[var(--status-warning-fg)]">
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('car.unlocked')}
                </span>
              )}
              {locationLabel && (
                <span className="max-w-[8rem] truncate text-sm font-semibold text-[var(--text-secondary)]">
                  {String(locationLabel)}
                </span>
              )}
            </div>
            {updatedAtText && (
              <span
                className="text-xs text-[var(--text-muted)]"
                title={t('car.select.lastUpdated')}
              >
                {updatedAtText}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      key={cardId}
      {...dragProps}
      role={editMode ? undefined : 'button'}
      tabIndex={editMode || isUnavailable ? -1 : 0}
      aria-disabled={!editMode && isUnavailable ? true : undefined}
      data-haptic={editMode || isUnavailable ? undefined : 'card'}
      onClick={(e) => {
        e.stopPropagation();
        openCard();
      }}
      onKeyDown={handleKeyDown}
      className={`glass-texture group relative flex h-full flex-col overflow-hidden rounded-3xl border font-sans transition-all duration-500 ${isDenseMobile ? 'gap-4 p-5' : 'gap-5 p-7'} ${editMode ? 'cursor-move' : isUnavailable ? 'cursor-default' : 'touch-feedback cursor-pointer active:scale-98'}`}
      style={{
        ...cardStyle,
        backgroundColor: isHtg ? 'rgba(249, 115, 22, 0.08)' : 'var(--card-bg)',
        borderColor: editMode
          ? 'rgba(59, 130, 246, 0.2)'
          : isHtg
            ? 'rgba(249, 115, 22, 0.3)'
            : 'var(--card-border)',
      }}
    >
      {controls}
      <div
        className={`flex items-start justify-between font-sans ${isDenseMobile ? 'gap-3' : 'gap-4'}`}
      >
        <div className={`flex min-w-0 flex-col items-start ${isDenseMobile ? 'gap-2' : 'gap-2.5'}`}>
          <div
            className={`flex-shrink-0 transition-all group-hover:scale-110 ${isCharging ? 'bg-[var(--status-success-bg)] text-[var(--status-success-fg)]' : 'bg-[var(--glass-bg)] text-[var(--text-secondary)]'} ${isDenseMobile ? 'rounded-xl p-2.5' : 'rounded-2xl p-3'}`}
          >
            <Icon className={`${isDenseMobile ? 'h-4 w-4' : 'h-5 w-5'} stroke-[1.5px]`} />
          </div>
          <p
            className={`${isDenseMobile ? 'max-w-[10rem] text-[10px]' : 'max-w-[12rem] text-xs'} min-w-0 truncate font-bold tracking-wide text-[var(--text-secondary)] uppercase opacity-60`}
            title={String(name)}
          >
            {name}
          </p>
        </div>
        <div
          className={`flex max-w-[62%] flex-col items-end ${isDenseMobile ? 'gap-1.5' : 'gap-2'}`}
        >
          {isUnavailable ? (
            <div
              className={`flex max-w-full items-center border border-[var(--glass-border)] bg-[var(--glass-bg)] text-[var(--text-muted)] ${isDenseMobile ? 'gap-1.5 rounded-xl px-2.5 py-1' : 'gap-2 rounded-2xl px-3 py-1.5'}`}
            >
              <WifiOff className={`${isDenseMobile ? 'h-3 w-3' : 'h-3.5 w-3.5'} shrink-0`} />
              <span
                className={`${isDenseMobile ? 'text-[10px]' : 'text-xs'} font-bold tracking-widest uppercase`}
              >
                {t('status.unavailable')}
              </span>
            </div>
          ) : locationLabel ? (
            <div
              className={`flex max-w-full items-start border border-[var(--glass-border)] bg-[var(--glass-bg)] text-[var(--text-secondary)] ${isDenseMobile ? 'gap-1 rounded-xl px-2.5 py-1' : 'gap-1.5 rounded-2xl px-3 py-1.5'}`}
            >
              <MapPin
                className={`${isDenseMobile ? 'mt-0 h-2.5 w-2.5' : 'mt-0.5 h-3 w-3'} flex-shrink-0`}
              />
              <span
                className={`${isDenseMobile ? 'text-[10px]' : 'text-xs'} leading-tight font-bold tracking-widest break-words whitespace-normal uppercase`}
              >
                {String(locationLabel)}
              </span>
            </div>
          ) : null}
          {!isUnavailable && (isHtg || isPlugged) && (
            <div className={`flex shrink-0 items-center ${isDenseMobile ? 'gap-1.5' : 'gap-2'}`}>
              {isHtg && (
                <div
                  className={`flex items-center justify-center border border-orange-500/30 bg-orange-500/12 text-orange-400 ${isDenseMobile ? 'rounded-xl p-2' : 'rounded-2xl p-2.5'}`}
                  aria-label={t('car.heating')}
                  title={t('car.heating')}
                >
                  <Flame
                    className={`${isDenseMobile ? 'h-3 w-3' : 'h-3.5 w-3.5'} stroke-[1.75px]`}
                  />
                </div>
              )}
              {isPlugged && (
                <div
                  className={`flex items-center justify-center border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)] ${isDenseMobile ? 'rounded-xl p-2' : 'rounded-2xl p-2.5'}`}
                  aria-label={t('car.pluggedIn')}
                  title={t('car.pluggedIn')}
                >
                  <Plug
                    className={`${isDenseMobile ? 'h-3 w-3' : 'h-3.5 w-3.5'} stroke-[1.75px]`}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <div className={`flex items-start justify-between ${useCompactMetrics ? 'gap-3' : 'gap-4'}`}>
        <div className="min-w-0 flex-1">
          <div
            className={`flex min-w-0 items-baseline font-sans leading-none ${useCompactMetrics ? 'gap-1.5' : 'gap-2'}`}
          >
            <span
              className={`${useCompactMetrics ? 'text-[2rem]' : 'text-4xl'} leading-none font-thin ${isCharging ? 'text-[var(--status-success-fg)]' : 'text-[var(--text-primary)]'}`}
            >
              {batteryValue !== null ? `${formatValue(batteryValue)}%` : '--'}
            </span>
            {isCharging && (
              <Zap
                className={`${useCompactMetrics ? 'mb-0.5 h-4 w-4' : 'mb-1 -ml-1 h-5 w-5'} animate-pulse text-[var(--status-success-fg)]`}
                fill="currentColor"
              />
            )}
          </div>
          {hasRange && (
            <p
              className={`${useCompactMetrics ? 'mt-1 text-xs' : 'mt-1.5 text-sm'} font-medium text-[var(--text-secondary)]`}
            >
              {formatUnitValue(displayRangeValue, { fallback: '--' })} {rangeUnit}
            </p>
          )}
        </div>
        {resolvedImageUrl && (
          <img
            src={resolvedImageUrl}
            alt=""
            className={`pointer-events-none w-auto object-contain opacity-80 drop-shadow-lg select-none ${useCompactMetrics ? 'mt-1 h-[4.5rem] max-w-[38%]' : 'mt-1 h-20 max-w-[45%]'}`}
            onError={(e) => {
              /** @type {HTMLElement} */ (e.target).style.display = 'none';
            }}
          />
        )}
      </div>
    </div>
  );
};

export default memo(CarCard);
