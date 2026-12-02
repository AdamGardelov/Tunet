import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { resolveAiringEntityId } from '../utils/airing';
import { AiringChip } from '../components/ui/AiringControl';

const t = (key) => key;

describe('resolveAiringEntityId', () => {
  it('finds the single airing input_boolean', () => {
    expect(
      resolveAiringEntityId({
        'input_boolean.vadring': { state: 'off' },
        'input_boolean.barnvakt': { state: 'off' },
        'automation.vadring_avsluta': { state: 'on' },
      })
    ).toBe('input_boolean.vadring');
  });

  it('ignores words that only contain airing', () => {
    expect(resolveAiringEntityId({ 'input_boolean.pairing_mode': { state: 'off' } })).toBeNull();
  });
});

describe('AiringChip', () => {
  it.each([
    ['off', 'turn_on', 'airing.turnOnLabel'],
    ['on', 'turn_off', 'airing.turnOffLabel'],
  ])('toggles with one tap when %s', (state, service, name) => {
    const callService = vi.fn().mockResolvedValue(undefined);
    render(
      <AiringChip
        entityId="input_boolean.vadring"
        entity={{ state }}
        callService={callService}
        t={t}
      />
    );
    const chip = screen.getByTestId('airing-chip');
    expect(chip.textContent).toBe('');
    expect(chip).toHaveAccessibleName(name);
    fireEvent.click(chip);
    expect(callService).toHaveBeenCalledWith('input_boolean', service, {
      entity_id: 'input_boolean.vadring',
    });
  });
});
