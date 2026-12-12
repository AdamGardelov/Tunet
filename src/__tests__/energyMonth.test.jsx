import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import EnergyMonthCard, {
  energyHistoryRows,
  energyLiveRows,
  energyMonthRows,
  loadMonthlyEnergy,
} from '../components/cards/EnergyMonthCard';

const sv = {
  'energyMonth.title': 'Elförbrukning',
  'energyMonth.soFar': '{month}, hittills',
  'energyMonth.previous': '{month}: {value}',
  'energyMonth.empty': 'Lägg till månadsmätare i kortets inställningar',
  'energyMonth.now': 'Just nu',
  'energyMonth.byMonth': 'Månad för månad',
  'energyMonth.viewDays': 'Dygn',
  'energyMonth.byDay': 'Dygn för dygn',
  'energyMonth.today': 'I dag',
  'energyMonth.yesterday': 'I går',
  'energyMonth.noData': 'Ingen data',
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
    // Folded by default: the legend names the items, a tap shows each.
    expect(screen.queryByTestId('energy-month-row')).toBeNull();
    expect(screen.getByTestId('energy-legend').textContent).toBe('DatorTorkTvätt');
    fireEvent.click(screen.getByTestId('energy-fold'));
    expect(screen.queryByTestId('energy-legend')).toBeNull();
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

  it('switches to right now and back', () => {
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
    fireEvent.click(screen.getByTestId('energy-view-live'));
    expect(card.getAttribute('data-view')).toBe('live');
    expect(screen.getByTestId('energy-view-live').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('energy-fold'));
    expect(
      screen.getAllByTestId('energy-live-row').map((row) => row.textContent.replace(/\s/g, ' '))
    ).toEqual(['Tvätt4,04 kr/h1 835 W', 'Dator0,47 kr/h212 W', 'Tork0,00 kr/h0 W']);
    fireEvent.click(screen.getByTestId('energy-view-month'));
    expect(card.getAttribute('data-view')).toBe('month');
  });

  it('stays on the month without power sensors, and in edit mode', () => {
    render(<EnergyMonthCard cardId="e" entities={entities} settings={{ items }} t={t} now={DEC} />);
    const card = screen.getByTestId('energy-month-card');
    expect(screen.queryByTestId('energy-view-live')).toBeNull();
    expect(card.getAttribute('data-view')).toBe('month');
  });
});

describe('energy month by month', () => {
  const month = (y, m) => new Date(y, m, 1).getTime();
  const stats = {
    'sensor.kok_energi': [
      { start: month(2026, 9), change: 120 },
      { start: month(2026, 10), change: 119.5 },
      { start: month(2026, 11), change: 31.5 },
    ],
    'sensor.sovrum_energi': [
      { start: month(2026, 9), change: 80 },
      { start: month(2026, 10), change: 155 },
      { start: month(2026, 11), change: 38.8 },
    ],
  };
  const conn = {
    sendMessagePromise: vi.fn(async (message) => ({
      [message.statistic_ids[0]]: stats[message.statistic_ids[0]] || [],
    })),
  };
  const cabinItems = [
    { entityId: 'sensor.kok_energi', name: 'Kök' },
    { entityId: 'sensor.sovrum_energi', name: 'Stora sovrummet' },
  ];

  it('reads each month from the statistics', async () => {
    const monthly = await loadMonthlyEnergy(conn, cabinItems, new Date(DEC));
    expect(conn.sendMessagePromise).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'recorder/statistics_during_period', period: 'month' })
    );
    expect(monthly['sensor.kok_energi'][month(2026, 10)]).toBe(119.5);
    expect(energyHistoryRows(cabinItems, monthly).map((row) => row.total)).toEqual([
      70.3, 274.5, 200,
    ]);
    const rows = energyMonthRows({}, cabinItems, monthly, new Date(DEC));
    expect(rows.map((row) => [row.name, row.kwh, row.lastKwh])).toEqual([
      ['Stora sovrummet', 38.8, 155],
      ['Kök', 31.5, 119.5],
    ]);
  });

  it('shows the months on a tap', async () => {
    render(
      <EnergyMonthCard
        cardId="e"
        entities={{}}
        conn={conn}
        settings={{
          title: 'Element i stugan',
          source: 'statistics',
          items: cabinItems,
          pricePerKwh: 3.4,
        }}
        t={t}
        now={DEC}
      />
    );
    const card = await screen.findByTestId('energy-month-card');
    expect(screen.getByText('Element i stugan')).toBeTruthy();
    // 70.3 kWh × 3.40 = 239.02
    expect(screen.getByText(/239,02/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('energy-view-history'));
    await waitFor(() => expect(card.getAttribute('data-view')).toBe('history'));
    expect(screen.getAllByText('Månad för månad').length).toBeGreaterThan(0);
    expect(
      screen.getAllByTestId('energy-history-row').map((row) => row.textContent.replace(/\s/g, ' '))
    ).toEqual([
      'December70,3 kWh239,02 kr',
      'November274,5 kWh933,30 kr',
      'Oktober200 kWh680,00 kr',
    ]);
  });
});

describe('energy day by day', () => {
  const day = (d) => new Date(2026, 11, d).getTime();
  const daily = {
    'sensor.kok_energi': [
      { start: day(12), change: 0 },
      { start: day(11), change: 9.2 },
      { start: day(9), change: 12 },
    ],
    'sensor.sovrum_energi': [
      { start: day(12), change: 0 },
      { start: day(11), change: 12.6 },
      { start: day(9), change: 10.4 },
    ],
  };
  const conn = {
    sendMessagePromise: vi.fn(async (message) => ({
      [message.statistic_ids[0]]:
        message.period === 'day'
          ? daily[message.statistic_ids[0]] || []
          : [{ start: new Date(2026, 11, 1).getTime(), change: 30 }],
    })),
  };
  const cabinItems = [
    { entityId: 'sensor.kok_energi', name: 'Kök' },
    { entityId: 'sensor.sovrum_energi', name: 'Stora sovrummet' },
  ];

  it('shows each day, and days without data', async () => {
    const now = new Date(2026, 11, 12, 10).getTime();
    render(
      <EnergyMonthCard
        cardId="e"
        entities={{}}
        conn={conn}
        settings={{ source: 'statistics', items: cabinItems, pricePerKwh: 2 }}
        t={t}
        now={now}
      />
    );
    fireEvent.click(await screen.findByTestId('energy-view-days'));
    const card = screen.getByTestId('energy-month-card');
    expect(card.getAttribute('data-view')).toBe('days');
    const rows = screen
      .getAllByTestId('energy-day-row')
      .map((row) => row.textContent.replace(/\s/g, ' '));
    expect(rows).toHaveLength(14);
    expect(rows.slice(0, 4)).toEqual([
      'I dag0 kWh0,00 kr',
      'I går21,8 kWh43,60 kr',
      'Tors 10 decIngen data',
      'Ons 9 dec22,4 kWh44,80 kr',
    ]);
  });
});
