import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HumidityHeatCard, { humidityHeatRooms } from '../components/cards/HumidityHeatCard';
import { callService } from '../services/haClient';

vi.mock('../services/haClient', () => ({ callService: vi.fn(() => Promise.resolve()) }));

const sv = {
  'humidityHeat.title': 'Fuktstyrd värme',
  'humidityHeat.rule': 'Värmer över {high} %, slutar under {low} %',
  'humidityHeat.offHint': 'Av – elementen håller 5 °C',
  'humidityHeat.resting': 'Vilar',
  'humidityHeat.heating': 'Värmer',
  'humidityHeat.safe': 'Frostvakt 5°',
  'humidityHeat.noSensor': 'Givaren svarar inte',
  'humidityHeat.humidity': 'Luftfuktighet {value} %',
};
const t = (key) => sv[key] ?? key;

const entities = (on = 'on') => ({
  'input_boolean.fukt': { state: on },
  'climate.kok': { state: 'off', attributes: { current_temperature: 4.1 } },
  'climate.sovrum': { state: 'heat', attributes: { current_temperature: 4.6, temperature: 7 } },
  'climate.vardagsrum': { state: 'heat', attributes: { current_temperature: 5, temperature: 5 } },
  'sensor.kok_rh': { state: '54.1' },
  'sensor.sovrum_rh': { state: '72' },
  'sensor.vardagsrum_rh': { state: 'unavailable' },
});
const settings = {
  toggleEntityId: 'input_boolean.fukt',
  rooms: [
    { name: 'Kök', climateId: 'climate.kok', humidityId: 'sensor.kok_rh' },
    { name: 'Stora sovrummet', climateId: 'climate.sovrum', humidityId: 'sensor.sovrum_rh' },
    { name: 'Vardagsrum', climateId: 'climate.vardagsrum', humidityId: 'sensor.vardagsrum_rh' },
  ],
};

describe('humidity heating', () => {
  it('reads each room from its heater: resting, heating, or frost guard', () => {
    expect(
      humidityHeatRooms(entities(), settings.rooms).map((room) => [
        room.name,
        room.state,
        room.humidity,
      ])
    ).toEqual([
      ['Kök', 'resting', 54.1],
      ['Stora sovrummet', 'heating', 72],
      ['Vardagsrum', 'safe', null],
    ]);
  });

  it("shows the room sensor's temperature, not the heater's own", () => {
    const rooms = [
      { ...settings.rooms[0], temperatureId: 'sensor.kok_temp' },
      { ...settings.rooms[1], temperatureId: 'sensor.saknas' },
    ];
    const all = { ...entities(), 'sensor.kok_temp': { state: '-2.1' } };
    expect(humidityHeatRooms(all, rooms).map((room) => room.temperature)).toEqual([-2.1, 4.6]);
  });

  it('shows the rooms when on, and switches off', () => {
    render(
      <HumidityHeatCard cardId="h" entities={entities()} conn={{}} settings={settings} t={t} />
    );
    expect(screen.getByText('Värmer över 70 %, slutar under 65 %')).toBeTruthy();
    const rows = screen.getAllByTestId('humidity-heat-room');
    expect(rows.map((row) => row.getAttribute('data-state'))).toEqual([
      'resting',
      'heating',
      'safe',
    ]);
    expect(rows[1].textContent).toContain('72 %');
    expect(rows[2].textContent).toContain('Givaren svarar inte');
    fireEvent.click(screen.getByRole('switch', { name: 'Fuktstyrd värme' }));
    expect(callService).toHaveBeenCalledWith({}, 'input_boolean', 'turn_off', {
      entity_id: 'input_boolean.fukt',
    });
    expect(screen.queryAllByTestId('humidity-heat-room')).toHaveLength(0);
  });

  it('shows only the switch when off', () => {
    render(
      <HumidityHeatCard cardId="h" entities={entities('off')} conn={{}} settings={settings} t={t} />
    );
    expect(screen.getByText('Av – elementen håller 5 °C')).toBeTruthy();
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
    expect(screen.queryAllByTestId('humidity-heat-room')).toHaveLength(0);
  });

  it('is hidden without its switch entity', () => {
    render(<HumidityHeatCard cardId="h" entities={{}} conn={{}} settings={settings} t={t} />);
    expect(screen.queryByTestId('humidity-heat-card')).toBeNull();
  });
});
