import { memo } from 'react';
import useActionFeedback from '../../hooks/useActionFeedback';
import ActionFeedbackIndicator from './ActionFeedbackIndicator';

/**
 * @typedef {object} HeaderToggleChipProps
 * @property {any} icon
 * @property {string} onLabel Action shown while off, e.g. "Turn on airing"
 * @property {string} offLabel Action shown while on
 * @property {string} testId
 * @property {string} [activeClass]
 * @property {string} [entityId]
 * @property {any} [entity]
 * @property {(domain: string, service: string, data?: object) => any} [callService]
 */

const INFO_TONE =
  'border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info-fg)]';

/**
 * Icon-only header chip that turns an input_boolean on or off with one tap.
 * @param {HeaderToggleChipProps} props
 */
function HeaderToggleChip({
  icon: Icon,
  onLabel,
  offLabel,
  testId,
  activeClass = INFO_TONE,
  entityId,
  entity,
  callService,
}) {
  const { getStatus, runAction } = useActionFeedback();
  const status = getStatus('toggle');
  const isOn = entity?.state === 'on';
  const unavailable = !entity || entity.state === 'unavailable' || entity.state === 'unknown';

  const label = isOn ? offLabel : onLabel;

  if (!entityId) return null;

  const toggle = () => {
    if (unavailable || typeof callService !== 'function') return;
    runAction('toggle', () =>
      callService('input_boolean', isOn ? 'turn_off' : 'turn_on', { entity_id: entityId })
    );
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={unavailable || status === 'pending'}
      aria-pressed={isOn}
      aria-label={label}
      title={label}
      data-testid={testId}
      className={`flex min-h-11 w-11 items-center justify-center rounded-full border text-sm font-semibold transition-all active:scale-95 disabled:opacity-50 ${
        isOn
          ? activeClass
          : 'border-[var(--glass-border)] bg-[var(--glass-bg)] text-[var(--text-secondary)] hover:bg-[var(--glass-bg-hover)] hover:text-[var(--text-primary)]'
      }`}
    >
      {status === 'idle' ? (
        <Icon className="h-4 w-4" aria-hidden="true" />
      ) : (
        <ActionFeedbackIndicator status={status} className="h-4 w-4" />
      )}
    </button>
  );
}

export default memo(HeaderToggleChip);
