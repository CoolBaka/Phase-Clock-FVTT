/**
 * Static defaults for the Phase Clock module.
 *
 * Anything stored in a world setting is plain JSON so it can survive a
 * world export/import without custom document classes.
 */

export const MODULE_ID = "phase-clock";
export const SOCKET_CHANNEL = `module.${MODULE_ID}`;

export const SETTINGS = Object.freeze({
  CALENDAR: "calendar",
  SPECIAL_DAYS: "specialDays",
  EVENTS: "events",
  STATE: "state",
  THEME: "theme"
});

export const PHASE_PALETTE = Object.freeze([
  "#d9a441",
  "#e6c96a",
  "#d97a3c",
  "#91628f",
  "#3f4f73",
  "#c94f6d",
  "#4f7a6a",
  "#8b4a3d"
]);

export const SEASON_PALETTE = Object.freeze([
  "#7fb069",
  "#e0b34c",
  "#c97b4a",
  "#6f9fc8"
]);

export const DEFAULT_SEASONS = Object.freeze([
  { id: "spring", name: "Spring", icon: "fa-solid fa-seedling", color: SEASON_PALETTE[0] },
  { id: "summer", name: "Summer", icon: "fa-solid fa-sun", color: SEASON_PALETTE[1] },
  { id: "autumn", name: "Autumn", icon: "fa-solid fa-leaf", color: SEASON_PALETTE[2] },
  { id: "winter", name: "Winter", icon: "fa-solid fa-snowflake", color: SEASON_PALETTE[3] }
]);

export const MOON_PHASE_NAMES = Object.freeze([
  "New Moon",
  "Waxing Crescent",
  "First Quarter",
  "Waxing Gibbous",
  "Full Moon",
  "Waning Gibbous",
  "Last Quarter",
  "Waning Crescent"
]);

const DEFAULT_PHASES = [
  { id: "morning", name: "Morning", length: 1, color: PHASE_PALETTE[0] },
  { id: "day", name: "Day", length: 1, color: PHASE_PALETTE[1] },
  { id: "afternoon", name: "Afternoon", length: 1, color: PHASE_PALETTE[2] },
  { id: "evening", name: "Evening", length: 1, color: PHASE_PALETTE[3] },
  { id: "night", name: "Night", length: 1, color: PHASE_PALETTE[4] }
];

const HOLIDAY_PHASES = [
  { id: "morning", name: "Morning", length: 1, color: "#d9a441" },
  { id: "festival", name: "Festival", length: 2, color: "#c94f6d" },
  { id: "evening", name: "Evening", length: 1, color: "#91628f" },
  { id: "night", name: "Night", length: 1, color: "#3f4f73" }
];

const copy = value => JSON.parse(JSON.stringify(value));

/**
 * The default calendar is deliberately close to the real-world Gregorian
 * calendar so the shipped American holidays fall on recognizable dates.
 * Each month is fixed-length; the Calendar Settings UI can change every
 * value below.
 */
export const DEFAULT_CALENDAR = Object.freeze({
  id: "common-calendar",
  name: "The Common Calendar",
  startYear: 0,
  // With fixed 365-day years, weekdayOffset 1 makes January 1st, 2000 (absolute day 730000) a Saturday.
  weekdayOffset: 1,
  weekdays: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  months: [
    { name: "January", abbr: "Jan", days: 31, season: "winter" },
    { name: "February", abbr: "Feb", days: 28, season: "winter" },
    { name: "March", abbr: "Mar", days: 31, season: "spring" },
    { name: "April", abbr: "Apr", days: 30, season: "spring" },
    { name: "May", abbr: "May", days: 31, season: "spring" },
    { name: "June", abbr: "Jun", days: 30, season: "summer" },
    { name: "July", abbr: "Jul", days: 31, season: "summer" },
    { name: "August", abbr: "Aug", days: 31, season: "summer" },
    { name: "September", abbr: "Sep", days: 30, season: "autumn" },
    { name: "October", abbr: "Oct", days: 31, season: "autumn" },
    { name: "November", abbr: "Nov", days: 30, season: "autumn" },
    { name: "December", abbr: "Dec", days: 31, season: "winter" }
  ],
  seasons: DEFAULT_SEASONS,
  phases: DEFAULT_PHASES,
  // Optional per-weekday phase sequences aligned with `weekdays`. A null entry
  // keeps the ordinary calendar phases for that weekday.
  weekdayPhases: [null, null, null, null, null, null, null],
  moons: [
    {
      id: "luna",
      name: "Luna",
      color: "#e9e2c8",
      cycleDays: 29.5,
      offset: 0.18
    }
  ]
});

export const DEFAULT_SPECIAL_DAYS = Object.freeze([
  {
    id: "holiday-new-year",
    name: "New Year's Day",
    month: 0,
    day: 0,
    repeatYearly: true,
    phases: copy(HOLIDAY_PHASES)
  },
  {
    id: "holiday-juneteenth",
    name: "Juneteenth",
    month: 5,
    day: 18,
    repeatYearly: true,
    phases: copy(HOLIDAY_PHASES)
  },
  {
    id: "holiday-independence",
    name: "Independence Day",
    month: 6,
    day: 3,
    repeatYearly: true,
    phases: copy(HOLIDAY_PHASES)
  },
  {
    id: "holiday-halloween",
    name: "Halloween",
    month: 9,
    day: 30,
    repeatYearly: true,
    phases: copy(HOLIDAY_PHASES)
  },
  {
    id: "holiday-veterans",
    name: "Veterans Day",
    month: 10,
    day: 10,
    repeatYearly: true,
    phases: copy(HOLIDAY_PHASES)
  },
  {
    id: "holiday-christmas",
    name: "Christmas Day",
    month: 11,
    day: 24,
    repeatYearly: true,
    phases: copy(HOLIDAY_PHASES)
  }
]);

const DEFAULT_YEAR_LENGTH = DEFAULT_CALENDAR.months.reduce((total, month) => total + month.days, 0);

export const DEFAULT_STATE = Object.freeze({
  // 2000 complete calendar years after the epoch: January 1st, 2000.
  day: DEFAULT_YEAR_LENGTH * 2000,
  phase: 0
});

export const DEFAULT_THEME = Object.freeze({
  background: "#141414",
  panel: "#242424",
  text: "#f3efe2",
  muted: "#a8a18f",
  accent: "#ee9b3a",
  border: "#6e5940",
  clockFace: "#191919",
  clockRim: "#0b0a08",
  innerFace: "#242424",
  pointer: "#ee9b3a",
  moonShadow: "#11100e",
  clockText: "#f3efe2",
  clockMuted: "#a8a18f",
  clockAccent: "#ee9b3a",
  clockBorder: "#6e5940",
  clockPointerOutline: "#0a0a0a",
  clockEventBackground: "#242424",
  dayBorder: "#6e5940",
  panelOpacity: 0.96,
  blur: 6,
  radius: 10,
  clockOpacity: 1,
  clockFaceOpacity: 1,
  wedgeOpacity: 1,
  innerFaceOpacity: 1,
  clockRimOpacity: 1,
  clockBorderOpacity: 1,
  clockTextOpacity: 1,
  clockPointerOpacity: 1,
  clockMoonOpacity: 1,
  clockEventOpacity: 1,
  dayBorderOpacity: 0.38,
  fontPrimary: "Signika, sans-serif",
  fontHeading: "Modesto Condensed, Signika, serif",
  clockFont: "Modesto Condensed, Signika, serif",
  phaseColors: [...PHASE_PALETTE]
});

export const DEFAULT_EVENT = Object.freeze({
  name: "",
  description: "",
  phases: [],
  alarm: false,
  repeat: { type: "none", interval: 1 }
});

export const EVENT_REPEAT_TYPES = Object.freeze([
  { value: "none", label: "Once" },
  { value: "days", label: "Every X days" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" }
]);

export const CALENDAR_COPY_ERROR =
  "The supplied calendar data was invalid. Check month lengths, weekday names, phases, and moon cycles.";

export function defaultCalendar() {
  return copy(DEFAULT_CALENDAR);
}

export function defaultSpecialDays() {
  return copy(DEFAULT_SPECIAL_DAYS);
}

export function defaultState() {
  return { ...DEFAULT_STATE };
}

export function defaultTheme() {
  return copy(DEFAULT_THEME);
}

export function defaultEvents() {
  return [];
}

export function holidayPhases() {
  return copy(HOLIDAY_PHASES);
}
