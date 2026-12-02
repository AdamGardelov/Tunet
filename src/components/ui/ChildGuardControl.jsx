import { Baby } from '../../icons';
import HeaderToggleChip from './HeaderToggleChip';

/**
 * @typedef {object} ChildGuardProps
 * @property {string} [entityId]
 * @property {any} [entity]
 * @property {(domain: string, service: string, data?: object) => any} [callService]
 * @property {(key: string) => string} t
 */

/**
 * Header chip for the child guard, next to away mode. Unlike away mode it
 * pauses nothing, so it needs no confirmation.
 * @param {ChildGuardProps} props
 */
export function ChildGuardChip({ t, ...props }) {
  return (
    <HeaderToggleChip
      {...props}
      icon={Baby}
      onLabel={t('childGuard.turnOnLabel')}
      offLabel={t('childGuard.turnOffLabel')}
      testId="child-guard-chip"
    />
  );
}
