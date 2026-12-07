import { memo } from 'react';
import { Lightbulb, Star } from '../../icons';
import { getIconComponent } from '../../icons';
import ActionFeedbackIndicator from '../ui/ActionFeedbackIndicator';
import useActionFeedback from '../../hooks/useActionFeedback';
import { LIGHT_INK, litBackground } from '../ui/lightSurface';
import { brightnessToStepPct } from '../../utils/lightSteps';
import { getLightColor } from '../../utils/lightColor';
import { isLightDimmable, isLightUnavailable, stripRoomPrefix } from '../../utils/lightRooms';

/** The Hue room of each lamp, shown next to its state ("Hall · 20 %"). */
const hueRoomNames = (entities, ids) => {
  const rooms = {};
  if (!ids.length) return rooms;
  for (const entity of Object.values(entities || {})) {
    const attrs = entity?.attributes;
    if (attrs?.hue_type !== 'room' || !Array.isArray(attrs.entity_id)) continue;
    for (const id of ids) {
      if (!rooms[id] && attrs.entity_id.includes(id)) rooms[id] = attrs.friendly_name || '';
    }
  }
  return rooms;
};

// "Hall: Julstjärna" reads as "Julstjärna" with "Hall" next to its state.
const splitName = (entity, entityId, hueRoom) => {
  const name = entity?.attributes?.friendly_name || entityId.split('.')[1];
  if (hueRoom) return { name: stripRoomPrefix(name, hueRoom), room: hueRoom };
  const match = name.match(/^([^:]{1,24}):\s*(.+)$/);
  return match ? { name: match[2], room: match[1] } : { name, room: '' };
};

function FavoriteLightTile({ entityId, entity, hueRoom, onToggle, status, editMode, t }) {
  const isUnavailable = isLightUnavailable(entity);
  const isOn = entity?.state === 'on';
  const color = getLightColor(entity);
  const isLit = isOn && Boolean(color);
  const { name, room } = splitName(entity, entityId, hueRoom);
  const iconName = entity?.attributes?.icon;
  const Icon = iconName ? getIconComponent(iconName) || Lightbulb : Lightbulb;
  const state = isUnavailable
    ? t('lights.noResponse')
    : isOn
      ? isLightDimmable(entity)
        ? `${brightnessToStepPct(entity.attributes?.brightness)} %`
        : t('lights.on')
      : t('lights.off');
  const meta = room ? `${room} · ${state}` : state;

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={editMode || isUnavailable || status === 'pending'}
      aria-pressed={isOn}
      aria-label={`${name}: ${isOn ? t('lights.turnOff') : t('lights.turnOn')}`}
      className={`flex min-h-[3.25rem] min-w-0 items-center gap-2.5 rounded-2xl border px-3 py-2 text-left font-sans transition-all duration-300 active:scale-[0.97] ${isUnavailable ? 'opacity-45' : ''}`}
      style={{
        background: isLit ? litBackground(color) : 'var(--card-bg)',
        borderColor: isLit ? 'transparent' : 'var(--card-border)',
      }}
    >
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
        style={{
          backgroundColor: isLit ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 255, 255, 0.07)',
          color: isLit ? `rgb(${LIGHT_INK})` : 'var(--text-muted)',
        }}
      >
        {status === 'idle' ? (
          <Icon className="h-4 w-4 stroke-[1.75px]" aria-hidden="true" />
        ) : (
          <ActionFeedbackIndicator status={status} className="h-3.5 w-3.5" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className="block truncate text-sm leading-tight font-semibold"
          style={{ color: isLit ? `rgb(${LIGHT_INK})` : 'var(--text-primary)' }}
        >
          {name}
        </span>
        <span
          className="block truncate text-xs leading-tight"
          style={{ color: isLit ? `rgba(${LIGHT_INK}, 0.7)` : 'var(--text-muted)' }}
        >
          {meta}
        </span>
      </span>
    </button>
  );
}

/**
 * The lamps starred on the lights tab, as tiles that switch on and off with a
 * tap. Brightness and tone stay on the lights tab.
 */
function FavoriteLightsCard({
  cardId,
  entityIds,
  entities,
  callService,
  dragProps,
  controls,
  cardStyle,
  editMode,
  t,
}) {
  const { getStatus, runAction } = useActionFeedback();
  const ids = (entityIds || []).filter((id) => editMode || entities?.[id]);
  const rooms = hueRoomNames(entities, ids);

  return (
    <div
      key={cardId}
      {...dragProps}
      data-testid="favorite-lights-card"
      className={`relative font-sans ${editMode ? 'cursor-move rounded-3xl border p-2' : ''}`}
      // Tiles stand on the page like the rest of the home page; the card frame
      // only shows while arranging cards.
      style={editMode ? cardStyle : undefined}
    >
      {controls}
      {ids.length === 0 ? (
        <div className="flex min-h-[3.25rem] items-center gap-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] px-4 text-sm text-[var(--text-muted)]">
          <Star className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t('lights.favoritesEmpty')}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
          {ids.map((id) => (
            <FavoriteLightTile
              key={id}
              entityId={id}
              entity={entities?.[id]}
              hueRoom={rooms[id]}
              status={getStatus(id)}
              editMode={editMode}
              onToggle={() =>
                runAction(id, () => callService('light', 'toggle', { entity_id: id }))
              }
              t={t}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default memo(FavoriteLightsCard);
