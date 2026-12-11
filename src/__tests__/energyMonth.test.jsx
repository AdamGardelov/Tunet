import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import EnergyMonthCard, {
  energyLiveRows,
  energyMonthRows,
} from '../components/cards/EnergyMonthCard';

const sv = {
  'energyMonth.title': 'Elförbrukning',
  'energyMonth.soFar': '{month}, hittills',
  'energyMonth.previous': '{month}: {value}',
  'energyMonth.empty': 'Lägg till månadsmätare i kortets inställningar',
  'energyMonth.now': 'Just nu',
};
const t = (key) => sv[key] ?? key;

const meter = (id, kwh, last = 0) => ({
  [id]: { entity_id: id, state: String(kwh), attributes: { last_period: String(last) } },
});
const entities = {
  ...meter('sensor.tvatt_manad', 6.8, 7.5),
  ...meter('sensor.tork_manad', 20.4, 25),
  ...meter('sensor.dator_manad', 36.1, 40.8),
};
const items = [
  { entityId: 'sensor.tvatt_manad', name: 'Tvätt' },
  { entityId: 'sensor.tork_manad', name: 'Tork' },
  { entityId: 'sensor.dator_manad', name: 'Dator' },
];
const DEC = new Date(2026, 11, 11).getTime();

describe('energy month', () => {
  it('sorts meters by this month’s use', () => {
    expect(energyMonthRows(entities, items).map((row) => row.name)).toEqual([
      'Dator',
      'Tork',
      'Tvätt',
    ]);
  });

  it('treats a meter without a reading as zero', () => {
    const rows = energyMonthRows({ 'sensor.x': { state: 'unknown', attributes: {} } }, [
      { entityId: 'sensor.x', name: 'X' },
    ]);
    expect(rows[0]).toMatchObject({ kwh: 0, known: false });
  });

  it('shows the month total in kronor, last month and a row per meter', () => {
    render(
      <EnergyMonthCard
        cardId="energy_month"
        entities={entities}
        settings={{ items, pricePerKwh: 2.2 }}
        t={t}
        locale="sv-SE"
        now={DEC}
      />
    );
    expect(screen.getByText('December, hittills')).toBeTruthy();
    // 63.3 kWh × 2.20 = 139.26
    expect(screen.getByText(/139,26/)).toBeTruthy();
    // November: 73.3 kWh × 2.20 = 161.26
    expect(screen.getByText('nov: 161,26 kr')).toBeTruthy();
    const rows = screen.getAllByTestId('energy-month-row');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Dator36,1 kWh79,42 kr',
      'Tork20,4 kWh44,88 kr',
      'Tvätt6,8 kWh14,96 kr',
    ]);
    expect(screen.getByTestId('energy-month-bar').getAttribute('aria-label')).toBe(
      'Dator 57 %, Tork 32 %, Tvätt 11 %'
    );
  });

  it('is hidden without meters, but explains itself in edit mode', () => {
    const { rerender } = render(<EnergyMonthCard cardId="e" entities={{}} settings={{}} t={t} />);
    expect(screen.queryByTestId('energy-month-card')).toBeNull();
    rerender(<EnergyMonthCard cardId="e" entities={{}} settings={{}} t={t} editMode />);
    expect(screen.getByText('Lägg till månadsmätare i kortets inställningar')).toBeTruthy();
  });
});

describe('energy right now', () => {
  const live = {
    ...entities,
    'sensor.tvatt_effekt': { state: '1835.4' },
    'sensor.tork_effekt': { state: '0.4' },
    'sensor.dator_effekt': { state: '212' },
  };
  const liveItems = [
    { entityId: 'sensor.tvatt_manad', name: 'Tvätt', powerEntityId: 'sensor.tvatt_effekt' },
    { entityId: 'sensor.tork_manad', name: 'Tork', powerEntityId: 'sensor.tork_effekt' },
    { entityId: 'sensor.dator_manad', name: 'Dator', powerEntityId: 'sensor.dator_effekt' },
  ];

  it('sorts by what each draws now', () => {
    expect(energyLiveRows(live, liveItems).map((row) => [row.name, row.watts])).toEqual([
      ['Tvätt', 1835.4],
      ['Dator', 212],
      ['Tork', 0.4],
    ]);
  });

  it('switches to right now on a tap, and back', () => {
    render(
      <EnergyMonthCard
        cardId="e"
        entities={live}
        settings={{ items: liveItems, pricePerKwh: 2.2 }}
        t={t}
        now={DEC}
      />
    );
    const card = screen.getByTestId('energy-month-card');
    expect(card.getAttribute('data-view')).toBe('month');
    fireEvent.click(card);
    expect(card.getAttribute('data-view')).toBe('live');
    expect(screen.getByText('Just nu')).toBeTruthy();
    expect(
      screen.getAllByTestId('energy-live-row').map((row) => row.textContent.replace(/\s/g, ' '))
    ).toEqual(['Tvätt4,04 kr/h1 835 W', 'Dator0,47 kr/h212 W', 'Tork0,00 kr/h0 W']);
    fireEvent.click(card);
    expect(card.getAttribute('data-view')).toBe('month');
  });

  it('stays on the month without power sensors, and in edit mode', () => {
    render(<EnergyMonthCard cardId="e" entities={entities} settings={{ items }} t={t} now={DEC} />);
    const card = screen.getByTestId('energy-month-card');
    expect(card.getAttribute('role')).toBeNull();
    fireEvent.click(card);
    expect(card.getAttribute('data-view')).toBe('month');
  });
});
