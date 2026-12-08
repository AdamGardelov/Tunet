import { describe, expect, it } from 'vitest';
import {
  Bed,
  Globe,
  Lamp,
  LampCeiling,
  LampDesk,
  Lightbulb,
  Star,
  getIconComponent,
} from '../icons';
import { lampIcon } from '../utils/lampIcon';

const light = (id, name, attributes = {}) => ({
  entity_id: id,
  state: 'on',
  attributes: { friendly_name: name, ...attributes },
});

describe('lampIcon', () => {
  it('picks an icon from the kind of lamp in its name', () => {
    expect(lampIcon(light('light.hall_hall1', 'Tak1'), 'Tak1')).toBe(LampCeiling);
    expect(lampIcon(light('light.kontor_skrivbord', 'Skrivbord'), 'Skrivbord')).toBe(LampDesk);
    expect(lampIcon(light('light.kok_koksfonster', 'Fönster'), 'Fönster')).toBe(Lamp);
    expect(lampIcon(light('light.x', 'Emma sänglampa'), 'Emma sänglampa')).toBe(Bed);
    expect(lampIcon(light('light.y', 'Hall: Julstjärna'), 'Julstjärna')).toBe(Star);
    expect(lampIcon(light('light.kontor_jordglob', 'Jordglob'), 'Jordglob')).toBe(Globe);
  });

  it('falls back to the entity id, then a bulb', () => {
    expect(lampIcon(light('light.vardagsrum_tak', 'Lampa 3'), 'Lampa 3')).toBe(LampCeiling);
    expect(lampIcon(light('light.hue_1', 'Lampa'), 'Lampa')).toBe(Lightbulb);
  });

  it('keeps an icon set in Home Assistant', () => {
    const icon = lampIcon(light('light.flood', 'Tak', { icon: 'mdi:light-flood-down' }), 'Tak');
    expect(icon).toBe(getIconComponent('mdi:light-flood-down'));
  });
});
