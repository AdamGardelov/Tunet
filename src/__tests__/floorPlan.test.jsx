import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LightsPage from '../components/pages/LightsPage';
import { getAreas, getEntityRegistry } from '../services/haClient';
import {
  FLOOR_PLAN_SETTINGS_KEY,
  defaultLampSpots,
  layoutRoom,
  getFloorPlan,
  keepInsideRoom,
  placeLamps,
  pointInPolygon,
  polygonPath,
  turnPlan,
  turnPoint,
  unturnPoint,
} from '../utils/floorPlan';
import { buildLightRooms } from '../utils/lightRooms';

const pagesRef = { current: null };
vi.mock('../contexts', () => ({ useOptionalPages: () => pagesRef.current }));
vi.mock('../services/haClient', () => ({
  getAreas: vi.fn(),
  getEntityRegistry: vi.fn(),
}));

const t = (key) =>
  ({
    'lights.viewList': 'Lista',
    'light.warmthPreset.warm': 'Varm',
    'lights.viewMap': 'Karta',
    'lights.mapLamp': '{name}, {state}',
    'lights.on': 'Tänd',
    'lights.off': 'Släckt',
    'lights.turnOn': 'Tänd',
    'lights.turnOff': 'Släck',
    'lights.moveLamps': 'Flytta lampor',
    'lights.moveDone': 'Klar',
    'lights.removeFromMap': 'Ta bort från kartan',
    'lights.mapRoomLit': '{lit} av {total} tända',
    'lights.mapPicked': '{count} lampor',
    'lights.mapClear': 'Avmarkera',
  })[key] || key;

const square = (x, y, size) => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
];

const plan = {
  width: 1000,
  height: 500,
  rooms: [
    {
      id: 'sovrum',
      name: 'Sovrum',
      points: square(0, 0, 500),
      label: [250, 150],
      lights: 'light.sovrum_sovrum',
    },
    { id: 'kok', name: 'Kök', points: square(500, 0, 500), label: [750, 150], open: 'social' },
  ],
  outlines: [{ open: 'social', points: square(500, 0, 500) }],
};

const lamp = (entityId, name, state = 'off') => ({
  entity_id: entityId,
  state,
  attributes: { friendly_name: name, supported_color_modes: ['brightness'] },
});

const entities = () => ({
  'light.sovrum_sovrum': {
    entity_id: 'light.sovrum_sovrum',
    state: 'on',
    attributes: {
      friendly_name: 'Sovrum',
      is_hue_group: true,
      hue_type: 'room',
      entity_id: ['light.tak', 'light.bed'],
    },
  },
  'light.bed': lamp('light.bed', 'Sovrum: Säng', 'on'),
  'light.tak': lamp('light.tak', 'Sovrum: Tak'),
  'light.star': lamp('light.star', 'Julstjärna'),
});

const rooms = () => buildLightRooms(entities());

describe('floor plan helpers', () => {
  it('reads a saved plan and ignores broken ones', () => {
    expect(getFloorPlan({})).toBeNull();
    expect(getFloorPlan({ [FLOOR_PLAN_SETTINGS_KEY]: { plan: { width: 1 } } })).toBeNull();
    const saved = getFloorPlan({
      [FLOOR_PLAN_SETTINGS_KEY]: { plan, positions: { 'light.a': [1, 2], 'light.b': 'x' } },
    });
    expect(saved.positions).toEqual({ 'light.a': [1, 2] });
    expect(saved.removed).toEqual([]);
  });

  it('draws and hit-tests polygons', () => {
    expect(polygonPath(square(0, 0, 10))).toBe('M0 0L10 0L10 10L0 10Z');
    expect(pointInPolygon([5, 5], square(0, 0, 10))).toBe(true);
    expect(pointInPolygon([15, 5], square(0, 0, 10))).toBe(false);
  });

  it('turns the furniture with the plan as a whole', () => {
    const wide = { width: 1000, height: 500, rooms: [] };
    // Turned left: a point (x, y) lands on (y, width - x), as turnPoint has it.
    expect(turnPlan({ ...wide, turn: 'left' }).furnitureTransform).toBe('matrix(0 -1 1 0 0 1000)');
    // Turned right: (x, y) lands on (height - y, x).
    expect(turnPlan(wide).furnitureTransform).toBe('matrix(0 1 -1 0 500 0)');
    const door = { kind: 'door', from: [100, 0], to: [200, 0] };
    expect(turnPlan({ ...wide, turn: 'left', openings: [door] }).openings).toEqual([
      { kind: 'door', from: [0, 900], to: [0, 800] },
    ]);
  });

  it('turns a plan either way and back', () => {
    const right = { width: 1000, height: 500 };
    const left = { ...right, turn: 'left' };
    // Clockwise: the top edge ends up on the right.
    expect(turnPoint([0, 0], right)).toEqual([500, 0]);
    // Left: the right edge ends up on top.
    expect(turnPoint([1000, 250], left)).toEqual([250, 0]);
    expect(turnPoint([0, 250], left)).toEqual([250, 1000]);
    [right, left].forEach((plan) => {
      expect(unturnPoint(turnPoint([123, 45], plan), plan)).toEqual([123, 45]);
    });
  });

  it('spreads lamps under the room name, inside the room', () => {
    const spots = defaultLampSpots(plan.rooms[0], 3);
    expect(spots).toHaveLength(3);
    spots.forEach(([x, y]) => {
      expect(pointInPolygon([x, y], plan.rooms[0].points)).toBe(true);
      expect(y).toBeGreaterThan(150);
    });
    expect(new Set(spots.map((spot) => spot.join(','))).size).toBe(3);
  });

  it('puts the room name in the top-left corner, lamps below it', () => {
    const room = { points: square(100, 200, 400) };
    const { spots, label } = layoutRoom(room, 2, { spacing: 110, labelGap: 60, labelPad: 20 });
    expect(label).toEqual([120, 220]);
    spots.forEach(([, y]) => expect(y).toBeGreaterThan(260));
  });

  it('packs lamps in a room too small for full spacing, without its name', () => {
    const small = { points: square(0, 0, 200), label: [100, 50] };
    const { spots, label } = layoutRoom(small, 4, { spacing: 110 });
    expect(label).toBeNull();
    expect(spots).toHaveLength(4);
    for (let i = 0; i < spots.length; i += 1) {
      expect(pointInPolygon(spots[i], small.points)).toBe(true);
      for (let j = i + 1; j < spots.length; j += 1) {
        const distance = Math.hypot(spots[i][0] - spots[j][0], spots[i][1] - spots[j][1]);
        expect(distance).toBeGreaterThanOrEqual(99);
      }
    }
  });

  it('keeps a dropped lamp inside a room, clear of its walls', () => {
    const rooms = plan.rooms;
    // In the middle of a room: stays put.
    expect(keepInsideRoom([250, 250], rooms, 40)).toEqual({
      point: [250, 250],
      roomId: 'sovrum',
      onWall: false,
    });
    // Near the wall between two rooms: pushed into the room it is in.
    expect(keepInsideRoom([495, 250], rooms, 40).point).toEqual([460, 250]);
    // Outside the house: into the nearest room.
    expect(keepInsideRoom([1100, 100], rooms, 40)).toEqual({
      point: [960, 100],
      roomId: 'kok',
      onWall: false,
    });
    // An L-shaped room: out of the notch, not into it.
    const ell = [
      {
        id: 'hall',
        points: [
          [0, 0],
          [300, 0],
          [300, 100],
          [100, 100],
          [100, 300],
          [0, 300],
        ],
      },
    ];
    const { point } = keepInsideRoom([110, 110], ell, 20);
    expect(pointInPolygon(point, ell[0].points)).toBe(true);
    expect(point[0] <= 80 || point[1] <= 80).toBe(true);
  });

  it('puts a lamp dropped on a wall, or outside the house, right on the wall', () => {
    const rooms = plan.rooms;
    // Close to the outer wall: on it, like a lamp in a window.
    expect(keepInsideRoom([985, 120], rooms, 40, 20)).toEqual({
      point: [1000, 120],
      roomId: 'kok',
      onWall: true,
    });
    // Outside the house: on the nearest outer wall.
    expect(keepInsideRoom([1100, 100], rooms, 40, 20)).toEqual({
      point: [1000, 100],
      roomId: 'kok',
      onWall: true,
    });
    // A bit further in than that: kept clear of the wall as before.
    expect(keepInsideRoom([970, 120], rooms, 40, 20)).toEqual({
      point: [960, 120],
      roomId: 'kok',
      onWall: false,
    });
  });

  it('places the lamps of mapped rooms and keeps the rest aside', () => {
    const { placed, unplaced } = placeLamps({ plan, positions: {}, removed: [] }, rooms());
    expect(placed.map((lamp) => lamp.entity.entity_id).sort()).toEqual(['light.bed', 'light.tak']);
    expect(unplaced.map((lamp) => lamp.entity.entity_id)).toEqual(['light.star']);

    const moved = placeLamps(
      { plan, positions: { 'light.star': [700, 300] }, removed: ['light.tak'] },
      rooms()
    );
    expect(moved.placed.find((lamp) => lamp.entity.entity_id === 'light.star')).toMatchObject({
      x: 700,
      y: 300,
    });
    expect(moved.unplaced.map((lamp) => lamp.entity.entity_id)).toEqual(['light.tak']);
  });
});

describe('LightsPage map view', () => {
  beforeEach(() => {
    localStorage.clear();
    getAreas.mockResolvedValue([]);
    getEntityRegistry.mockResolvedValue([]);
  });

  const renderPage = (
    saveCardSetting = vi.fn(),
    callService = vi.fn().mockResolvedValue(),
    states = entities()
  ) => {
    const pages = {
      cardSettings: { [FLOOR_PLAN_SETTINGS_KEY]: { plan } },
      saveCardSetting,
      pagesConfig: {},
      persistConfig: vi.fn(),
    };
    pagesRef.current = pages;
    render(<LightsPage entities={states} callService={callService} conn={{}} t={t} />);
    return { saveCardSetting, callService };
  };

  it('switches to the map, where a tap picks a lamp or a room and shows its controls', () => {
    const { callService } = renderPage();
    fireEvent.click(screen.getByRole('radio', { name: 'Karta' }));
    expect(localStorage.getItem('tunet_lights_view')).toBe('map');
    const dots = screen.getAllByTestId('floor-plan-lamp');
    expect(dots.map((dot) => dot.getAttribute('data-entity-id')).sort()).toEqual([
      'light.bed',
      'light.tak',
    ]);
    expect(screen.getByTestId('floor-plan-room-status').textContent).toBe('1 av 2 tända');

    // A tap on a lamp picks it; nothing is switched until its own switch is used.
    const tak = screen.getByRole('button', { name: 'Tak, Släckt' });
    fireEvent.click(tak);
    expect(callService).not.toHaveBeenCalled();
    expect(tak.getAttribute('aria-pressed')).toBe('true');
    // The picked lamp is named on the map, so it is clear which one is picked.
    expect(screen.getAllByTestId('floor-plan-lamp-name').map((el) => el.textContent)).toEqual([
      'Tak',
    ]);
    const row = screen.getByTestId('light-lamp');
    fireEvent.click(within(row).getByRole('switch', { name: 'Tak: Tänd' }));
    expect(callService).toHaveBeenCalledWith('light', 'toggle', { entity_id: 'light.tak' });
    callService.mockClear();

    // A tap on another lamp adds it: both share one card.
    fireEvent.click(screen.getByRole('button', { name: 'Säng, Tänd' }));
    expect(screen.queryByTestId('light-lamp')).toBeNull();
    const card = screen.getByTestId('light-room');
    // The card names the lamps it controls, and the map names both.
    expect(card.textContent).toContain('Tak, Säng');
    expect(
      screen
        .getAllByTestId('floor-plan-lamp-name')
        .map((el) => el.textContent)
        .sort()
    ).toEqual(['Säng', 'Tak']);
    fireEvent.click(within(card).getByRole('switch'));
    expect(callService).toHaveBeenCalledWith('light', 'turn_off', {
      entity_id: ['light.tak', 'light.bed'],
    });
    callService.mockClear();
    // A second tap on a picked lamp takes it out again.
    fireEvent.click(screen.getByRole('button', { name: 'Säng, Tänd' }));
    expect(screen.getByTestId('light-lamp')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Säng, Tänd' }));
    fireEvent.click(screen.getByRole('button', { name: 'Avmarkera' }));
    expect(screen.queryByTestId('light-room')).toBeNull();
    // A tap outside the map puts the pick away too.
    fireEvent.click(screen.getByRole('button', { name: 'Säng, Tänd' }));
    expect(screen.getByTestId('light-lamp')).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByTestId('light-lamp')).toBeNull();

    // A tap on the room picks the room instead.
    const room = screen.getByRole('button', { name: 'Sovrum, 1 av 2 tända' });
    fireEvent.click(room);
    expect(callService).not.toHaveBeenCalled();
    expect(room.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('light-lamp')).toBeNull();
    expect(screen.getByTestId('light-room')).toBeTruthy();

    // Tapping it again, or beside the rooms, puts the controls away.
    fireEvent.click(room);
    expect(screen.queryByTestId('light-room')).toBeNull();
    fireEvent.click(room);
    fireEvent.click(screen.getByTestId('floor-plan'));
    expect(screen.queryByTestId('light-room')).toBeNull();
  });

  it('offers warmth for picked lamps that can change tone', () => {
    localStorage.setItem('tunet_lights_view', 'map');
    const states = entities();
    states['light.tak'].attributes.supported_color_modes = ['color_temp'];
    const { callService } = renderPage(undefined, undefined, states);

    // The bed lamp only dims: no warmth to offer.
    fireEvent.click(screen.getByRole('button', { name: 'Säng, Tänd' }));
    expect(screen.queryByRole('button', { name: 'Varm' })).toBeNull();

    // With the ceiling lamp picked too, the tone goes to the lamp that can take it.
    fireEvent.click(screen.getByRole('button', { name: 'Tak, Släckt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Varm' }));
    expect(callService).toHaveBeenCalledWith('light', 'turn_on', {
      entity_id: ['light.tak'],
      color_temp_kelvin: 2700,
    });
    callService.mockClear();

    // A picked room sets the tone for the whole room.
    fireEvent.pointerDown(document.body);
    fireEvent.click(screen.getByRole('button', { name: 'Sovrum, 1 av 2 tända' }));
    fireEvent.click(screen.getByRole('button', { name: 'Varm' }));
    expect(callService).toHaveBeenCalledWith('light', 'turn_on', {
      entity_id: 'light.sovrum_sovrum',
      color_temp_kelvin: 2700,
    });
  });

  it('lets a lit lamp light up its own room only', () => {
    localStorage.setItem('tunet_lights_view', 'map');
    renderPage();
    const map = screen.getByTestId('floor-plan');
    const glows = [...map.querySelectorAll('circle')];
    expect(glows).toHaveLength(1);
    expect(glows[0].getAttribute('clip-path')).toMatch(/-c-sovrum\)$/);
  });

  it('draws the furniture as thin lines under the lamps', () => {
    localStorage.setItem('tunet_lights_view', 'map');
    plan.furniture = [{ d: 'M10 10H50V40H10Z' }, { d: '' }, { nope: true }];
    try {
      renderPage();
      const layer = screen.getByTestId('floor-plan-furniture');
      expect([...layer.querySelectorAll('path')].map((path) => path.getAttribute('d'))).toEqual([
        'M10 10H50V40H10Z',
      ]);
      expect(layer.getAttribute('pointer-events')).toBe('none');
    } finally {
      delete plan.furniture;
    }
  });

  it('draws windows and doors in the walls', () => {
    localStorage.setItem('tunet_lights_view', 'map');
    plan.openings = [
      { kind: 'window', from: [0, 10], to: [0, 40] },
      { kind: 'door', from: [10, 0], to: [30, 0] },
      { kind: 'hatch', from: [0, 0], to: [1, 1] },
      { kind: 'door', from: [0, 0] },
    ];
    try {
      renderPage();
      const layer = screen.getByTestId('floor-plan-openings');
      const kinds = [...layer.querySelectorAll('[data-kind]')].map((el) => el.dataset.kind);
      expect(kinds).toEqual(['window', 'door']);
      // The door opens into the room below the wall: its leaf points down, then swings back.
      expect(layer.querySelector('[data-kind="door"]').getAttribute('d')).toBe(
        'M10 0L10 20A20 20 0 0 0 30 0'
      );
    } finally {
      delete plan.openings;
    }
  });

  it('draws an outdoor room dashed', () => {
    localStorage.setItem('tunet_lights_view', 'map');
    plan.rooms.push({
      id: 'balkong',
      name: 'Balkong',
      points: [
        [0, 0],
        [60, 0],
        [60, 400],
        [0, 400],
      ],
      outdoor: true,
    });
    try {
      renderPage();
      const dashed = [...screen.getByTestId('floor-plan').querySelectorAll('path')].map((path) =>
        path.getAttribute('stroke-dasharray')
      );
      expect(dashed).toContain('6 6');
      // Tall and empty: its name stands along it.
      const name = screen
        .getAllByTestId('floor-plan-room-name')
        .find((label) => label.textContent === 'Balkong');
      expect(name?.style.transform).toContain('rotate(-90deg)');
    } finally {
      plan.rooms.pop();
    }
  });

  it('moves a lamp to where the map is tapped', () => {
    localStorage.setItem('tunet_lights_view', 'map');
    const { saveCardSetting } = renderPage();
    const map = screen.getByTestId('floor-plan');
    map.getBoundingClientRect = () =>
      /** @type {DOMRect} */ ({ left: 0, top: 0, width: 200, height: 100 });

    fireEvent.click(screen.getByRole('button', { name: 'Flytta lampor' }));
    fireEvent.click(screen.getByRole('button', { name: 'Julstjärna' }));
    fireEvent.click(map, { clientX: 150, clientY: 50 });
    expect(saveCardSetting).toHaveBeenCalledWith(FLOOR_PLAN_SETTINGS_KEY, 'positions', {
      'light.star': [750, 250],
    });
  });

  it('moves a placed lamp by dragging it, riding above the finger', () => {
    localStorage.setItem('tunet_lights_view', 'map');
    const { saveCardSetting } = renderPage();
    const map = screen.getByTestId('floor-plan');
    map.getBoundingClientRect = () =>
      /** @type {DOMRect} */ ({ left: 0, top: 0, width: 200, height: 100 });

    fireEvent.click(screen.getByRole('button', { name: 'Flytta lampor' }));
    const pin = screen
      .getAllByTestId('floor-plan-lamp')
      .find((el) => el.getAttribute('data-entity-id') === 'light.tak');
    fireEvent.pointerDown(pin, { pointerId: 1, button: 0, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(pin, { pointerId: 1, clientX: 100, clientY: 80 });
    // While dragged, the room it will land in is marked and a line leads to the finger.
    expect(screen.getByTestId('floor-plan-drop-room')).toBeTruthy();
    expect(screen.getByTestId('floor-plan-drag-guide')).toBeTruthy();
    fireEvent.pointerUp(pin, { pointerId: 1, clientX: 120, clientY: 90 });
    fireEvent.click(pin);
    expect(saveCardSetting).toHaveBeenCalledTimes(1);
    // The finger was at (600, 450); the lamp rode 56 px (280 units) above it,
    // and was nudged clear of the kitchen wall at 500.
    expect(saveCardSetting).toHaveBeenCalledWith(FLOOR_PLAN_SETTINGS_KEY, 'positions', {
      'light.tak': [605, 170],
    });
    expect(screen.queryByTestId('floor-plan-drop-room')).toBeNull();
  });

  it('lets a dragged lamp reach the bottom rooms with the finger below the map', () => {
    localStorage.setItem('tunet_lights_view', 'map');
    const { saveCardSetting } = renderPage();
    const map = screen.getByTestId('floor-plan');
    map.getBoundingClientRect = () =>
      /** @type {DOMRect} */ ({ left: 0, top: 0, width: 200, height: 100 });

    fireEvent.click(screen.getByRole('button', { name: 'Flytta lampor' }));
    const pin = screen
      .getAllByTestId('floor-plan-lamp')
      .find((el) => el.getAttribute('data-entity-id') === 'light.tak');
    fireEvent.pointerDown(pin, { pointerId: 1, button: 0, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(pin, { pointerId: 1, clientX: 120, clientY: 120 });
    // The finger is 20 px below the map: the lamp rides above it, low in the room.
    fireEvent.pointerUp(pin, { pointerId: 1, clientX: 120, clientY: 120 });
    const [[, , positions]] = saveCardSetting.mock.calls;
    expect(positions['light.tak'][1]).toBeGreaterThan(300);
  });
});
