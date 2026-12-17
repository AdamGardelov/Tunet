import { useEffect, useState } from 'react';
import { useConfig } from '../../contexts';
import { getLocaleForLanguage } from '../../i18n';
import { isNightTime, normalizeScreensaver } from '../../utils/screensaver';
import { getWeatherInfo } from '../cards/WeatherTempCard';

const ACTIVITY_EVENTS = ['pointerdown', 'mousemove', 'keydown', 'scroll', 'touchstart', 'wheel'];

/**
 * A calm full-screen clock for a wall screen: shown after the set minutes
 * without a touch, dimmed at night, and gone on the next tap (the tap does
 * not reach the dashboard beneath).
 * @param {{ entities: Record<string, any>, t: (key: string) => string }} props
 */
export default function Screensaver({ entities, t }) {
  const { screensaver, language } = useConfig();
  const { enabled, afterMinutes, nightFrom, nightTo } = normalizeScreensaver(screensaver);
  const [active, setActive] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!enabled) {
      setActive(false);
      return undefined;
    }
    let timer;
    const reset = () => {
      globalThis.clearTimeout(timer);
      timer = globalThis.setTimeout(() => setActive(true), afterMinutes * 60 * 1000);
    };
    ACTIVITY_EVENTS.forEach((e) => document.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      globalThis.clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((e) => document.removeEventListener(e, reset));
    };
  }, [enabled, afterMinutes]);

  useEffect(() => {
    if (!active) return undefined;
    setNow(new Date());
    const tick = globalThis.setInterval(() => setNow(new Date()), 15 * 1000);
    return () => globalThis.clearInterval(tick);
  }, [active]);

  if (!enabled || !active) return null;

  const locale = getLocaleForLanguage(language);
  const night = isNightTime(now, nightFrom, nightTo);
  const time = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const date = now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });

  const weather = Object.values(entities || {}).find(
    (entity) => entity?.entity_id?.startsWith('weather.') && entity.state !== 'unavailable'
  );
  const temp = Number.parseFloat(weather?.attributes?.temperature);
  const weatherText = weather
    ? [
        Number.isFinite(temp) ? `${Math.round(temp)}°` : null,
        getWeatherInfo(weather.state, t).label,
      ]
        .filter(Boolean)
        .join('  ·  ')
    : '';

  // Move the text a few pixels every minute so nothing burns into the screen.
  const minute = now.getHours() * 60 + now.getMinutes();
  const shiftX = ((minute * 7) % 21) - 10;
  const shiftY = ((minute * 11) % 21) - 10;

  const wake = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setActive(false);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={t('screensaver.wake')}
      data-testid="screensaver"
      data-night={night ? 'true' : 'false'}
      onClick={wake}
      onKeyDown={wake}
      className="fixed inset-0 z-[10000] flex cursor-pointer items-center justify-center select-none"
      style={{ backgroundColor: '#000', touchAction: 'none' }}
    >
      <div
        className="flex flex-col items-center text-center"
        style={{
          color: '#fff',
          opacity: night ? 0.28 : 0.92,
          transform: `translate(${shiftX}px, ${shiftY}px)`,
          transition: 'opacity 1.2s ease, transform 1.2s ease',
        }}
      >
        <div
          data-testid="screensaver-time"
          style={{
            fontSize: 'clamp(5rem, 22vw, 15rem)',
            fontWeight: 200,
            lineHeight: 1,
            letterSpacing: '-0.02em',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {time}
        </div>
        <div
          className="mt-4 capitalize"
          style={{ fontSize: 'clamp(1.1rem, 3vw, 2rem)', fontWeight: 300, opacity: 0.75 }}
        >
          {date}
        </div>
        {weatherText && !night && (
          <div
            data-testid="screensaver-weather"
            className="mt-6"
            style={{ fontSize: 'clamp(1rem, 2.6vw, 1.75rem)', fontWeight: 300, opacity: 0.6 }}
          >
            {weatherText}
          </div>
        )}
      </div>
    </div>
  );
}
