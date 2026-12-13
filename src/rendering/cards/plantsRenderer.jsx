import { PlantsCard } from '../../components';
import { getLocaleForLanguage } from '../../i18n';
import { getSettings } from '../helpers';

/**
 * The home page's plant alert reads its plants from the plants page's card
 * (settings.itemsFrom, e.g. "blommor::plants") and opens that page
 * (settings.pageId).
 */
export function renderPlantsCard(cardId, dragProps, getControls, cardStyle, settingsKey, ctx) {
  const { entities, editMode, cardSettings, setActivePage, language, t } = ctx;
  const settings = getSettings(cardSettings, settingsKey, cardId);
  const items = settings?.itemsFrom ? cardSettings?.[settings.itemsFrom]?.items : undefined;
  const onOpen =
    settings?.pageId && setActivePage ? () => setActivePage(settings.pageId) : undefined;
  return (
    <PlantsCard
      cardId={cardId}
      entities={entities}
      settings={settings}
      items={items}
      dragProps={dragProps}
      controls={getControls(cardId)}
      cardStyle={cardStyle}
      editMode={editMode}
      onOpen={onOpen}
      locale={getLocaleForLanguage(language)}
      t={t}
    />
  );
}
