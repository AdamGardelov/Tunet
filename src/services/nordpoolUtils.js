/**
 * Settings, sensor and name for the NordpoolModal, or null if the sensor is
 * missing. The modal reads the prices itself (useNordpoolPrices).
 */
export function prepareNordpoolData(
  cardId,
  { getCardSettingsKey, cardSettings, entities, customNames }
) {
  const settingsKey = getCardSettingsKey(cardId);
  const settings = cardSettings[settingsKey] || cardSettings[cardId] || {};
  const entity = entities[settings.nordpoolId];
  if (!entity) return null;
  const name = customNames?.[cardId] || entity.attributes?.friendly_name || cardId;
  return { entity, settings, name };
}
