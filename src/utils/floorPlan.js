/**
 * A floor plan for the lights tab: rooms drawn from a vacuum map, with a
 * button for each lamp where it stands. Stored in the card settings so it
 * follows the profile:
 *
 *   {
 *     plan: {
 *       width, height,                 // plan units, e.g. 1000 × 727
 *       rooms: [{ id, name, points: [[x, y], …], label: [x, y],
 *                 lights?: 'light.hue_room', open?: 'group',
 *                 outdoor?: true }],          // a balcony: dashed, see-through
 *       outlines?: [{ open: 'group', points }],  // walls around open-plan rooms
 *       turn?: 'left' | 'right',       // which way to turn it on a phone
 *     },
 *     positions: { 'light.x': [x, y] },  // lamps moved by hand
 *     removed: ['light.y'],             // lamps taken off the map
 *   }
 */

export const FLOOR_PLAN_SETTINGS_KEY = 'lights::floor_plan';
/** Room for a lamp button and the gap under a room's name, in plan units. */
export const DEFAULT_LAMP_SPACING = 110;
export const DEFAULT_LABEL_GAP = 70;

const isPoint = (point) =>
  Array.isArray(point) && point.length === 2 && point.every((n) => Number.isFinite(n));

/** @param {any} plan */
export function isValidFloorPlan(plan) {
  return Boolean(
    plan &&
    Number.isFinite(plan.width) &&
    Number.isFinite(plan.height) &&
    plan.width > 0 &&
    plan.height > 0 &&
    Array.isArray(plan.rooms) &&
    plan.rooms.length > 0 &&
    plan.rooms.every(
      (room) =>
        room &&
        typeof room.id === 'string' &&
        Array.isArray(room.points) &&
        room.points.length >= 3 &&
        room.points.every(isPoint)
    )
  );
}

/** @param {Record<string, any>} cardSettings */
export function getFloorPlan(cardSettings) {
  const saved = cardSettings?.[FLOOR_PLAN_SETTINGS_KEY];
  if (!saved || !isValidFloorPlan(saved.plan)) return null;
  const positions = {};
  Object.entries(saved.positions || {}).forEach(([id, point]) => {
    if (isPoint(point)) positions[id] = point;
  });
  return {
    plan: saved.plan,
    positions,
    removed: Array.isArray(saved.removed) ? saved.removed : [],
  };
}

/** @param {number[][]} points */
export const polygonPath = (points) => `M${points.map(([x, y]) => `${x} ${y}`).join('L')}Z`;

/** @param {number[][]} points */
export function polygonBounds(points) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Ray casting. @param {number[]} point @param {number[][]} points */
export function pointInPolygon([x, y], points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The plan room a point falls in, if any. */
export const planRoomAt = (plan, point) =>
  plan.rooms.find((room) => pointInPolygon(point, room.points)) || null;

const normalize = (text) =>
  String(text || '')
    .toLocaleLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** The lights-tab room (from buildLightRooms) a plan room stands for. */
export function lightRoomFor(planRoom, lightRooms) {
  if (planRoom.lights) {
    const byId = lightRooms.find((room) => room.id === planRoom.lights);
    if (byId) return byId;
  }
  const name = normalize(planRoom.name);
  return lightRooms.find((room) => normalize(room.name) === name) || null;
}

/**
 * Spots for `count` lamps under a room's name, in rows that fit the room, and
 * where the name goes: moved up when the lamps need the room, or left out
 * (null) when the room is too small for both.
 * @param {{ points: number[][], label?: number[] }} planRoom
 */
export function layoutRoom(
  planRoom,
  count,
  { spacing = DEFAULT_LAMP_SPACING, labelGap = DEFAULT_LABEL_GAP } = {}
) {
  const { x0, y0, x1, y1 } = polygonBounds(planRoom.points);
  const label = isPoint(planRoom.label) ? planRoom.label : [(x0 + x1) / 2, (y0 + y1) / 2];
  if (count === 0) return { spots: [], label };
  // A room too small for rows at full spacing gets its lamps packed as
  // tightly as needed, evenly over the room, without its name.
  const width = x1 - x0;
  const height = y1 - y0;
  if (Math.floor(width / spacing) * Math.floor(height / spacing) < count) {
    let best = { perRow: count, rows: 1, step: 0 };
    for (let perRow = 1; perRow <= count; perRow += 1) {
      const rows = Math.ceil(count / perRow);
      const step = Math.min(width / perRow, height / rows, spacing);
      if (step > best.step) best = { perRow, rows, step };
    }
    const spots = [];
    for (let i = 0; i < count; i += 1) {
      const row = Math.floor(i / best.perRow);
      const inRow = Math.min(best.perRow, count - row * best.perRow);
      const cx = (x0 + x1) / 2 + ((i % best.perRow) - (inRow - 1) / 2) * best.step;
      const cy = (y0 + y1) / 2 + (row - (best.rows - 1) / 2) * best.step;
      spots.push([Math.round(cx), Math.round(cy)]);
    }
    return { spots, label: null };
  }
  const half = spacing / 2;
  const perRow = Math.max(1, Math.min(count, Math.floor((x1 - x0) / spacing)));
  const rows = Math.ceil(count / perRow);
  const below = labelGap + (rows - 1) * spacing + half;
  let labelY = label[1];
  let top;
  if (labelY + below <= y1) {
    top = labelY + labelGap;
  } else if (y1 - below >= y0 + half * 0.6) {
    labelY = y1 - below;
    top = labelY + labelGap;
  } else {
    labelY = null;
    top = Math.max(y0 + half, (y0 + y1) / 2 - ((rows - 1) * spacing) / 2);
  }
  const spots = [];
  for (let row = 0; row < rows; row += 1) {
    const inRow = Math.min(perRow, count - row * perRow);
    const rowWidth = (inRow - 1) * spacing;
    // Centred under the name, but the whole row kept inside the room.
    const start = Math.min(
      Math.max(label[0] - rowWidth / 2, x0 + half),
      Math.max(x0 + half, x1 - half - rowWidth)
    );
    for (let col = 0; col < inRow; col += 1) {
      spots.push([
        Math.round(start + col * spacing),
        Math.round(Math.min(top + row * spacing, y1 - half)),
      ]);
    }
  }
  return { spots, label: labelY === null ? null : [label[0], Math.round(labelY)] };
}

/** @param {{ points: number[][], label?: number[] }} planRoom */
export const defaultLampSpots = (planRoom, count, spacing = {}) =>
  layoutRoom(planRoom, count, spacing).spots;

/**
 * Where each lamp goes. Lamps of the rooms on the plan are spread under the
 * room's name until moved by hand; any other lamp shows up once placed.
 * @returns {{
 *   placed: { entity: any, name: string, lightRoomId: string, x: number, y: number }[],
 *   unplaced: { entity: any, name: string, lightRoomId: string }[],
 *   labels: Record<string, number[] | null>,
 * }}
 */
export function placeLamps(floorPlan, lightRooms, spacing = {}) {
  const { plan, positions = {}, removed = [] } = floorPlan;
  const removedSet = new Set(removed);
  const lampsOf = (room) => [...room.lights, ...(room.extras || [])];
  const placed = [];
  const taken = new Set();
  const labels = {};

  plan.rooms.forEach((planRoom) => {
    const room = lightRoomFor(planRoom, lightRooms);
    if (!room) {
      labels[planRoom.id] = layoutRoom(planRoom, 0, spacing).label;
      return;
    }
    const auto = lampsOf(room).filter(
      ({ entity }) => !positions[entity.entity_id] && !removedSet.has(entity.entity_id)
    );
    const layout = layoutRoom(planRoom, auto.length, spacing);
    labels[planRoom.id] = layout.label;
    layout.spots.forEach(([x, y], index) => {
      const { entity, name } = auto[index];
      taken.add(entity.entity_id);
      placed.push({ entity, name, lightRoomId: room.id, x, y });
    });
  });

  const unplaced = [];
  lightRooms.forEach((room) => {
    lampsOf(room).forEach(({ entity, name }) => {
      const id = entity.entity_id;
      if (taken.has(id)) return;
      taken.add(id);
      const point = positions[id];
      if (point && !removedSet.has(id)) {
        placed.push({ entity, name, lightRoomId: room.id, x: point[0], y: point[1] });
      } else {
        unplaced.push({ entity, name, lightRoomId: room.id });
      }
    });
  });
  return { placed, unplaced, labels };
}

/**
 * A quarter turn for tall phone screens. Clockwise by default (the plan's top
 * edge ends up on the right); a plan with `turn: 'left'` turns the other way
 * (its right edge ends up on top). Stored points stay unturned.
 * @param {number[]} point
 * @param {{ width: number, height: number, turn?: 'left' | 'right' }} plan
 */
export const turnPoint = ([x, y], plan) =>
  plan.turn === 'left' ? [y, plan.width - x] : [plan.height - y, x];
/** The way back from a turned point. @param {number[]} point @param {{ width: number, height: number, turn?: 'left' | 'right' }} plan */
export const unturnPoint = ([x, y], plan) =>
  plan.turn === 'left' ? [plan.width - y, x] : [y, plan.height - x];

/** @param {any} plan */
export function turnPlan(plan) {
  const turn = (points) => points.map((point) => turnPoint(point, plan));
  return {
    ...plan,
    width: plan.height,
    height: plan.width,
    rooms: plan.rooms.map((room) => ({
      ...room,
      points: turn(room.points),
      ...(isPoint(room.label) ? { label: turnPoint(room.label, plan) } : {}),
    })),
    outlines: (plan.outlines || []).map((outline) => ({
      ...outline,
      points: turn(outline.points),
    })),
  };
}
