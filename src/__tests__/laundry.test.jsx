import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import LaundryCard from '../components/cards/LaundryCard';
import { callService } from '../services/haClient';
import { discoverLaundryMachines, formatDuration, laundryStatus } from '../utils/laundry';

vi.mock('../services/haClient', () => ({ callService: vi.fn(() => Promise.resolve()) }));

const sv = {
  'laundry.title': 'Tvätt',
  'laundry.washing': 'Tvättar',
  'laundry.drying': 'Torkar',
  'laundry.done': 'Klar – dags att tömma',
  'laundry.doneAt': 'klar {time}',
  'laundry.since': 'sedan {time}',
  'laundry.emptied': 'Tömd',
  'laundry.emptiedLabel': '{name} tömd',
  'laundry.empty': 'Syns när tvättmaskinen eller torktumlaren går',
};
const t = (key) => sv[key] ?? key;

const at = (h, m) => new Date(2026, 11, 11, h, m).getTime();
const machine = (id, name, status, { start, done, kwh } = {}) => ({
  [`input_select.${id}_status`]: {
    entity_id: `input_select.${id}_status`,
    state: status,
    attributes: { options: ['idle', 'running', 'done'], friendly_name: `${name} status` },
  },
  [`input_datetime.${id}_start`]: {
    state: 'x',
    attributes: { timestamp: start ? start / 1000 : 0 },
  },
  [`input_datetime.${id}_klar`]: { state: 'x', attributes: { timestamp: done ? done / 1000 : 0 } },
  [`input_number.${id}_kwh`]: { state: String(kwh ?? 0) },
});

const renderCard = (entities, props = {}) =>
  render(
    <LaundryCard cardId="laundry" entities={entities} conn={{}} settings={{}} t={t} {...props} />
  );

describe('laundry status', () => {
  it('finds machines from their status helpers', () => {
    const entities = {
      ...machine('tvattmaskin', 'Tvättmaskin', 'idle'),
      ...machine('torktumlare', 'Torktumlare', 'idle'),
      'input_select.other_status': { state: 'a', attributes: { options: ['a', 'b'] } },
    };
    expect(discoverLaundryMachines(entities)).toEqual([
      { id: 'torktumlare', name: 'Torktumlare' },
      { id: 'tvattmaskin', name: 'Tvättmaskin' },
    ]);
  });

  it('reads state, times and energy', () => {
    const entities = machine('tvattmaskin', 'Tvättmaskin', 'done', {
      start: at(7, 50),
      done: at(9, 21),
      kwh: 0.94,
    });
    const [washer] = laundryStatus(entities, [{ id: 'tvattmaskin', name: 'Tvättmaskin' }]);
    expect(washer).toMatchObject({
      state: 'done',
      startedAt: at(7, 50),
      doneAt: at(9, 21),
      kwh: 0.94,
    });
  });

  it('formats run times', () => {
    expect(formatDuration(42 * 60000)).toBe('42 min');
    expect(formatDuration(72 * 60000)).toBe('1 h 12 min');
    expect(formatDuration(120 * 60000)).toBe('2 h');
  });
});

describe('LaundryCard', () => {
  it('is hidden when nothing runs', () => {
    renderCard(machine('tvattmaskin', 'Tvättmaskin', 'idle'));
    expect(screen.queryByTestId('laundry-card')).toBeNull();
  });

  it('shows a running washer with its time', () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(8, 32));
    renderCard(machine('tvattmaskin', 'Tvättmaskin', 'running', { start: at(7, 50) }));
    expect(screen.getByText('Tvättar')).toBeTruthy();
    expect(screen.getByText('42 min')).toBeTruthy();
    expect(screen.getByText('sedan 07:50')).toBeTruthy();
    vi.useRealTimers();
  });

  it('shows a done washer with energy and cost, and empties it', () => {
    const entities = {
      ...machine('tvattmaskin', 'Tvättmaskin', 'done', { done: at(9, 21), kwh: 0.94 }),
      ...machine('torktumlare', 'Torktumlare', 'running', { start: at(9, 30) }),
    };
    renderCard(entities, { settings: { pricePerKwh: 2.2 } });
    expect(screen.getAllByTestId('laundry-machine')).toHaveLength(2);
    expect(screen.getByText('Torkar')).toBeTruthy();
    expect(screen.getByText(/klar 09:21 · 0,94 kWh · 2,07 kr/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tvättmaskin tömd' }));
    expect(callService).toHaveBeenCalledWith({}, 'input_select', 'select_option', {
      entity_id: 'input_select.tvattmaskin_status',
      option: 'idle',
    });
    expect(screen.getAllByTestId('laundry-machine')).toHaveLength(1);
  });

  it('shows a hint in edit mode when nothing runs', () => {
    renderCard(machine('tvattmaskin', 'Tvättmaskin', 'idle'), { editMode: true });
    expect(screen.getByText('Syns när tvättmaskinen eller torktumlaren går')).toBeTruthy();
  });
});
