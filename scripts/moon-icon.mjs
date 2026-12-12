import { safeColor } from "./calendar-utils.mjs";

/**
 * Render the shared moon-phase glyph used by the clock and calendar.
 * The color and SVG path are generated from normalized calendar data.
 * @param {object} moon
 * @param {{ className?: string }} [options]
 * @returns {string}
 */
export function moonIconHtml(moon, { className = "pc-moon-icon" } = {}) {
  const color = safeColor(moon?.color, "#e9e2c8");
  const path = String(moon?.path ?? "");
  return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" class="pc-moon-shadow"></circle>
    <path d="${path}" fill="${color}"></path>
    <circle cx="12" cy="12" r="10" class="pc-moon-outline"></circle>
  </svg>`;
}
