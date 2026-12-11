import { LaundryCard } from '../../components';
import { getLocaleForLanguage } from '../../i18n';
import { getSettings } from '../helpers';

export function renderLaundryCard(cardId, dragProps, getControls, cardStyle, settingsKey, ctx) {
  const { entities, editMode, cardSettings, conn, t, language } = ctx;
  const settings = getSettings(cardSettings, settingsKey, cardId);
  return (
    <LaundryCard
      cardId={cardId}
      entities={entities}
      conn={conn}
      settings={settings}
      dragProps={dragProps}
      controls={getControls(cardId)}
      cardStyle={cardStyle}
      editMode={editMode}
      locale={getLocaleForLanguage(language)}
      t={t}
    />
  );
}
