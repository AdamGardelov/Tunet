import { HumidityHeatCard } from '../../components';
import { getLocaleForLanguage } from '../../i18n';
import { getSettings } from '../helpers';

export function renderHumidityHeatCard(
  cardId,
  dragProps,
  getControls,
  cardStyle,
  settingsKey,
  ctx
) {
  const { entities, editMode, cardSettings, conn, t, language } = ctx;
  const settings = getSettings(cardSettings, settingsKey, cardId);
  return (
    <HumidityHeatCard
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
