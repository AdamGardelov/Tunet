import { useEffect, useMemo, useRef, useState } from 'react';
import { Move, X } from '../../icons';
import { getLightColor } from '../../utils/lightColor';
import { isLightUnavailable } from '../../utils/lightRooms';
import {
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

const fill = (template, values) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template
  );

const pct = (value, total) => `${(value / total) * 100}%`;
/** Narrower than this (a phone held upright), the plan is turned a quarter. */
const TURN_BELOW_PX = 560;
const PIN_PX = 34;
/** Room names sit this far in from the room's top-left corner. */
const LABEL_PAD_PX = 8;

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
      className={`absolute flex h-[2.125rem] w-[2.125rem] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border ${dragging ? 'scale-125 cursor-grabbing' : 'transition-all duration-300 active:scale-90'} ${moving && !dragging ? 'cursor-grab' : ''} ${isUnavailable ? 'opacity-40' : ''}`}
      style={{
        left: pct(lamp.x, plan.width),
        top: pct(lamp.y, plan.height),
        backgroundColor: isLit ? `rgb(${color})` : 'var(--card-bg)',
        borderColor: isLit ? 'transparent' : 'var(--glass-border)',
        borderStyle: isUnavailable ? 'dashed' : 'solid',
        color: isLit ? `rgb(${INK})` : 'var(--text-muted)',
        boxShadow: selected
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
  onMoveLamp,
  onRemoveLamp,
  toolbar = null,
  t,
}) {
  const [selected, setSelected] = useState(null); // { kind: 'lamp' | 'room', id }
  const [moving, setMoving] = useState(false);
  const [width, setWidth] = useState(0);
  const rootRef = useRef(null);
  const mapRef = useRef(null);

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

  // Forget a selection whose lamp or room is gone.
  useEffect(() => {
    if (selected && !selectedLamp && !selectedRoom) setSelected(null);
  }, [selected, selectedLamp, selectedRoom]);

  const selectLamp = (lamp) =>
    setSelected((current) =>
      current?.kind === 'lamp' && current.id === lamp.entity.entity_id && !moving
        ? null
        : { kind: 'lamp', id: lamp.entity.entity_id }
    );

  /** Where on the plan (as drawn) a pointer is; null outside the map. */
  const pointOnMap = (event, { clamp = false } = {}) => {
    const box = mapRef.current?.getBoundingClientRect();
    if (!box?.width || !box?.height) return null;
    let x = Math.round(((event.clientX - box.left) / box.width) * plan.width);
    let y = Math.round(((event.clientY - box.top) / box.height) * plan.height);
    if (clamp) {
      x = Math.min(Math.max(x, 0), plan.width);
      y = Math.min(Math.max(y, 0), plan.height);
    } else if (x < 0 || y < 0 || x > plan.width || y > plan.height) {
      return null;
    }
    return [x, y];
  };
  const saveSpot = (entityId, point) =>
    onMoveLamp(entityId, turned ? unturnPoint(point, floorPlan.plan) : point);

  const placeAt = (event) => {
    if (!moving || !selectedLamp) return;
    const point = pointOnMap(event);
    if (point) saveSpot(selectedLamp.entity.entity_id, point);
  };

  // Dragging a lamp while moving lamps. A press that barely moves stays a tap.
  const [drag, setDrag] = useState(null); // { id, point }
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
      const point = pointOnMap(moveEvent, { clamp: true });
      if (point) setDrag({ id: current.id, point });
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
      const point = pointOnMap(endEvent, { clamp: true });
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

  const openGroups = new Set(plan.rooms.filter((room) => room.open).map((room) => room.open));

  return (
    <div ref={rootRef} className="mx-auto max-w-3xl">
      <div className="mb-3 flex min-h-9 items-center justify-end gap-2 px-1">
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
          onClick={() => setMoving((value) => !value)}
          aria-pressed={moving}
          className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors"
          style={{
            backgroundColor: moving ? 'var(--accent-bg)' : 'var(--card-bg)',
            color: moving ? 'var(--accent-color)' : 'var(--text-secondary)',
            border: `1px solid ${moving ? 'transparent' : 'var(--glass-border)'}`,
          }}
        >
          {!moving && <Move className="h-3.5 w-3.5" aria-hidden="true" />}
          {moving ? t('lights.moveDone') : t('lights.moveLamps')}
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
          aria-hidden="true"
        >
          {planRooms.map(({ planRoom, lightRoom }) => {
            const summary = lightRoom ? summaries.get(lightRoom.id) : null;
            const lit = summary?.isOn && summary.color;
            const isSelected = selectedRoom && lightRoom?.id === selectedRoom.id;
            const d = polygonPath(planRoom.points);
            return (
              <g
                key={planRoom.id}
                onClick={(event) => {
                  if (moving || !lightRoom) return;
                  event.stopPropagation();
                  setSelected((current) =>
                    current?.kind === 'room' && current.id === lightRoom.id
                      ? null
                      : { kind: 'room', id: lightRoom.id }
                  );
                }}
                style={{ cursor: !moving && lightRoom ? 'pointer' : undefined }}
              >
                <path d={d} fill="var(--card-bg)" fillOpacity={planRoom.outdoor ? 0.45 : 1} />
                {lit && (
                  <path
                    d={d}
                    fill={`rgb(${summary.color})`}
                    fillOpacity={0.16}
                    className="transition-opacity duration-500"
                  />
                )}
                <path
                  d={d}
                  fill="none"
                  stroke={isSelected ? 'var(--text-primary)' : 'var(--glass-border)'}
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
          return (
            <span
              key={planRoom.id}
              data-testid="floor-plan-room-name"
              className="pointer-events-none absolute text-[10px] font-semibold tracking-wider whitespace-nowrap text-[var(--text-muted)] uppercase"
              style={{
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
            </span>
          );
        })}

        {placed.map((lamp) => (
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

      <div className="mt-4">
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
        ) : selectedLamp ? (
          renderLamp(selectedLamp)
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
