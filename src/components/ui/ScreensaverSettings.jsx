import { Moon } from '../../icons';
import { useConfig } from '../../contexts';
import M3Slider from './M3Slider';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const pad = (h) => String(h).padStart(2, '0');

const fill = (text, values) =>
  Object.entries(values).reduce((out, [key, value]) => out.replace(`{${key}}`, value), text);

/**
 * Settings for the wall-screen clock: on/off, after how many minutes, and the
 * night hours when it is dimmed. Saved on this device and in its profile.
 * @param {{ t: (key: string) => string }} props
 */
export default function ScreensaverSettings({ t }) {
  const { screensaver, setScreensaver } = useConfig();
  const { enabled, afterMinutes, nightFrom, nightTo } = screensaver;
  const update = (patch) => setScreensaver((prev) => ({ ...prev, ...patch }));
  const selectClass =
    'rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] px-3 py-2 text-sm text-[var(--text-primary)]';

  return (
    <div data-testid="screensaver-settings">
      <div className="mb-1 flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
          <Moon className="h-4 w-4 text-[var(--accent-color)]" />
          {t('screensaver.title')}
        </label>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={t('screensaver.title')}
          onClick={() => update({ enabled: !enabled })}
          className={`relative h-6 w-10 rounded-full p-1 transition-colors ${enabled ? 'bg-[var(--accent-color)]' : 'bg-gray-500/30'}`}
        >
          <div
            className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${enabled ? 'translate-x-4' : 'translate-x-0'}`}
          />
        </button>
      </div>
      <p className="text-xs text-[var(--text-muted)]">{t('screensaver.hint')}</p>

      {enabled && (
        <div className="animate-in fade-in slide-in-from-top-1 space-y-4 px-1 pt-3 duration-200">
          <div>
            <div className="mb-1 flex justify-end">
              <span className="text-xs font-bold text-[var(--text-secondary)]">
                {fill(t('screensaver.after'), { minutes: String(afterMinutes) })}
              </span>
            </div>
            <M3Slider
              min={1}
              max={30}
              step={1}
              value={afterMinutes}
              onChange={(e) => update({ afterMinutes: Number.parseInt(e.target.value, 10) })}
              colorClass="bg-[var(--accent-color)]"
            />
          </div>
          <div>
            <div className="mb-2 text-xs font-bold text-[var(--text-secondary)]">
              {t('screensaver.night')}
            </div>
            <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
              <select
                aria-label={t('screensaver.from')}
                className={selectClass}
                value={nightFrom}
                onChange={(e) => update({ nightFrom: Number(e.target.value) })}
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {pad(h)}:00
                  </option>
                ))}
              </select>
              <span>–</span>
              <select
                aria-label={t('screensaver.to')}
                className={selectClass}
                value={nightTo}
                onChange={(e) => update({ nightTo: Number(e.target.value) })}
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {pad(h)}:00
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)]">{t('screensaver.nightHint')}</p>
          </div>
        </div>
      )}
    </div>
  );
}
