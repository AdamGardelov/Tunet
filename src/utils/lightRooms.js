import { brightnessToStepPct } from './lightSteps';
import { getLightColor } from './lightColor';

/** A light entity that controls other lights (a Hue room or zone, a light group). */
export const isLightGroup = (entity) =>
  Array.isArray(entity?.attributes?.entity_id) && entity.attributes.entity_id.length > 0;

export const isLightUnavailable = (entity) =>
  !entity || entity.state === 'unavailable' || entity.state === 'unknown';

export const isLightDimmable = (entity) => {
  const modes = entity?.attributes?.supported_color_modes;
  if (!Array.isArray(modes) || modes.length === 0) return false;
  return !(modes.length === 1 && modes[0] === 'onoff');
};

export const supportsLightWarmth = (entity) =>
  Boolean(
    entity?.attributes?.supported_color_modes?.some((mode) =>
      ['color_temp', 'color_temp_kelvin'].includes(mode)
    )
  );

const isHueRoom = (entity) => isLightGroup(entity) && entity.attributes?.hue_type === 'room';
const isHueZone = (entity) => isLightGroup(entity) && entity.attributes?.hue_type === 'zone';

/**
 * Hue names lamps in a room "Hall: Julstjärna"; inside the room "Julstjärna" is enough.
 * @param {string} name
 * @param {string} roomName
 */
export function stripRoomPrefix(name, roomName) {
  const prefix = `${roomName}:`;
  if (roomName && name.toLocaleLowerCase().startsWith(prefix.toLocaleLowerCase())) {
    return name.slice(prefix.length).trim() || name;
  }
  return name;
}

const lightName = (entity) => entity.attributes?.friendly_name || entity.entity_id.split('.')[1];

/**
 * Lights grouped into rooms. Hue rooms are used as they are, so the rooms and
 * lamps match the Hue app; lights outside any Hue room are grouped by their
 * Home Assistant area. Lamps hidden in Home Assistant are left out; a Hue
 * zone made only of hidden lamps in one room stands in for them as one lamp
 * (four bulbs in one ceiling lamp become "Tak"). Other zones and light groups
 * are never shown as lamps.
 *
 * @param {Record<string, any>} entities
 * @param {{ getAreaName?: (entity: any) => string | null, areaOrder?: Map<string, number>, otherLabel?: string, hiddenIds?: Set<string> }} [options]
 */
export function buildLightRooms(entities, options = {}) {
  const {
    getAreaName = () => null,
    areaOrder = new Map(),
    otherLabel = 'Other',
    hiddenIds = new Set(),
  } = options;
  const lights = Object.values(entities || {}).filter(
    (entity) => entity?.entity_id?.startsWith('light.') && entity.state !== undefined
  );

  const rooms = [];
  const placed = new Set();

  lights.filter(isHueRoom).forEach((group) => {
    const members = group.attributes.entity_id
      .map((id) => entities[id])
      .filter((entity) => entity && !isLightGroup(entity));
    if (members.length === 0) return;
    members.forEach((entity) => placed.add(entity.entity_id));
    const hiddenHere = new Set(
      members.filter((entity) => hiddenIds.has(entity.entity_id)).map((e) => e.entity_id)
    );
    const covered = new Set();
    const zones = lights.filter((zone) => {
      if (!isHueZone(zone) || hiddenIds.has(zone.entity_id)) return false;
      const ids = zone.attributes.entity_id;
      if (!ids.every((id) => hiddenHere.has(id) && !covered.has(id))) return false;
      ids.forEach((id) => covered.add(id));
      return true;
    });
    const shown = [...members.filter((entity) => !hiddenHere.has(entity.entity_id)), ...zones];
    if (shown.length === 0) return;
    rooms.push({
      id: group.entity_id,
      name: lightName(group),
      groupId: group.entity_id,
      lights: shown,
    });
  });

  // Lights outside the Hue rooms. One in an area named like a Hue room is
  // listed in that room but left out of its room-wide controls, which go
  // through Hue. Unreachable ones are skipped: they are usually somewhere
  // else entirely (another house), not a lamp missing from a room here.
  const hueRoomByName = new Map(rooms.map((room) => [room.name.toLocaleLowerCase(), room]));
  const byArea = new Map();
  lights
    .filter(
      (entity) =>
        !isLightGroup(entity) &&
        !placed.has(entity.entity_id) &&
        !hiddenIds.has(entity.entity_id) &&
        !isLightUnavailable(entity)
    )
    .forEach((entity) => {
      const area = getAreaName(entity) || otherLabel;
      const hueRoom = hueRoomByName.get(area.toLocaleLowerCase());
      if (hueRoom) {
        hueRoom.extras = [...(hueRoom.extras || []), entity];
        return;
      }
      if (!byArea.has(area)) byArea.set(area, []);
      byArea.get(area).push(entity);
    });
  byArea.forEach((members, area) => {
    rooms.push({ id: `area:${area}`, name: area, groupId: null, lights: members });
  });

  const isOther = (room) => (room.name === otherLabel ? 1 : 0);
  const rank = (room) => areaOrder.get(room.name) ?? Infinity;
  rooms.sort(
    (a, b) =>
      isOther(a) - isOther(b) ||
      (rank(a) === rank(b) ? 0 : rank(a) - rank(b)) ||
      a.name.localeCompare(b.name)
  );

  const named = (room, list) =>
    (list || [])
      .map((entity) => ({ entity, name: stripRoomPrefix(lightName(entity), room.name) }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  return rooms.map((room) => ({
    ...room,
    lights: named(room, room.lights),
    extras: named(room, room.extras),
  }));
}

/**
 * What a room shows: how many lamps are lit or not responding, its brightness
 * and the colour of its lit lamps.
 * @param {{ groupId: string | null, lights: { entity: any, name: string }[] }} room
 */
export function summarizeLightRoom(room) {
  const all = room.lights.map(({ entity }) => entity);
  const available = all.filter((entity) => !isLightUnavailable(entity));
  const lit = available.filter((entity) => entity.state === 'on');
  const dimmableLit = lit.filter(isLightDimmable);

  const averageBrightness =
    dimmableLit.length > 0
      ? dimmableLit.reduce((sum, entity) => sum + (entity.attributes?.brightness || 0), 0) /
        dimmableLit.length
      : null;
  const brightness = averageBrightness;

  const colors = lit
    .map(getLightColor)
    .filter(Boolean)
    .map((rgb) => rgb.split(',').map((part) => Number(part.trim())));
  const color =
    colors.length > 0
      ? [0, 1, 2]
          .map((i) => Math.round(colors.reduce((sum, c) => sum + c[i], 0) / colors.length))
          .join(', ')
      : null;

  return {
    total: all.length,
    availableCount: available.length,
    unavailableCount: all.length - available.length,
    litCount: lit.length,
    isOn: lit.length > 0,
    isDead: available.length === 0,
    isDimmable: dimmableLit.length > 0,
    brightnessPct: brightness === null ? null : brightnessToStepPct(brightness),
    supportsWarmth: available.some(supportsLightWarmth),
    color,
    litNames: room.lights.filter(({ entity }) => lit.includes(entity)).map(({ name }) => name),
    unlitNames: room.lights
      .filter(({ entity }) => available.includes(entity) && !lit.includes(entity))
      .map(({ name }) => name),
  };
}

/** The entity ids a room-wide command should go to: the Hue room, or its working lamps. */
export function lightRoomTarget(room) {
  if (room.groupId) return room.groupId;
  return room.lights
    .map(({ entity }) => entity)
    .filter((entity) => !isLightUnavailable(entity))
    .map((entity) => entity.entity_id);
}
