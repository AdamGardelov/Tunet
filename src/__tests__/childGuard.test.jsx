import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { resolveChildGuardEntityId } from '../utils/childGuard';
import { ChildGuardChip } from '../components/ui/ChildGuardControl';

const t = (key) => key;

describe('resolveChildGuardEntityId', () => {
  it('finds the single barnvakt input_boolean', () => {
    const entities = {
      'input_boolean.barnvakt': { state: 'off' },
      'input_boolean.bortalage': { state: 'off' },
    };
    expect(resolveChildGuardEntityId(entities)).toBe('input_boolean.barnvakt');
  });

  it('shows no chip when there is no such switch', () => {
    expect(resolveChildGuardEntityId({ 'input_boolean.bortalage': { state: 'off' } })).toBeNull();
  });
});

describe('ChildGuardChip', () => {
  it('turns the child guard on with one tap, without asking', () => {
    const callService = vi.fn().mockResolvedValue(undefined);
    render(
      <ChildGuardChip
        entityId="input_boolean.barnvakt"
        entity={{ state: 'off' }}
        callService={callService}
        t={t}
      />
    );

    expect(screen.getByText('childGuard.label')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('child-guard-chip'));
    expect(callService).toHaveBeenCalledWith('input_boolean', 'turn_on', {
      entity_id: 'input_boolean.barnvakt',
    });
  });

  it('turns it off with one tap and shows only its icon on the phone', () => {
    const callService = vi.fn().mockResolvedValue(undefined);
    render(
      <ChildGuardChip
        entityId="input_boolean.barnvakt"
        entity={{ state: 'on' }}
        callService={callService}
        t={t}
        compact
      />
    );

    const chip = screen.getByTestId('child-guard-chip');
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(chip.textContent).toBe('');
    expect(chip).toHaveAccessibleName('childGuard.turnOffLabel');
    fireEvent.click(chip);
    expect(callService).toHaveBeenCalledWith('input_boolean', 'turn_off', {
      entity_id: 'input_boolean.barnvakt',
    });
  });
});
