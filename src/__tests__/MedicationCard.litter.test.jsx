import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MedicationCard, { daysSinceDatetime } from '../components/cards/MedicationCard';

const litter = (year, month, day) => ({
  state: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')} 08:00:00`,
  attributes: { has_date: true, has_time: true, year, month, day },
});

const baseEntities = {
  'input_number.inhalator_doser_kvar': { state: '80', attributes: { min: 0, max: 125 } },
  'input_boolean.sparven_medicin_morgon': { state: 'on', attributes: {} },
  'input_boolean.sparven_medicin_kvall': { state: 'off', attributes: {} },
};

const snooze = (year, month, day) => ({
  state: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  attributes: { has_date: true, has_time: false, year, month, day },
});

const renderCard = (litterEntity, settings = {}, extra = {}) => {
  const callService = vi.fn().mockResolvedValue(undefined);
  render(
    <MedicationCard
      cardId="medication_card_1"
      settings={{
        entityIds: Object.keys(baseEntities),
        litterEntityId: 'input_datetime.kattlada_senast_tomd',
        ...settings,
      }}
      entities={{ ...baseEntities, 'input_datetime.kattlada_senast_tomd': litterEntity, ...extra }}
      callService={callService}
      dragProps={{}}
      controls={null}
      cardStyle={{}}
      editMode={false}
    />
  );
  return callService;
};

describe('daysSinceDatetime', () => {
  it('counts calendar days, not hours', () => {
    const now = new Date(2026, 11, 9, 0, 30);
    expect(daysSinceDatetime(litter(2026, 12, 8), now)).toBe(1);
    expect(daysSinceDatetime(litter(2026, 12, 9), now)).toBe(0);
    expect(daysSinceDatetime(litter(2026, 11, 30), now)).toBe(9);
  });

  it('falls back to the state text and gives null without a date', () => {
    const now = new Date(2026, 11, 9, 12);
    expect(daysSinceDatetime({ state: '2026-12-07 22:00:00', attributes: {} }, now)).toBe(2);
    expect(daysSinceDatetime({ state: 'unknown', attributes: {} }, now)).toBeNull();
  });
});

describe('MedicationCard litter box', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 9, 18, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('stays quiet the day after it was emptied', () => {
    renderCard(litter(2026, 12, 8));
    expect(screen.queryByTestId('medication-litter-due')).toBeNull();
  });

  it('asks for it after two days and marks it emptied on tap', () => {
    const callService = renderCard(litter(2026, 12, 7), {
      litterScriptId: 'script.kattlada_tomd',
    });
    const due = screen.getByTestId('medication-litter-due');
    expect(due).toHaveTextContent('Töm kattlådan');
    expect(due).toHaveTextContent('2 dagar sedan');
    // The doses keep their own row.
    expect(screen.getByTestId('medication-dose-actions').children).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Kattlådan tömd nu' }));
    expect(callService).toHaveBeenCalledWith('script', 'turn_on', {
      entity_id: 'script.kattlada_tomd',
    });
  });

  it('can be marked emptied from the menu at any time', () => {
    const callService = renderCard(litter(2026, 12, 9));
    fireEvent.click(screen.getByRole('button', { name: 'Fler val för medicinen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kattlådan tömd nu' }));
    expect(callService).toHaveBeenCalledWith(
      'input_datetime',
      'set_datetime',
      expect.objectContaining({ entity_id: 'input_datetime.kattlada_senast_tomd' })
    );
  });

  it('can be put off until tomorrow, and stays away until then', () => {
    const settings = {
      litterSnoozeEntityId: 'input_datetime.kattlada_snoozad_till',
      litterSnoozeScriptId: 'script.kattlada_snooza',
    };
    const callService = renderCard(litter(2026, 12, 7), settings, {
      'input_datetime.kattlada_snoozad_till': snooze(2026, 12, 9),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Påminn om kattlådan i morgon' }));
    expect(callService).toHaveBeenCalledWith('script', 'turn_on', {
      entity_id: 'script.kattlada_snooza',
    });
  });

  it('hides the litter row while it is snoozed', () => {
    renderCard(
      litter(2026, 12, 7),
      { litterSnoozeEntityId: 'input_datetime.kattlada_snoozad_till' },
      { 'input_datetime.kattlada_snoozad_till': snooze(2026, 12, 10) }
    );
    expect(screen.queryByTestId('medication-litter-due')).toBeNull();
  });

  it('shows nothing about the litter box when no helper is set', () => {
    renderCard(litter(2026, 12, 1), { litterEntityId: undefined });
    expect(screen.queryByTestId('medication-litter-due')).toBeNull();
  });
});
