import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PlantsCard, { plantRows } from '../components/cards/PlantsCard';
import sv from '../i18n/sv.json';

const t = (key) => sv[key] ?? key;

const entities = (sun = 'above_horizon') => ({
  'sun.sun': { state: sun },
  'sensor.monstera_moisture': { state: '41' },
  'sensor.monstera_conductivity': { state: '700' },
  'sensor.monstera_illuminance': { state: '2400' },
  'sensor.basilika_moisture': { state: '12' },
  'sensor.fikus_moisture': { state: '34' },
  'sensor.fikus_conductivity': { state: '280' },
  'sensor.pilea_moisture': { state: 'unavailable' },
  'sensor.ranka_moisture': { state: '30' },
  'sensor.ranka_illuminance': { state: '0' },
});
const items = [
  {
    name: 'Monstera',
    room: 'Vardagsrum',
    moistureEntityId: 'sensor.monstera_moisture',
    conductivityEntityId: 'sensor.monstera_conductivity',
    illuminanceEntityId: 'sensor.monstera_illuminance',
  },
  { name: 'Basilika', moistureEntityId: 'sensor.basilika_moisture', minMoisture: 25 },
  {
    name: 'Fikus',
    moistureEntityId: 'sensor.fikus_moisture',
    conductivityEntityId: 'sensor.fikus_conductivity',
  },
  { name: 'Pilea', moistureEntityId: 'sensor.pilea_moisture' },
  {
    name: 'Gullranka',
    moistureEntityId: 'sensor.ranka_moisture',
    illuminanceEntityId: 'sensor.ranka_illuminance',
  },
];

describe('plants', () => {
  it('puts the plants that need something first', () => {
    expect(plantRows(entities(), items).map((row) => [row.name, row.status])).toEqual([
      ['Basilika', 'thirsty'],
      ['Pilea', 'offline'],
      ['Fikus', 'food'],
      ['Gullranka', 'dark'],
      ['Monstera', 'ok'],
    ]);
  });

  it('does not call a plant too dark at night', () => {
    const ranka = plantRows(entities('below_horizon'), items).find((r) => r.name === 'Gullranka');
    expect(ranka.status).toBe('ok');
    expect(ranka.lightOk).toBe(null);
  });

  it('shows a tile per plant and how many need something', () => {
    render(<PlantsCard cardId="plants" entities={entities()} settings={{ items }} t={t} />);
    expect(screen.getByText('4 av 5 behöver något')).toBeTruthy();
    const tiles = screen.getAllByTestId('plant-tile');
    expect(tiles.map((tile) => tile.getAttribute('data-status'))).toEqual([
      'thirsty',
      'offline',
      'food',
      'dark',
      'ok',
    ]);
    expect(screen.getByText('Behöver vatten')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Jordfukt 12 %' })).toBeTruthy();
  });

  it('can show fixed values instead of sensors', () => {
    const rows = plantRows({}, [
      { name: 'Timjan', moisture: 30, illuminance: 20000, conductivity: 200, minLight: 3000 },
    ]);
    expect(rows[0]).toMatchObject({ moisture: 30, lightOk: true, foodOk: false, status: 'food' });
  });

  it('picks an icon from the setting or the name', () => {
    const rows = plantRows({}, [
      { name: 'Min monstera', moisture: 40 },
      { name: 'Okänd', moisture: 40, icon: 'timjan' },
      { name: 'Kaktus', moisture: 40 },
    ]);
    expect(rows.map((row) => row.icon)).toEqual(['monstera', 'timjan', null]);
  });

  it('says so when there are no plants yet', () => {
    render(<PlantsCard cardId="plants" entities={{}} settings={{}} t={t} />);
    expect(screen.getByText('Inga växter än')).toBeTruthy();
    expect(screen.queryAllByTestId('plant-tile')).toHaveLength(0);
  });

  it('on the home page, says what the plants need and opens the plants page', () => {
    const onOpen = vi.fn();
    render(
      <PlantsCard
        cardId="plants_home"
        entities={entities()}
        settings={{ layout: 'alert' }}
        items={items}
        onOpen={onOpen}
        t={t}
      />
    );
    expect(screen.getByText('Behöver vatten: Basilika')).toBeTruthy();
    expect(screen.getByText('Behöver näring: Fikus')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Visa blommor' }));
    expect(onOpen).toHaveBeenCalled();
  });

  it('on the home page, stays away while all plants do well', () => {
    render(
      <PlantsCard
        cardId="plants_home"
        entities={{}}
        settings={{ layout: 'alert' }}
        items={[{ name: 'Monstera', moisture: 40 }]}
        t={t}
      />
    );
    expect(screen.queryByTestId('plants-alert')).toBeNull();
  });

  it('opens a plant to show all its readings, under its row', () => {
    render(
      <PlantsCard
        cardId="plants"
        entities={{}}
        settings={{
          items: [
            {
              name: 'Monstera',
              moisture: 41,
              illuminance: 2400,
              conductivity: 720,
              temperature: 21.5,
              battery: 88,
            },
            { name: 'Fikus', moisture: 34, conductivity: 260 },
            { name: 'Pilea', moisture: 47 },
          ],
        }}
        t={t}
      />
    );
    expect(screen.queryByTestId('plant-details')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Visa detaljer för Monstera' }));
    const details = screen.getByTestId('plant-details');
    expect(details).toHaveTextContent('Bra: 15–60 %');
    expect(details).toHaveTextContent('2 400 lx');
    expect(details).toHaveTextContent('21,5°');
    expect(screen.getAllByTestId('plant-metric')).toHaveLength(5);
    // Fikus (needs food) and Monstera share the first row; the details follow it.
    const list = details.parentElement;
    expect([...list.children].indexOf(details)).toBe(2);
    fireEvent.click(screen.getByRole('button', { name: 'Stäng' }));
    expect(screen.queryByTestId('plant-details')).toBeNull();
  });
});
