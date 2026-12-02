import { Wind } from '../../icons';
import HeaderToggleChip from './HeaderToggleChip';

/**
 * @typedef {object} AiringProps
 * @property {string} [entityId]
 * @property {any} [entity]
 * @property {(domain: string, service: string, data?: object) => any} [callService]
 * @property {(key: string) => string} t
 */

/**
 * Header chip for airing ("vädring"), next to the child guard. Home Assistant
 * turns it off again by itself, so it needs no confirmation.
 * @param {AiringProps} props
 */
export function AiringChip({ t, ...props }) {
  return (
    <HeaderToggleChip
      {...props}
      icon={Wind}
      onLabel={t('airing.turnOnLabel')}
      offLabel={t('airing.turnOffLabel')}
      testId="airing-chip"
      activeClass="border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
    />
  );
}
