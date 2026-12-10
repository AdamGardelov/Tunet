import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import {
  cheapestWindow,
  findCurrentPriceIndex,
  startsWithinHours,
  nordpoolSourceOf,
  priceStatsForDay,
  pricesFromAttributes,
  pricesFromServiceResponse,
} from '../utils/nordpoolPrices';

vi.mock('../contexts', () => ({ useHomeAssistantMeta: () => ({ haConfig: {} }) }));

const { default: GenericNordpoolCard, runCost } =
  await import('../components/cards/GenericNordpoolCard');

const quarter = (iso, price) => {
  const start = new Date(iso);
  return {
    start: start.toISOString(),
    end: new Date(start.getTime() + 15 * 60 * 1000).toISOString(),
    price,
  };
};

describe('nordpool prices', () => {
  it('reads the built-in integration per MWh as per kWh', () => {
    const prices = pricesFromServiceResponse(
      { response: { SE3: [quarter('2026-12-09T10:00:00Z', 1583.13)] } },
      'SE3'
    );
    expect(prices).toHaveLength(1);
    expect(prices[0].value).toBeCloseTo(1.58313);
  });

  it('finds the quarter that covers now', () => {
    const prices = pricesFromServiceResponse(
      {
        SE3: [
          quarter('2026-12-09T10:00:00Z', 1000),
          quarter('2026-12-09T10:15:00Z', 2000),
          quarter('2026-12-09T10:30:00Z', 3000),
        ],
      },
      'SE3'
    );
    expect(findCurrentPriceIndex(prices, new Date('2026-12-09T10:20:00Z'))).toBe(1);
    expect(findCurrentPriceIndex(prices, new Date('2026-12-09T11:00:00Z'))).toBe(-1);
  });

  it('spreads the add-on hourly list over the local day', () => {
    const now = new Date(2026, 11, 9, 14, 30);
    const today = Array.from({ length: 24 }, (_, hour) => hour);
    const prices = pricesFromAttributes({ attributes: { today } }, now);
    expect(prices).toHaveLength(24);
    expect(prices[findCurrentPriceIndex(prices, now)].value).toBe(14);
  });

  it('uses the add-on raw list with tomorrow only once valid', () => {
    const raw = [{ start: '2026-12-09T10:00:00Z', end: '2026-12-09T11:00:00Z', value: 1.2 }];
    const tomorrow = [{ start: '2026-12-10T10:00:00Z', end: '2026-12-10T11:00:00Z', value: 2 }];
    expect(
      pricesFromAttributes({ attributes: { raw_today: raw, raw_tomorrow: tomorrow } })
    ).toHaveLength(1);
    expect(
      pricesFromAttributes({
        attributes: { raw_today: raw, raw_tomorrow: tomorrow, tomorrow_valid: true },
      })
    ).toHaveLength(2);
  });

  it('keeps the day statistics to today', () => {
    const now = new Date(2026, 11, 9, 12);
    const at = (day, hour, value) => {
      const start = new Date(2026, 11, day, hour);
      return {
        start: start.toISOString(),
        end: new Date(start.getTime() + 3600000).toISOString(),
        value,
      };
    };
    const stats = priceStatsForDay([at(9, 1, 1), at(9, 2, 3), at(10, 1, 9)], now);
    expect(stats).toEqual({ min: 1, max: 3, avg: 2 });
  });

  it('reads area and currency of a built-in sensor', () => {
    expect(
      nordpoolSourceOf(
        { platform: 'nordpool', unique_id: 'SE3-current_price', config_entry_id: 'abc' },
        { attributes: { unit_of_measurement: 'SEK/kWh' } }
      )
    ).toEqual({ configEntryId: 'abc', area: 'SE3', currency: 'SEK' });
    expect(nordpoolSourceOf({ platform: 'template' }, {})).toBeNull();
  });

  it('shows the built-in price on the card', async () => {
    const now = new Date();
    now.setSeconds(0, 0);
    const start = new Date(now);
    start.setMinutes(Math.floor(now.getMinutes() / 15) * 15);
    const conn = {
      sendMessagePromise: vi.fn(async (msg) => {
        if (msg.type === 'config/entity_registry/get') {
          return { platform: 'nordpool', unique_id: 'SE3-current_price', config_entry_id: 'e1' };
        }
        return { response: { SE3: [quarter(start.toISOString(), 1234)] } };
      }),
    };
    render(
      <GenericNordpoolCard
        cardId="nordpool_card_1"
        entity={{
          entity_id: 'sensor.nord_pool_se3_aktuellt_pris',
          state: '9.99',
          attributes: { unit_of_measurement: 'SEK/kWh', friendly_name: 'Elpris' },
        }}
        conn={conn}
        settings={{ currency: 'kr' }}
        t={(key) => key}
      />
    );
    await waitFor(() => expect(screen.getAllByText('1.23').length).toBeGreaterThan(0));
    const call = conn.sendMessagePromise.mock.calls.find(([m]) => m.type === 'call_service')[0];
    expect(call.service_data).toMatchObject({ config_entry: 'e1', areas: 'SE3', currency: 'SEK' });
  });

  it('tries again when the first read fails', async () => {
    const now = new Date();
    now.setSeconds(0, 0);
    const start = new Date(now);
    start.setMinutes(Math.floor(now.getMinutes() / 15) * 15);
    let down = true;
    const conn = {
      sendMessagePromise: vi.fn(async (msg) => {
        if (down) throw new Error('reconnecting');
        if (msg.type === 'config/entity_registry/get') {
          return { platform: 'nordpool', unique_id: 'SE3-current_price', config_entry_id: 'e1' };
        }
        return { response: { SE3: [quarter(start.toISOString(), 1234)] } };
      }),
    };
    render(
      <GenericNordpoolCard
        cardId="nordpool_card_1"
        entity={{
          entity_id: 'sensor.nord_pool_se3_aktuellt_pris',
          state: '9.99',
          attributes: { unit_of_measurement: 'SEK/kWh', friendly_name: 'Elpris' },
        }}
        conn={conn}
        settings={{ currency: 'kr' }}
        t={(key) => key}
      />
    );
    await waitFor(() => expect(conn.sendMessagePromise).toHaveBeenCalled());
    expect(screen.queryAllByText('1.23')).toHaveLength(0);
    // Back in the app with the connection up: the prices come in.
    down = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(screen.getAllByText('1.23').length).toBeGreaterThan(0));
  });

  const hourly = (values, day = 9) =>
    values.map((value, hour) => {
      const start = new Date(2026, 11, day, hour);
      return {
        start: start.toISOString(),
        end: new Date(start.getTime() + 3600000).toISOString(),
        value,
      };
    });

  it('finds the cheapest run that fits in the known prices', () => {
    const prices = hourly([5, 5, 1, 1, 5, 2, 2, 2, 5]);
    const best = cheapestWindow(prices, 2, { now: new Date(2026, 11, 9, 0, 30) });
    expect(best.start).toEqual(new Date(2026, 11, 9, 2));
    expect(best.avg).toBe(1);
    expect(cheapestWindow(prices, 3, { now: new Date(2026, 11, 9, 0, 30) }).start).toEqual(
      new Date(2026, 11, 9, 5)
    );
    expect(cheapestWindow(prices, 20, { now: new Date(2026, 11, 9, 0, 30) })).toBeNull();
  });

  it('may start now, part way into a price', () => {
    const best = cheapestWindow(hourly([1, 1, 9, 9]), 1.5, { now: new Date(2026, 11, 9, 0, 20) });
    expect(best.startsNow).toBe(true);
    expect(best.end).toEqual(new Date(2026, 11, 9, 1, 50));
  });

  it('keeps runs to their start hours, also past midnight', () => {
    const prices = hourly([1, 1, 1, 9, 9, 9, 9, 9, 3, 3, 3, 9]);
    const best = cheapestWindow(prices, 2.5, {
      now: new Date(2026, 11, 9, 0, 0),
      from: '07:00',
      until: '20:00',
    });
    expect(best.start).toEqual(new Date(2026, 11, 9, 8));
    expect(startsWithinHours(new Date(2026, 11, 9, 23), '22:00', '06:00')).toBe(true);
    expect(startsWithinHours(new Date(2026, 11, 9, 12), '22:00', '06:00')).toBe(false);
  });

  it('shows when to run each machine on the card', () => {
    const now = new Date();
    const start = new Date(now);
    start.setMinutes(0, 0, 0);
    const prices = Array.from({ length: 30 }, (_, i) => {
      const from = new Date(start.getTime() + i * 3600000);
      return {
        start: from.toISOString(),
        end: new Date(from.getTime() + 3600000).toISOString(),
        value: i >= 10 && i < 14 ? 0.5 : 2,
      };
    });
    render(
      <GenericNordpoolCard
        cardId="nordpool_card_2"
        entity={{ entity_id: 'sensor.nordpool_x', state: '2', attributes: { raw_today: prices } }}
        settings={{
          currency: 'kr',
          runSuggestions: [{ id: 'disk', name: 'Disk', icon: 'utensils', hours: 4 }],
        }}
        t={(key) => key}
      />
    );
    const row = screen.getByTestId('nordpool-run');
    const clock = (d) =>
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const runStart = new Date(start.getTime() + 10 * 3600000);
    expect(row.textContent).toContain('Disk');
    expect(row.textContent).toContain(
      `${clock(runStart)}–${clock(new Date(runStart.getTime() + 4 * 3600000))}`
    );
    expect(row.textContent).toContain('0.50 kr');
  });

  it('prices a run from its energy, with any fixed extra per kWh', () => {
    const window = { avg: 1.2 };
    expect(runCost({ kwh: 0.8 }, window)).toBeCloseTo(0.96);
    expect(runCost({ kwh: 0.8 }, window, 0.8)).toBeCloseTo(1.6);
    expect(runCost({}, window)).toBeNull();
  });

  it('picks a delay the machine can be set to', () => {
    const prices = hourly([5, 5, 5, 1, 1, 5, 5, 5]);
    const now = new Date(2026, 11, 9, 0, 20);
    const best = cheapestWindow(prices, 2, { now, step: 1 });
    expect(best.delayHours).toBe(3);
    expect(best.start).toEqual(new Date(2026, 11, 9, 3, 20));
    const half = cheapestWindow(prices, 2, { now, step: 0.5 });
    expect(half.delayHours).toBe(2.5);
    expect(half.avg).toBeCloseTo(4 / 3);
    expect(cheapestWindow(prices, 2, { now, step: 1, maxDelay: 1 }).delayHours).toBe(1);
  });

  it('shows the delay to set on the machine', () => {
    const now = new Date();
    const start = new Date(now);
    start.setMinutes(0, 0, 0);
    const prices = Array.from({ length: 30 }, (_, i) => {
      const from = new Date(start.getTime() + i * 3600000);
      return {
        start: from.toISOString(),
        end: new Date(from.getTime() + 3600000).toISOString(),
        value: i >= 6 && i < 12 ? 0.5 : 2,
      };
    });
    render(
      <GenericNordpoolCard
        cardId="nordpool_card_3"
        entity={{ entity_id: 'sensor.nordpool_x', state: '2', attributes: { raw_today: prices } }}
        settings={{ runSuggestions: [{ id: 'disk', name: 'Disk', hours: 4, step: 1 }] }}
        t={(key) => ({ 'nordpool.run.delay': 'Fördröj {hours} h' })[key] || key}
      />
    );
    expect(screen.getByTestId('nordpool-run-delay').textContent).toBe('Fördröj 6 h');
  });
});
