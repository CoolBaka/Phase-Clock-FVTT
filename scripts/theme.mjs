import { resolveThemePreset } from "./theme-presets.mjs";

// Native color controls can drop alpha or round an imported CSS color to RGB.
// Retain the source until the user actually chooses a different swatch.
const originalColors = new WeakMap();

export function setColorInput(input, color) {
  input.value = color;
  if ( input.value === color ) originalColors.delete(input);
  else originalColors.set(input, { color, swatch: input.value });
}

export function preserveColorInputs(form) {
  for ( const input of form.querySelectorAll('input[type="color"]') ) {
    if ( input.defaultValue && input.defaultValue !== input.value ) setColorInput(input, input.defaultValue);
  }
}

export function readColorInput(input) {
  const original = originalColors.get(input);
  return original && input.value === original.swatch ? original.color : input?.value;
}

function hexToRgba(color, alpha) {
  if ( typeof color !== "string" ) return `rgba(20, 20, 20, ${alpha})`;
  const value = color.trim();
  if ( value.startsWith("#") ) {
    let hex = value.slice(1);
    if ( hex.length === 3 ) hex = hex.split("").map(char => char + char).join("");
    if ( hex.length === 6 || hex.length === 8 ) {
      const number = Number.parseInt(hex.slice(0, 6), 16);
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
 * Presets are resolved first; "seasons-auto" uses the supplied in-game season.
 * @param {object|string} rawTheme
 * @param {object|null} [season]
 */
export function applyTheme(rawTheme, season=null) {
  const theme = resolveThemePreset(rawTheme, season);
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
    "--pc-clock-text": theme.clockText,
    "--pc-clock-muted": theme.clockMuted,
    "--pc-clock-accent": theme.clockAccent,
    "--pc-clock-border": theme.clockBorder,
    "--pc-clock-pointer-outline": theme.clockPointerOutline,
    "--pc-clock-event-bg": theme.clockEventBackground,
    "--pc-clock-font": theme.clockFont,
    "--pc-clock-opacity": theme.clockOpacity,
    "--pc-clock-face-opacity": theme.clockFaceOpacity,
    "--pc-clock-wedge-opacity": theme.wedgeOpacity,
    "--pc-clock-inner-opacity": theme.innerFaceOpacity,
    "--pc-clock-rim-opacity": theme.clockRimOpacity,
    "--pc-clock-border-opacity": theme.clockBorderOpacity,
    "--pc-clock-text-opacity": theme.clockTextOpacity,
    "--pc-clock-pointer-opacity": theme.clockPointerOpacity,
    "--pc-clock-moon-opacity": theme.clockMoonOpacity,
    "--pc-clock-event-opacity": theme.clockEventOpacity,
    "--pc-day-border": theme.dayBorder,
    "--pc-day-border-opacity": theme.dayBorderOpacity,
    "--pc-calendar-bg": hexToRgba(theme.calendarBackground, theme.calendarBackgroundOpacity),
    "--pc-calendar-day-bg": hexToRgba(theme.calendarDayBackground, theme.calendarDayBackgroundOpacity),
    "--pc-calendar-font": theme.calendarFont,
    "--pc-calendar-heading-font": theme.calendarHeadingFont,
    "--pc-header-bg": hexToRgba(theme.headerBackground, theme.headerBackgroundOpacity),
    "--pc-header-text": theme.headerText,
    "--pc-header-text-opacity": theme.headerTextOpacity,
    "--pc-weekday-color": theme.weekdayColor,
    "--pc-weekday-opacity": theme.weekdayOpacity,
    "--pc-weekday-font": theme.weekdayFont,
    "--pc-event-color": theme.eventColor,
    "--pc-event-opacity": theme.eventOpacity,
    "--pc-special-color": theme.specialDayColor,
    "--pc-special-opacity": theme.specialDayOpacity,
    "--pc-current-day-color": theme.currentDayColor,
    "--pc-current-day-opacity": theme.currentDayOpacity,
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

  root.dataset.phaseClockTheme = theme.resolvedPreset ?? theme.preset ?? "custom";
  window.dispatchEvent(new CustomEvent("phaseClockThemeChanged", { detail: theme }));
}
