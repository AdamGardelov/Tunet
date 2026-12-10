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
 *       furniture?: [{ d: 'M…' }],     // thin line drawings of furniture, SVG paths
 *       openings?: [{ kind: 'window' | 'door', from: [x, y], to: [x, y],
 *                     side?: 1 | -1 }],  // in the walls; a door hinges at `from`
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

/**
 * The point on a room's outline closest to a point, and the edge it is on.
 * @param {number[]} point @param {number[][]} points
 */
function closestOnOutline(point, points) {
  const [x, y] = point;
  let best = null;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = dx * dx + dy * dy;
    const t = length ? Math.min(Math.max(((x - a[0]) * dx + (y - a[1]) * dy) / length, 0), 1) : 0;
    const c = [a[0] + t * dx, a[1] + t * dy];
    const d = Math.hypot(x - c[0], y - c[1]);
    if (!best || d < best.d) best = { c, d, dx, dy };
  });
  return best;
}

/** How far a point is from a room's outline. @param {number[]} point @param {number[][]} points */
export const distanceToOutline = (point, points) => closestOnOutline(point, points).d;

/**
 * Where a lamp dropped at a point ends up. Dropped on a wall (within
 * `wallSnap` of it) or outside the house, it sits right on the nearest wall,
 * like a lamp in a window. Otherwise it stays in the room, at least `margin`
 * from the walls, so it never half-covers one by accident.
 * Returns null for a plan with no rooms.
 * @param {number[]} point
 * @param {{ id: string, points: number[][] }[]} rooms
 * @param {number} margin
 * @param {number} [wallSnap]
 */
export function keepInsideRoom(point, rooms, margin, wallSnap = 0) {
  if (!rooms?.length) return null;
  const round = (p) => [Math.round(p[0]), Math.round(p[1])];
  let room = rooms.find((candidate) => pointInPolygon(point, candidate.points));
  let p = point;
  if (!room) {
    let best = null;
    rooms.forEach((candidate) => {
      const hit = closestOnOutline(point, candidate.points);
      if (!best || hit.d < best.d) best = { ...hit, room: candidate };
    });
    if (wallSnap > 0) return { point: round(best.c), roomId: best.room.id, onWall: true };
    room = best.room;
    p = best.c;
  } else if (wallSnap > 0) {
    const hit = closestOnOutline(point, room.points);
    if (hit.d <= wallSnap) return { point: round(hit.c), roomId: room.id, onWall: true };
  }
  const { x0, y0, x1, y1 } = polygonBounds(room.points);
  // A room too small for the full margin keeps its lamps in the middle.
  const m = Math.min(margin, (x1 - x0) / 2 - 0.5, (y1 - y0) / 2 - 0.5);
  for (let step = 0; step < 8; step += 1) {
    const hit = closestOnOutline(p, room.points);
    const inside = pointInPolygon(p, room.points);
    if (inside && hit.d >= m - 1e-6) break;
    // Push straight away from the nearest wall, into the room.
    const length = Math.hypot(hit.dx, hit.dy) || 1;
    let n = [-hit.dy / length, hit.dx / length];
    if (!pointInPolygon([hit.c[0] + n[0] * 0.5, hit.c[1] + n[1] * 0.5], room.points)) {
      n = [-n[0], -n[1]];
    }
    p = [hit.c[0] + n[0] * m, hit.c[1] + n[1] * m];
  }
  if (!pointInPolygon(p, room.points)) p = [(x0 + x1) / 2, (y0 + y1) / 2];
  return { point: round(p), roomId: room.id, onWall: false };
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
 * Where a room's name and its lamps go. The name sits in the room's top-left
 * corner (as drawn) and the lamps share the rest of the room, spread evenly.
 * A room too small for that gets its lamps over the whole room and no name.
 * Returns the name's top-left corner.
 * @param {{ points: number[][] }} planRoom
 * @param {number} count
 * @param {{ spacing?: number, labelGap?: number, labelPad?: number, minStep?: number }} [options]
 */
export function layoutRoom(
  planRoom,
  count,
  {
    spacing = DEFAULT_LAMP_SPACING,
    labelGap = DEFAULT_LABEL_GAP,
    labelPad = DEFAULT_LABEL_GAP / 3,
    minStep = spacing * 0.8,
  } = {}
) {
  const { x0, y0, x1, y1 } = polygonBounds(planRoom.points);
  const label = [Math.round(x0 + labelPad), Math.round(y0 + labelPad)];
  if (count === 0) return { spots: [], label };
  const grid = (top) => {
    const width = x1 - x0;
    const height = y1 - top;
    let best = { perRow: count, rows: 1, step: 0 };
    for (let perRow = 1; perRow <= count; perRow += 1) {
      const rows = Math.ceil(count / perRow);
      const step = Math.min(width / perRow, height / rows, spacing);
      // At equal room per lamp, the widest rows win.
      if (step >= best.step - 0.5) best = { perRow, rows, step };
    }
    const spots = [];
    for (let i = 0; i < count; i += 1) {
      const row = Math.floor(i / best.perRow);
      const inRow = Math.min(best.perRow, count - row * best.perRow);
      const cx = (x0 + x1) / 2 + ((i % best.perRow) - (inRow - 1) / 2) * best.step;
      const cy = (top + y1) / 2 + (row - (best.rows - 1) / 2) * best.step;
      spots.push([Math.round(cx), Math.round(cy)]);
    }
    return { spots, step: best.step };
  };
  const withName = grid(y0 + labelGap);
  if (withName.step >= minStep) return { spots: withName.spots, label };
  return { spots: grid(y0).spots, label: null };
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
    openings: openingsOf(plan).map((opening) => ({
      ...opening,
      from: turnPoint(opening.from, plan),
      to: turnPoint(opening.to, plan),
    })),
    // Furniture paths may hold curves, so they turn as a whole instead of point by point.
    furnitureTransform:
      plan.turn === 'left'
        ? `matrix(0 -1 1 0 0 ${plan.width})`
        : `matrix(0 1 -1 0 ${plan.height} 0)`,
  };
}

/** The plan's windows and doors that can be drawn. @param {any} plan */
export const openingsOf = (plan) =>
  Array.isArray(plan?.openings)
    ? plan.openings.filter(
        (opening) =>
          ['window', 'door'].includes(opening?.kind) && isPoint(opening.from) && isPoint(opening.to)
      )
    : [];

/** The plan's furniture drawings that can be drawn. @param {any} plan */
export const furnitureOf = (plan) =>
  Array.isArray(plan?.furniture)
    ? plan.furniture.filter((item) => typeof item?.d === 'string' && item.d.length > 0)
    : [];
