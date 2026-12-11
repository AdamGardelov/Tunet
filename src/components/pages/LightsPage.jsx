import { memo, useState, useCallback, useRef, useMemo, useEffect } from 'react';
import { Lightbulb, Check, ChevronLeft, ChevronRight, Power, Star } from '../../icons';
import ActionFeedbackIndicator from '../ui/ActionFeedbackIndicator';
import LightLevelSlider from '../ui/LightLevelSlider';
import useActionFeedback from '../../hooks/useActionFeedback';
import useHeldValue from '../../hooks/useHeldValue';
import { brightnessToStepPct, getEntityKelvin, WARMTH_PRESETS } from '../../utils/lightSteps';
import { getLightColor } from '../../utils/lightColor';
import {
  buildLightRooms,
  isLightDimmable,
  isLightUnavailable,
  lightRoomTarget,
  summarizeLightRoom,
  supportsLightWarmth,
} from '../../utils/lightRooms';
import { getAreas, getEntityRegistry } from '../../services/haClient';
import { LIGHT_INK, litBackground } from '../ui/lightSurface';
import { useOptionalPages } from '../../contexts';
import { getFavoriteLightIds, toggleFavoriteLight } from '../../utils/favoriteLights';
import { useOptionalHaUserId } from '../../contexts/HomeAssistantContext';
import { FLOOR_PLAN_SETTINGS_KEY, getFloorPlan } from '../../utils/floorPlan';
import FloorPlanLights from './FloorPlanLights';
import { lampIcon } from '../../utils/lampIcon';

const VIEW_STORAGE_KEY = 'tunet_lights_view';
const readView = () => {
  try {
    return globalThis.localStorage?.getItem(VIEW_STORAGE_KEY) === 'map' ? 'map' : 'list';
  } catch {
    return 'list';
  }
};

const INK = LIGHT_INK;
const ROOM_TONES = WARMTH_PRESETS.filter(({ key }) =>
  ['cozy', 'warm', 'neutral', 'daylight'].includes(key)
);
const TONE_SWATCH = {
  cozy: '255, 154, 60',
  warm: '255, 192, 122',
  neutral: '255, 227, 191',
  daylight: '230, 239, 255',
};

const fill = (template, values) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template
  );

// ── Switch ───────────────────────────────────────────────────────────────

function LightSwitch({ checked, onToggle, label, status = 'idle', size = 'lg' }) {
  const isLarge = size === 'lg';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-busy={status === 'pending'}
      onClick={(event) => {
        event.stopPropagation();
        if (status !== 'pending') onToggle();
      }}
      className={`relative flex shrink-0 items-center rounded-full transition-colors duration-300 ${isLarge ? 'h-8 w-[3.25rem]' : 'h-7 w-[2.875rem]'}`}
      style={{
        backgroundColor: checked ? `rgba(${INK}, 0.28)` : 'rgba(255, 255, 255, 0.12)',
      }}
    >
      <span
        className={`absolute flex items-center justify-center rounded-full shadow-md transition-all duration-300 ${isLarge ? 'h-[1.625rem] w-[1.625rem]' : 'h-[1.375rem] w-[1.375rem]'}`}
        style={{
          left: checked ? (isLarge ? '1.4375rem' : '1.3125rem') : '0.1875rem',
          backgroundColor: checked ? '#fff' : 'rgba(232, 235, 240, 0.9)',
        }}
      >
        {status !== 'idle' && (
          <ActionFeedbackIndicator status={status} className="h-3.5 w-3.5 text-black/60" />
        )}
      </span>
    </button>
  );
}

// ── Room card ────────────────────────────────────────────────────────────

function roomMeta(summary, t) {
  if (summary.isDead) return [t('lights.noResponse')];
  const parts = [];
  if (!summary.isOn) {
    parts.push(t('lights.roomOff'));
  } else if (summary.litCount === 1) {
    parts.push(fill(t('lights.nameOn'), { name: summary.litNames[0] }));
  } else {
    parts.push(fill(t('lights.litOf'), { lit: summary.litCount, total: summary.availableCount }));
  }
  if (summary.isOn && summary.isDimmable && summary.brightnessPct !== null) {
    parts.push(`${summary.brightnessPct} %`);
  }
  return parts;
}

function RoomCard({ room, summary, onOpen, onToggle, onBrightness, toggleStatus, t }) {
  const [brightness, holdBrightness] = useHeldValue(summary.brightnessPct ?? 1);
  const isLit = summary.isOn && Boolean(summary.color);
  const meta = roomMeta(summary, t);
  const warning =
    !summary.isDead && summary.unavailableCount > 0
      ? fill(t('lights.notResponding'), { count: summary.unavailableCount })
      : null;

  return (
    <div
      data-testid="light-room"
      className={`relative rounded-3xl border px-5 py-4 font-sans transition-all duration-500 ${summary.isDead ? 'opacity-45' : ''}`}
      style={{
        background: isLit ? litBackground(summary.color) : 'var(--card-bg)',
        borderColor: isLit ? 'transparent' : 'var(--glass-border)',
      }}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpen}
          disabled={!onOpen}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          aria-label={onOpen ? fill(t('lights.openRoom'), { room: room.name }) : undefined}
        >
          <span className="min-w-0 flex-1">
            <span
              className="block truncate text-lg leading-tight font-semibold"
              style={{ color: isLit ? `rgb(${INK})` : 'var(--text-primary)' }}
            >
              {room.name}
            </span>
            <span
              className="mt-0.5 line-clamp-2 block text-sm"
              style={{ color: isLit ? `rgba(${INK}, 0.72)` : 'var(--text-muted)' }}
            >
              {meta.join(' · ')}
              {warning && (
                <span
                  className="font-semibold"
                  style={{ color: isLit ? '#7a2d00' : 'var(--status-warning-fg)' }}
                >
                  {' · '}
                  {warning}
                </span>
              )}
            </span>
          </span>
          {onOpen && (
            <ChevronRight
              aria-hidden="true"
              className="h-5 w-5 shrink-0"
              style={{ color: isLit ? `rgba(${INK}, 0.5)` : 'var(--text-muted)' }}
            />
          )}
        </button>
        {!summary.isDead && (
          <LightSwitch
            checked={summary.isOn}
            onToggle={onToggle}
            status={toggleStatus}
            label={`${room.name}: ${summary.isOn ? t('lights.turnOff') : t('lights.turnOn')}`}
          />
        )}
      </div>
      {isLit && summary.isDimmable && (
        <div className="mt-3">
          <LightLevelSlider
            value={brightness}
            ink={INK}
            ariaLabel={fill(t('lights.roomBrightness'), { room: room.name })}
            onCommit={(pct) => {
              holdBrightness(pct);
              onBrightness(pct);
            }}
          />
        </div>
      )}
    </div>
  );
}

// ── Lamp row (inside a room) ─────────────────────────────────────────────

function LampRow({
  entity,
  name,
  onToggle,
  onBrightness,
  toggleStatus,
  isFavorite = false,
  onToggleFavorite = null,
  t,
}) {
  const isOn = entity.state === 'on';
  const isUnavailable = isLightUnavailable(entity);
  const isDimmable = isLightDimmable(entity);
  const color = getLightColor(entity);
  const isLit = isOn && Boolean(color);
  const [brightness, holdBrightness] = useHeldValue(
    brightnessToStepPct(entity.attributes?.brightness)
  );
  const Icon = lampIcon(entity, name);
  const meta = isUnavailable
    ? t('lights.noResponse')
    : isOn
      ? isDimmable
        ? `${brightness} %`
        : t('lights.on')
      : t('lights.off');

  return (
    <div
      data-testid="light-lamp"
      className={`rounded-[1.25rem] border px-3.5 py-2.5 font-sans transition-all duration-500 ${isUnavailable ? 'opacity-45' : ''}`}
      style={{
        background: isLit ? litBackground(color) : 'var(--card-bg)',
        borderColor: isLit ? 'transparent' : 'var(--glass-border)',
      }}
    >
      <div className="flex items-center gap-3">
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
          style={{
            backgroundColor: isLit ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 255, 255, 0.07)',
            color: isLit ? `rgb(${INK})` : 'var(--text-muted)',
          }}
        >
          <Icon className="h-4 w-4 stroke-[1.75px]" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span
            className="block truncate text-base leading-tight font-semibold"
            style={{ color: isLit ? `rgb(${INK})` : 'var(--text-primary)' }}
          >
            {name}
          </span>
          <span
            className="block text-[13px]"
            style={{ color: isLit ? `rgba(${INK}, 0.7)` : 'var(--text-muted)' }}
          >
            {meta}
          </span>
        </span>
        {onToggleFavorite && (
          <button
            type="button"
            onClick={onToggleFavorite}
            aria-pressed={isFavorite}
            aria-label={fill(isFavorite ? t('lights.unfavorite') : t('lights.favorite'), { name })}
            title={isFavorite ? t('lights.favoriteOn') : t('lights.favoriteOff')}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-transform active:scale-90"
            style={{
              color: isLit
                ? `rgba(${INK}, ${isFavorite ? 0.85 : 0.45})`
                : isFavorite
                  ? 'var(--status-warning-fg)'
                  : 'var(--text-muted)',
            }}
          >
            <Star
              className="h-5 w-5 stroke-[1.75px]"
              fill={isFavorite ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
          </button>
        )}
        {!isUnavailable && (
          <LightSwitch
            size="sm"
            checked={isOn}
            onToggle={onToggle}
            status={toggleStatus}
            label={`${name}: ${isOn ? t('lights.turnOff') : t('lights.turnOn')}`}
          />
        )}
      </div>
      {isLit && isDimmable && (
        <div className="mt-2">
          <LightLevelSlider
            size="sm"
            value={brightness}
            ink={INK}
            ariaLabel={fill(t('lights.lampBrightness'), { name })}
            onCommit={(pct) => {
              holdBrightness(pct);
              onBrightness(pct);
            }}
          />
        </div>
      )}
    </div>
  );
}

// ── Confirm Button ───────────────────────────────────────────────────────

const ConfirmButton = memo(
  /** @param {{ label: string, confirmLabel: string, onConfirm: () => void, status?: string, t: (key: string) => string }} props */
  function ConfirmButton({ label, confirmLabel, onConfirm, status = 'idle', t }) {
    const [pending, setPending] = useState(false);
    const ref = useRef(null);
    const timerRef = useRef(null);

    useEffect(() => {
      if (!pending) return;
      const handleClick = (e) => {
        if (ref.current && !ref.current.contains(e.target)) setPending(false);
      };
      document.addEventListener('mousedown', handleClick);
      timerRef.current = setTimeout(() => setPending(false), 4000);
      return () => {
        document.removeEventListener('mousedown', handleClick);
        clearTimeout(timerRef.current);
      };
    }, [pending]);

    return (
      <div className="relative" ref={ref}>
        <button
          type="button"
          onClick={() => setPending(true)}
          disabled={status === 'pending'}
          aria-busy={status === 'pending'}
          className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg)] px-4 text-sm font-semibold text-[var(--text-primary)] transition-all hover:bg-[var(--glass-bg-hover)] active:scale-95 ${
            pending ? 'opacity-60' : ''
          }`}
        >
          {status === 'idle' && <Power className="h-4 w-4" aria-hidden="true" />}
          {label}
          {status !== 'idle' && <ActionFeedbackIndicator status={status} className="h-4 w-4" />}
        </button>

        {pending && (
          <div
            className="absolute top-full right-0 z-50 mt-2 overflow-hidden rounded-2xl border shadow-2xl"
            style={{ backgroundColor: 'var(--modal-bg)', borderColor: 'var(--glass-border)' }}
          >
            <p className="px-5 pt-4 pb-2 text-xs font-medium text-[var(--text-secondary)]">
              {confirmLabel}
            </p>
            <div className="flex gap-2 px-4 pb-4">
              <button
                onClick={() => setPending(false)}
                className="flex-1 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] px-3 py-2 text-sm font-semibold text-[var(--text-secondary)] transition-all hover:bg-[var(--glass-bg-hover)] active:scale-95"
              >
                {t('common.cancel') || 'Cancel'}
              </button>
              <button
                onClick={() => {
                  setPending(false);
                  onConfirm();
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-color)] px-3 py-2 text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-95"
              >
                <Check className="h-3.5 w-3.5" />
                {t('common.confirm') || 'Confirm'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);

// ── Room view ────────────────────────────────────────────────────────────

function RoomTones({ room, onTone, t }) {
  const kelvin = room.lights
    .map(({ entity }) => entity)
    .filter((entity) => entity.state === 'on')
    .map((entity) => getEntityKelvin(entity.attributes))
    .find((value) => Number.isFinite(value));
  const activeKey = Number.isFinite(kelvin)
    ? ROOM_TONES.reduce((best, tone) =>
        Math.abs(tone.kelvin - kelvin) < Math.abs(best.kelvin - kelvin) ? tone : best
      ).key
    : null;

  return (
    <div className="grid grid-cols-4 gap-2">
      {ROOM_TONES.map((tone) => {
        const isActive = tone.key === activeKey;
        return (
          <button
            key={tone.key}
            type="button"
            onClick={() => onTone(tone.kelvin)}
            aria-pressed={isActive}
            className="rounded-2xl py-2.5 text-[13px] font-semibold transition-transform active:scale-95"
            style={{
              backgroundColor: `rgb(${TONE_SWATCH[tone.key]})`,
              color: `rgb(${INK})`,
              boxShadow: isActive
                ? `0 0 0 2px var(--bg-primary), 0 0 0 4px rgb(${TONE_SWATCH[tone.key]})`
                : undefined,
            }}
          >
            {t(`light.warmthPreset.${tone.key}`)}
          </button>
        );
      })}
    </div>
  );
}

// ── List / map switch ────────────────────────────────────────────────────

function ViewSwitch({ view, onChange, t }) {
  return (
    <div
      role="radiogroup"
      aria-label={t('lights.pageTitle')}
      className="inline-flex rounded-full border p-0.5"
      style={{ borderColor: 'var(--glass-border)', backgroundColor: 'var(--card-bg)' }}
    >
      {[
        ['list', t('lights.viewList')],
        ['map', t('lights.viewMap')],
      ].map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={view === key}
          onClick={() => onChange(key)}
          className="min-h-8 rounded-full px-3.5 text-[13px] font-semibold transition-colors"
          style={{
            backgroundColor: view === key ? 'var(--glass-bg-hover)' : 'transparent',
            color: view === key ? 'var(--text-primary)' : 'var(--text-muted)',
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────

/** @param {{ entities: any, callService: any, conn: any, t: any, [key: string]: any }} props */
function LightsPage({ entities, callService, conn, t }) {
  const [areas, setAreas] = useState([]);
  const [hiddenIds, setHiddenIds] = useState(() => new Set());
  const [openRoomId, setOpenRoomId] = useState(null);
  const topRef = useRef(null);
  // Starred lamps go to a card on the home page. Outside the app's page
  // context (tests, previews) there is nowhere to put them, so no stars.
  const pages = useOptionalPages();
  const haUserId = useOptionalHaUserId();
  const favoriteIds = pages ? getFavoriteLightIds(pages.cardSettings, haUserId) : [];
  const cardSettings = pages?.cardSettings;
  const floorPlan = useMemo(() => getFloorPlan(cardSettings), [cardSettings]);
  const [view, setView] = useState(readView);
  const showMap = Boolean(floorPlan) && view === 'map';
  const changeView = useCallback((next) => {
    setView(next);
    try {
      globalThis.localStorage?.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Private mode: the choice lasts until reload.
    }
  }, []);

  useEffect(() => {
    if (!conn) return;
    let cancelled = false;
    getAreas(conn)
      .then((result) => {
        if (!cancelled) setAreas(result);
      })
      .catch(() => {});
    // Lamps hidden in Home Assistant are left out (a Hue zone can stand in).
    getEntityRegistry(conn)
      .then((entries) => {
        if (cancelled) return;
        const hidden = entries
          .filter((entry) => entry?.entity_id?.startsWith('light.') && entry.hidden_by)
          .map((entry) => entry.entity_id);
        setHiddenIds(new Set(hidden));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [conn]);

  const areaMap = useMemo(() => {
    const map = new Map();
    areas.forEach((a) => map.set(a.area_id, a.name || a.area_id));
    return map;
  }, [areas]);

  // Rooms follow the area order set in Home Assistant.
  const areaOrder = useMemo(() => {
    const order = new Map();
    areas.forEach((a, index) => order.set(a.name || a.area_id, index));
    return order;
  }, [areas]);

  const getAreaName = useCallback(
    (entity) => {
      const a = entity.attributes || {};
      if (a.area_id && areaMap.has(a.area_id)) return areaMap.get(a.area_id);
      return a.area_name || null;
    },
    [areaMap]
  );

  const otherLabel = t('lights.noArea') || 'Other';
  const rooms = useMemo(
    () => buildLightRooms(entities, { getAreaName, areaOrder, otherLabel, hiddenIds }),
    [entities, getAreaName, areaOrder, otherLabel, hiddenIds]
  );
  const summaries = useMemo(
    () => new Map(rooms.map((room) => [room.id, summarizeLightRoom(room)])),
    [rooms]
  );
  const litCount = rooms.reduce((sum, room) => sum + summaries.get(room.id).litCount, 0);
  const openRoom = rooms.find((room) => room.id === openRoomId) || null;

  useEffect(() => {
    topRef.current?.scrollIntoView?.({ block: 'start' });
  }, [openRoomId]);

  const { getStatus, runAction } = useActionFeedback();

  const toggleRoom = useCallback(
    (room) => {
      const summary = summaries.get(room.id);
      runAction(room.id, () =>
        callService('light', summary.isOn ? 'turn_off' : 'turn_on', {
          entity_id: lightRoomTarget(room),
        })
      );
    },
    [summaries, callService, runAction]
  );

  const setRoomBrightness = useCallback(
    (room, pct) =>
      callService('light', 'turn_on', { entity_id: lightRoomTarget(room), brightness_pct: pct }),
    [callService]
  );

  const setRoomTone = useCallback(
    (room, kelvin) =>
      callService('light', 'turn_on', {
        entity_id: room.groupId
          ? room.groupId
          : room.lights
              .map(({ entity }) => entity)
              .filter((entity) => !isLightUnavailable(entity) && supportsLightWarmth(entity))
              .map((entity) => entity.entity_id),
        color_temp_kelvin: kelvin,
      }),
    [callService]
  );

  const toggleLamp = useCallback(
    (entityId) =>
      runAction(entityId, () => callService('light', 'toggle', { entity_id: entityId })),
    [callService, runAction]
  );

  const setLampBrightness = useCallback(
    (entityId, pct) =>
      callService('light', 'turn_on', { entity_id: entityId, brightness_pct: pct }),
    [callService]
  );

  const turnOffAll = useCallback(() => {
    runAction('all-off', () =>
      Promise.all(
        rooms
          .filter((room) => summaries.get(room.id).isOn)
          .map((room) => callService('light', 'turn_off', { entity_id: lightRoomTarget(room) }))
      )
    );
  }, [rooms, summaries, callService, runAction]);

  const moveLamp = useCallback(
    (entityId, point) => {
      if (!pages || !floorPlan) return;
      pages.saveCardSetting(FLOOR_PLAN_SETTINGS_KEY, 'positions', {
        ...floorPlan.positions,
        [entityId]: point,
      });
      if (floorPlan.removed.includes(entityId)) {
        pages.saveCardSetting(
          FLOOR_PLAN_SETTINGS_KEY,
          'removed',
          floorPlan.removed.filter((id) => id !== entityId)
        );
      }
    },
    [pages, floorPlan]
  );

  const removeLamp = useCallback(
    (entityId) => {
      if (!pages || !floorPlan) return;
      const { [entityId]: _gone, ...positions } = floorPlan.positions;
      pages.saveCardSetting(FLOOR_PLAN_SETTINGS_KEY, 'positions', positions);
      pages.saveCardSetting(FLOOR_PLAN_SETTINGS_KEY, 'removed', [
        ...floorPlan.removed.filter((id) => id !== entityId),
        entityId,
      ]);
    },
    [pages, floorPlan]
  );

  const renderLampRow = ({ entity, name }) => (
    <LampRow
      key={entity.entity_id}
      entity={entity}
      name={name}
      onToggle={() => toggleLamp(entity.entity_id)}
      onBrightness={(pct) => setLampBrightness(entity.entity_id, pct)}
      toggleStatus={getStatus(entity.entity_id)}
      isFavorite={favoriteIds.includes(entity.entity_id)}
      onToggleFavorite={pages ? () => toggleFavoriteLight(pages, entity.entity_id, haUserId) : null}
      t={t}
    />
  );

  const turnOffAllButton = (
    <ConfirmButton
      label={t('lights.turnOffAll')}
      confirmLabel={t('lights.confirmAllOff') || 'Turn off all lights?'}
      onConfirm={turnOffAll}
      status={getStatus('all-off')}
      t={t}
    />
  );

  // Several lamps picked on the map share one card, like a room of their own.
  const renderLampsCard = (lamps) => {
    const picked = {
      id: 'map-picked',
      groupId: null,
      // Up to three picked lamps are named, so it is clear which ones the card controls.
      name:
        lamps.length <= 3
          ? lamps.map((lamp) => lamp.name).join(', ')
          : fill(t('lights.mapPicked'), { count: lamps.length }),
      lights: lamps.map(({ entity, name }) => ({ entity, name })),
    };
    const summary = summarizeLightRoom(picked);
    const target = lightRoomTarget(picked);
    return withTones(
      picked,
      <RoomCard
        room={picked}
        summary={summary}
        onOpen={null}
        onToggle={() =>
          runAction(picked.id, () =>
            callService('light', summary.isOn ? 'turn_off' : 'turn_on', { entity_id: target })
          )
        }
        onBrightness={(pct) =>
          callService('light', 'turn_on', { entity_id: target, brightness_pct: pct })
        }
        toggleStatus={getStatus(picked.id)}
        t={t}
      />
    );
  };

  // Under a map card: the same warmth presets as the room view, when any lamp can change tone.
  const withTones = (room, card) =>
    summarizeLightRoom(room).supportsWarmth ? (
      <div className="space-y-2.5">
        {card}
        <RoomTones room={room} onTone={(kelvin) => setRoomTone(room, kelvin)} t={t} />
      </div>
    ) : (
      card
    );

  const renderMapLamp = (lamp) =>
    withTones(
      { id: `map-${lamp.entity.entity_id}`, groupId: null, name: lamp.name, lights: [lamp] },
      renderLampRow(lamp)
    );

  const renderRoomCard = (room, { canOpen }) => {
    const summary = summaries.get(room.id);
    return (
      <RoomCard
        key={room.id}
        room={room}
        summary={summary}
        onOpen={canOpen && !summary.isDead ? () => setOpenRoomId(room.id) : null}
        onToggle={() => toggleRoom(room)}
        onBrightness={(pct) => setRoomBrightness(room, pct)}
        toggleStatus={getStatus(room.id)}
        t={t}
      />
    );
  };

  if (openRoom) {
    const summary = summaries.get(openRoom.id);
    const lamps = [...openRoom.lights, ...(openRoom.extras || [])].sort(
      (a, b) => Number(isLightUnavailable(a.entity)) - Number(isLightUnavailable(b.entity))
    );
    return (
      <div ref={topRef} className="animate-in fade-in mx-auto max-w-2xl px-4 pb-8 duration-300">
        <button
          type="button"
          onClick={() => setOpenRoomId(null)}
          className="mb-3 flex min-h-11 items-center gap-1 pr-3 text-[15px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          {t('lights.pageTitle') || 'Lights'}
        </button>
        {renderRoomCard(openRoom, { canOpen: false })}
        {summary.supportsWarmth && (
          <section className="mt-6">
            <h3 className="mb-2.5 px-1 text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              {t('lights.roomTone')}
            </h3>
            <RoomTones room={openRoom} onTone={(kelvin) => setRoomTone(openRoom, kelvin)} t={t} />
          </section>
        )}
        <section className="mt-6">
          <h3 className="mb-2.5 px-1 text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            {t('lights.lamps')}
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{lamps.map(renderLampRow)}</div>
        </section>
      </div>
    );
  }

  return (
    <div ref={topRef} className="animate-in fade-in mx-auto max-w-5xl px-4 pb-8 duration-300">
      <div className="mb-5 flex items-end justify-between gap-4 px-1">
        <div className="min-w-0">
          <h2 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('lights.pageTitle') || 'Lights'}
          </h2>
          <p className="mt-1 text-[15px] text-[var(--text-secondary)]">
            {litCount === 0
              ? t('lights.allDark')
              : fill(litCount === 1 ? t('lights.litSummaryOne') : t('lights.litSummary'), {
                  count: litCount,
                })}
          </p>
        </div>
        {floorPlan && <ViewSwitch view={view} onChange={changeView} t={t} />}
        {litCount > 0 && !floorPlan && (
          <ConfirmButton
            label={t('lights.turnOffAll')}
            confirmLabel={t('lights.confirmAllOff') || 'Turn off all lights?'}
            onConfirm={turnOffAll}
            status={getStatus('all-off')}
            t={t}
          />
        )}
      </div>

      {floorPlan && !showMap && litCount > 0 && (
        <div className="-mt-2 mb-4 flex justify-end px-1">{turnOffAllButton}</div>
      )}

      {showMap ? (
        <FloorPlanLights
          floorPlan={floorPlan}
          rooms={rooms}
          summaries={summaries}
          renderLamp={renderMapLamp}
          renderRoom={(room) => withTones(room, renderRoomCard(room, { canOpen: true }))}
          renderLamps={renderLampsCard}
          onMoveLamp={moveLamp}
          onRemoveLamp={removeLamp}
          toolbar={litCount > 0 ? turnOffAllButton : null}
          t={t}
        />
      ) : rooms.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rooms.map((room) => renderRoomCard(room, { canOpen: true }))}
        </div>
      ) : (
        <div className="flex min-h-[40vh] flex-col items-center justify-center text-center">
          <Lightbulb className="mb-4 h-12 w-12 text-[var(--text-muted)] opacity-60" />
          <p className="text-lg text-[var(--text-secondary)]">
            {t('lights.noLights') || 'No lights found'}
          </p>
        </div>
      )}
    </div>
  );
}

export default memo(LightsPage);
