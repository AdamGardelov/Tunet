/** The home-page card that shows the lamps starred on the lights tab. */
export const FAVORITE_LIGHTS_CARD_ID = 'favorite_lights';
export const FAVORITE_LIGHTS_PAGE_ID = 'home';
export const FAVORITE_LIGHTS_SETTINGS_KEY = `${FAVORITE_LIGHTS_PAGE_ID}::${FAVORITE_LIGHTS_CARD_ID}`;

const idList = (ids) => (Array.isArray(ids) ? ids : []);
const byUserOf = (settings) =>
  settings?.entityIdsByUser && typeof settings.entityIdsByUser === 'object'
    ? settings.entityIdsByUser
    : null;

/**
 * Whose favourites to show: each Home Assistant user has their own, so people
 * sharing a profile do not share stars. Before anyone has their own list (or
 * without a known user) the shared list from before is used.
 * @param {{ entityIds?: string[], entityIdsByUser?: Record<string, string[]> } | undefined} settings
 * @param {string | null | undefined} userId
 */
export const favoriteLightIdsFor = (settings, userId) => {
  const byUser = byUserOf(settings);
  if (userId && byUser) return idList(byUser[userId]);
  return idList(settings?.entityIds);
};

/**
 * Quick picks shown above the favourite lamps: scripts or scenes that set
 * several lamps at once ("Morgon"). Shared by everyone using the profile.
 * @param {any} settings
 * @returns {{ entityId: string, name?: string, subtitle?: string, icon?: string, from?: string, until?: string }[]}
 */
export const quickRoutinesOf = (settings) =>
  (Array.isArray(settings?.routines) ? settings.routines : []).filter(
    (routine) => typeof routine?.entityId === 'string' && /^(script|scene)\./.test(routine.entityId)
  );

const minutesOf = (value) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? '').trim());
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes >= 0 && minutes <= 24 * 60 ? minutes : null;
};

/**
 * Whether a quick pick is shown at this time. "from" and "until" are local
 * "HH:MM" times; "until" is not included and may pass midnight ("15:00" to
 * "00:00" is the evening). Without both times it is always shown.
 * @param {{ from?: string, until?: string }} routine
 * @param {Date} now
 */
export const isRoutineShownAt = (routine, now) => {
  const from = minutesOf(routine?.from);
  let until = minutesOf(routine?.until);
  if (from === null || until === null || from === until) return true;
  const current = now.getHours() * 60 + now.getMinutes();
  if (until < from) {
    if (until === 0) until = 24 * 60;
    else return current >= from || current < until;
  }
  return current >= from && current < until;
};

/**
 * @param {Record<string, any>} cardSettings
 * @param {string | null} [userId]
 */
export const getFavoriteLightIds = (cardSettings, userId = null) =>
  favoriteLightIdsFor(cardSettings?.[FAVORITE_LIGHTS_SETTINGS_KEY], userId);

/**
 * Star or unstar a lamp. The home page gets the favourites card (first, full
 * width) with the first star and loses it with the last.
 * @param {{ pagesConfig: any, persistConfig: (config: any) => void, cardSettings: any, saveCardSetting: (id: string, setting: string, value: any) => void }} pages
 * @param {string} entityId
 * @param {string | null} [userId] whose stars these are
 */
export function toggleFavoriteLight(pages, entityId, userId = null) {
  const current = getFavoriteLightIds(pages.cardSettings, userId);
  const next = current.includes(entityId)
    ? current.filter((id) => id !== entityId)
    : [...current, entityId];
  let anyStars = next.length > 0;
  if (userId) {
    const byUser = {
      ...byUserOf(pages.cardSettings?.[FAVORITE_LIGHTS_SETTINGS_KEY]),
      [userId]: next,
    };
    pages.saveCardSetting(FAVORITE_LIGHTS_SETTINGS_KEY, 'entityIdsByUser', byUser);
    // The card stays on the shared home page while anyone has a star.
    anyStars = Object.values(byUser).some((ids) => idList(ids).length > 0);
  } else {
    pages.saveCardSetting(FAVORITE_LIGHTS_SETTINGS_KEY, 'entityIds', next);
  }

  // Quick picks keep the card on the home page without any stars.
  if (quickRoutinesOf(pages.cardSettings?.[FAVORITE_LIGHTS_SETTINGS_KEY]).length > 0) {
    anyStars = true;
  }

  const home = Array.isArray(pages.pagesConfig?.[FAVORITE_LIGHTS_PAGE_ID])
    ? pages.pagesConfig[FAVORITE_LIGHTS_PAGE_ID]
    : [];
  const hasCard = home.includes(FAVORITE_LIGHTS_CARD_ID);
  if (anyStars && !hasCard) {
    // One grid row tall (the row grows with the lamps), across the full width.
    pages.saveCardSetting(FAVORITE_LIGHTS_SETTINGS_KEY, 'size', 'small');
    pages.saveCardSetting(FAVORITE_LIGHTS_SETTINGS_KEY, 'colSpan', 'full');
    pages.persistConfig({
      ...pages.pagesConfig,
      [FAVORITE_LIGHTS_PAGE_ID]: [FAVORITE_LIGHTS_CARD_ID, ...home],
    });
  } else if (!anyStars && hasCard) {
    pages.persistConfig({
      ...pages.pagesConfig,
      [FAVORITE_LIGHTS_PAGE_ID]: home.filter((id) => id !== FAVORITE_LIGHTS_CARD_ID),
    });
  }
  return next;
}
