import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Screensaver from '../components/ui/Screensaver';
import { applySnapshot } from '../services/snapshot';
import { isNightTime, normalizeScreensaver } from '../utils/screensaver';

const config = { screensaver: normalizeScreensaver(null), language: 'sv' };
vi.mock('../contexts', () => ({ useConfig: () => config }));

const t = (key) =>
  ({ 'screensaver.wake': 'Tryck för att väcka', 'weather.condition.cloudy': 'Molnigt' })[key] ??
  key;
const entities = {
  'weather.forecast_hem': {
    entity_id: 'weather.forecast_hem',
    state: 'cloudy',
    attributes: { temperature: 2.6 },
  },
};

describe('screensaver settings', () => {
  it('cleans what is stored and knows the night window across midnight', () => {
    expect(normalizeScreensaver({ enabled: true, afterMinutes: 0, nightFrom: 30 })).toEqual({
      enabled: true,
      afterMinutes: 5,
      nightFrom: 22,
      nightTo: 6,
    });
    const at = (h) => new Date(2026, 11, 17, h, 30);
    expect([at(21), at(22), at(3), at(6)].map((d) => isNightTime(d, 22, 6))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(isNightTime(at(12), 9, 17)).toBe(true);
    expect(isNightTime(at(12), 7, 7)).toBe(false);
  });

  it('comes with the profile', () => {
    const setScreensaver = vi.fn();
    applySnapshot(
      { layout: {}, appearance: { screensaver: { enabled: true, afterMinutes: 3 } } },
      { setScreensaver }
    );
    expect(setScreensaver).toHaveBeenCalledWith({ enabled: true, afterMinutes: 3 });
    expect(JSON.parse(localStorage.getItem('tunet_screensaver'))).toEqual({
      enabled: true,
      afterMinutes: 3,
      nightFrom: 22,
      nightTo: 6,
    });
  });
});

describe('screensaver', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17, 14, 5));
    config.screensaver = normalizeScreensaver({ enabled: true, afterMinutes: 2 });
  });
  afterEach(() => vi.useRealTimers());

  it('shows the clock and weather after the minutes without a touch', () => {
    render(<Screensaver entities={entities} t={t} />);
    act(() => vi.advanceTimersByTime(60 * 1000));
    fireEvent.pointerDown(document);
    act(() => vi.advanceTimersByTime(90 * 1000));
    expect(screen.queryByTestId('screensaver')).toBeNull();
    act(() => vi.advanceTimersByTime(30 * 1000));
    expect(screen.getByTestId('screensaver').dataset.night).toBe('false');
    expect(screen.getByTestId('screensaver-time').textContent).toBe('14:08');
    expect(screen.getByTestId('screensaver-weather').textContent).toBe('3°  ·  Molnigt');
  });

  it('is dimmed without weather at night', () => {
    vi.setSystemTime(new Date(2026, 11, 17, 23, 10));
    render(<Screensaver entities={entities} t={t} />);
    act(() => vi.advanceTimersByTime(2 * 60 * 1000));
    expect(screen.getByTestId('screensaver').dataset.night).toBe('true');
    expect(screen.queryByTestId('screensaver-weather')).toBeNull();
  });

  it('wakes on a tap that does not reach the dashboard', () => {
    const behind = vi.fn();
    document.addEventListener('click', behind);
    render(<Screensaver entities={entities} t={t} />);
    act(() => vi.advanceTimersByTime(2 * 60 * 1000));
    fireEvent.click(screen.getByRole('button', { name: 'Tryck för att väcka' }));
    expect(screen.queryByTestId('screensaver')).toBeNull();
    expect(behind).not.toHaveBeenCalled();
    document.removeEventListener('click', behind);
  });

  it('stays away when turned off', () => {
    config.screensaver = normalizeScreensaver({ enabled: false });
    render(<Screensaver entities={entities} t={t} />);
    act(() => vi.advanceTimersByTime(60 * 60 * 1000));
    expect(screen.queryByTestId('screensaver')).toBeNull();
  });
});
