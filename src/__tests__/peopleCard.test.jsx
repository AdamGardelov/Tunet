import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import PeopleCard from '../components/cards/PeopleCard';
import {
  distanceKm,
  formatDistance,
  formatSince,
  geocodedPlace,
  personZoneName,
} from '../utils/personLocation';

const HOME = { latitude: 57.7, longitude: 11.95 };
const now = new Date(2026, 11, 10, 9, 30);

const entities = {
  'zone.home': {
    entity_id: 'zone.home',
    state: '2',
    attributes: { ...HOME, friendly_name: 'Hem' },
  },
  'zone.stugan': {
    entity_id: 'zone.stugan',
    state: '0',
    attributes: { latitude: 58.5, longitude: 12.5, friendly_name: 'Stugan' },
  },
  'person.adam': {
    entity_id: 'person.adam',
    state: 'home',
    last_changed: new Date(2026, 11, 10, 7, 5).toISOString(),
    attributes: { friendly_name: 'Adam', ...HOME, source: 'device_tracker.adams_iphone' },
  },
  'person.emma': {
    entity_id: 'person.emma',
    state: 'not_home',
    last_changed: new Date(2026, 11, 10, 7, 12).toISOString(),
    attributes: {
      friendly_name: 'Emma',
      latitude: 57.7,
      longitude: 12.02,
      source: 'device_tracker.emma_iphone_16',
    },
  },
  'sensor.emma_iphone_16_geocoded_location': {
    entity_id: 'sensor.emma_iphone_16_geocoded_location',
    state: 'Linnégatan 12\n413 04 Göteborg\nSverige',
    attributes: { Thoroughfare: 'Linnégatan', Locality: 'Göteborg', Name: 'Linnégatan 12' },
  },
};

const t = (key) =>
  ({
    'people.title': 'Personer',
    'people.homeSince': 'Hemma sedan {time}',
    'people.since': 'sedan {time}',
    'people.yesterday': 'igår',
  })[key] || key;

describe('personLocation', () => {
  it('measures the distance between two points', () => {
    expect(distanceKm(57.7, 11.95, 57.7, 11.95)).toBe(0);
    expect(distanceKm(57.7, 11.95, 57.7, 12.02)).toBeCloseTo(4.17, 1);
    expect(distanceKm(57.7, null, 57.7, 12)).toBeNull();
  });

  it('formats short and long distances', () => {
    expect(formatDistance(0.83, 'sv-SE')).toBe('850 m');
    expect(formatDistance(4.17, 'sv-SE')).toBe('4,2 km');
    expect(formatDistance(37.4, 'sv-SE')).toBe('37 km');
  });

  it('reads the street and town from the phone geocoded sensor', () => {
    expect(geocodedPlace(entities['person.emma'], entities)).toBe('Linnégatan, Göteborg');
    expect(geocodedPlace(entities['person.adam'], entities)).toBeNull();
  });

  it('names the zone someone is in', () => {
    expect(personZoneName({ state: 'Stugan' }, entities)).toBe('Stugan');
    expect(personZoneName({ state: 'not_home' }, entities)).toBeNull();
    expect(personZoneName({ state: 'home' }, entities)).toBeNull();
  });

  it('says the time today, yesterday with a word, and older as a date', () => {
    expect(formatSince(new Date(2026, 11, 10, 7, 12), now, 'sv-SE', 'igår')).toBe('07:12');
    expect(formatSince(new Date(2026, 11, 9, 18, 0), now, 'sv-SE', 'igår')).toBe('igår 18:00');
    expect(formatSince(new Date(2026, 11, 7, 18, 0), now, 'sv-SE', 'igår')).toMatch(/7 dec/);
  });
});

describe('PeopleCard', () => {
  const renderCard = (props = {}) =>
    render(
      <PeopleCard
        ids={['person.adam', 'person.emma']}
        entities={entities}
        customNames={{}}
        customIcons={{}}
        cardSettings={{}}
        getCardSettingsKey={(id, page) => `${page}::${id}`}
        getEntityImageUrl={() => null}
        getS={(id) => (entities[id].state === 'home' ? 'Hemma' : 'Borta')}
        onOpenPerson={vi.fn()}
        now={now}
        locale="sv-SE"
        t={t}
        {...props}
      />
    );

  it('shows one row per person with place, distance and since when', () => {
    renderCard();
    const rows = screen.getAllByTestId('people-card-row');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Hemma sedan 07:05');
    expect(screen.getByTestId('people-card-place').textContent).toBe('Linnégatan, Göteborg');
    expect(screen.getByTestId('people-card-distance').textContent).toBe('4,2 km');
    expect(rows[1].textContent).toContain('sedan 07:12');
  });

  it('falls back to the status when the phone gives no street', () => {
    const { 'sensor.emma_iphone_16_geocoded_location': _omit, ...rest } = entities;
    renderCard({ entities: rest });
    expect(screen.getByTestId('people-card-place').textContent).toBe('Borta');
  });

  it('shows a named zone instead of the street', () => {
    renderCard({
      entities: { ...entities, 'person.emma': { ...entities['person.emma'], state: 'Stugan' } },
    });
    expect(screen.getByTestId('people-card-place').textContent).toBe('Stugan');
  });

  it('opens the person on tap', () => {
    const onOpenPerson = vi.fn();
    renderCard({ onOpenPerson });
    fireEvent.click(screen.getAllByTestId('people-card-row')[1]);
    expect(onOpenPerson).toHaveBeenCalledWith('person.emma');
  });

  it('renders nothing without people', () => {
    const { container } = renderCard({ ids: ['person.walter'] });
    expect(container.firstChild).toBeNull();
  });
});
