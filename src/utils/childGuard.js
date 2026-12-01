/**
 * Child guard ("barnvakt"): an input_boolean that, while on, makes Home
 * Assistant warn as soon as an outer door opens.
 */

const CHILD_GUARD_NAME_PATTERN = /(barnvakt|child.?guard|babysit)/i;

/** The single input_boolean whose id or name looks like a child guard switch. */
export function resolveChildGuardEntityId(entities = {}) {
  const matches = Object.keys(entities).filter((entityId) => {
    if (!entityId.startsWith('input_boolean.')) return false;
    const name = `${entityId} ${entities[entityId]?.attributes?.friendly_name || ''}`;
    return CHILD_GUARD_NAME_PATTERN.test(name);
  });
  return matches.length === 1 ? matches[0] : null;
}
