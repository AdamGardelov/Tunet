/**
 * Airing ("vädring"): an input_boolean that, while on, keeps Home Assistant
 * from warning about the open balcony door.
 */

const AIRING_NAME_PATTERN = /(vadring|vädring|(^|[._\s])airing)/i;

/** The single input_boolean whose id or name looks like an airing switch. */
export function resolveAiringEntityId(entities = {}) {
  const matches = Object.keys(entities).filter((entityId) => {
    if (!entityId.startsWith('input_boolean.')) return false;
    const name = `${entityId} ${entities[entityId]?.attributes?.friendly_name || ''}`;
    return AIRING_NAME_PATTERN.test(name);
  });
  return matches.length === 1 ? matches[0] : null;
}
