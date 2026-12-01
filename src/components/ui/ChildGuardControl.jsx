import { memo } from 'react';
import { Baby } from '../../icons';
import useActionFeedback from '../../hooks/useActionFeedback';
import ActionFeedbackIndicator from './ActionFeedbackIndicator';

/**
 * @typedef {object} ChildGuardProps
 * @property {string} [entityId]
 * @property {any} [entity]
 * @property {(domain: string, service: string, data?: object) => any} [callService]
 * @property {(key: string) => string} t
 * @property {boolean} [compact] short "Vakt" label, for the phone header
 */

/**
 * Header chip for the child guard, next to away mode. One tap turns it on or
 * off: unlike away mode it pauses nothing, so it needs no confirmation.
 */
/** @param {ChildGuardProps} props */
function ChildGuardChipView({ entityId, entity, callService, t, compact = false }) {
  const { getStatus, runAction } = useActionFeedback();
  const status = getStatus('childGuard');
  const isOn = entity?.state === 'on';
  const unavailable = !entity || entity.state === 'unavailable' || entity.state === 'unknown';

  if (!entityId) return null;

  const toggle = () => {
    if (unavailable || typeof callService !== 'function') return;
    runAction('childGuard', () =>
      callService('input_boolean', isOn ? 'turn_off' : 'turn_on', { entity_id: entityId })
    );
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={unavailable || status === 'pending'}
      aria-pressed={isOn}
      aria-label={isOn ? t('childGuard.turnOffLabel') : t('childGuard.turnOnLabel')}
      data-testid="child-guard-chip"
      className={`flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-all active:scale-95 disabled:opacity-50 ${
        isOn
          ? 'border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info-fg)]'
          : 'border-[var(--glass-border)] bg-[var(--glass-bg)] text-[var(--text-secondary)] hover:bg-[var(--glass-bg-hover)] hover:text-[var(--text-primary)]'
      }`}
    >
      {status === 'idle' ? (
        <Baby className="h-4 w-4" aria-hidden="true" />
      ) : (
        <ActionFeedbackIndicator status={status} className="h-4 w-4" />
      )}
      <span>
        {compact
          ? t('childGuard.shortLabel')
          : isOn
            ? t('childGuard.onLabel')
            : t('childGuard.label')}
      </span>
    </button>
  );
}

export const ChildGuardChip = memo(ChildGuardChipView);
