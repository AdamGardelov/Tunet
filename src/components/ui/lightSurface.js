// Shared look for lamps and rooms drawn in their own light, as in the Hue app.

// Text on a card lit in the lamp's colour: a dark brown that reads on warm,
// white and cool light alike.
export const LIGHT_INK = '29, 18, 6';

// A theme can soften lit cards by mixing the lamp's colour into the card
// background: --lit-strength is how much lamp colour to use (100 % = full).
/** @param {string} rgb "r, g, b" */
export const litBackground = (rgb) =>
  `linear-gradient(115deg, color-mix(in srgb, rgb(${rgb}) var(--lit-strength, 100%), var(--card-bg)) 0%, color-mix(in srgb, rgba(${rgb}, 0.72) var(--lit-strength, 100%), var(--card-bg)) 100%)`;
