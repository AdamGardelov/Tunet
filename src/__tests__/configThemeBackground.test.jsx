import { describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { ConfigProvider } from '../contexts/ConfigContext';
import { themes } from '../config/themes';

describe('theme background colours', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('style');
  });

  it("keeps the theme's background colour when the background follows the theme", () => {
    localStorage.setItem('tunet_theme', 'dark');
    localStorage.setItem('tunet_bg_mode', 'theme');

    render(
      <ConfigProvider>
        <div />
      </ConfigProvider>
    );

    // Lamp names and rings on the lights map are drawn in this colour; without
    // it they came out white on white.
    const style = document.documentElement.style;
    expect(style.getPropertyValue('--bg-primary')).toBe(themes.dark.colors['--bg-primary']);
  });

  it('uses the chosen colour for a solid background', () => {
    localStorage.setItem('tunet_theme', 'dark');
    localStorage.setItem('tunet_bg_mode', 'solid');
    localStorage.setItem('tunet_bg_color', '#123456');

    render(
      <ConfigProvider>
        <div />
      </ConfigProvider>
    );

    expect(document.documentElement.style.getPropertyValue('--bg-primary')).toBe('#123456');
  });
});
