import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FavoriteLightsCard from '../components/cards/FavoriteLightsCard';
import LightsPage from '../components/pages/LightsPage';
import { getAreas } from '../services/haClient';
import {
  FAVORITE_LIGHTS_CARD_ID,
  FAVORITE_LIGHTS_SETTINGS_KEY,
  getFavoriteLightIds,
  toggleFavoriteLight,
} from '../utils/favoriteLights';

vi.mock('../services/haClient', () => ({
  getAreas: vi.fn(),
  getEntityRegistry: vi.fn().mockResolvedValue([]),
}));

const pagesRef = { current: null };
vi.mock('../contexts', () => ({ useOptionalPages: () => pagesRef.current }));

const sv = {
  'lights.favorite': 'Visa {name} på hemfliken',
  'lights.unfavorite': 'Ta bort {name} från hemfliken',
  'lights.favoritesEmpty': 'Stjärnmärk lampor på lampfliken så hamnar de här',
  'lights.openRoom': 'Visa lamporna i {room}',
  'lights.turnOn': 'Tänd',
  'lights.turnOff': 'Släck',
  'lights.on': 'Tänd',
  'lights.off': 'Släckt',
  'lights.noResponse': 'Svarar inte',
};
const t = (key) => sv[key] || key;

/** A tiny stand-in for PageContext that applies writes like the real one. */
const makePages = (home = ['car'], settings = {}) => {
  const pages = {
    pagesConfig: { home },
    cardSettings: settings,
    saveCardSetting: vi.fn((id, setting, value) => {
      pages.cardSettings = {
        ...pages.cardSettings,
        [id]: { ...(pages.cardSettings[id] || {}), [setting]: value },
      };
    }),
    persistConfig: vi.fn((config) => {
      pages.pagesConfig = config;
    }),
  };
  return pages;
};

const lamp = (entityId, name, state = 'on', attributes = {}) => ({
  entity_id: entityId,
  state,
  attributes: {
    friendly_name: name,
    supported_color_modes: ['color_temp'],
    ...(state === 'on' ? { brightness: 128, color_temp_kelvin: 2700 } : {}),
    ...attributes,
  },
});

const entities = {
  'light.hall_hall': {
    entity_id: 'light.hall_hall',
    state: 'on',
    attributes: {
      friendly_name: 'Hall',
      is_hue_group: true,
      hue_type: 'room',
      entity_id: ['light.candle', 'light.tak'],
    },
  },
  'light.candle': lamp('light.candle', 'Hall: Julstjärna'),
  'light.tak': lamp('light.tak', 'Hall: Tak', 'off'),
};

beforeEach(() => {
  getAreas.mockResolvedValue([]);
  pagesRef.current = null;
});

describe('toggleFavoriteLight', () => {
  it('puts the card first on the home page with the first star', () => {
    const pages = makePages(['car', 'weather']);
    expect(toggleFavoriteLight(pages, 'light.candle')).toEqual(['light.candle']);
    expect(pages.pagesConfig.home).toEqual([FAVORITE_LIGHTS_CARD_ID, 'car', 'weather']);
    expect(pages.cardSettings[FAVORITE_LIGHTS_SETTINGS_KEY]).toMatchObject({
      entityIds: ['light.candle'],
      size: 'small',
      colSpan: 'full',
    });
  });

  it('keeps the card where it is while more lamps are starred', () => {
    const pages = makePages(['car', FAVORITE_LIGHTS_CARD_ID], {
      [FAVORITE_LIGHTS_SETTINGS_KEY]: { entityIds: ['light.candle'] },
    });
    toggleFavoriteLight(pages, 'light.tak');
    expect(pages.persistConfig).not.toHaveBeenCalled();
    expect(getFavoriteLightIds(pages.cardSettings)).toEqual(['light.candle', 'light.tak']);
  });

  it('takes the card off the home page with the last star', () => {
    const pages = makePages([FAVORITE_LIGHTS_CARD_ID, 'car'], {
      [FAVORITE_LIGHTS_SETTINGS_KEY]: { entityIds: ['light.candle'] },
    });
    expect(toggleFavoriteLight(pages, 'light.candle')).toEqual([]);
    expect(pages.pagesConfig.home).toEqual(['car']);
  });
});

describe('star on the lights tab', () => {
  it('stars and unstars a lamp in an open room', () => {
    const pages = makePages();
    pagesRef.current = pages;
    const { rerender } = render(
      <LightsPage entities={entities} callService={vi.fn()} conn={{}} t={t} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Visa lamporna i Hall' }));
    const star = screen.getByRole('button', { name: 'Visa Julstjärna på hemfliken' });
    expect(star).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(star);
    expect(getFavoriteLightIds(pages.cardSettings)).toEqual(['light.candle']);

    rerender(<LightsPage entities={{ ...entities }} callService={vi.fn()} conn={{}} t={t} />);
    const starred = screen.getByRole('button', { name: 'Ta bort Julstjärna från hemfliken' });
    expect(starred).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows no stars without a page context', () => {
    render(<LightsPage entities={entities} callService={vi.fn()} conn={{}} t={t} />);
    fireEvent.click(screen.getByRole('button', { name: 'Visa lamporna i Hall' }));
    expect(screen.queryByRole('button', { name: /hemfliken/ })).toBeNull();
  });
});

describe('FavoriteLightsCard', () => {
  it('shows starred lamps as tiles that switch them', () => {
    const callService = vi.fn().mockResolvedValue(undefined);
    render(
      <FavoriteLightsCard
        cardId="favorite_lights"
        entityIds={['light.candle', 'light.tak', 'light.gone']}
        entities={entities}
        callService={callService}
        t={t}
      />
    );
    const candle = screen.getByRole('button', { name: 'Julstjärna: Släck' });
    expect(candle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Tak: Tänd' })).toHaveTextContent('Hall · Släckt');
    expect(screen.queryByText('gone')).toBeNull();
    fireEvent.click(candle);
    expect(callService).toHaveBeenCalledWith('light', 'toggle', { entity_id: 'light.candle' });
  });

  it('explains how to add lamps when none are starred', () => {
    render(
      <FavoriteLightsCard cardId="favorite_lights" entityIds={[]} entities={entities} t={t} />
    );
    expect(
      screen.getByText('Stjärnmärk lampor på lampfliken så hamnar de här')
    ).toBeInTheDocument();
  });
});
