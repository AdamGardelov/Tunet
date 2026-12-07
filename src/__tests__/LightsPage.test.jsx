import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LightsPage from '../components/pages/LightsPage';
import { getAreas, getEntityRegistry } from '../services/haClient';
import { buildLightRooms, stripRoomPrefix, summarizeLightRoom } from '../utils/lightRooms';

vi.mock('../services/haClient', () => ({
  getAreas: vi.fn(),
  getEntityRegistry: vi.fn(),
}));

const sv = {
  'lights.pageTitle': 'Lampor',
  'lights.noResponse': 'Svarar inte',
  'lights.roomOff': 'Släckt',
  'lights.nameOn': '{name} tänd',
  'lights.litOf': '{lit} av {total} tända',
  'lights.notResponding': '{count} svarar inte',
  'lights.openRoom': 'Visa lamporna i {room}',
  'lights.turnOn': 'Tänd',
  'lights.turnOff': 'Släck',
  'lights.roomBrightness': 'Ljusstyrka i {room}',
  'lights.lampBrightness': 'Ljusstyrka för {name}',
  'lights.on': 'Tänd',
  'lights.off': 'Släckt',
  'lights.roomTone': 'Färgton för rummet',
  'lights.lamps': 'Lampor',
  'lights.allDark': 'Alla lampor är släckta',
  'lights.litSummary': '{count} lampor tända',
  'lights.litSummaryOne': '1 lampa tänd',
  'lights.turnOffAll': 'Släck allt',
  'lights.noArea': 'Övrigt',
  'light.warmthPreset.cozy': 'Mysig',
  'light.warmthPreset.warm': 'Varm',
  'light.warmthPreset.neutral': 'Neutral',
  'light.warmthPreset.daylight': 'Dagsljus',
};
const t = (key) => sv[key] || key;

const lamp = (entityId, name, state = 'on', attributes = {}) => ({
  entity_id: entityId,
  state,
  attributes: {
    friendly_name: name,
    supported_color_modes: ['color_temp'],
    min_color_temp_kelvin: 2200,
    max_color_temp_kelvin: 6500,
    ...(state === 'on' ? { brightness: 44, color_temp_kelvin: 2242 } : {}),
    ...attributes,
  },
});

const hueRoom = (entityId, name, members, state = 'on') => ({
  entity_id: entityId,
  state,
  attributes: {
    friendly_name: name,
    is_hue_group: true,
    hue_type: 'room',
    entity_id: members,
    ...(state === 'on' ? { brightness: 44 } : {}),
  },
});

const home = () => ({
  'light.hall_hall': hueRoom('light.hall_hall', 'Hall', [
    'light.hall1',
    'light.hall2',
    'light.candle',
  ]),
  'light.hall_zone': {
    entity_id: 'light.hall_zone',
    state: 'on',
    attributes: {
      friendly_name: 'Hall: Lampa 1',
      is_hue_group: true,
      hue_type: 'zone',
      entity_id: ['light.hall1', 'light.hall2'],
    },
  },
  'light.hall1': lamp('light.hall1', 'Tak1'),
  'light.hall2': lamp('light.hall2', 'Tak2'),
  'light.candle': lamp('light.candle', 'Hall: Julstjärna'),
  'light.kok_kok': hueRoom('light.kok_kok', 'Kök', ['light.kok_tak', 'light.kok_star']),
  'light.kok_tak': lamp('light.kok_tak', 'Taklampa', 'unavailable'),
  'light.kok_star': lamp('light.kok_star', 'Julstjärna'),
  'light.sovrum_sovrum': hueRoom('light.sovrum_sovrum', 'Sovrum', ['light.sovrum_tak'], 'off'),
  'light.sovrum_tak': lamp('light.sovrum_tak', 'Tak', 'off'),
  'light.vardagsrum': hueRoom('light.vardagsrum', 'Vardagsrum', ['light.vr_tak'], 'off'),
  'light.vr_tak': lamp('light.vr_tak', 'Tak', 'unavailable'),
});

const renderPage = (entities = home(), callService = vi.fn().mockResolvedValue(undefined)) => {
  render(<LightsPage entities={entities} callService={callService} conn={{}} t={t} />);
  return callService;
};

const roomCard = (name) =>
  screen
    .getAllByTestId('light-room')
    .find((card) => within(card).queryByText(name, { selector: 'span' }));

beforeEach(() => {
  getAreas.mockResolvedValue([]);
  getEntityRegistry.mockResolvedValue([]);
});

describe('light rooms', () => {
  it('uses Hue rooms, hides zones and strips the room name from lamp names', () => {
    const rooms = buildLightRooms(home());
    expect(rooms.map((room) => room.name)).toEqual(['Hall', 'Kök', 'Sovrum', 'Vardagsrum']);
    expect(rooms[0].lights.map(({ name }) => name)).toEqual(['Julstjärna', 'Tak1', 'Tak2']);
    expect(stripRoomPrefix('Hall: Julstjärna', 'Hall')).toBe('Julstjärna');
    expect(stripRoomPrefix('Kök: Julstjärna', 'Hall')).toBe('Kök: Julstjärna');
  });

  it('shows a zone of hidden lamps as one lamp, and leaves other hidden lamps out', () => {
    const allHidden = buildLightRooms(home(), {
      hiddenIds: new Set(['light.hall1', 'light.hall2']),
    });
    expect(allHidden[0].lights.map(({ name }) => name)).toEqual(['Julstjärna', 'Lampa 1']);
    expect(allHidden[0].lights[1].entity.entity_id).toBe('light.hall_zone');

    const oneHidden = buildLightRooms(home(), { hiddenIds: new Set(['light.hall1']) });
    expect(oneHidden[0].lights.map(({ name }) => name)).toEqual(['Julstjärna', 'Tak2']);
  });

  it('groups lights outside Hue rooms by area, unplaced ones last', () => {
    const entities = {
      'light.a': lamp('light.a', 'Golvlampa', 'on', { area_id: 'vardagsrum' }),
      'light.b': lamp('light.b', 'Loss', 'off'),
    };
    const areaNames = { vardagsrum: 'Vardagsrum' };
    const rooms = buildLightRooms(entities, {
      getAreaName: (entity) => areaNames[entity.attributes.area_id] || null,
      otherLabel: 'Övrigt',
    });
    expect(rooms.map((room) => room.name)).toEqual(['Vardagsrum', 'Övrigt']);
    expect(rooms[0].groupId).toBeNull();
  });

  it('lists other lights in a same-named area inside the Hue room, and skips unreachable ones', () => {
    const entities = {
      ...home(),
      'light.cam': lamp('light.cam', 'Kamera spotlight', 'off', { area_id: 'sovrum' }),
      'light.stuga': lamp('light.stuga', 'Sofflampa', 'unavailable'),
    };
    const rooms = buildLightRooms(entities, {
      getAreaName: (entity) => (entity.attributes.area_id === 'sovrum' ? 'Sovrum' : null),
      otherLabel: 'Övrigt',
    });
    const sovrum = rooms.find((room) => room.name === 'Sovrum');
    expect(sovrum.extras.map(({ name }) => name)).toEqual(['Kamera spotlight']);
    expect(sovrum.lights.map(({ name }) => name)).toEqual(['Tak']);
    expect(rooms.map((room) => room.name)).not.toContain('Övrigt');
  });

  it('summarises lit, missing and dead rooms', () => {
    const entities = home();
    const [hall, kok, , vardagsrum] = buildLightRooms(entities);
    expect(summarizeLightRoom(hall)).toMatchObject({
      litCount: 3,
      isOn: true,
      brightnessPct: 20,
      unavailableCount: 0,
    });
    expect(summarizeLightRoom(kok)).toMatchObject({ litCount: 1, unavailableCount: 1 });
    expect(summarizeLightRoom(vardagsrum).isDead).toBe(true);
  });
});

describe('LightsPage', () => {
  it('shows one card per room with what is lit and what does not respond', () => {
    renderPage();
    expect(screen.getByText('4 lampor tända')).toBeInTheDocument();
    expect(within(roomCard('Hall')).getByText(/3 av 3 tända · 20 %/)).toBeInTheDocument();
    expect(within(roomCard('Kök')).getByText(/Julstjärna tänd/)).toBeInTheDocument();
    expect(within(roomCard('Kök')).getByText(/1 svarar inte/)).toBeInTheDocument();
    expect(within(roomCard('Sovrum')).getByText('Släckt')).toBeInTheDocument();
    expect(within(roomCard('Vardagsrum')).getByText('Svarar inte')).toBeInTheDocument();
    expect(within(roomCard('Vardagsrum')).queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByText('Hall: Lampa 1')).not.toBeInTheDocument();
  });

  it('switches a whole room through its Hue room', () => {
    const callService = renderPage();
    fireEvent.click(screen.getByRole('switch', { name: 'Hall: Släck' }));
    expect(callService).toHaveBeenCalledWith('light', 'turn_off', {
      entity_id: 'light.hall_hall',
    });
    fireEvent.click(screen.getByRole('switch', { name: 'Sovrum: Tänd' }));
    expect(callService).toHaveBeenCalledWith('light', 'turn_on', {
      entity_id: 'light.sovrum_sovrum',
    });
  });

  it('dims a room once, when the slider is let go', () => {
    const callService = renderPage();
    const slider = screen.getByRole('slider', { name: 'Ljusstyrka i Hall' });
    fireEvent.change(slider, { target: { value: '4' } });
    fireEvent.change(slider, { target: { value: '6' } });
    expect(callService).not.toHaveBeenCalled();
    fireEvent.pointerUp(slider);
    expect(callService).toHaveBeenCalledTimes(1);
    expect(callService).toHaveBeenCalledWith('light', 'turn_on', {
      entity_id: 'light.hall_hall',
      brightness_pct: 50,
    });
  });

  it('opens a room to control its lamps and its tone, and goes back', () => {
    const callService = renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Visa lamporna i Hall' }));

    expect(screen.getAllByTestId('light-lamp')).toHaveLength(3);
    expect(screen.getByText('Julstjärna')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'Tak1: Släck' }));
    expect(callService).toHaveBeenCalledWith('light', 'toggle', { entity_id: 'light.hall1' });

    expect(screen.getByRole('button', { name: 'Mysig' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Neutral' }));
    expect(callService).toHaveBeenCalledWith('light', 'turn_on', {
      entity_id: 'light.hall_hall',
      color_temp_kelvin: 3500,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Lampor' }));
    expect(screen.getAllByTestId('light-room')).toHaveLength(4);
  });

  it('reads hidden lamps from the entity registry', async () => {
    getEntityRegistry.mockResolvedValue([
      { entity_id: 'light.hall1', hidden_by: 'user' },
      { entity_id: 'light.hall2', hidden_by: 'user' },
      { entity_id: 'light.candle', hidden_by: null },
    ]);
    const callService = renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Visa lamporna i Hall' }));
    fireEvent.click(await screen.findByRole('switch', { name: 'Lampa 1: Släck' }));
    expect(callService).toHaveBeenCalledWith('light', 'toggle', { entity_id: 'light.hall_zone' });
    expect(screen.queryByText('Tak1')).not.toBeInTheDocument();
  });

  it('turns off every lit room after confirming', () => {
    const callService = renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Släck allt/ }));
    fireEvent.click(screen.getByRole('button', { name: 'common.confirm' }));
    expect(callService).toHaveBeenCalledWith('light', 'turn_off', {
      entity_id: 'light.hall_hall',
    });
    expect(callService).toHaveBeenCalledWith('light', 'turn_off', { entity_id: 'light.kok_kok' });
    expect(callService).toHaveBeenCalledTimes(2);
  });

  it('says so when every light is off', () => {
    const entities = {
      'light.sovrum_sovrum': hueRoom('light.sovrum_sovrum', 'Sovrum', ['light.sovrum_tak'], 'off'),
      'light.sovrum_tak': lamp('light.sovrum_tak', 'Tak', 'off'),
    };
    renderPage(entities);
    expect(screen.getByText('Alla lampor är släckta')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Släck allt/ })).not.toBeInTheDocument();
  });
});
