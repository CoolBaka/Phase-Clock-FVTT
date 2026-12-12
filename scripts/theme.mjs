import { normalizeTheme } from "./calendar-utils.mjs";

function hexToRgba(color, alpha) {
  if ( typeof color !== "string" ) return `rgba(20, 20, 20, ${alpha})`;
  const value = color.trim();
  if ( value.startsWith("#") ) {
    let hex = value.slice(1);
    if ( hex.length === 3 ) hex = hex.split("").map(char => char + char).join("");
    if ( hex.length === 6 ) {
      const number = Number.parseInt(hex, 16);
      const r = (number >> 16) & 255;
      const g = (number >> 8) & 255;
      const b = number & 255;
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  if ( /^rgba?\(/i.test(value) ) {
    const channels = value.replace(/^rgba?\(|\)$/gi, "").split(",").slice(0, 3).join(",");
    return `rgba(${channels}, ${alpha})`;
  }
  return `rgba(20, 20, 20, ${alpha})`;
}

/**
 * Apply a theme by writing CSS custom properties to the document root.
 * This lets every module window inherit the same client-side palette.
 * @param {object} rawTheme
 */
export function applyTheme(rawTheme) {
  const theme = normalizeTheme(rawTheme);
  const root = document.documentElement;
  const props = {
    "--pc-bg": theme.background,
    "--pc-panel": theme.panel,
    "--pc-text": theme.text,
    "--pc-muted": theme.muted,
    "--pc-accent": theme.accent,
    "--pc-border": theme.border,
    "--pc-clock-face": theme.clockFace,
    "--pc-clock-rim": theme.clockRim,
    "--pc-clock-inner": theme.innerFace,
    "--pc-pointer": theme.pointer,
    "--pc-moon-shadow": theme.moonShadow,
    "--pc-panel-bg": hexToRgba(theme.panel, theme.panelOpacity),
    "--pc-window-bg": hexToRgba(theme.background, Math.max(0.6, theme.panelOpacity)),
    "--pc-panel-soft": hexToRgba(theme.panel, Math.min(1, theme.panelOpacity * 0.72)),
    "--pc-row-bg": hexToRgba(theme.background, 0.32),
    "--pc-blur": `${theme.blur}px`,
    "--pc-radius": `${theme.radius}px`,
    "--pc-font-primary": theme.fontPrimary,
    "--pc-font-heading": theme.fontHeading
  };

  theme.phaseColors.forEach((color, index) => {
    props[`--pc-phase-${index + 1}`] = color;
  });

  for ( const [key, value] of Object.entries(props) ) {
    root.style.setProperty(key, value);
  }

  root.dataset.phaseClockTheme = "custom";
  window.dispatchEvent(new CustomEvent("phaseClockThemeChanged", { detail: theme }));
}
