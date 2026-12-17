import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Move, X } from '../../icons';
import { getLightColor } from '../../utils/lightColor';
import { isLightUnavailable } from '../../utils/lightRooms';
import {
  distanceToOutline,
  keepInsideRoom,
  furnitureOf,
  openingsOf,
  lightRoomFor,
  placeLamps,
  pointInPolygon,
  polygonBounds,
  polygonPath,
  turnPlan,
  turnPoint,
  unturnPoint,
} from '../../utils/floorPlan';
import { LIGHT_INK } from '../ui/lightSurface';
import { lampIcon } from '../../utils/lampIcon';

const INK = LIGHT_INK;

/**
 * A door seen from above: the open leaf, hinged at `from`, and its swing back
 * to `to`. `side` (1 or -1) says which side of the wall it opens into.
 * @param {{ from: number[], to: number[], side?: number }} door
 */
const doorPath = ({ from, to, side = 1 }) => {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const r = Math.hypot(dx, dy);
  const leaf = [from[0] - side * dy, from[1] + side * dx];
  // Clockwise on screen when the turn from the leaf to the wall is.
  const sweep = (leaf[0] - from[0]) * dy - (leaf[1] - from[1]) * dx > 0 ? 1 : 0;
  return `M${from[0]} ${from[1]}L${leaf[0]} ${leaf[1]}A${r} ${r} 0 0 ${sweep} ${to[0]} ${to[1]}`;
};

const fill = (template, values) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template
  );

/** "1 av 2 tända" for a room with some of its lamps on. */
const roomCount = (summary, t) =>
  fill(t('lights.mapRoomLit'), { lit: summary.litCount, total: summary.availableCount });

const pct = (value, total) => `${(value / total) * 100}%`;
/** Narrower than this (a phone held upright), the plan is turned a quarter. */
const TURN_BELOW_PX = 560;
const PIN_PX = 34;
/** While dragged, a lamp rides this far above the finger so it stays in sight. */
const LIFT_PX = 56;
/** A dropped lamp keeps this far from the walls, unless it is put on one. */
const WALL_GAP_PX = PIN_PX / 2 + 4;
/** Dropped this close to a wall (or outside the house), a lamp sits on the wall. */
const WALL_SNAP_PX = 10;
/** Room names sit this far in from the room's top-left corner. */
const LABEL_PAD_PX = 8;
/** How far a lit lamp's light reaches, as a share of the plan's longer side. */
const GLOW_REACH = 0.19;

/**
 * A lamp on the map when not moving lamps: a small dot with a finger-sized
 * touch area. A tap picks it, and its controls show under the map.
 */
function LampDot({ lamp, plan, selected, onSelect, t }) {
  const { entity, name } = lamp;
  const isUnavailable = isLightUnavailable(entity);
  const color = getLightColor(entity);
  const isLit = entity.state === 'on' && Boolean(color);
  const state = isUnavailable ? t('lights.noResponse') : isLit ? t('lights.on') : t('lights.off');
  return (
    <button
      type="button"
      data-testid="floor-plan-lamp"
      data-entity-id={entity.entity_id}
      aria-label={fill(t('lights.mapLamp'), { name, state })}
      aria-pressed={selected}
      title={name}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(lamp);
      }}
      className="absolute flex h-[30px] w-[30px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)]"
      style={{
        left: pct(lamp.x, plan.width),
        top: pct(lamp.y, plan.height),
        zIndex: selected ? 2 : 1,
      }}
    >
      <span
        aria-hidden="true"
        data-map-marker
        className="rounded-full transition-all duration-500"
        style={{
          width: selected ? 14 : 11,
          height: selected ? 14 : 11,
          backgroundColor: isLit ? `rgb(${color})` : 'var(--card-bg)',
          border: isLit
            ? 'none'
            : `1.5px ${isUnavailable ? 'dashed' : 'solid'} var(--text-secondary)`,
          boxShadow: [
            selected ? '0 0 0 2px var(--bg-primary), 0 0 0 4.5px var(--text-primary)' : null,
            isLit ? `0 0 10px 2px rgba(${color}, 0.6)` : null,
          ]
            .filter(Boolean)
            .join(', '),
          opacity: isUnavailable ? 0.4 : 1,
        }}
      />
      {selected && (
        <span
          aria-hidden="true"
          data-testid="floor-plan-lamp-name"
          className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 rounded-full px-2 text-[11px] leading-[18px] font-semibold whitespace-nowrap"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          {name}
        </span>
      )}
    </button>
  );
}

function LampPin({ lamp, plan, selected, moving, dragging, onSelect, onDragStart, t }) {
  const { entity, name } = lamp;
  const isOn = entity.state === 'on';
  const isUnavailable = isLightUnavailable(entity);
  const color = getLightColor(entity);
  const isLit = isOn && Boolean(color);
  const Icon = lampIcon(entity, name);
  const state = isUnavailable ? t('lights.noResponse') : isOn ? t('lights.on') : t('lights.off');

  return (
    <button
      type="button"
      data-testid="floor-plan-lamp"
      data-entity-id={entity.entity_id}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(lamp);
      }}
      onPointerDown={moving ? (event) => onDragStart(event, lamp) : undefined}
      aria-pressed={selected}
      aria-label={fill(t('lights.mapLamp'), { name, state })}
      title={name}
      data-map-marker
      className={`absolute flex h-[2.125rem] w-[2.125rem] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border before:absolute before:-inset-2.5 before:rounded-full before:content-[''] ${dragging ? 'scale-110 cursor-grabbing' : 'transition-all duration-300 active:scale-90'} ${moving && !dragging ? 'cursor-grab' : ''} ${isUnavailable ? 'opacity-40' : ''}`}
      style={{
        left: pct(lamp.x, plan.width),
        top: pct(lamp.y, plan.height),
        backgroundColor: isLit ? `rgb(${color})` : 'var(--card-bg)',
        borderColor: isLit ? 'transparent' : 'var(--glass-border)',
        borderStyle: isUnavailable ? 'dashed' : 'solid',
        color: isLit ? `rgb(${INK})` : 'var(--text-muted)',
        boxShadow: dragging
          ? '0 12px 24px rgba(0, 0, 0, 0.45), 0 0 0 2px var(--accent-color)'
          : selected
            ? '0 0 0 3px var(--bg-primary), 0 0 0 5px var(--text-primary)'
            : isLit
              ? `0 0 18px 2px rgba(${color}, 0.45)`
              : undefined,
        zIndex: dragging ? 3 : selected ? 2 : 1,
        touchAction: moving ? 'none' : undefined,
      }}
    >
      <Icon className="h-4 w-4 stroke-[1.75px]" aria-hidden="true" />
    </button>
  );
}

/**
 * The lights tab as a floor plan: tap a lamp or a room to get its controls
 * under the map. "Move lamps" lets you put each lamp where it stands.
 */
export default function FloorPlanLights({
  floorPlan,
  rooms,
  summaries,
  renderLamp,
  renderRoom,
  renderLamps,
  onMoveLamp,
  onRemoveLamp,
  toolbar = null,
  t,
}) {
  // { kind: 'lamp', id } while moving lamps, { kind: 'lamps', ids } for the
  // lamps picked on the map, or { kind: 'room', id }.
  const [selected, setSelected] = useState(null);
  const [moving, setMoving] = useState(false);
  const [width, setWidth] = useState(0);
  const rootRef = useRef(null);
  const mapRef = useRef(null);
  const controlsRef = useRef(null);
  const glowId = useId().replace(/:/g, '');

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return undefined;
    const measure = () => setWidth(node.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const turned = width > 0 && width < TURN_BELOW_PX;
  const viewFloorPlan = useMemo(() => {
    if (!turned) return floorPlan;
    const positions = {};
    Object.entries(floorPlan.positions).forEach(([id, point]) => {
      positions[id] = turnPoint(point, floorPlan.plan);
    });
    return { ...floorPlan, plan: turnPlan(floorPlan.plan), positions };
  }, [floorPlan, turned]);
  const plan = viewFloorPlan.plan;
  const unitsPerPx = width > 0 ? plan.width / width : null;

  const { placed, unplaced, labels } = useMemo(
    () =>
      placeLamps(
        viewFloorPlan,
        rooms,
        unitsPerPx
          ? {
              spacing: (PIN_PX + 8) * unitsPerPx,
              labelGap: (LABEL_PAD_PX + 14) * unitsPerPx,
              labelPad: LABEL_PAD_PX * unitsPerPx,
              minStep: (PIN_PX + 2) * unitsPerPx,
            }
          : {}
      ),
    [viewFloorPlan, rooms, unitsPerPx]
  );
  const planRooms = useMemo(
    () => plan.rooms.map((planRoom) => ({ planRoom, lightRoom: lightRoomFor(planRoom, rooms) })),
    [plan, rooms]
  );

  const selectedLamp =
    selected?.kind === 'lamp'
      ? [...placed, ...unplaced].find((lamp) => lamp.entity.entity_id === selected.id) || null
      : null;
  const selectedRoom =
    selected?.kind === 'room' ? rooms.find((room) => room.id === selected.id) || null : null;
  const pickedLamps =
    selected?.kind === 'lamps'
      ? selected.ids
          .map((id) => placed.find((lamp) => lamp.entity.entity_id === id))
          .filter(Boolean)
      : [];
  const pickedIds = new Set(pickedLamps.map((lamp) => lamp.entity.entity_id));

  // Forget a selection whose lamps or room are gone.
  useEffect(() => {
    if (selected && !selectedLamp && !selectedRoom && pickedLamps.length === 0) {
      setSelected(null);
    }
  }, [selected, selectedLamp, selectedRoom, pickedLamps.length]);

  // A tap anywhere outside the map and its controls puts the pick away.
  const hasPick = Boolean(selected) && !moving;
  useEffect(() => {
    if (!hasPick) return undefined;
    const onPointerDown = (event) => {
      const target = event.target;
      if (!(target instanceof window.Node) || !target.isConnected) return;
      if (mapRef.current?.contains(target) || controlsRef.current?.contains(target)) return;
      // Pop-ups (a confirm dialog, a menu) are not "outside".
      if (target instanceof window.Element && target.closest('[role="dialog"], [role="menu"]'))
        return;
      setSelected(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [hasPick]);

  const selectLamp = (lamp) =>
    setSelected((current) =>
      current?.kind === 'lamp' && current.id === lamp.entity.entity_id && !moving
        ? null
        : { kind: 'lamp', id: lamp.entity.entity_id }
    );
  /** On the map, each tap on a lamp adds it to the picked lamps, or takes it out. */
  const pickLamp = (lamp) =>
    setSelected((current) => {
      const id = lamp.entity.entity_id;
      const ids = current?.kind === 'lamps' ? current.ids : [];
      const next = ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];
      return next.length ? { kind: 'lamps', ids: next } : null;
    });

  /** Where on the plan (as drawn) a pointer is; null outside the map. */
  const pointOnMap = (event, { anywhere = false } = {}) => {
    const box = mapRef.current?.getBoundingClientRect();
    if (!box?.width || !box?.height) return null;
    const x = Math.round(((event.clientX - box.left) / box.width) * plan.width);
    const y = Math.round(((event.clientY - box.top) / box.height) * plan.height);
    if (!anywhere && (x < 0 || y < 0 || x > plan.width || y > plan.height)) return null;
    return [x, y];
  };
  /** @param {number[]} point */
  const onPlan = (point) => [
    Math.min(Math.max(point[0], 0), plan.width),
    Math.min(Math.max(point[1], 0), plan.height),
  ];
  /**
   * Where a dragged lamp lands: above the finger, then kept on the map. The
   * finger may go past the map's edge, so the lamp can reach the rooms there.
   */
  const dragSpot = (event) => {
    const finger = pointOnMap(event, { anywhere: true });
    if (!finger) return null;
    const spot = landing(onPlan([finger[0], finger[1] - LIFT_PX * mapScale()]));
    return { ...spot, finger: onPlan(finger) };
  };
  /** Plan units per screen pixel of the map as drawn. */
  const mapScale = () => {
    const box = mapRef.current?.getBoundingClientRect();
    return box?.height ? plan.height / box.height : unitsPerPx || 1;
  };
  /** Where a lamp put at a point lands: inside a room, clear of its walls. */
  const landing = (point) =>
    keepInsideRoom(point, plan.rooms, WALL_GAP_PX * mapScale(), WALL_SNAP_PX * mapScale()) || {
      point,
      roomId: null,
    };
  const saveSpot = (entityId, point) =>
    onMoveLamp(entityId, turned ? unturnPoint(point, floorPlan.plan) : point);

  const placeAt = (event) => {
    if (!moving) {
      setSelected(null);
      return;
    }
    if (!selectedLamp) return;
    const point = pointOnMap(event);
    if (point) saveSpot(selectedLamp.entity.entity_id, landing(point).point);
  };

  // Dragging a lamp while moving lamps. A press that barely moves stays a tap.
  // The lamp rides above the finger, a line shows which finger holds it, and
  // the room it will land in lights up.
  const [drag, setDrag] = useState(null); // { id, point, finger, roomId }
  const dragRef = useRef(null);
  const swallowClickRef = useRef(false);
  const startDrag = (event, lamp) => {
    if (event.button !== undefined && event.button !== 0) return;
    const target = event.currentTarget;
    target.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      id: lamp.entity.entity_id,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    const onMove = (moveEvent) => {
      const current = dragRef.current;
      if (!current) return;
      if (
        !current.moved &&
        Math.hypot(moveEvent.clientX - current.startX, moveEvent.clientY - current.startY) < 6
      ) {
        return;
      }
      current.moved = true;
      const spot = dragSpot(moveEvent);
      if (!spot) return;
      current.point = spot.point;
      setDrag({ id: current.id, point: spot.point, finger: spot.finger, roomId: spot.roomId });
    };
    const onEnd = (endEvent) => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onEnd);
      target.removeEventListener('pointercancel', onEnd);
      const current = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!current?.moved || endEvent.type === 'pointercancel') return;
      swallowClickRef.current = true;
      const point = dragSpot(endEvent)?.point || current.point;
      if (point) saveSpot(current.id, point);
      setSelected({ kind: 'lamp', id: current.id });
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onEnd);
    target.addEventListener('pointercancel', onEnd);
  };
  const onPinSelect = (lamp) => {
    if (swallowClickRef.current) {
      swallowClickRef.current = false;
      return;
    }
    selectLamp(lamp);
  };
  const selectedIsPlaced =
    Boolean(selectedLamp) &&
    placed.some((lamp) => lamp.entity.entity_id === selectedLamp.entity.entity_id);

  // A tap picks a room; its controls show under the map. Nothing is
  // switched from the map itself, so a stray tap does no harm.
  const roomHandlers = (lightRoom) => {
    if (moving || !lightRoom) return {};
    const pick = () =>
      setSelected((current) =>
        current?.kind === 'room' && current.id === lightRoom.id
          ? null
          : { kind: 'room', id: lightRoom.id }
      );
    return {
      onClick: (event) => {
        event.stopPropagation();
        pick();
      },
      onKeyDown: (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        pick();
      },
    };
  };

  /**
   * Which room of the plan a lamp lights, so its light stays inside the walls.
   * A lamp on a wall (in a window) lights its own room's side of it.
   */
  const roomOfLamp = (lamp) => {
    const point = [lamp.x, lamp.y];
    const inside = plan.rooms.find((planRoom) => pointInPolygon(point, planRoom.points));
    const near = plan.rooms
      .map((planRoom) => ({ planRoom, d: distanceToOutline(point, planRoom.points) }))
      .filter(({ d }) => d <= Math.max(plan.width, plan.height) * 0.01)
      .sort((a, b) => a.d - b.d)
      .map(({ planRoom }) => planRoom);
    const own = [...(inside ? [inside] : []), ...near].find(
      (planRoom) => lightRoomFor(planRoom, rooms)?.id === lamp.lightRoomId
    );
    return own || inside || near[0] || null;
  };
  const glowRadius = Math.max(plan.width, plan.height) * GLOW_REACH;
  const litLamps = moving
    ? []
    : placed
        .map((lamp) => {
          const color = getLightColor(lamp.entity);
          if (lamp.entity.state !== 'on' || !color) return null;
          const planRoom = roomOfLamp(lamp);
          if (!planRoom) return null;
          const brightness = lamp.entity.attributes?.brightness;
          const strength = 0.45 + 0.55 * (typeof brightness === 'number' ? brightness / 255 : 1);
          return { lamp, color, planRoom, strength };
        })
        .filter(Boolean);
  const glowingRooms = new Set(litLamps.map(({ planRoom }) => planRoom.id));

  const openGroups = new Set(plan.rooms.filter((room) => room.open).map((room) => room.open));

  return (
    <div ref={rootRef} className="mx-auto max-w-3xl">
      <div className="mb-3 flex min-h-11 items-center gap-2 px-1">
        {moving ? (
          <p className="min-w-0 flex-1 text-[13px] text-[var(--text-secondary)]">
            {selectedLamp && !selectedIsPlaced
              ? fill(t('lights.moveSelected'), { name: selectedLamp.name })
              : t('lights.moveHint')}
          </p>
        ) : (
          toolbar
        )}
        <button
          type="button"
          onClick={() => {
            setMoving((value) => !value);
            setSelected(null);
          }}
          aria-pressed={moving}
          aria-label={moving ? undefined : t('lights.moveLamps')}
          title={moving ? undefined : t('lights.moveLamps')}
          className={`flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold transition-colors ${moving ? 'ml-auto px-4' : 'w-11'}`}
          style={{
            backgroundColor: moving ? 'var(--accent-bg)' : 'var(--card-bg)',
            color: moving ? 'var(--accent-color)' : 'var(--text-secondary)',
            border: `1px solid ${moving ? 'transparent' : 'var(--glass-border)'}`,
          }}
        >
          {moving ? t('lights.moveDone') : <Move className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>

      <div
        ref={mapRef}
        data-testid="floor-plan"
        role="group"
        aria-label={t('lights.mapLabel')}
        onClick={placeAt}
        className={`relative w-full select-none ${moving && selectedLamp && !selectedIsPlaced ? 'cursor-crosshair' : ''}`}
        style={{ aspectRatio: `${plan.width} / ${plan.height}` }}
      >
        <svg
          viewBox={`0 0 ${plan.width} ${plan.height}`}
          className="absolute inset-0 h-full w-full overflow-visible"
        >
          <defs>
            {litLamps.map(({ lamp, color }) => (
              <radialGradient
                key={lamp.entity.entity_id}
                id={`${glowId}-g-${lamp.entity.entity_id}`}
              >
                <stop offset="0" stopColor={`rgb(${color})`} stopOpacity={0.55} />
                <stop offset="0.45" stopColor={`rgb(${color})`} stopOpacity={0.22} />
                <stop offset="1" stopColor={`rgb(${color})`} stopOpacity={0} />
              </radialGradient>
            ))}
            {[...glowingRooms].map((roomId) => (
              <clipPath key={roomId} id={`${glowId}-c-${roomId}`}>
                <path d={polygonPath(plan.rooms.find((room) => room.id === roomId).points)} />
              </clipPath>
            ))}
          </defs>
          {planRooms.map(({ planRoom, lightRoom }) => {
            const summary = lightRoom ? summaries.get(lightRoom.id) : null;
            const lit = !moving && summary?.isOn && summary.color;
            const isSelected = selectedRoom && lightRoom?.id === selectedRoom.id;
            const d = polygonPath(planRoom.points);
            const interactive = !moving && Boolean(lightRoom);
            const state = !summary
              ? ''
              : summary.isDead
                ? t('lights.noResponse')
                : summary.isOn
                  ? roomCount(summary, t)
                  : t('lights.off');
            return (
              <g
                key={planRoom.id}
                data-testid="floor-plan-room"
                data-room-id={planRoom.id}
                {...roomHandlers(lightRoom)}
                role={interactive ? 'button' : undefined}
                tabIndex={interactive ? 0 : undefined}
                aria-pressed={interactive ? Boolean(isSelected) : undefined}
                aria-label={
                  interactive
                    ? fill(t('lights.mapLamp'), { name: planRoom.name, state })
                    : undefined
                }
                aria-hidden={interactive ? undefined : true}
                className={interactive ? 'outline-none focus-visible:opacity-80' : undefined}
                style={{ cursor: interactive ? 'pointer' : undefined }}
              >
                <path d={d} fill="var(--card-bg)" fillOpacity={planRoom.outdoor ? 0.45 : 1} />
                {lit && (
                  <path
                    d={d}
                    fill={`rgb(${summary.color})`}
                    fillOpacity={glowingRooms.has(planRoom.id) ? 0.06 : 0.16}
                    className="transition-opacity duration-500"
                  />
                )}
                {litLamps
                  .filter((glow) => glow.planRoom.id === planRoom.id)
                  .map(({ lamp, strength }) => (
                    <circle
                      key={lamp.entity.entity_id}
                      cx={lamp.x}
                      cy={lamp.y}
                      r={glowRadius}
                      fill={`url(#${glowId}-g-${lamp.entity.entity_id})`}
                      opacity={strength}
                      clipPath={`url(#${glowId}-c-${planRoom.id})`}
                      className="transition-opacity duration-500"
                    />
                  ))}
                <path
                  d={d}
                  fill="none"
                  stroke={
                    isSelected
                      ? 'var(--text-primary)'
                      : lit
                        ? `rgba(${summary.color}, 0.35)`
                        : 'var(--glass-border)'
                  }
                  strokeWidth={isSelected ? 2 : planRoom.open ? 1 : 1.5}
                  strokeLinecap="round"
                  strokeDasharray={
                    isSelected
                      ? undefined
                      : planRoom.outdoor
                        ? '6 6'
                        : planRoom.open
                          ? '3 5'
                          : undefined
                  }
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          })}
          {furnitureOf(plan).length > 0 && (
            <g
              data-testid="floor-plan-furniture"
              transform={plan.furnitureTransform}
              fill="none"
              stroke="var(--text-muted)"
              strokeOpacity={0.55}
              strokeWidth={1}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            >
              {furnitureOf(plan).map((item, index) => (
                <path key={index} d={item.d} vectorEffect="non-scaling-stroke" />
              ))}
            </g>
          )}
          {(plan.outlines || [])
            .filter((outline) => openGroups.has(outline.open))
            .map((outline) => (
              <path
                key={outline.open}
                d={polygonPath(outline.points)}
                fill="none"
                stroke="var(--glass-border)"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            ))}
          {openingsOf(plan).length > 0 && (
            <g
              data-testid="floor-plan-openings"
              pointerEvents="none"
              fill="none"
              strokeLinecap="round"
            >
              {openingsOf(plan).map((opening, index) =>
                opening.kind === 'window' ? (
                  <line
                    key={index}
                    data-kind="window"
                    x1={opening.from[0]}
                    y1={opening.from[1]}
                    x2={opening.to[0]}
                    y2={opening.to[1]}
                    stroke="rgb(186, 214, 255)"
                    strokeOpacity={0.7}
                    strokeWidth={3}
                    vectorEffect="non-scaling-stroke"
                  />
                ) : (
                  <path
                    key={index}
                    data-kind="door"
                    d={doorPath(opening)}
                    stroke="var(--text-secondary)"
                    strokeOpacity={0.7}
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                )
              )}
            </g>
          )}
          {drag?.roomId &&
            (() => {
              const target = plan.rooms.find((room) => room.id === drag.roomId);
              if (!target) return null;
              return (
                <path
                  data-testid="floor-plan-drop-room"
                  d={polygonPath(target.points)}
                  fill="var(--accent-color)"
                  fillOpacity={0.12}
                  stroke="var(--accent-color)"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
              );
            })()}
          {drag?.finger && (
            <g pointerEvents="none" data-testid="floor-plan-drag-guide">
              <line
                x1={drag.point[0]}
                y1={drag.point[1]}
                x2={drag.finger[0]}
                y2={drag.finger[1]}
                stroke="var(--text-secondary)"
                strokeWidth={1.5}
                strokeDasharray="3 4"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )}
        </svg>

        {plan.rooms.map((planRoom) => {
          let label = labels[planRoom.id];
          if (!Array.isArray(label)) return null;
          const { x0, y0, x1, y1 } = polygonBounds(planRoom.points);
          // Names sit in the room's corner. In a room too narrow for that the
          // name is centred at the top instead. A tall, narrow room with no
          // lamps in it (a balcony along the house) that has no room for its
          // name across has it standing, along the room; other names that do
          // not fit are left out.
          const textPx = planRoom.name.length * 7;
          const fits = (length, pad = LABEL_PAD_PX) =>
            !unitsPerPx || length / unitsPerPx >= textPx + pad * 2;
          const width = x1 - x0;
          const vertical =
            y1 - y0 > width * 1.6 &&
            (!unitsPerPx || !fits(width, 3)) &&
            fits(y1 - y0) &&
            !placed.some((lamp) => pointInPolygon([lamp.x, lamp.y], planRoom.points));
          const centred = !vertical && !fits(width) && fits(width, 3);
          if (vertical) label = [(x0 + x1) / 2, (y0 + y1) / 2];
          else if (centred) label = [(x0 + x1) / 2, label[1]];
          else if (!fits(width)) return null;
          // Under the name, how the room's lamps are: "1 av 2 tända", or a
          // shorter "Tänd" where that does not fit.
          const lightRoom = moving || vertical ? null : lightRoomFor(planRoom, rooms);
          const summary = lightRoom ? summaries.get(lightRoom.id) : null;
          let status = null;
          if (summary && !summary.isDead) {
            const long = summary.isOn ? roomCount(summary, t) : t('lights.off');
            const short = summary.isOn ? t('lights.on') : t('lights.off');
            const statusFits = (text) =>
              !unitsPerPx ||
              width / unitsPerPx >= text.length * 5.6 + LABEL_PAD_PX * (centred ? 1 : 2);
            status = statusFits(long) ? long : statusFits(short) ? short : null;
          }
          const lit = Boolean(summary?.isOn);
          return (
            <span
              key={planRoom.id}
              data-testid="floor-plan-room-name"
              className="pointer-events-none absolute flex flex-col text-[10px] font-semibold tracking-wider whitespace-nowrap uppercase"
              style={{
                alignItems: centred ? 'center' : 'flex-start',
                color: lit ? 'var(--text-primary)' : 'var(--text-muted)',
                left: pct(label[0], plan.width),
                top: pct(label[1], plan.height),
                transform: vertical
                  ? 'translate(-50%, -50%) rotate(-90deg)'
                  : centred
                    ? 'translateX(-50%)'
                    : undefined,
                lineHeight: '14px',
              }}
            >
              {planRoom.name}
              {status && (
                <span
                  data-testid="floor-plan-room-status"
                  className="text-[10px] font-normal tracking-normal normal-case"
                  style={{
                    color: lit && summary.color ? `rgb(${summary.color})` : 'var(--text-muted)',
                    lineHeight: '13px',
                  }}
                >
                  {status}
                </span>
              )}
            </span>
          );
        })}

        {!moving &&
          placed.map((lamp) => (
            <LampDot
              key={lamp.entity.entity_id}
              lamp={lamp}
              plan={plan}
              selected={pickedIds.has(lamp.entity.entity_id)}
              onSelect={pickLamp}
              t={t}
            />
          ))}

        {moving &&
          placed.map((lamp) => (
            <LampPin
              key={lamp.entity.entity_id}
              lamp={
                drag?.id === lamp.entity.entity_id
                  ? { ...lamp, x: drag.point[0], y: drag.point[1] }
                  : lamp
              }
              plan={plan}
              selected={selectedLamp?.entity.entity_id === lamp.entity.entity_id}
              moving={moving}
              dragging={drag?.id === lamp.entity.entity_id}
              onSelect={onPinSelect}
              onDragStart={startDrag}
              t={t}
            />
          ))}
      </div>

      {moving && unplaced.length > 0 && (
        <section className="mt-4">
          <h3 className="mb-2 px-1 text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            {t('lights.notOnMap')}
          </h3>
          <div className="flex flex-wrap gap-2">
            {unplaced.map((lamp) => {
              const isSelected = selectedLamp?.entity.entity_id === lamp.entity.entity_id;
              return (
                <button
                  key={lamp.entity.entity_id}
                  type="button"
                  onClick={() => selectLamp(lamp)}
                  aria-pressed={isSelected}
                  className="min-h-9 rounded-full border px-3 text-[13px] font-medium transition-colors"
                  style={{
                    backgroundColor: isSelected ? 'var(--text-primary)' : 'var(--card-bg)',
                    color: isSelected ? 'var(--bg-primary)' : 'var(--text-secondary)',
                    borderColor: 'var(--glass-border)',
                  }}
                >
                  {lamp.name}
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div ref={controlsRef} className="mt-4">
        {moving ? (
          selectedIsPlaced && (
            <button
              type="button"
              onClick={() => {
                onRemoveLamp(selectedLamp.entity.entity_id);
                setSelected(null);
              }}
              className="flex min-h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              {t('lights.removeFromMap')}
            </button>
          )
        ) : pickedLamps.length === 1 ? (
          <>
            {renderLamp(pickedLamps[0])}
            <p className="mt-2 px-1 text-center text-[13px] text-[var(--text-muted)]">
              {t('lights.mapPickMore')}
            </p>
          </>
        ) : pickedLamps.length > 1 ? (
          <>
            {renderLamps(pickedLamps)}
            <div className="mt-2 flex justify-center">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="flex min-h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                {t('lights.mapClear')}
              </button>
            </div>
          </>
        ) : selectedRoom ? (
          renderRoom(selectedRoom)
        ) : (
          <p className="px-1 text-center text-[13px] text-[var(--text-muted)]">
            {t('lights.mapHint')}
          </p>
        )}
      </div>
    </div>
  );
}
