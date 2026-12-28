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
  CALENDAR_LAYOUT: "calendarLayout",
  CLOCK_LAYOUT: "clockLayout",
  SETUP_LAYOUT: "setupLayout",
  SPECIAL_DAYS: "specialDays",
  EVENTS: "events",
  STATE: "state",
  THEME: "theme",
  THEME_FOR_ALL: "themeForAll",
  TIME_PERMISSION: "timePermission"
});

export const TIME_PERMISSIONS = Object.freeze(["all", "trusted", "gm"]);

// Client layouts stay separate from colors shared through themeForAll.
export const CALENDAR_LAYOUTS = Object.freeze({
  desk: "PHASECLOCK.Layout.Desk",
  "desk-themed": "PHASECLOCK.Layout.DeskThemed",
  classic: "PHASECLOCK.Layout.Classic"
});

export const CLOCK_LAYOUTS = Object.freeze({
  compact: "PHASECLOCK.Layout.Compact",
  classic: "PHASECLOCK.Layout.Classic"
});

export const SETUP_LAYOUTS = Object.freeze({
  BENCH: "bench",
  CLASSIC: "classic"
});

export const SETUP_LAYOUT_CHOICES = Object.freeze({
  [SETUP_LAYOUTS.BENCH]: "PHASECLOCK.Layout.Bench",
  [SETUP_LAYOUTS.CLASSIC]: "PHASECLOCK.Layout.Classic"
});

export const THEME_PRESET_IDS = Object.freeze([
  "default",
  "cream",
  "summer",
  "winter",
  "autumn",
  "spring",
  "custom",
  "seasons-auto"
]);

export const SEASON_THEME_IDS = Object.freeze(["spring", "summer", "autumn", "winter"]);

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

/**
 * Curated Font Awesome icons offered by the season editor. The class names are
 * stored in calendar data, so keep them stable even when the labels change.
 */
export const SEASON_ICONS = Object.freeze([
  { value: "fa-solid fa-seedling", key: "Seedling" },
  { value: "fa-solid fa-leaf", key: "Leaf" },
  { value: "fa-solid fa-sun", key: "Sun" },
  { value: "fa-solid fa-snowflake", key: "Snowflake" },
  { value: "fa-solid fa-cloud-sun", key: "CloudSun" },
  { value: "fa-solid fa-cloud-rain", key: "CloudRain" },
  { value: "fa-solid fa-cloud-showers-heavy", key: "HeavyRain" },
  { value: "fa-solid fa-wind", key: "Wind" },
  { value: "fa-solid fa-temperature-high", key: "Heat" },
  { value: "fa-solid fa-temperature-low", key: "Cold" },
  { value: "fa-solid fa-fire", key: "Fire" },
  { value: "fa-solid fa-water", key: "Water" },
  { value: "fa-solid fa-mountain", key: "Mountain" },
  { value: "fa-solid fa-tree", key: "Tree" },
  { value: "fa-solid fa-spa", key: "Blossom" },
  { value: "fa-solid fa-fan", key: "Fan" },
  { value: "fa-solid fa-umbrella", key: "Umbrella" },
  { value: "fa-solid fa-moon", key: "Moon" },
  { value: "fa-solid fa-star", key: "Star" },
  { value: "fa-solid fa-wheat-awn", key: "Wheat" },
  { value: "fa-solid fa-apple-whole", key: "Apple" },
  { value: "fa-solid fa-carrot", key: "Carrot" },
  { value: "fa-solid fa-clover", key: "Clover" },
  { value: "fa-solid fa-droplet", key: "Droplet" },
  { value: "fa-solid fa-bolt", key: "Bolt" },
  { value: "fa-solid fa-smog", key: "Fog" },
  { value: "fa-solid fa-holly-berry", key: "Holly" },
  { value: "fa-solid fa-gift", key: "Gift" },
  { value: "fa-solid fa-egg", key: "Egg" },
  { value: "fa-solid fa-feather", key: "Feather" },
  { value: "fa-solid fa-fish", key: "Fish" }
]);

export const DEFAULT_SEASONS = Object.freeze([
  { id: "spring", name: "Spring", icon: "fa-solid fa-seedling", color: SEASON_PALETTE[0], themeSeason: "spring" },
  { id: "summer", name: "Summer", icon: "fa-solid fa-sun", color: SEASON_PALETTE[1], themeSeason: "summer" },
  { id: "autumn", name: "Autumn", icon: "fa-solid fa-leaf", color: SEASON_PALETTE[2], themeSeason: "autumn" },
  { id: "winter", name: "Winter", icon: "fa-solid fa-snowflake", color: SEASON_PALETTE[3], themeSeason: "winter" }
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
  { id: "morning", name: "Morning", length: 1, color: PHASE_PALETTE[0], symbol: "morning" },
  { id: "day", name: "Day", length: 1, color: PHASE_PALETTE[1], symbol: "sun" },
  { id: "afternoon", name: "Afternoon", length: 1, color: PHASE_PALETTE[2], symbol: "afternoon" },
  { id: "evening", name: "Evening", length: 1, color: PHASE_PALETTE[3], symbol: "evening" },
  { id: "night", name: "Night", length: 1, color: PHASE_PALETTE[4], symbol: "night" }
];

const HOLIDAY_PHASES = [
  { id: "morning", name: "Morning", length: 1, color: "#d9a441", symbol: "morning" },
  { id: "festival", name: "Festival", length: 2, color: "#c94f6d", symbol: "star" },
  { id: "evening", name: "Evening", length: 1, color: "#91628f", symbol: "evening" },
  { id: "night", name: "Night", length: 1, color: "#3f4f73", symbol: "night" }
];

export const DEFAULT_PHASE_SYMBOLS = Object.freeze(Object.fromEntries(
  [...DEFAULT_PHASES, ...HOLIDAY_PHASES].map(({ id, symbol }) => [id, symbol])
));

const copy = value => JSON.parse(JSON.stringify(value));

/**
 * The default calendar is deliberately close to the real-world Gregorian
 * calendar so the shipped American holidays fall on recognizable dates.
 * Each month has a base length; a leap rule can add days to one month.
 * The Calendar Settings UI can change every value below.
 */
export const DEFAULT_CALENDAR = Object.freeze({
  id: "common-calendar",
  name: "The Common Calendar",
  startYear: 0,
  // With leap years and weekdayOffset 5, January 1st, 2000 (absolute day
  // 730500) is a Saturday. Leap years add one day to February every four years.
  weekdayOffset: 5,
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
  leapYear: {
    every: 4,
    month: 1,
    days: 1
  },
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
const DEFAULT_LEAP_YEARS_BEFORE_2000 = DEFAULT_CALENDAR.leapYear.every
  ? Math.ceil(2000 / DEFAULT_CALENDAR.leapYear.every)
  : 0;

export const DEFAULT_STATE = Object.freeze({
  // 2000 complete calendar years after the epoch, including their leap days:
  // January 1st, 2000.
  day: (DEFAULT_YEAR_LENGTH * 2000)
    + (DEFAULT_LEAP_YEARS_BEFORE_2000 * DEFAULT_CALENDAR.leapYear.days),
  phase: 0
});

export const DEFAULT_THEME = Object.freeze({
  preset: "default",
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
  calendarBackground: "#141414",
  calendarDayBackground: "#141414",
  headerBackground: "#242424",
  headerText: "#f3efe2",
  weekdayColor: "#a8a18f",
  eventColor: "#e26f62",
  specialDayColor: "#ee9b3a",
  currentDayColor: "#ee9b3a",
  panelOpacity: 0.96,
  calendarBackgroundOpacity: 0.96,
  calendarDayBackgroundOpacity: 0.32,
  headerBackgroundOpacity: 0.96,
  headerTextOpacity: 1,
  weekdayOpacity: 1,
  eventOpacity: 1,
  specialDayOpacity: 1,
  currentDayOpacity: 1,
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
  calendarFont: "Signika, sans-serif",
  calendarHeadingFont: "Modesto Condensed, Signika, serif",
  weekdayFont: "Modesto Condensed, Signika, serif",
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
