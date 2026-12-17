import { describe, expect, it } from 'vitest';
import { themes, resolveThemeColors, isThemeLight } from '../config/themes';

describe('Origami theme', () => {
  it('uses the light palette by day and the dark one by night', () => {
    expect(resolveThemeColors('origami', false)['--bg-primary']).toBe('#F6F4F1');
    expect(resolveThemeColors('origami', true)['--bg-primary']).toBe('#181715');
    expect(isThemeLight('origami', false)).toBe(true);
    expect(isThemeLight('origami', true)).toBe(false);
  });

  it('leaves other themes as they were', () => {
    expect(resolveThemeColors('dark', false)).toBe(themes.dark.colors);
    expect(resolveThemeColors('light', true)).toBe(themes.light.colors);
    expect(isThemeLight('light', true)).toBe(true);
    expect(isThemeLight('dark', false)).toBe(false);
    expect(resolveThemeColors('missing', false)).toBe(themes.dark.colors);
  });

  it('gives both palettes the same variables', () => {
    const light = Object.keys(themes.origami.colors).sort();
    const dark = Object.keys(themes.origami.darkColors).sort();
    expect(dark).toEqual(light);
  });
});
