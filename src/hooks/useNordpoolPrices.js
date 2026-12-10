import { useEffect, useMemo, useState } from 'react';
import {
  findCurrentPriceIndex,
  hasAttributePrices,
  localDateKey,
  nordpoolSourceOf,
  priceStatsForDay,
  pricesFromAttributes,
  pricesFromServiceResponse,
} from '../utils/nordpoolPrices';

const REFRESH_MS = 30 * 60 * 1000;
const TICK_MS = 60 * 1000;
const RETRY_MS = 30 * 1000;

async function fetchDay(conn, source, date) {
  const res = await conn.sendMessagePromise({
    type: 'call_service',
    domain: 'nordpool',
    service: 'get_prices_for_date',
    service_data: {
      config_entry: source.configEntryId,
      date,
      areas: source.area,
      ...(source.currency ? { currency: source.currency } : {}),
    },
    return_response: true,
  });
  return pricesFromServiceResponse(res, source.area);
}

/**
 * Today's and, once published, tomorrow's prices for a Nordpool sensor, with
 * the price that applies now.
 */
export default function useNordpoolPrices(entity, conn) {
  const [now, setNow] = useState(() => new Date());
  const [fetched, setFetched] = useState([]);
  const entityId = entity?.entity_id;
  const fromAttributes = hasAttributePrices(entity);
  const today = localDateKey(now);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (fromAttributes || !entityId || !conn?.sendMessagePromise) return undefined;
    let cancelled = false;
    let retry = null;
    let have = false;
    const read = async () => {
      clearTimeout(retry);
      try {
        const entry = await conn.sendMessagePromise({
          type: 'config/entity_registry/get',
          entity_id: entityId,
        });
        const source = nordpoolSourceOf(entry, entity);
        if (!source) return;
        const day = new Date();
        const next = new Date(day);
        next.setDate(next.getDate() + 1);
        const [todays, tomorrows] = await Promise.all([
          fetchDay(conn, source, localDateKey(day)),
          // Tomorrow's prices come out around 13:00; before that the call fails.
          fetchDay(conn, source, localDateKey(next)).catch(() => []),
        ]);
        if (cancelled) return;
        have = todays.length > 0;
        setFetched([...todays, ...tomorrows]);
      } catch {
        // Keep what we had; the card falls back to the sensor's own state.
      }
      // A failed first read (say, while the connection comes back) would
      // otherwise leave the card without a graph until the next refresh.
      if (!cancelled && !have) retry = setTimeout(read, RETRY_MS);
    };
    // Coming back to the app is a good moment to try again.
    const onVisible = () => {
      if (!have && document.visibilityState === 'visible') read();
    };
    read();
    const timer = setInterval(read, REFRESH_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // The entity object changes on every state update; refetch per day instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conn, entityId, fromAttributes, today]);

  return useMemo(() => {
    const fullPriceData = fromAttributes ? pricesFromAttributes(entity, now) : fetched;
    const currentPriceIndex = findCurrentPriceIndex(fullPriceData, now);
    const stateValue = Number.parseFloat(entity?.state);
    const currentPrice =
      currentPriceIndex >= 0
        ? fullPriceData[currentPriceIndex].value
        : Number.isFinite(stateValue)
          ? stateValue
          : 0;
    return {
      fullPriceData,
      currentPriceIndex,
      currentPrice,
      priceStats: priceStatsForDay(fullPriceData, now),
    };
  }, [entity, fetched, fromAttributes, now]);
}
