import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import EnergyMonthCard, { energyMonthRows } from '../components/cards/EnergyMonthCard';

const sv = {
  'energyMonth.title': 'Elförbrukning',
  'energyMonth.soFar': '{month}, hittills',
  'energyMonth.previous': '{month}: {value}',
  'energyMonth.empty': 'Lägg till månadsmätare i kortets inställningar',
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
