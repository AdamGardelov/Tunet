import { HomeTasksCard } from '../../components';
import { getSettings } from '../helpers';

export function renderHomeTasksCard(cardId, dragProps, getControls, cardStyle, settingsKey, ctx) {
  const { entities, editMode, cardSettings, conn, saveCardSetting, t } = ctx;
  const settings = getSettings(cardSettings, settingsKey, cardId);
  const dismissed =
    settings.dismissed && typeof settings.dismissed === 'object' ? settings.dismissed : {};
  return (
    <HomeTasksCard
      cardId={cardId}
      entities={entities}
      conn={conn}
      dismissed={dismissed}
      onDismiss={(key, until = null) =>
        saveCardSetting(settingsKey, 'dismissed', {
          ...dismissed,
          // A time to come back, or just when it was put aside (until done).
          [key]: until ? { at: Date.now(), until } : Date.now(),
        })
      }
      onPrune={(keys) => {
        const next = { ...dismissed };
        keys.forEach((key) => delete next[key]);
        saveCardSetting(settingsKey, 'dismissed', next);
      }}
      dragProps={dragProps}
      controls={getControls(cardId)}
      cardStyle={cardStyle}
      editMode={editMode}
      t={t}
    />
  );
}
