import { FavoriteLightsCard } from '../../components';
import { getSettings } from '../helpers';

export function renderFavoriteLightsCard(
  cardId,
  dragProps,
  getControls,
  cardStyle,
  settingsKey,
  ctx
) {
  const { entities, editMode, cardSettings, callService, t } = ctx;
  const settings = getSettings(cardSettings, settingsKey, cardId);
  return (
    <FavoriteLightsCard
      cardId={cardId}
      entityIds={Array.isArray(settings.entityIds) ? settings.entityIds : []}
      entities={entities}
      callService={callService}
      dragProps={dragProps}
      controls={getControls(cardId)}
      cardStyle={cardStyle}
      editMode={editMode}
      t={t}
    />
  );
}
