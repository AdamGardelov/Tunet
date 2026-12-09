import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import {
  findCurrentPriceIndex,
  nordpoolSourceOf,
  priceStatsForDay,
  pricesFromAttributes,
  pricesFromServiceResponse,
} from '../utils/nordpoolPrices';

vi.mock('../contexts', () => ({ useHomeAssistantMeta: () => ({ haConfig: {} }) }));

const { default: GenericNordpoolCard } = await import('../components/cards/GenericNordpoolCard');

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
});
