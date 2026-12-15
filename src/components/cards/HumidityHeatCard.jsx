import { memo, useState } from 'react';
import { Droplets } from '../../icons';
import { callService } from '../../services/haClient';

const fill = (template, values = {}) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template
  );

/** The humidity bar runs from 40 to 90 %. */
const BAR_MIN = 40;
const BAR_MAX = 90;
const barPct = (value) =>
  `${Math.min(100, Math.max(0, ((value - BAR_MIN) / (BAR_MAX - BAR_MIN)) * 100))}%`;

const TONES = {
  resting: {
    fg: 'var(--text-secondary)',
    bg: 'var(--card-bg)',
    border: 'var(--card-border)',
  },
  heating: {
    fg: 'var(--status-warning-fg)',
    bg: 'var(--status-warning-bg)',
    border: 'var(--status-warning-border)',
  },
  safe: {
    fg: 'var(--status-warning-fg)',
    bg: 'var(--status-warning-bg)',
    border: 'var(--status-warning-border)',
  },
};

/**
 * Each room's humidity and what its heater does, read from the heater as the
 * automation leaves it: off = resting, heating above the frost guard =
 * heating because of the humidity, at the frost guard = the sensor did not
 * answer.
 */
export function humidityHeatRooms(entities, rooms, guard = 5) {
  return (rooms || []).map((room) => {
    const climate = entities?.[room.climateId];
    const value = Number(entities?.[room.humidityId]?.state);
    // The room's own sensor (the one beside the humidity sensor), as the room
    // card shows it; the heater's built-in thermometer only if there is none.
    const roomTemp = Number.parseFloat(entities?.[room.temperatureId]?.state);
    const current = Number.isFinite(roomTemp)
      ? roomTemp
      : Number(climate?.attributes?.current_temperature);
    const target = Number(climate?.attributes?.temperature);
    let state = 'resting';
    if (climate?.state === 'heat') state = target > guard ? 'heating' : 'safe';
    return {
      ...room,
      name: room.name || climate?.attributes?.friendly_name || room.climateId,
      humidity: Number.isFinite(value) ? value : null,
      temperature: Number.isFinite(current) ? current : null,
      state,
    };
  });
}

/**
 * Humidity-controlled heating for a house that stands empty: a switch, and
 * a row per room with its humidity and what its heater does.
 */
function HumidityHeatCard({
  cardId,
  entities,
  conn,
  settings,
  dragProps,
  controls,
  cardStyle,
  editMode,
  t,
  locale = 'sv-SE',
}) {
  const toggleId = settings?.toggleEntityId;
  const toggle = toggleId ? entities?.[toggleId] : null;
  const high = Number(settings?.high) || 70;
  const low = Number(settings?.low) || 65;
  const rooms = humidityHeatRooms(entities, settings?.rooms, Number(settings?.guard) || 5);
  // Switched here: show it at once, before Home Assistant answers.
  const [pending, setPending] = useState(null);
  const isOn = pending ?? toggle?.state === 'on';
  const decimal = (value, digits) =>
    Number(value).toLocaleString(locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });

  if (!toggle && !editMode) return null;

  const onSwitch = () => {
    if (!toggle || editMode) return;
    const next = !isOn;
    setPending(next);
    const [domain] = toggleId.split('.');
    callService(conn, domain, next ? 'turn_on' : 'turn_off', { entity_id: toggleId })
      .catch(() => {})
      .finally(() => setPending(null));
  };

  const stateLabel = {
    resting: t('humidityHeat.resting'),
    heating: t('humidityHeat.heating'),
    safe: t('humidityHeat.safe'),
  };

  return (
    <section
      key={cardId}
      {...dragProps}
      data-testid="humidity-heat-card"
      aria-label={t('humidityHeat.title')}
      className={`relative flex h-full flex-col overflow-hidden rounded-3xl border px-4 py-1 font-sans ${editMode ? 'cursor-move' : ''}`}
      style={cardStyle}
    >
      {controls}
      <div className="flex min-h-[4.25rem] items-center gap-3 py-2.5">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
          style={
            isOn
              ? { backgroundColor: 'var(--status-info-bg)', color: 'var(--status-info-fg)' }
              : { backgroundColor: 'var(--card-bg)', color: 'var(--text-muted)' }
          }
        >
          <Droplets className="h-5 w-5 stroke-[1.8px]" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-tight font-semibold text-[var(--text-primary)]">
            {t('humidityHeat.title')}
          </span>
          <span className="mt-0.5 block truncate text-xs leading-tight text-[var(--text-muted)]">
            {isOn ? fill(t('humidityHeat.rule'), { high, low }) : t('humidityHeat.offHint')}
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={isOn}
          aria-label={t('humidityHeat.title')}
          disabled={!toggle || editMode}
          onClick={onSwitch}
          className="relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50"
          style={{
            backgroundColor: isOn ? 'var(--status-success-fg)' : 'var(--card-border)',
          }}
        >
          <span
            className="absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-[left] duration-200"
            style={{ left: isOn ? 22 : 2 }}
            aria-hidden="true"
          />
        </button>
      </div>
      {isOn && (
        <ul className="flex flex-col divide-y divide-[var(--card-border)] border-t border-[var(--card-border)]">
          {rooms.map((room) => {
            const tone = TONES[room.state];
            const over = room.humidity !== null && room.humidity > high;
            return (
              <li
                key={room.climateId}
                data-testid="humidity-heat-room"
                data-state={room.state}
                className="flex flex-col gap-2 py-3"
              >
                <span className="flex items-center gap-2.5">
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-[var(--text-primary)]">
                    {room.name}
                  </span>
                  {room.temperature !== null && (
                    <span className="text-[13px] text-[var(--text-muted)] tabular-nums">
                      {decimal(room.temperature, 1)}°
                    </span>
                  )}
                  <span
                    className="rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                    style={{ color: tone.fg, backgroundColor: tone.bg, borderColor: tone.border }}
                  >
                    {stateLabel[room.state]}
                  </span>
                </span>
                {room.humidity === null ? (
                  <span className="text-xs text-[var(--status-warning-fg)]">
                    {t('humidityHeat.noSensor')}
                  </span>
                ) : (
                  <span className="flex items-center gap-2.5">
                    <span
                      className="relative block h-1.5 flex-1 overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--card-border)' }}
                      role="img"
                      aria-label={fill(t('humidityHeat.humidity'), {
                        value: Math.round(room.humidity),
                      })}
                    >
                      <span
                        className="absolute inset-y-0 right-0"
                        style={{ left: barPct(high), backgroundColor: 'var(--status-warning-bg)' }}
                        aria-hidden="true"
                      />
                      <span
                        className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700"
                        style={{
                          width: barPct(room.humidity),
                          backgroundColor: over
                            ? 'var(--status-warning-fg)'
                            : 'var(--status-info-fg)',
                        }}
                        aria-hidden="true"
                      />
                    </span>
                    <span className="w-10 text-right text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {Math.round(room.humidity)} %
                    </span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default memo(HumidityHeatCard);
