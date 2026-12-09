import { memo, useEffect, useRef, useState } from 'react';
import { Moon, Star, Sun, Sunrise } from '../../icons';
import ActionFeedbackIndicator from '../ui/ActionFeedbackIndicator';
import useActionFeedback from '../../hooks/useActionFeedback';
import { LIGHT_INK, litBackground } from '../ui/lightSurface';
import {
  BRIGHTNESS_MAX_POSITION,
  brightnessFillPct,
  brightnessPctToPosition,
  brightnessToStepPct,
  positionToBrightnessPct,
} from '../../utils/lightSteps';
import { getLightColor } from '../../utils/lightColor';
import { isLightDimmable, isLightUnavailable, stripRoomPrefix } from '../../utils/lightRooms';
import { useOptionalHaUserId } from '../../contexts/HomeAssistantContext';
import { favoriteLightIdsFor, isRoutineShownAt, quickRoutinesOf } from '../../utils/favoriteLights';
import { lampIcon } from '../../utils/lampIcon';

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

// A drag counts as a swipe once it has moved this far sideways (px), more
// sideways than up or down; until then the page may still scroll.
const SWIPE_START_PX = 8;

/**
 * Swipe sideways on a tile to dim or brighten the lamp, Apple Home style:
 * the whole tile width spans every brightness step. The new level is sent
 * once, when the finger lets go. A tap still switches the lamp.
 */
function useSwipeBrightness({ enabled, currentPct, onCommit }) {
  const [dragPct, setDragPctState] = useState(null);
  const dragRef = useRef(null);
  const setDragPct = (pct) => {
    dragRef.current = pct;
    setDragPctState(pct);
  };
  const gesture = useRef(null);
  const swallowClick = useRef(false);

  const onPointerDown = (event) => {
    if (!enabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
    gesture.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      width: event.currentTarget.getBoundingClientRect().width || 1,
      startPosition: currentPct > 0 ? brightnessPctToPosition(currentPct) : -1,
      swiping: false,
    };
  };

  const onPointerMove = (event) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (!g.swiping) {
      if (Math.abs(dx) < SWIPE_START_PX || Math.abs(dx) <= Math.abs(dy)) return;
      g.swiping = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    const steps = (dx / g.width) * (BRIGHTNESS_MAX_POSITION + 1);
    const position = g.startPosition + steps;
    // A lamp that was off stays off unless the swipe goes right.
    if (position < 0) {
      setDragPct(null);
      return;
    }
    setDragPct(positionToBrightnessPct(Math.min(BRIGHTNESS_MAX_POSITION, position)));
  };

  const finish = (commit) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g?.swiping) return;
    swallowClick.current = true;
    const pct = dragRef.current;
    setDragPct(null);
    if (commit && pct != null) onCommit(pct);
  };

  return {
    dragPct,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: () => finish(true),
      onPointerCancel: () => finish(false),
    },
    // The click that ends a swipe is not a tap.
    takeClick: () => {
      if (!swallowClick.current) return true;
      swallowClick.current = false;
      return false;
    },
  };
}

function FavoriteLightTile({
  entityId,
  entity,
  hueRoom,
  onToggle,
  onBrightness,
  status,
  editMode,
  t,
}) {
  const isUnavailable = isLightUnavailable(entity);
  const isOn = entity?.state === 'on';
  const isDimmable = isLightDimmable(entity);
  const color = getLightColor(entity);
  const { name, room } = splitName(entity, entityId, hueRoom);
  const Icon = lampIcon(entity, name);
  const brightnessPct = isOn ? brightnessToStepPct(entity.attributes?.brightness) : 0;

  // What was last sent, shown until the lamp reports back.
  const [sentPct, setSentPct] = useState(null);
  useEffect(() => setSentPct(null), [brightnessPct, isOn]);
  useEffect(() => {
    if (sentPct == null) return undefined;
    const timer = setTimeout(() => setSentPct(null), 6000);
    return () => clearTimeout(timer);
  }, [sentPct]);

  const canSwipe = isDimmable && !isUnavailable && !editMode;
  const { dragPct, handlers, takeClick } = useSwipeBrightness({
    enabled: canSwipe,
    currentPct: sentPct ?? brightnessPct,
    onCommit: (pct) => {
      setSentPct(pct);
      onBrightness(pct);
    },
  });

  const shownPct = dragPct ?? sentPct ?? brightnessPct;
  const looksOn = isOn || dragPct != null || sentPct != null;
  const isLit = looksOn && Boolean(color || dragPct != null || sentPct != null);
  const tint = color || '255, 196, 120';
  const state = isUnavailable
    ? t('lights.noResponse')
    : looksOn
      ? isDimmable
        ? `${shownPct} %`
        : t('lights.on')
      : t('lights.off');
  const meta = room ? `${room} · ${state}` : state;

  // Arrow keys move one step; from off, right/up turns the lamp on at the lowest step.
  const step = (direction) => {
    if (!looksOn && direction < 0) return;
    const next = looksOn
      ? positionToBrightnessPct(brightnessPctToPosition(shownPct) + direction)
      : positionToBrightnessPct(0);
    setSentPct(next);
    onBrightness(next);
  };

  return (
    <button
      type="button"
      {...handlers}
      onClick={() => {
        if (takeClick()) onToggle();
      }}
      onKeyDown={(event) => {
        if (!canSwipe) return;
        if (event.key === 'ArrowRight' || event.key === 'ArrowUp') step(1);
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') step(-1);
        else return;
        event.preventDefault();
      }}
      disabled={editMode || isUnavailable || status === 'pending'}
      aria-pressed={isOn}
      aria-label={`${name}: ${isOn ? t('lights.turnOff') : t('lights.turnOn')}`}
      aria-description={canSwipe ? t('lights.swipeHint') : undefined}
      data-testid="favorite-light-tile"
      className={`relative flex min-h-[3.25rem] min-w-0 items-center gap-2.5 overflow-hidden rounded-2xl border px-3 py-2 text-left font-sans transition-[transform,opacity] duration-300 select-none ${dragPct == null ? 'active:scale-[0.97]' : ''} ${isUnavailable ? 'opacity-45' : ''}`}
      style={{
        background: isLit ? litBackground(tint) : 'var(--card-bg)',
        borderColor: isLit ? 'transparent' : 'var(--card-border)',
        // Up and down still scroll the page; sideways belongs to the tile.
        touchAction: canSwipe ? 'pan-y' : undefined,
      }}
    >
      {isLit && isDimmable && (
        <span
          aria-hidden="true"
          data-testid="favorite-light-level"
          className={`pointer-events-none absolute inset-y-0 left-0 ${dragPct == null ? 'transition-[width] duration-300' : ''}`}
          style={{
            width: `${Math.max(8, brightnessFillPct(shownPct))}%`,
            background: 'rgba(255, 255, 255, 0.22)',
          }}
        />
      )}
      <span
        className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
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
      <span className="relative min-w-0 flex-1">
        <span
          className="block truncate text-sm leading-tight font-semibold"
          style={{ color: isLit ? `rgb(${LIGHT_INK})` : 'var(--text-primary)' }}
        >
          {name}
        </span>
        <span
          className="block truncate text-xs leading-tight tabular-nums"
          style={{ color: isLit ? `rgba(${LIGHT_INK}, 0.7)` : 'var(--text-muted)' }}
        >
          {meta}
        </span>
      </span>
    </button>
  );
}

const ROUTINE_ICONS = { sun: Sun, moon: Moon, sunrise: Sunrise };

/** A script or scene that sets several lamps at once, e.g. "Morgon". */
function RoutineTile({ routine, entity, status, editMode, onRun }) {
  const Icon = ROUTINE_ICONS[routine.icon] || Sun;
  const name = routine.name || entity?.attributes?.friendly_name || routine.entityId;
  const unavailable = !entity || entity.state === 'unavailable';
  return (
    <button
      type="button"
      onClick={onRun}
      disabled={editMode || unavailable || status === 'pending'}
      aria-label={routine.subtitle ? `${name}: ${routine.subtitle}` : name}
      data-testid="quick-routine-tile"
      className={`relative flex min-h-[3.25rem] min-w-0 items-center gap-2.5 overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] px-3 py-2 text-left font-sans transition-transform duration-300 select-none active:scale-[0.97] ${unavailable ? 'opacity-45' : ''}`}
    >
      <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-bg)] text-[var(--accent-color)]">
        {status === 'idle' ? (
          <Icon className="h-4 w-4 stroke-[1.75px]" aria-hidden="true" />
        ) : (
          <ActionFeedbackIndicator status={status} className="h-3.5 w-3.5" />
        )}
      </span>
      <span className="relative min-w-0 flex-1">
        <span className="block truncate text-sm leading-tight font-semibold text-[var(--text-primary)]">
          {name}
        </span>
        {routine.subtitle && (
          <span className="block truncate text-xs leading-tight text-[var(--text-muted)]">
            {routine.subtitle}
          </span>
        )}
      </span>
    </button>
  );
}

/**
 * The lamps starred on the lights tab, as tiles: tap to switch a lamp, swipe
 * sideways to dim it. Tone stays on the lights tab.
 */
function FavoriteLightsCard({
  cardId,
  settings = null,
  entityIds: givenIds = null,
  entities,
  callService,
  dragProps,
  controls,
  cardStyle,
  editMode,
  t,
}) {
  const { getStatus, runAction } = useActionFeedback();
  const haUserId = useOptionalHaUserId();
  const entityIds = givenIds || favoriteLightIdsFor(settings, haUserId);
  const ids = entityIds.filter((id) => editMode || entities?.[id]);
  const rooms = hueRoomNames(entities, ids);
  // Quick picks ("Morgon", "Kväll"): shared by everyone, shown above the lamps,
  // each only in its own hours so the morning one can't be hit at night.
  const allRoutines = quickRoutinesOf(settings);
  const [now, setNow] = useState(() => new Date());
  const hasHours = allRoutines.some((routine) => routine.from && routine.until);
  useEffect(() => {
    if (!hasHours) return undefined;
    const timer = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(timer);
  }, [hasHours]);
  const routines = editMode
    ? allRoutines
    : allRoutines.filter((routine) => isRoutineShownAt(routine, now));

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
      {routines.length > 0 && (
        <>
          <span className="mb-2 ml-1 inline-flex items-center rounded-full border border-[var(--card-border)] bg-[var(--card-bg)] px-2.5 py-0.5 text-[10px] font-bold tracking-[0.14em] text-[var(--text-muted)] uppercase">
            {t('lights.quickPicks')}
          </span>
          <div
            className="mb-2 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4"
            data-testid="quick-routines"
          >
            {routines.map((routine) => (
              <RoutineTile
                key={routine.entityId}
                routine={routine}
                entity={entities?.[routine.entityId]}
                status={getStatus(routine.entityId)}
                editMode={editMode}
                onRun={() =>
                  runAction(routine.entityId, () =>
                    callService(routine.entityId.split('.')[0], 'turn_on', {
                      entity_id: routine.entityId,
                    })
                  )
                }
              />
            ))}
          </div>
        </>
      )}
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
              onBrightness={(pct) =>
                runAction(id, () =>
                  callService('light', 'turn_on', { entity_id: id, brightness_pct: pct })
                )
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
