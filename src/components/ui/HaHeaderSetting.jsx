import { PanelTop } from '../../icons';
import { useConfig } from '../../contexts';
import { isInsideHomeAssistant } from '../../utils/haChrome';

/**
 * Switch for hiding Home Assistant's title bar above Tunet. Only shown when
 * Tunet runs inside Home Assistant. Saved on this device and in its profile.
 * @param {{ t: (key: string) => string }} props
 */
export default function HaHeaderSetting({ t }) {
  const { hideHaHeader, setHideHaHeader } = useConfig();
  if (!isInsideHomeAssistant()) return null;

  return (
    <div data-testid="ha-header-setting">
      <div className="mb-1 flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
          <PanelTop className="h-4 w-4 text-[var(--accent-color)]" />
          {t('haHeader.title')}
        </label>
        <button
          type="button"
          role="switch"
          aria-checked={hideHaHeader}
          aria-label={t('haHeader.title')}
          onClick={() => setHideHaHeader(!hideHaHeader)}
          className={`relative h-6 w-10 rounded-full p-1 transition-colors ${hideHaHeader ? 'bg-[var(--accent-color)]' : 'bg-gray-500/30'}`}
        >
          <div
            className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${hideHaHeader ? 'translate-x-4' : 'translate-x-0'}`}
          />
        </button>
      </div>
      <p className="text-xs text-[var(--text-muted)]">{t('haHeader.hint')}</p>
    </div>
  );
}
