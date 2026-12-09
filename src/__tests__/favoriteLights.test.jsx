import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FavoriteLightsCard from '../components/cards/FavoriteLightsCard';
import LightsPage from '../components/pages/LightsPage';
import { getAreas } from '../services/haClient';
import {
  FAVORITE_LIGHTS_CARD_ID,
  FAVORITE_LIGHTS_SETTINGS_KEY,
  getFavoriteLightIds,
  isRoutineShownAt,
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
  'lights.quickPicks': 'Snabbval',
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
  it('keeps each person’s stars apart on a shared profile', () => {
    const pages = makePages([FAVORITE_LIGHTS_CARD_ID, 'car'], {
      [FAVORITE_LIGHTS_SETTINGS_KEY]: { entityIdsByUser: { adam: ['light.candle'] } },
    });
    expect(getFavoriteLightIds(pages.cardSettings, 'emma')).toEqual([]);
    toggleFavoriteLight(pages, 'light.tak', 'emma');
    expect(getFavoriteLightIds(pages.cardSettings, 'emma')).toEqual(['light.tak']);
    expect(getFavoriteLightIds(pages.cardSettings, 'adam')).toEqual(['light.candle']);

    // Emma's last star goes, but Adam still has one: the card stays.
    toggleFavoriteLight(pages, 'light.tak', 'emma');
    expect(pages.pagesConfig.home).toContain(FAVORITE_LIGHTS_CARD_ID);
    toggleFavoriteLight(pages, 'light.candle', 'adam');
    expect(pages.pagesConfig.home).toEqual(['car']);
  });

  it('uses the shared list from before until people have their own', () => {
    const settings = { [FAVORITE_LIGHTS_SETTINGS_KEY]: { entityIds: ['light.candle'] } };
    expect(getFavoriteLightIds(settings, 'emma')).toEqual(['light.candle']);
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

  it('dims a lamp with a sideways swipe, sent once on release, without toggling it', () => {
    const callService = vi.fn().mockResolvedValue(undefined);
    render(
      <FavoriteLightsCard
        cardId="favorite_lights"
        entityIds={['light.candle', 'light.tak']}
        entities={entities}
        callService={callService}
        t={t}
      />
    );
    const tile = screen.getByRole('button', { name: 'Julstjärna: Släck' });
    // 12 steps over 240 px: 20 px a step. The lamp is at 50 %.
    tile.getBoundingClientRect = () => ({ width: 240 });
    fireEvent.pointerDown(tile, { pointerId: 1, clientX: 100, clientY: 10 });
    fireEvent.pointerMove(tile, { pointerId: 1, clientX: 120, clientY: 12 });
    fireEvent.pointerMove(tile, { pointerId: 1, clientX: 140, clientY: 12 });
    expect(tile).toHaveTextContent('Hall · 70 %');
    expect(callService).not.toHaveBeenCalled();
    fireEvent.pointerUp(tile, { pointerId: 1, clientX: 140, clientY: 12 });
    fireEvent.click(tile);
    expect(callService).toHaveBeenCalledTimes(1);
    expect(callService).toHaveBeenCalledWith('light', 'turn_on', {
      entity_id: 'light.candle',
      brightness_pct: 70,
    });
  });

  it('leaves the page scrolling to up-and-down drags and keeps an off lamp off on a left swipe', () => {
    const callService = vi.fn().mockResolvedValue(undefined);
    render(
      <FavoriteLightsCard
        cardId="favorite_lights"
        entityIds={['light.candle', 'light.tak']}
        entities={entities}
        callService={callService}
        t={t}
      />
    );
    const lit = screen.getByRole('button', { name: 'Julstjärna: Släck' });
    lit.getBoundingClientRect = () => ({ width: 240 });
    fireEvent.pointerDown(lit, { pointerId: 1, clientX: 100, clientY: 10 });
    fireEvent.pointerMove(lit, { pointerId: 1, clientX: 112, clientY: 60 });
    fireEvent.pointerUp(lit, { pointerId: 1, clientX: 112, clientY: 60 });
    expect(lit).toHaveTextContent('Hall · 50 %');

    const off = screen.getByRole('button', { name: 'Tak: Tänd' });
    off.getBoundingClientRect = () => ({ width: 240 });
    fireEvent.pointerDown(off, { pointerId: 2, clientX: 100, clientY: 10 });
    fireEvent.pointerMove(off, { pointerId: 2, clientX: 40, clientY: 10 });
    fireEvent.pointerUp(off, { pointerId: 2, clientX: 40, clientY: 10 });
    expect(callService).not.toHaveBeenCalled();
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

describe('quick picks', () => {
  const routines = [
    { entityId: 'script.morgon', name: 'Morgon', subtitle: 'Tänd upp hemmet', icon: 'sun' },
    { entityId: 'light.not_a_routine', name: 'Nope' },
  ];

  it('shows routines under a Snabbval badge and runs them', () => {
    const callService = vi.fn().mockResolvedValue(undefined);
    render(
      <FavoriteLightsCard
        cardId="favorite_lights"
        settings={{ routines, entityIds: ['light.candle'] }}
        entities={{ ...entities, 'script.morgon': { state: 'off', attributes: {} } }}
        callService={callService}
        t={t}
      />
    );
    expect(screen.getByText('Snabbval')).toBeInTheDocument();
    expect(screen.getAllByTestId('quick-routine-tile')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Morgon: Tänd upp hemmet' }));
    expect(callService).toHaveBeenCalledWith('script', 'turn_on', {
      entity_id: 'script.morgon',
    });
  });

  it('has no badge without routines', () => {
    render(
      <FavoriteLightsCard
        cardId="favorite_lights"
        entityIds={['light.candle']}
        entities={entities}
        callService={vi.fn()}
        t={t}
      />
    );
    expect(screen.queryByText('Snabbval')).toBeNull();
  });

  it('keeps the card on the home page when the last star goes', () => {
    const pages = makePages([FAVORITE_LIGHTS_CARD_ID, 'car'], {
      [FAVORITE_LIGHTS_SETTINGS_KEY]: { entityIds: ['light.candle'], routines },
    });
    toggleFavoriteLight(pages, 'light.candle');
    expect(pages.pagesConfig.home).toContain(FAVORITE_LIGHTS_CARD_ID);
  });
});

describe('quick pick hours', () => {
  const at = (h, m = 0) => new Date(2026, 11, 9, h, m);
  const morning = { from: '05:00', until: '12:00' };
  const evening = { from: '15:00', until: '00:00' };
  const night = { from: '22:00', until: '02:00' };

  it('shows the morning pick from five until noon', () => {
    expect(isRoutineShownAt(morning, at(4, 59))).toBe(false);
    expect(isRoutineShownAt(morning, at(5))).toBe(true);
    expect(isRoutineShownAt(morning, at(11, 59))).toBe(true);
    expect(isRoutineShownAt(morning, at(12))).toBe(false);
  });

  it('shows the evening pick until midnight', () => {
    expect(isRoutineShownAt(evening, at(14, 59))).toBe(false);
    expect(isRoutineShownAt(evening, at(15))).toBe(true);
    expect(isRoutineShownAt(evening, at(23, 59))).toBe(true);
    expect(isRoutineShownAt(evening, at(0, 30))).toBe(false);
  });

  it('handles hours past midnight and missing times', () => {
    expect(isRoutineShownAt(night, at(1))).toBe(true);
    expect(isRoutineShownAt(night, at(3))).toBe(false);
    expect(isRoutineShownAt({}, at(3))).toBe(true);
  });

  it('hides picks out of their hours, and the badge with them', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at(13));
    render(
      <FavoriteLightsCard
        cardId="favorite_lights"
        settings={{
          routines: [{ entityId: 'script.morgon', name: 'Morgon', ...morning }],
          entityIds: ['light.candle'],
        }}
        entities={{ ...entities, 'script.morgon': { state: 'off', attributes: {} } }}
        callService={vi.fn()}
        t={t}
      />
    );
    expect(screen.queryByText('Snabbval')).toBeNull();
    expect(screen.queryByTestId('quick-routine-tile')).toBeNull();
    vi.useRealTimers();
  });
});
