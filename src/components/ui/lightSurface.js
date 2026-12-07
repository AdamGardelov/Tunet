// Shared look for lamps and rooms drawn in their own light, as in the Hue app.

// Text on a card lit in the lamp's colour: a dark brown that reads on warm,
// white and cool light alike.
export const LIGHT_INK = '29, 18, 6';

/** @param {string} rgb "r, g, b" */
export const litBackground = (rgb) =>
  `linear-gradient(115deg, rgba(${rgb}, 1) 0%, rgba(${rgb}, 0.72) 100%)`;
