import {
  DEFAULT_CALENDAR,
  DEFAULT_SEASONS,
  DEFAULT_THEME,
  MOON_PHASE_NAMES,
  PHASE_PALETTE,
  SEASON_PALETTE,
  SEASON_THEME_IDS
} from "./constants.mjs";
import { normalizePhaseSymbol } from "./phase-symbols.mjs";

/* -------------------------------------------------------------------------- */
/*  Small helpers                                                             */
/* -------------------------------------------------------------------------- */

export const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export const mod = (value, divisor) => ((value % divisor) + divisor) % divisor;

export function clone(value) {
  if ( value === undefined ) return undefined;
  return JSON.parse(JSON.stringify(value));
}

export function makeId(prefix="id") {
  const random = globalThis.crypto?.randomUUID?.().replaceAll("-", "").slice(0, 10)
    ?? Math.random().toString(36).slice(2, 12);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

export function slugify(value, fallback="phase") {
  const slug = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
}

export function asInteger(value, fallback=0) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : fallback;
}

export function asPositive(value, fallback=1) {
  const number = Number(value);
  return Number.isFinite(number) && (number > 0) ? number : fallback;
}

export function safeColor(value, fallback=PHASE_PALETTE[0]) {
  if ( typeof value !== "string" ) return fallback;
  const color = value.trim();
  if ( /^#[0-9a-f]{3,8}$/i.test(color) ) return color;
  if ( /^(rgb|hsl)a?\(/i.test(color) ) return color;
  return fallback;
}

export function safeIconClass(value, fallback="fa-solid fa-leaf") {
  if ( typeof value !== "string" ) return fallback;
  const icon = value.trim();
  if ( !icon ) return fallback;
  return /^[a-z0-9\s-]+$/i.test(icon) ? icon : fallback;
}

export function ordinal(number) {
  const n = Math.abs(Math.trunc(number));
  const suffix = (n % 100 >= 11 && n % 100 <= 13) ? "th"
    : ({1: "st", 2: "nd", 3: "rd"}[n % 10] ?? "th");
  return `${n}${suffix}`;
}

export function weekdayAbbreviation(name) {
  const value = String(name ?? "").trim();
  if ( !value ) return "?";
  const first = value[0]?.toUpperCase() ?? "";
  const second = value[1]?.toLowerCase() ?? "";
  return `${first}${second}`;
}

/* -------------------------------------------------------------------------- */
/*  Normalization                                                             */
/* -------------------------------------------------------------------------- */

function normalizePhases(phases, fallback=DEFAULT_CALENDAR.phases) {
  const source = Array.isArray(phases) && phases.length ? phases : fallback;
  const usedIds = new Set();
  return source.map((raw, index) => {
    const phase = (raw && typeof raw === "object") ? raw : {};
    let id = slugify(phase.id || phase.name, `phase-${index + 1}`);
    let unique = id;
    let count = 2;
    while ( usedIds.has(unique) ) unique = `${id}-${count++}`;
    usedIds.add(unique);
    return {
      id: unique,
      name: String(phase.name ?? `Phase ${index + 1}`).trim() || `Phase ${index + 1}`,
      length: Math.max(0.1, Math.round(asPositive(phase.length, 1) * 100) / 100),
      color: safeColor(phase.color, PHASE_PALETTE[index % PHASE_PALETTE.length]),
      symbol: normalizePhaseSymbol(phase.symbol, unique)
    };
  });
}

function inferThemeSeason(id, name) {
  const text = `${id ?? ""} ${name ?? ""}`.toLowerCase();
  return SEASON_THEME_IDS.find(season => text.includes(season)) ?? "";
}

function normalizeLeapYear(raw, months) {
  const source = (raw && typeof raw === "object") ? raw : {};
  return {
    every: Math.max(0, asInteger(source.every, 0)),
    month: clamp(asInteger(source.month, 1), 0, Math.max(0, months.length - 1)),
    days: Math.max(0, asInteger(source.days, 0))
  };
}

function normalizeSeasons(raw) {
  const source = Array.isArray(raw) ? raw : DEFAULT_SEASONS;
  const usedIds = new Set();
  return source.map((rawSeason, index) => {
    const season = (rawSeason && typeof rawSeason === "object") ? rawSeason : {};
    let baseId = slugify(season.id || season.name, `season-${index + 1}`);
    let id = baseId;
    let count = 2;
    while ( usedIds.has(id) ) id = `${baseId}-${count++}`;
    usedIds.add(id);
    const requestedTheme = String(season.themeSeason ?? "").trim().toLowerCase();
    const hasThemeChoice = Object.prototype.hasOwnProperty.call(season, "themeSeason");
    return {
      id,
      name: String(season.name ?? `Season ${index + 1}`).trim() || `Season ${index + 1}`,
      icon: safeIconClass(season.icon,
        DEFAULT_SEASONS[index % DEFAULT_SEASONS.length]?.icon ?? "fa-solid fa-leaf"),
      color: safeColor(season.color, SEASON_PALETTE[index % SEASON_PALETTE.length]),
      themeSeason: SEASON_THEME_IDS.includes(requestedTheme)
        ? requestedTheme
        : (hasThemeChoice ? "" : inferThemeSeason(id, season.name))
    };
  });
}

export function normalizeCalendar(raw) {
  const source = (raw && typeof raw === "object") ? raw : {};
  const fallback = DEFAULT_CALENDAR;
  const hasConfiguredSeasons = Array.isArray(source.seasons);
  const seasons = normalizeSeasons(source.seasons);

  const weekdays = (Array.isArray(source.weekdays) ? source.weekdays : fallback.weekdays)
    .map((day, index) => String(day ?? "").trim() || `Day ${index + 1}`);
  if ( !weekdays.length ) weekdays.push("Day 1");

  const months = (Array.isArray(source.months) ? source.months : fallback.months)
    .map((rawMonth, index) => {
      const month = (rawMonth && typeof rawMonth === "object") ? rawMonth : {};
      const name = String(month.name ?? `Month ${index + 1}`).trim() || `Month ${index + 1}`;
      const abbr = String(month.abbr ?? name.slice(0, 3)).trim().slice(0, 3);
      const seasonValue = String(month.season ?? "").trim();
      let season = seasons.find(entry =>
        entry.id === seasonValue || entry.name.toLowerCase() === seasonValue.toLowerCase())?.id ?? "";
      if ( !season && !seasonValue && !hasConfiguredSeasons ) {
        season = fallback.months[index]?.season ?? "";
        if ( !seasons.some(entry => entry.id === season) ) season = "";
      }
      return {
        name,
        abbr: abbr || name.slice(0, 3),
        days: Math.max(1, asInteger(month.days, 30)),
        season
      };
    });
  if ( !months.length ) months.push({ name: "Month 1", days: 30, season: "" });

  const usedMoonIds = new Set();
  const moons = (Array.isArray(source.moons) ? source.moons : fallback.moons)
    .map((rawMoon, index) => {
      const moon = (rawMoon && typeof rawMoon === "object") ? rawMoon : {};
      let id = slugify(moon.id || moon.name, `moon-${index + 1}`);
      let unique = id;
      let count = 2;
      while ( usedMoonIds.has(unique) ) unique = `${id}-${count++}`;
      usedMoonIds.add(unique);
      return {
        id: unique,
        name: String(moon.name ?? `Moon ${index + 1}`).trim() || `Moon ${index + 1}`,
        color: safeColor(moon.color, "#e9e2c8"),
        cycleDays: Math.max(0.01, Math.round(asPositive(moon.cycleDays, 29.5) * 100) / 100),
        offset: mod(Number.isFinite(Number(moon.offset)) ? Number(moon.offset) : 0, 1)
      };
    });

  const weekdayOffset = mod(asInteger(source.weekdayOffset, fallback.weekdayOffset), weekdays.length);
  const phases = normalizePhases(source.phases, fallback.phases);
  const rawWeekdayPhases = Array.isArray(source.weekdayPhases) ? source.weekdayPhases : [];
  const weekdayPhases = weekdays.map((_, index) => {
    const entry = rawWeekdayPhases[index];
    return (Array.isArray(entry) && entry.length) ? normalizePhases(entry, phases) : null;
  });

  return {
    id: String(source.id ?? "custom-calendar"),
    name: String(source.name ?? fallback.name).trim() || fallback.name,
    startYear: asInteger(source.startYear, fallback.startYear),
    weekdayOffset,
    weekdays,
    months,
    // Older calendars did not have a leap rule. Missing data stays disabled so
    // an existing world's dates do not shift after an update; new worlds get
    // the default rule from DEFAULT_CALENDAR.
    leapYear: normalizeLeapYear(source.leapYear, months),
    seasons,
    phases,
    weekdayPhases,
    moons
  };
}

export function normalizeSpecialDays(raw, calendar) {
  const source = Array.isArray(raw) ? raw : [];
  const usedIds = new Set();
  return source.map((rawEntry, index) => {
    const entry = (rawEntry && typeof rawEntry === "object") ? rawEntry : {};
    let baseId = slugify(entry.id || entry.name, `special-${index + 1}`);
    let id = baseId;
    let count = 2;
    while ( usedIds.has(id) ) id = `${baseId}-${count++}`;
    usedIds.add(id);

    const fallbackPhases = calendar.phases;
    const phases = normalizePhases(entry.phases, fallbackPhases);

    return {
      id,
      name: String(entry.name ?? "Special Day").trim() || "Special Day",
      // Shortening a calendar must not permanently move a stored holiday.
      month: Math.max(0, asInteger(entry.month, 0)),
      day: Math.max(0, asInteger(entry.day, 0)),
      year: entry.repeatYearly === false ? asInteger(entry.year, calendar.startYear) : null,
      repeatYearly: entry.repeatYearly !== false,
      phases
    };
  });
}

export function normalizeEvents(raw, calendar) {
  const source = Array.isArray(raw) ? raw : [];
  const usedIds = new Set();
  return source.map((rawEvent, index) => {
    const event = (rawEvent && typeof rawEvent === "object") ? rawEvent : {};
    let baseId = slugify(event.id || `event-${index + 1}`, `event-${index + 1}`);
    let id = baseId;
    let count = 2;
    while ( usedIds.has(id) ) id = `${baseId}-${count++}`;
    usedIds.add(id);

    const repeatRaw = (event.repeat && typeof event.repeat === "object") ? event.repeat : {};
    const repeat = {
      type: ["none", "days", "weekly", "monthly", "yearly"].includes(repeatRaw.type)
        ? repeatRaw.type : "none",
      interval: Math.max(1, asInteger(repeatRaw.interval, 1))
    };

    return {
      id,
      year: asInteger(event.year, calendar.startYear),
      // Keep the original anchor even while that date is absent.
      month: Math.max(0, asInteger(event.month, 0)),
      day: Math.max(0, asInteger(event.day, 0)),
      name: String(event.name ?? "").trim(),
      description: String(event.description ?? "").trim(),
      phases: Array.isArray(event.phases) ? event.phases.map(String) : [],
      alarm: event.alarm === true,
      repeat,
      fired: Array.isArray(event.fired) ? event.fired.map(String).slice(-100) : [],
      createdAt: asInteger(event.createdAt, 0)
    };
  });
}

export function getEventLabel(event) {
  const name = String(event?.name ?? "").trim();
  if ( name ) return name;
  return String(event?.description ?? "").trim() || "Calendar Event";
}

export function normalizeTheme(raw) {
  const source = (raw && typeof raw === "object") ? raw : {};
  const colors = source.phaseColors;
  const opacity = (value, fallback) => clamp(
    Number.isFinite(Number(value)) ? Number(value) : fallback, 0, 1);
  const preset = String(source.preset ?? "custom").trim();
  return {
    preset: /^[a-z][a-z0-9-]*$/i.test(preset) ? preset : "custom",
    background: safeColor(source.background, DEFAULT_THEME.background),
    panel: safeColor(source.panel, DEFAULT_THEME.panel),
    text: safeColor(source.text, DEFAULT_THEME.text),
    muted: safeColor(source.muted, DEFAULT_THEME.muted),
    accent: safeColor(source.accent, DEFAULT_THEME.accent),
    border: safeColor(source.border, DEFAULT_THEME.border),
    clockFace: safeColor(source.clockFace, DEFAULT_THEME.clockFace),
    clockRim: safeColor(source.clockRim, DEFAULT_THEME.clockRim),
    innerFace: safeColor(source.innerFace, DEFAULT_THEME.innerFace),
    pointer: safeColor(source.pointer, DEFAULT_THEME.pointer),
    moonShadow: safeColor(source.moonShadow, DEFAULT_THEME.moonShadow),
    clockText: safeColor(source.clockText, DEFAULT_THEME.clockText),
    clockMuted: safeColor(source.clockMuted, DEFAULT_THEME.clockMuted),
    clockAccent: safeColor(source.clockAccent, DEFAULT_THEME.clockAccent),
    clockBorder: safeColor(source.clockBorder, DEFAULT_THEME.clockBorder),
    clockPointerOutline: safeColor(source.clockPointerOutline, DEFAULT_THEME.clockPointerOutline),
    clockEventBackground: safeColor(source.clockEventBackground, DEFAULT_THEME.clockEventBackground),
    dayBorder: safeColor(source.dayBorder, DEFAULT_THEME.dayBorder),
    calendarBackground: safeColor(source.calendarBackground, DEFAULT_THEME.calendarBackground),
    calendarDayBackground: safeColor(source.calendarDayBackground, DEFAULT_THEME.calendarDayBackground),
    headerBackground: safeColor(source.headerBackground, DEFAULT_THEME.headerBackground),
    headerText: safeColor(source.headerText, DEFAULT_THEME.headerText),
    weekdayColor: safeColor(source.weekdayColor, DEFAULT_THEME.weekdayColor),
    eventColor: safeColor(source.eventColor, DEFAULT_THEME.eventColor),
    specialDayColor: safeColor(source.specialDayColor, DEFAULT_THEME.specialDayColor),
    currentDayColor: safeColor(source.currentDayColor, DEFAULT_THEME.currentDayColor),
    panelOpacity: clamp(Number.isFinite(Number(source.panelOpacity))
      ? Number(source.panelOpacity) : DEFAULT_THEME.panelOpacity, 0, 1),
    calendarBackgroundOpacity: opacity(source.calendarBackgroundOpacity, DEFAULT_THEME.calendarBackgroundOpacity),
    calendarDayBackgroundOpacity: opacity(source.calendarDayBackgroundOpacity,
      DEFAULT_THEME.calendarDayBackgroundOpacity),
    headerBackgroundOpacity: opacity(source.headerBackgroundOpacity, DEFAULT_THEME.headerBackgroundOpacity),
    headerTextOpacity: opacity(source.headerTextOpacity, DEFAULT_THEME.headerTextOpacity),
    weekdayOpacity: opacity(source.weekdayOpacity, DEFAULT_THEME.weekdayOpacity),
    eventOpacity: opacity(source.eventOpacity, DEFAULT_THEME.eventOpacity),
    specialDayOpacity: opacity(source.specialDayOpacity, DEFAULT_THEME.specialDayOpacity),
    currentDayOpacity: opacity(source.currentDayOpacity, DEFAULT_THEME.currentDayOpacity),
    blur: clamp(asInteger(source.blur, DEFAULT_THEME.blur), 0, 30),
    radius: clamp(asInteger(source.radius, DEFAULT_THEME.radius), 0, 30),
    clockOpacity: opacity(source.clockOpacity, DEFAULT_THEME.clockOpacity),
    clockFaceOpacity: opacity(source.clockFaceOpacity, DEFAULT_THEME.clockFaceOpacity),
    wedgeOpacity: opacity(source.wedgeOpacity, DEFAULT_THEME.wedgeOpacity),
    innerFaceOpacity: opacity(source.innerFaceOpacity, DEFAULT_THEME.innerFaceOpacity),
    clockRimOpacity: opacity(source.clockRimOpacity, DEFAULT_THEME.clockRimOpacity),
    clockBorderOpacity: opacity(source.clockBorderOpacity, DEFAULT_THEME.clockBorderOpacity),
    clockTextOpacity: opacity(source.clockTextOpacity, DEFAULT_THEME.clockTextOpacity),
    clockPointerOpacity: opacity(source.clockPointerOpacity, DEFAULT_THEME.clockPointerOpacity),
    clockMoonOpacity: opacity(source.clockMoonOpacity, DEFAULT_THEME.clockMoonOpacity),
    clockEventOpacity: opacity(source.clockEventOpacity, DEFAULT_THEME.clockEventOpacity),
    dayBorderOpacity: opacity(source.dayBorderOpacity, DEFAULT_THEME.dayBorderOpacity),
    fontPrimary: String(source.fontPrimary ?? DEFAULT_THEME.fontPrimary),
    fontHeading: String(source.fontHeading ?? DEFAULT_THEME.fontHeading),
    clockFont: String(source.clockFont ?? DEFAULT_THEME.clockFont),
    calendarFont: String(source.calendarFont ?? DEFAULT_THEME.calendarFont),
    calendarHeadingFont: String(source.calendarHeadingFont ?? DEFAULT_THEME.calendarHeadingFont),
    weekdayFont: String(source.weekdayFont ?? DEFAULT_THEME.weekdayFont),
    phaseColors: (Array.isArray(colors) && colors.length ? colors : DEFAULT_THEME.phaseColors)
      .map((color, index) => safeColor(color, PHASE_PALETTE[index % PHASE_PALETTE.length]))
  };
}

/* -------------------------------------------------------------------------- */
/*  Calendar mathematics                                                      */
/* -------------------------------------------------------------------------- */

export function getBaseYearLength(calendar) {
  return calendar.months.reduce((total, month) => total + month.days, 0);
}

export function isLeapYear(calendar, year) {
  const rule = calendar.leapYear;
  if ( !rule?.every || !(rule.days > 0) ) return false;
  const offset = asInteger(year, calendar.startYear) - calendar.startYear;
  // The calendar epoch is the beginning of the leap cycle. Years before the
  // start year keep their base length so date maths stays consistent.
  if ( offset < 0 ) return false;
  return mod(offset, rule.every) === 0;
}

/** Largest possible length of a month, including its leap days. */
export function getMonthMaxDays(calendar, monthIndex) {
  const index = clamp(asInteger(monthIndex, 0), 0, Math.max(0, calendar.months.length - 1));
  const base = calendar.months[index]?.days ?? 0;
  const rule = calendar.leapYear;
  return (rule?.every && rule.days > 0 && index === rule.month) ? base + rule.days : base;
}

export function getMonthDays(calendar, monthIndex, year=calendar.startYear) {
  const index = clamp(asInteger(monthIndex, 0), 0, Math.max(0, calendar.months.length - 1));
  const base = calendar.months[index]?.days ?? 0;
  return (isLeapYear(calendar, year) && index === calendar.leapYear?.month)
    ? base + calendar.leapYear.days
    : base;
}

/** Absolute day of the first day of `year`, counting every leap day before it. */
export function getDaysBeforeYear(calendar, year) {
  const offset = asInteger(year, calendar.startYear) - calendar.startYear;
  const baseLength = getBaseYearLength(calendar);
  const rule = calendar.leapYear;
  if ( !rule?.every || !(rule.days > 0) ) return offset * baseLength;
  // Leap years are startYear, startYear + every, ... and only years before
  // `year` contribute. Math.ceil also handles a partial first cycle.
  const leapCount = offset > 0 ? Math.ceil(offset / rule.every) : 0;
  return (offset * baseLength) + (leapCount * rule.days);
}

export function getYearLength(calendar, year=calendar.startYear) {
  return getBaseYearLength(calendar) + (isLeapYear(calendar, year) ? calendar.leapYear.days : 0);
}

/**
 * Total number of phases in a whole year. Weekly phase schedules repeat every
 * week, so only the first and last partial weeks need to be counted one day at
 * a time. Special days are sparse overrides and are applied by date.
 */
export function getYearPhaseCount(calendar, specialDays, year=calendar.startYear) {
  const weekLength = calendar.weekdays.length;
  const weekdayCounts = calendar.weekdays.map((_, index) => {
    const phases = calendar.weekdayPhases?.[index];
    return (Array.isArray(phases) && phases.length) ? phases.length : calendar.phases.length;
  });
  const yearLength = getYearLength(calendar, year);
  const firstWeekday = getWeekday(calendar, getDaysBeforeYear(calendar, year));
  const weekTotal = weekdayCounts.reduce((sum, count) => sum + count, 0);
  const fullWeeks = Math.floor(yearLength / weekLength);
  const remainingDays = yearLength % weekLength;
  let total = fullWeeks * weekTotal;
  for ( let index = 0; index < remainingDays; index++ ) {
    total += weekdayCounts[(firstWeekday + index) % weekLength];
  }

  if ( !Array.isArray(specialDays) || !specialDays.length ) return total;

  // Match getSpecialDayForDate(): the first configured special day that
  // occurs on a date wins, so overlapping entries are only counted once.
  const seen = new Set();
  for ( const special of specialDays ) {
    if ( special.repeatYearly === false && special.year !== year ) continue;
    // A special day on a leap-only date must not be clamped onto the last day
    // of the month in a non-leap year. getPhaseLayout() only matches days that
    // actually exist, so skip the occurrence here as well.
    if ( !calendar.months[special.month] || special.day >= getMonthDays(calendar, special.month, year) ) continue;
    const date = dateFromParts(calendar, year, special.month, special.day);
    if ( date.year !== year || seen.has(date.absoluteDay) ) continue;
    seen.add(date.absoluteDay);
    total += special.phases.length - weekdayCounts[date.weekdayIndex];
  }
  return total;
}

export function getMonthStartDay(calendar, monthIndex, year=calendar.startYear) {
  let total = 0;
  for ( let i = 0; i < monthIndex; i++ ) total += getMonthDays(calendar, i, year);
  return total;
}

export function getWeekday(calendar, absoluteDay) {
  return mod(absoluteDay + calendar.weekdayOffset, calendar.weekdays.length);
}

export function getWeekdayForDate(calendar, date) {
  return getWeekday(calendar, date.absoluteDay);
}

function yearIndexForDay(calendar, day) {
  const rule = calendar.leapYear;
  const base = getBaseYearLength(calendar);
  if ( day < 0 || !rule?.every || !(rule.days > 0) ) return Math.floor(day / base);

  // Every cycle begins with the long year. Subtract its extra days once
  // before counting complete base years in the remainder of this cycle.
  const cycle = base * rule.every + rule.days;
  const completed = Math.floor(day / cycle) * rule.every;
  return completed + Math.floor(Math.max(0, day % cycle - rule.days) / base);
}

export function dateFromAbsolute(calendar, absoluteDay) {
  const day = asInteger(absoluteDay, 0);
  const yearIndex = yearIndexForDay(calendar, day);
  const year = calendar.startYear + yearIndex;
  let dayOfYear = day - getDaysBeforeYear(calendar, year);

  let monthIndex = 0;
  while ( monthIndex < calendar.months.length - 1
    && dayOfYear >= getMonthDays(calendar, monthIndex, year) ) {
    dayOfYear -= getMonthDays(calendar, monthIndex, year);
    monthIndex++;
  }

  const month = calendar.months[monthIndex];
  const weekdayIndex = getWeekday(calendar, day);
  return {
    year,
    month: monthIndex,
    day: dayOfYear,
    absoluteDay: day,
    monthName: month.name,
    monthAbbr: month.abbr ?? month.name.slice(0, 3),
    monthDays: getMonthDays(calendar, monthIndex, year),
    weekdayIndex,
    weekdayName: calendar.weekdays[weekdayIndex],
    weekdayAbbr: weekdayAbbreviation(calendar.weekdays[weekdayIndex])
  };
}

export function dateFromParts(calendar, year, month, day) {
  const monthIndex = clamp(asInteger(month, 0), 0, Math.max(0, calendar.months.length - 1));
  const targetYear = asInteger(year, calendar.startYear);
  const dayIndex = clamp(asInteger(day, 0), 0,
    Math.max(0, getMonthDays(calendar, monthIndex, targetYear) - 1));
  const absoluteDay = getDaysBeforeYear(calendar, targetYear)
    + getMonthStartDay(calendar, monthIndex, targetYear) + dayIndex;
  return dateFromAbsolute(calendar, absoluteDay);
}

export function absoluteFromParts(calendar, year, month, day) {
  return dateFromParts(calendar, year, month, day).absoluteDay;
}

export function formatDateShort(calendar, absoluteDay) {
  const date = dateFromAbsolute(calendar, absoluteDay);
  return `${date.monthAbbr}, ${ordinal(date.day + 1)}, ${date.weekdayAbbr}`;
}

export function formatDateLong(calendar, absoluteDay) {
  const date = dateFromAbsolute(calendar, absoluteDay);
  return `${date.weekdayName}, ${date.monthName} ${ordinal(date.day + 1)}, ${date.year}`;
}

export function getSeasonForMonth(calendar, monthIndex) {
  const months = calendar?.months ?? [];
  const month = months[clamp(asInteger(monthIndex, 0), 0, Math.max(0, months.length - 1))];
  if ( !month?.season ) return null;
  return (calendar.seasons ?? []).find(season => season.id === month.season) ?? null;
}

export function getSeasonForDate(calendar, date) {
  return getSeasonForMonth(calendar, date?.month);
}

export function getSeasonForAbsolute(calendar, absoluteDay) {
  return getSeasonForDate(calendar, dateFromAbsolute(calendar, absoluteDay));
}

/* -------------------------------------------------------------------------- */
/*  Special days, phases, and state                                           */
/* -------------------------------------------------------------------------- */

export function getSpecialDayForDate(calendar, specialDays, date) {
  if ( !Array.isArray(specialDays) ) return null;
  return specialDays.find(special => {
    if ( special.month !== date.month || special.day !== date.day ) return false;
    if ( special.repeatYearly !== false ) return true;
    return special.year === date.year;
  }) ?? null;
}

export function getSpecialDayForAbsolute(calendar, specialDays, absoluteDay) {
  return getSpecialDayForDate(calendar, specialDays, dateFromAbsolute(calendar, absoluteDay));
}

/**
 * Resolve which phase sequence applies to a date.
 *
 * Precedence:
 *   1. A special day (holiday, festival, one-off) overrides everything.
 *   2. A custom weekly sequence for that weekday.
 *   3. The calendar's ordinary default phases.
 *
 * Weekly sequences never turn a date into a special day; `special` is null for
 * them so calendar markers and event behavior keep treating it as ordinary.
 */
export function getPhaseSchedule(calendar, specialDays, absoluteDay) {
  const date = dateFromAbsolute(calendar, absoluteDay);
  const special = getSpecialDayForDate(calendar, specialDays, date);
  const base = {
    date,
    weekdayIndex: date.weekdayIndex,
    weekdayName: date.weekdayName,
    special: null
  };

  if ( special?.phases?.length ) {
    return { ...base, phases: special.phases, source: "special", special };
  }

  const weekdayPhases = calendar.weekdayPhases?.[date.weekdayIndex];
  if ( Array.isArray(weekdayPhases) && weekdayPhases.length ) {
    return { ...base, phases: weekdayPhases, source: "weekday" };
  }

  return { ...base, phases: calendar.phases, source: "default" };
}

export function getPhasesForAbsolute(calendar, specialDays, absoluteDay) {
  return getPhaseSchedule(calendar, specialDays, absoluteDay).phases;
}

export function getPhaseLayout(calendar, specialDays, absoluteDay) {
  const schedule = getPhaseSchedule(calendar, specialDays, absoluteDay);
  const phases = schedule.phases;
  const total = phases.reduce((sum, phase) => sum + phase.length, 0) || 1;
  let start = 0;
  return {
    ...schedule,
    phases,
    total,
    entries: phases.map((phase, index) => {
      const end = start + (phase.length / total);
      const entry = { phase, index, start, end };
      start = end;
      return entry;
    })
  };
}

export function normalizeState(calendar, specialDays, rawState) {
  const source = (rawState && typeof rawState === "object") ? rawState : {};
  const day = asInteger(source.day, 0);
  const layout = getPhaseLayout(calendar, specialDays, day);
  const phase = clamp(asInteger(source.phase, 0), 0, layout.phases.length - 1);
  return { day, phase };
}

export function stepState(calendar, specialDays, rawState, delta) {
  // Phase length only changes the width of a clock wedge. Stepping always
  // moves exactly one phase index, so API advance/reduce is unaffected by it.
  const state = normalizeState(calendar, specialDays, rawState);
  let remaining = asInteger(delta, 0);
  if ( !remaining ) return state;

  let { day, phase } = state;

  if ( remaining > 0 ) {
    const layout = getPhaseLayout(calendar, specialDays, day);
    const leftInDay = layout.phases.length - 1 - phase;
    if ( remaining <= leftInDay ) return { day, phase: phase + remaining };
    remaining -= leftInDay + 1;
    day++;

    while ( remaining > 0 ) {
      const date = dateFromAbsolute(calendar, day);
      if ( date.month === 0 && date.day === 0 ) {
        const yearTotal = getYearPhaseCount(calendar, specialDays, date.year);
        if ( remaining >= yearTotal ) {
          remaining -= yearTotal;
          day = getDaysBeforeYear(calendar, date.year + 1);
          continue;
        }
      }

      const dayLayout = getPhaseLayout(calendar, specialDays, day);
      if ( remaining < dayLayout.phases.length ) return { day, phase: remaining };
      remaining -= dayLayout.phases.length;
      day++;
    }
    return { day, phase: 0 };
  }

  remaining = -remaining;
  if ( remaining <= phase ) return { day, phase: phase - remaining };
  remaining -= phase + 1;
  day--;

  while ( true ) {
    const date = dateFromAbsolute(calendar, day);
    const isLastDayOfYear = date.month === calendar.months.length - 1
      && date.day === date.monthDays - 1;

    // Jump over complete years instead of visiting every day. This keeps very
    // large rewinds bounded even when a year has only a few phases.
    if ( isLastDayOfYear ) {
      const yearTotal = getYearPhaseCount(calendar, specialDays, date.year);
      if ( remaining >= yearTotal ) {
        remaining -= yearTotal;
        day = getDaysBeforeYear(calendar, date.year) - 1;
        continue;
      }
    }

    const dayLayout = getPhaseLayout(calendar, specialDays, day);
    if ( remaining < dayLayout.phases.length ) {
      return { day, phase: dayLayout.phases.length - 1 - remaining };
    }
    remaining -= dayLayout.phases.length;
    day--;
  }
}

export function advanceToNextDay(calendar, specialDays, rawState) {
  const state = normalizeState(calendar, specialDays, rawState);
  return { day: state.day + 1, phase: 0 };
}

/**
 * Resolve a click on a clock wedge. A phase that has already passed today is
 * requested on the next day. The target day is matched by phase id, not by
 * wedge position, because neighboring schedules can have different lists. If
 * the phase does not exist on the target day, the click falls back to its
 * first phase and reports `missing`.
 */
export function resolveClockPhaseClick(calendar, specialDays, rawState, clickedIndex) {
  const state = normalizeState(calendar, specialDays, rawState);
  const index = asInteger(clickedIndex, -1);
  if ( index < 0 || index === state.phase ) return null;

  const layout = getPhaseLayout(calendar, specialDays, state.day);
  const clicked = layout.entries[index]?.phase;
  if ( !clicked ) return null;

  const targetDay = index < state.phase ? state.day + 1 : state.day;
  const targetLayout = getPhaseLayout(calendar, specialDays, targetDay);
  const targetIndex = targetLayout.phases.findIndex(phase => phase.id === clicked.id);
  if ( targetIndex < 0 ) {
    return { day: targetDay, phase: 0, missing: true };
  }
  return { day: targetDay, phase: targetIndex, missing: false };
}

export function getPhaseAtProgress(layout, progress) {
  const p = clamp(Number(progress), 0, 1);
  if ( p >= 1 ) {
    const last = layout.entries[layout.entries.length - 1];
    return { ...last, phase: last.phase, active: true };
  }
  return layout.entries.find(entry => p >= entry.start && p < entry.end)
    ?? layout.entries[0];
}

export function getPhaseCenterProgress(layout, phaseIndex) {
  const entry = layout.entries[clamp(phaseIndex, 0, layout.entries.length - 1)];
  return entry ? (entry.start + entry.end) / 2 : 0;
}

export function getPhaseStartProgress(layout, phaseIndex) {
  const entry = layout.entries[clamp(phaseIndex, 0, layout.entries.length - 1)];
  return entry ? entry.start : 0;
}

export function getDayProgress(calendar, specialDays, rawState, position="center") {
  const state = normalizeState(calendar, specialDays, rawState);
  const layout = getPhaseLayout(calendar, specialDays, state.day);
  return position === "start"
    ? getPhaseStartProgress(layout, state.phase)
    : getPhaseCenterProgress(layout, state.phase);
}

/* -------------------------------------------------------------------------- */
/*  Clock geometry and transitions                                            */
/* -------------------------------------------------------------------------- */

function polar(cx, cy, radius, degrees) {
  const radians = degrees * Math.PI / 180;
  return { x: cx + (radius * Math.cos(radians)), y: cy + (radius * Math.sin(radians)) };
}

export function buildWedges(layout, {
  cx = 170,
  cy = 185,
  radius = 158,
  startAngle = 180,
  endAngle = 360,
  gap = 0.55
} = {}) {
  const range = endAngle - startAngle;
  return layout.entries.map(entry => {
    const a0 = startAngle + (range * entry.start) + (gap / 2);
    const a1 = startAngle + (range * entry.end) - (gap / 2);
    const p0 = polar(cx, cy, radius, a0);
    const p1 = polar(cx, cy, radius, a1);
    const largeArc = (a1 - a0) > 180 ? 1 : 0;
    return {
      ...entry,
      path: `M ${cx} ${cy} L ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} `
        + `A ${radius} ${radius} 0 ${largeArc} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} Z`,
      color: entry.phase.color || PHASE_PALETTE[entry.index % PHASE_PALETTE.length]
    };
  });
}

export function buildTransition(calendar, specialDays, rawPrevious, rawNext) {
  const previous = normalizeState(calendar, specialDays, rawPrevious);
  const final = normalizeState(calendar, specialDays, rawNext);
  let next = final;
  let capped = false;

  // A jump spanning more than a year would create thousands of animation
  // segments. Animate at most to the nearest year boundary, then let the clock
  // snap to the real state when the animation finishes.
  const previousDate = dateFromAbsolute(calendar, previous.day);
  if ( Math.abs(final.day - previous.day) > getYearLength(calendar, previousDate.year) ) {
    capped = true;
    if ( final.day > previous.day ) {
      next = normalizeState(calendar, specialDays, {
        day: getDaysBeforeYear(calendar, previousDate.year + 1),
        phase: 0
      });
    }
    else {
      next = normalizeState(calendar, specialDays, {
        day: getDaysBeforeYear(calendar, previousDate.year),
        phase: 0
      });
    }
  }

  const segments = [];

  const addSegment = (dayIndex, from, to) => {
    const layout = getPhaseLayout(calendar, specialDays, dayIndex);
    if ( Math.abs(to - from) < 0.00001 && segments.length ) return;
    segments.push({ dayIndex, layout, from, to });
  };

  if ( next.day === previous.day ) {
    const layout = getPhaseLayout(calendar, specialDays, previous.day);
    addSegment(previous.day, getPhaseCenterProgress(layout, previous.phase),
      getPhaseCenterProgress(layout, next.phase));
  }
  else if ( next.day > previous.day ) {
    const previousLayout = getPhaseLayout(calendar, specialDays, previous.day);
    addSegment(previous.day, getPhaseCenterProgress(previousLayout, previous.phase), 1);

    for ( let day = previous.day + 1; day < next.day; day++ ) addSegment(day, 0, 1);

    const nextLayout = getPhaseLayout(calendar, specialDays, next.day);
    addSegment(next.day, 0, getPhaseCenterProgress(nextLayout, next.phase));
  }
  else {
    const previousLayout = getPhaseLayout(calendar, specialDays, previous.day);
    addSegment(previous.day, getPhaseCenterProgress(previousLayout, previous.phase), 0);

    for ( let day = previous.day - 1; day > next.day; day-- ) addSegment(day, 1, 0);

    const nextLayout = getPhaseLayout(calendar, specialDays, next.day);
    addSegment(next.day, 1, getPhaseCenterProgress(nextLayout, next.phase));
  }

  const totalSpan = segments.reduce((sum, segment) => sum + Math.abs(segment.to - segment.from), 0);
  const travelDays = Math.abs(next.day - previous.day);
  const duration = travelDays > 0
    ? Math.min(6000, Math.max(1800, 1300 + (totalSpan * 900)))
    : Math.min(6000, Math.max(900, totalSpan * 2100));

  return {
    previous,
    next,
    final,
    capped,
    segments,
    totalSpan,
    duration,
    direction: final.day === previous.day
      ? Math.sign(final.phase - previous.phase)
      : Math.sign(final.day - previous.day)
  };
}

/* -------------------------------------------------------------------------- */
/*  Moons                                                                     */
/* -------------------------------------------------------------------------- */

export function moonPhaseFraction(moon, absoluteDay, dayFraction=0) {
  const days = Number(absoluteDay) + clamp(Number(dayFraction) || 0, 0, 1);
  return mod((days / moon.cycleDays) + moon.offset, 1);
}

export function moonLitPath(fraction, cx=12, cy=12, radius=10) {
  const phase = mod(Number(fraction) || 0, 1);
  const top = `${cx} ${cy - radius}`;
  const bottom = `${cx} ${cy + radius}`;
  const cos = Math.cos(phase * Math.PI * 2);
  const rx = Math.max(0.001, radius * Math.abs(cos));
  let outer;
  let terminator;
  if ( phase < 0.25 ) {
    outer = `A ${radius} ${radius} 0 0 1 ${bottom}`;
    terminator = `A ${rx} ${radius} 0 0 0 ${top}`;
  }
  else if ( phase < 0.5 ) {
    outer = `A ${radius} ${radius} 0 0 1 ${bottom}`;
    terminator = `A ${rx} ${radius} 0 0 1 ${top}`;
  }
  else if ( phase < 0.75 ) {
    outer = `A ${radius} ${radius} 0 0 0 ${bottom}`;
    terminator = `A ${rx} ${radius} 0 0 0 ${top}`;
  }
  else {
    outer = `A ${radius} ${radius} 0 0 0 ${bottom}`;
    terminator = `A ${rx} ${radius} 0 0 1 ${top}`;
  }
  return `M ${top} ${outer} ${terminator} Z`;
}

export function getMoonView(moon, absoluteDay, dayFraction=0) {
  const fraction = moonPhaseFraction(moon, absoluteDay, dayFraction);
  const illumination = (1 - Math.cos(fraction * Math.PI * 2)) / 2;
  const phaseIndex = Math.round(fraction * 8) % 8;
  return {
    ...moon,
    fraction,
    phase: fraction,
    phaseIndex,
    phaseName: MOON_PHASE_NAMES[phaseIndex],
    illumination,
    illuminationPercent: Math.round(illumination * 100),
    path: moonLitPath(fraction)
  };
}

export function resolveMoonPhaseTarget(input) {
  if ( typeof input === "string" ) {
    const index = MOON_PHASE_NAMES.findIndex(name => name.toLowerCase() === input.trim().toLowerCase());
    if ( index >= 0 ) return index / 8;
    const numeric = Number(input);
    if ( Number.isFinite(numeric) ) return mod(numeric, 1);
    return null;
  }
  if ( typeof input === "number" ) {
    if ( !Number.isFinite(input) ) return null;
    return mod(input, 1);
  }
  if ( input && typeof input === "object" ) {
    if ( typeof input.name === "string" ) return resolveMoonPhaseTarget(input.name);
    if ( Number.isFinite(Number(input.fraction)) ) return mod(Number(input.fraction), 1);
    if ( Number.isFinite(Number(input.phase)) ) return mod(Number(input.phase), 1);
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/*  Events and recurrences                                                    */
/* -------------------------------------------------------------------------- */

export function getEventStartAbsolute(calendar, event) {
  const { month, day } = event;
  let year = event.year;
  if ( !calendar.months[month] || day >= getMonthMaxDays(calendar, month) ) return null;
  if ( day >= getMonthDays(calendar, month, year) ) {
    // A changed leap cycle can invalidate the anchor of an annual series.
    // Resume it on its next valid occurrence, never the day before.
    if ( event.repeat?.type !== "yearly" ) return null;
    const every = calendar.leapYear.every;
    year = calendar.startYear + Math.max(0, Math.ceil((year - calendar.startYear) / every)) * every;
  }
  return getDaysBeforeYear(calendar, year) + getMonthStartDay(calendar, month, year) + day;
}

export function eventOccursOn(calendar, event, date) {
  const start = getEventStartAbsolute(calendar, event);
  const absoluteDay = date.absoluteDay;
  if ( start === null || absoluteDay < start ) return false;

  switch ( event.repeat?.type ?? "none" ) {
    case "none":
      return absoluteDay === start;
    case "days": {
      const interval = Math.max(1, asInteger(event.repeat.interval, 1));
      return ((absoluteDay - start) % interval) === 0;
    }
    case "weekly":
      return ((absoluteDay - start) % calendar.weekdays.length) === 0;
    case "monthly":
      return date.day === event.day;
    case "yearly":
      return (date.month === event.month) && (date.day === event.day);
    default:
      return absoluteDay === start;
  }
}

export function getEventsForDate(calendar, events, date) {
  return events.filter(event => eventOccursOn(calendar, event, date));
}

export function getFirstEventPhaseEntry(layout, event) {
  const selected = layout.entries
    .filter(entry => event.phases.includes(entry.phase.id))
    .sort((a, b) => a.index - b.index);
  return selected[0] ?? null;
}

export function getEventAlarmEntry(calendar, specialDays, event, absoluteDay, layout=null) {
  const phaseLayout = layout ?? getPhaseLayout(calendar, specialDays, absoluteDay);
  return getFirstEventPhaseEntry(phaseLayout, event);
}

export function getEventFireEntry(calendar, specialDays, event) {
  const start = getEventStartAbsolute(calendar, event);
  return start === null ? null : getEventAlarmEntry(calendar, specialDays, event, start);
}

export function getEventPhaseNames(calendar, specialDays, event, absoluteDay) {
  const layout = getPhaseLayout(calendar, specialDays, absoluteDay);
  return layout.entries
    .filter(entry => event.phases.includes(entry.phase.id))
    .sort((a, b) => a.index - b.index)
    .map(entry => entry.phase.name);
}

export function formatRepeat(calendar, event) {
  const i18n = globalThis.game?.i18n;
  const localize = (key, fallback, data) => i18n
    ? (data ? i18n.format(key, data) : i18n.localize(key))
    : fallback;
  switch ( event.repeat?.type ?? "none" ) {
    case "days":
      return localize("PHASECLOCK.Calendar.RepeatEveryDays",
        `Every ${Math.max(1, asInteger(event.repeat.interval, 1))} days`,
        { count: Math.max(1, asInteger(event.repeat.interval, 1)) });
    case "weekly":
      return localize("PHASECLOCK.Calendar.RepeatWeekly", "Weekly");
    case "monthly":
      return localize("PHASECLOCK.Calendar.RepeatMonthly", "Monthly");
    case "yearly":
      return localize("PHASECLOCK.Calendar.RepeatYearly", "Yearly");
    default:
      return localize("PHASECLOCK.Calendar.RepeatOnce", "Once");
  }
}
