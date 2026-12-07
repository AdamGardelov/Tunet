/** The home-page card that shows the lamps starred on the lights tab. */
export const FAVORITE_LIGHTS_CARD_ID = 'favorite_lights';
export const FAVORITE_LIGHTS_PAGE_ID = 'home';
export const FAVORITE_LIGHTS_SETTINGS_KEY = `${FAVORITE_LIGHTS_PAGE_ID}::${FAVORITE_LIGHTS_CARD_ID}`;

/** @param {Record<string, any>} cardSettings */
export const getFavoriteLightIds = (cardSettings) => {
  const ids = cardSettings?.[FAVORITE_LIGHTS_SETTINGS_KEY]?.entityIds;
  return Array.isArray(ids) ? ids : [];
};

/**
 * Star or unstar a lamp. The home page gets the favourites card (first, full
 * width) with the first star and loses it with the last.
 * @param {{ pagesConfig: any, persistConfig: (config: any) => void, cardSettings: any, saveCardSetting: (id: string, setting: string, value: any) => void }} pages
 * @param {string} entityId
 */
export function toggleFavoriteLight(pages, entityId) {
  const current = getFavoriteLightIds(pages.cardSettings);
  const next = current.includes(entityId)
    ? current.filter((id) => id !== entityId)
    : [...current, entityId];
  pages.saveCardSetting(FAVORITE_LIGHTS_SETTINGS_KEY, 'entityIds', next);

  const home = Array.isArray(pages.pagesConfig?.[FAVORITE_LIGHTS_PAGE_ID])
    ? pages.pagesConfig[FAVORITE_LIGHTS_PAGE_ID]
    : [];
  const hasCard = home.includes(FAVORITE_LIGHTS_CARD_ID);
  if (next.length > 0 && !hasCard) {
    // One grid row tall (the row grows with the lamps), across the full width.
    pages.saveCardSetting(FAVORITE_LIGHTS_SETTINGS_KEY, 'size', 'small');
    pages.saveCardSetting(FAVORITE_LIGHTS_SETTINGS_KEY, 'colSpan', 'full');
    pages.persistConfig({
      ...pages.pagesConfig,
      [FAVORITE_LIGHTS_PAGE_ID]: [FAVORITE_LIGHTS_CARD_ID, ...home],
    });
  } else if (next.length === 0 && hasCard) {
    pages.persistConfig({
      ...pages.pagesConfig,
      [FAVORITE_LIGHTS_PAGE_ID]: home.filter((id) => id !== FAVORITE_LIGHTS_CARD_ID),
    });
  }
  return next;
}
