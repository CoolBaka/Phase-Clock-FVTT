import {
  DEFAULT_THEME,
  SEASON_THEME_IDS,
  THEME_PRESET_IDS
} from "./constants.mjs";
import { clone, normalizeTheme } from "./calendar-utils.mjs";

/*
 * Built-in themes. Every preset is a complete theme object, so exporting one
 * through the API is enough to recreate the exact look in another world.
 */
const createPreset = (id, overrides) => normalizeTheme({
  ...DEFAULT_THEME,
  ...overrides,
  preset: id
});

const CREAM = createPreset("cream", {
  background: "#f7ecd8",
  panel: "#efe2ca",
  text: "#3b2f25",
  muted: "#7a6a58",
  accent: "#8b5a3c",
  border: "#b38a5d",
  clockFace: "#fff8ea",
  clockRim: "#b38a5d",
  innerFace: "#efe2ca",
  pointer: "#8b5a3c",
  moonShadow: "#d8c7a8",
  clockText: "#3b2f25",
  clockMuted: "#7a6a58",
  clockAccent: "#8b5a3c",
  clockBorder: "#b38a5d",
  clockPointerOutline: "#f7ecd8",
  clockEventBackground: "#fff8ea",
  dayBorder: "#b38a5d",
  calendarBackground: "#f7ecd8",
  calendarDayBackground: "#fff8ea",
  headerBackground: "#efe2ca",
  headerText: "#3b2f25",
  weekdayColor: "#7a6a58",
  eventColor: "#9a3d3d",
  specialDayColor: "#8b5a3c",
  currentDayColor: "#a34a35",
  panelOpacity: 0.98,
  calendarBackgroundOpacity: 0.98,
  calendarDayBackgroundOpacity: 0.92,
  headerBackgroundOpacity: 1,
  dayBorderOpacity: 0.55,
  phaseColors: ["#b38a5d", "#d9b36c", "#a34a35", "#8b5a3c", "#5a7fa8", "#4b7a54", "#7a6a58", "#9a3d3d"]
});

const SUMMER = createPreset("summer", {
  background: "#fdf2d0",
  panel: "#f6dfa8",
  text: "#3a2c12",
  muted: "#8a6a3f",
  accent: "#c2610a",
  border: "#c99a3f",
  clockFace: "#fff7dd",
  clockRim: "#a87a2c",
  innerFace: "#f6dfa8",
  pointer: "#c2610a",
  moonShadow: "#dfc389",
  clockText: "#3a2c12",
  clockMuted: "#8a6a3f",
  clockAccent: "#c2610a",
  clockBorder: "#c99a3f",
  clockPointerOutline: "#fdf2d0",
  clockEventBackground: "#fff7dd",
  dayBorder: "#c99a3f",
  calendarBackground: "#fdf2d0",
  calendarDayBackground: "#fff3cf",
  headerBackground: "#f2cc76",
  headerText: "#3a2c12",
  weekdayColor: "#8a6a3f",
  eventColor: "#b84a2e",
  specialDayColor: "#c2610a",
  currentDayColor: "#c2610a",
  panelOpacity: 0.98,
  calendarBackgroundOpacity: 0.98,
  calendarDayBackgroundOpacity: 0.9,
  headerBackgroundOpacity: 0.96,
  dayBorderOpacity: 0.5,
  phaseColors: ["#e7b84b", "#f2d267", "#e08a3c", "#c96a3a", "#8a5a2b", "#d9a441", "#b5651d", "#7a4a24"]
});

const WINTER = createPreset("winter", {
  background: "#0d1724",
  panel: "#18283b",
  text: "#e8f1fb",
  muted: "#9fb4c8",
  accent: "#7fc4e8",
  border: "#3b5a73",
  clockFace: "#0b1420",
  clockRim: "#06101a",
  innerFace: "#152333",
  pointer: "#7fc4e8",
  moonShadow: "#050a10",
  clockText: "#e8f1fb",
  clockMuted: "#9fb4c8",
  clockAccent: "#7fc4e8",
  clockBorder: "#3b5a73",
  clockPointerOutline: "#04080d",
  clockEventBackground: "#152333",
  dayBorder: "#3b5a73",
  calendarBackground: "#0d1724",
  calendarDayBackground: "#0a121c",
  headerBackground: "#18283b",
  headerText: "#e8f1fb",
  weekdayColor: "#9fb4c8",
  eventColor: "#8fc7f0",
  specialDayColor: "#b7e1ff",
  currentDayColor: "#7fc4e8",
  panelOpacity: 0.96,
  calendarBackgroundOpacity: 0.96,
  calendarDayBackgroundOpacity: 0.42,
  headerBackgroundOpacity: 0.96,
  dayBorderOpacity: 0.45,
  phaseColors: ["#7fc4e8", "#a7d8f2", "#c6e7fb", "#5f9fc4", "#3b5a73", "#8fb8d8", "#d7ecfa", "#4d7899"]
});

const AUTUMN = createPreset("autumn", {
  background: "#1b120c",
  panel: "#2b1d13",
  text: "#f6e6c8",
  muted: "#c0a27d",
  accent: "#e08a3c",
  border: "#7a4a24",
  clockFace: "#23170f",
  clockRim: "#120b07",
  innerFace: "#2b1d13",
  pointer: "#e08a3c",
  moonShadow: "#0f0905",
  clockText: "#f6e6c8",
  clockMuted: "#c0a27d",
  clockAccent: "#e08a3c",
  clockBorder: "#7a4a24",
  clockPointerOutline: "#120b07",
  clockEventBackground: "#2b1d13",
  dayBorder: "#7a4a24",
  calendarBackground: "#1b120c",
  calendarDayBackground: "#120b07",
  headerBackground: "#2b1d13",
  headerText: "#f6e6c8",
  weekdayColor: "#c0a27d",
  eventColor: "#e26f62",
  specialDayColor: "#e0a23c",
  currentDayColor: "#e08a3c",
  panelOpacity: 0.96,
  calendarBackgroundOpacity: 0.96,
  calendarDayBackgroundOpacity: 0.4,
  headerBackgroundOpacity: 0.96,
  dayBorderOpacity: 0.48,
  phaseColors: ["#e0a23c", "#c97b4a", "#a8542f", "#7a4a24", "#5a3320", "#d9b36c", "#8b5a3c", "#3f2a1b"]
});

const SPRING = createPreset("spring", {
  background: "#f2f7e8",
  panel: "#e3eed4",
  text: "#24331f",
  muted: "#6f7f60",
  accent: "#4f7f32",
  border: "#9bb57a",
  clockFace: "#fbfdf5",
  clockRim: "#6f8f4f",
  innerFace: "#e3eed4",
  pointer: "#4f7f32",
  moonShadow: "#cfdcbb",
  clockText: "#24331f",
  clockMuted: "#6f7f60",
  clockAccent: "#4f7f32",
  clockBorder: "#9bb57a",
  clockPointerOutline: "#f2f7e8",
  clockEventBackground: "#fbfdf5",
  dayBorder: "#9bb57a",
  calendarBackground: "#f2f7e8",
  calendarDayBackground: "#fbfdf5",
  headerBackground: "#e3eed4",
  headerText: "#24331f",
  weekdayColor: "#6f7f60",
  eventColor: "#b04f63",
  specialDayColor: "#4f7f32",
  currentDayColor: "#4f7f32",
  panelOpacity: 0.98,
  calendarBackgroundOpacity: 0.98,
  calendarDayBackgroundOpacity: 0.9,
  headerBackgroundOpacity: 0.96,
  dayBorderOpacity: 0.5,
  phaseColors: ["#7fb069", "#a9c98a", "#4f7f32", "#d9c26a", "#8b6f9e", "#5a8f8f", "#c97b4a", "#3f5f2e"]
});

export const THEME_PRESETS = Object.freeze({
  default: createPreset("default", {}),
  cream: CREAM,
  summer: SUMMER,
  winter: WINTER,
  autumn: AUTUMN,
  spring: SPRING
});

const BUILTIN_PRESET_IDS = new Set(THEME_PRESET_IDS);
const externalPresets = new Map();

function notifyPresetChange() {
  globalThis.Hooks?.callAll?.("phaseClockThemePresetsChanged");
}

/**
 * Register a complete theme as a named preset. External modules and systems can
 * re-register their preset on every load and then select it by id, or pass the
 * theme object straight to setTheme().
 *
 * @param {string} id
 * @param {object} theme
 * @param {{ label?: string }} [options]
 * @returns {object} the normalized theme
 */
export function registerThemePreset(id, theme, { label } = {}) {
  const presetId = String(id ?? "").trim();
  if ( !/^[a-z][a-z0-9-]*$/i.test(presetId) ) {
    throw new Error("Phase Clock | Theme preset ids must start with a letter and contain only letters, numbers, and dashes.");
  }
  if ( BUILTIN_PRESET_IDS.has(presetId) ) {
    throw new Error(`Phase Clock | "${presetId}" is a built-in theme preset.`);
  }
  const normalized = normalizeTheme(theme);
  normalized.preset = presetId;
  externalPresets.set(presetId, {
    id: presetId,
    label: String(label ?? presetId).trim() || presetId,
    theme: normalized
  });
  notifyPresetChange();
  return clone(normalized);
}

export function unregisterThemePreset(id) {
  const removed = externalPresets.delete(String(id ?? "").trim());
  if ( removed ) notifyPresetChange();
  return removed;
}

export function getThemePreset(id) {
  const presetId = String(id ?? "").trim();
  if ( THEME_PRESETS[presetId] ) return clone(THEME_PRESETS[presetId]);
  const external = externalPresets.get(presetId);
  return external ? clone(external.theme) : null;
}

export function listThemePresets() {
  return [
    ...Object.values(THEME_PRESETS).map(theme => ({
      id: theme.preset,
      label: theme.preset,
      builtin: true,
      theme: clone(theme)
    })),
    ...Array.from(externalPresets.values()).map(entry => ({
      id: entry.id,
      label: entry.label,
      builtin: false,
      theme: clone(entry.theme)
    }))
  ];
}

/**
 * Map a calendar season to one of the four seasonal themes. A season can set
 * `themeSeason` explicitly; otherwise its id/name is matched against the four
 * built-in season ids.
 */
export function getSeasonThemePresetId(season) {
  const explicit = String(season?.themeSeason ?? "").trim().toLowerCase();
  if ( SEASON_THEME_IDS.includes(explicit) ) return explicit;
  if ( season && Object.prototype.hasOwnProperty.call(season, "themeSeason") ) return "default";
  const text = `${season?.id ?? ""} ${season?.name ?? ""}`.toLowerCase();
  return SEASON_THEME_IDS.find(id => text.includes(id)) ?? "default";
}

/**
 * Resolve the effective theme. Preset themes are complete palettes; "custom"
 * preserves the stored values, and "seasons-auto" follows the current season.
 */
export function resolveThemePreset(rawTheme, season=null) {
  const theme = normalizeTheme(rawTheme);
  if ( theme.preset === "seasons-auto" ) {
    const presetId = getSeasonThemePresetId(season);
    const preset = getThemePreset(presetId) ?? clone(THEME_PRESETS.default);
    return { ...preset, preset: "seasons-auto", resolvedPreset: presetId };
  }
  if ( theme.preset === "custom" ) {
    return { ...theme, resolvedPreset: "custom" };
  }
  const preset = getThemePreset(theme.preset);
  if ( preset ) return { ...preset, preset: theme.preset, resolvedPreset: theme.preset };
  // A theme saved with a preset whose provider is not installed still keeps
  // its stored colors instead of silently turning into the default theme.
  return { ...theme, resolvedPreset: "custom" };
}

export function isBuiltinThemePreset(id) {
  return BUILTIN_PRESET_IDS.has(String(id ?? "").trim());
}
