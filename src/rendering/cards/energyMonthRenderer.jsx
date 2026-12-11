import { EnergyMonthCard } from '../../components';
import { getSettings } from '../helpers';

export function renderEnergyMonthCard(cardId, dragProps, getControls, cardStyle, settingsKey, ctx) {
  const { entities, editMode, cardSettings, t } = ctx;
  const settings = getSettings(cardSettings, settingsKey, cardId);
  return (
    <EnergyMonthCard
      cardId={cardId}
      entities={entities}
      settings={settings}
      dragProps={dragProps}
      controls={getControls(cardId)}
      cardStyle={cardStyle}
      editMode={editMode}
      t={t}
    />
  );
}
