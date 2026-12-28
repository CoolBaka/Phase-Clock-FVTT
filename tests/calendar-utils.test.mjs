import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dateFromAbsolute,
  dateFromParts,
  absoluteFromParts,
  formatDateShort,
  formatDateLong,
  getPhaseLayout,
  getPhaseSchedule,
  resolveClockPhaseClick,
  stepState,
  normalizeSpecialDays,
  normalizeCalendar,
  normalizeEvents,
  getSpecialDayForAbsolute,
  buildTransition,
  eventOccursOn,
  getEventStartAbsolute,
  getMoonView,
  moonLitPath,
  resolveMoonPhaseTarget,
  buildWedges,
  getEventLabel,
  getSeasonForMonth,
  getSeasonForAbsolute,
  getMonthDays,
  getDaysBeforeYear,
  getYearLength,
  getYearPhaseCount,
  isLeapYear,
  safeIconClass,
  normalizeTheme
} from "../scripts/calendar-utils.mjs";
import {
  getSeasonThemePresetId,
  registerThemePreset,
  resolveThemePreset,
  unregisterThemePreset
} from "../scripts/theme-presets.mjs";
import { DEFAULT_CALENDAR, DEFAULT_SEASONS, DEFAULT_SPECIAL_DAYS, DEFAULT_STATE, DEFAULT_THEME, PHASE_PALETTE } from "../scripts/constants.mjs";

const calendar = normalizeCalendar(DEFAULT_CALENDAR);
const specials = normalizeSpecialDays(DEFAULT_SPECIAL_DAYS, calendar);

test("default calendar starts at year 0 and current time is January 1, 2000", () => {
  const start = dateFromAbsolute(calendar, 0);
  assert.equal(start.year, 0);
  assert.equal(start.monthName, "January");
  assert.equal(start.weekdayName, "Friday");
  assert.equal(DEFAULT_STATE.day, 730500);
  assert.equal(formatDateLong(calendar, DEFAULT_STATE.day), "Saturday, January 1st, 2000");
});

test("default seasons are assigned to months and the current date", () => {
  assert.equal(calendar.seasons.length, DEFAULT_SEASONS.length);
  assert.equal(getSeasonForMonth(calendar, 0).name, "Winter");
  assert.equal(getSeasonForMonth(calendar, 3).name, "Spring");
  assert.equal(getSeasonForMonth(calendar, 8).name, "Autumn");
  assert.equal(getSeasonForAbsolute(calendar, DEFAULT_STATE.day).name, "Winter");
});

test("the first long year and earlier fixed years round trip even for large leap cycles", () => {
  const custom = normalizeCalendar({
    startYear: 2000, months: [{ name: "First", days: 2 }, { name: "Last", days: 3 }],
    leapYear: { every: 7, month: 0, days: 12 }
  });
  for ( const year of [-9000, 1999, 2000, 2001, 2006, 2007, 2014, 45000] ) {
    const first = getDaysBeforeYear(custom, year);
    const last = first + getYearLength(custom, year) - 1;
    assert.equal(dateFromAbsolute(custom, first - 1).year, year - 1);
    assert.equal(dateFromAbsolute(custom, first).year, year);
    assert.equal(dateFromAbsolute(custom, last).year, year);
    assert.equal(dateFromAbsolute(custom, last + 1).year, year + 1);
  }
});

test("leap years add their extra days to the configured month", () => {
  assert.equal(calendar.leapYear.every, 4);
  assert.equal(calendar.leapYear.month, 1);
  assert.equal(getYearLength(calendar, 1999), 365);
  assert.equal(getYearLength(calendar, 2000), 366);
  assert.equal(getYearLength(calendar, 2001), 365);
  assert.equal(isLeapYear(calendar, 2000), true);
  assert.equal(isLeapYear(calendar, 2001), false);
  assert.equal(getMonthDays(calendar, 1, 2000), 29);
  assert.equal(getMonthDays(calendar, 1, 2001), 28);
  assert.equal(getDaysBeforeYear(calendar, 2001) - getDaysBeforeYear(calendar, 2000), 366);

  const leapDay = dateFromParts(calendar, 2000, 1, 28);
  assert.equal(leapDay.monthName, "February");
  assert.equal(leapDay.day, 28);
  assert.equal(dateFromAbsolute(calendar, leapDay.absoluteDay).day, 28);
  assert.equal(dateFromParts(calendar, 2001, 1, 28).day, 27);

  const noLeap = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    leapYear: { every: 0, month: 1, days: 0 }
  });
  assert.equal(getYearLength(noLeap, 2000), 365);

  // Calendars saved before leap years existed stay on fixed-length years.
  const legacy = normalizeCalendar({ ...DEFAULT_CALENDAR, leapYear: undefined });
  assert.equal(legacy.leapYear.every, 0);
  assert.equal(getYearLength(legacy, 2000), 365);
});

test("custom seasons are normalized and only valid assignments survive", () => {
  const custom = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    seasons: [
      { id: "monsoon", name: "Monsoon", icon: "fa-solid fa-cloud-rain", color: "#3399ff" },
      { name: "Dry", icon: "bad\" onload=\"x", color: "#cc8833" }
    ],
    months: [
      { name: "First", days: 10, season: "monsoon" },
      { name: "Second", days: 10, season: "missing" }
    ]
  });
  assert.equal(getSeasonForMonth(custom, 0).name, "Monsoon");
  assert.equal(custom.months[1].season, "");
  assert.equal(custom.seasons[1].icon, DEFAULT_SEASONS[1].icon);
  assert.equal(safeIconClass("fa-solid fa-sun"), "fa-solid fa-sun");
  assert.equal(safeIconClass("fa-solid fa-sun; color: red"), "fa-solid fa-leaf");
});

test("an explicitly empty season list stays empty", () => {
  const custom = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    seasons: [],
    months: [{ name: "First", days: 10, season: "winter" }]
  });
  assert.deepEqual(custom.seasons, []);
  assert.equal(custom.months[0].season, "");
  assert.equal(getSeasonForMonth(custom, 0), null);
});

test("seasons carry an auto-theme mapping for seasonal theme presets", () => {
  assert.equal(calendar.seasons.find(season => season.id === "winter")?.themeSeason, "winter");
  const custom = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    seasons: [
      { id: "monsoon", name: "Monsoon", icon: "fa-solid fa-cloud-rain", color: "#3399ff" },
      { id: "frost", name: "Frost", icon: "fa-solid fa-snowflake", color: "#aaddff", themeSeason: "winter" }
    ],
    months: [{ name: "First", days: 10, season: "monsoon" }]
  });
  assert.equal(custom.seasons[0].themeSeason, "");
  assert.equal(custom.seasons[1].themeSeason, "winter");

  const explicitNone = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    seasons: [{ id: "summer", name: "Summer", themeSeason: "" }],
    months: [{ name: "First", days: 10, season: "summer" }]
  });
  assert.equal(explicitNone.seasons[0].themeSeason, "");
});

test("date conversion preserves custom dates", () => {
  const abs = absoluteFromParts(calendar, 2026, 6, 3);
  const date = dateFromAbsolute(calendar, abs);
  assert.equal(date.monthName, "July");
  assert.equal(date.day, 3);
  assert.equal(formatDateShort(calendar, abs), "Jul, 4th, Sa");
  const roundTrip = dateFromParts(calendar, 2027, 11, 24);
  assert.equal(roundTrip.year, 2027);
  assert.equal(roundTrip.monthName, "December");
  assert.equal(roundTrip.day, 24);
});

test("default holidays are special days", () => {
  const independence = absoluteFromParts(calendar, 2026, 6, 3);
  const special = getSpecialDayForAbsolute(calendar, specials, independence);
  assert.equal(special?.name, "Independence Day");
  assert.equal(getPhaseLayout(calendar, specials, independence).phases.length, 4);

  const christmas = getSpecialDayForAbsolute(calendar, specials,
    absoluteFromParts(calendar, 2027, 11, 24));
  assert.equal(christmas?.name, "Christmas Day");
});

test("custom month abbreviations are normalized and used in short dates", () => {
  const custom = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    weekdayOffset: 4,
    months: [
      { name: "Firstmonth", abbr: "Fir", days: 10 },
      { name: "Secondmonth", days: 10 }
    ]
  });
  assert.equal(custom.months[0].abbr, "Fir");
  assert.equal(custom.months[1].abbr, "Sec");
  assert.equal(formatDateShort(custom, 10), "Sec, 1st, Su");
});

test("theme normalization includes configurable clock colors, fonts, and opacity", () => {
  const defaults = normalizeTheme({});
  assert.equal(defaults.clockRim, DEFAULT_THEME.clockRim);
  assert.equal(defaults.clockText, DEFAULT_THEME.clockText);
  assert.equal(defaults.clockFont, DEFAULT_THEME.clockFont);
  assert.equal(defaults.clockOpacity, 1);
  assert.equal(defaults.clockBorderOpacity, 1);
  assert.equal(defaults.dayBorderOpacity, DEFAULT_THEME.dayBorderOpacity);
  assert.equal(defaults.calendarBackground, DEFAULT_THEME.calendarBackground);
  assert.equal(defaults.calendarDayBackgroundOpacity, DEFAULT_THEME.calendarDayBackgroundOpacity);
  assert.equal(defaults.headerTextOpacity, DEFAULT_THEME.headerTextOpacity);
  assert.equal(defaults.weekdayFont, DEFAULT_THEME.weekdayFont);
  assert.equal(defaults.eventOpacity, DEFAULT_THEME.eventOpacity);

  const custom = normalizeTheme({
    clockRim: "#ff0000",
    clockText: "#00ff00",
    clockFont: "serif",
    clockOpacity: 0.45,
    clockBorderOpacity: 2,
    clockMoonOpacity: -1,
    dayBorder: "#123456",
    dayBorderOpacity: 0.25,
    calendarBackground: "#abcdef",
    calendarBackgroundOpacity: 0.4,
    calendarDayBackground: "#fedcba",
    calendarDayBackgroundOpacity: 0.8,
    headerBackground: "#111111",
    headerBackgroundOpacity: 0.5,
    headerText: "#eeeeee",
    headerTextOpacity: 0.75,
    weekdayColor: "#333333",
    weekdayOpacity: 0.6,
    eventColor: "#444444",
    specialDayColor: "#555555",
    currentDayColor: "#666666"
  });
  assert.equal(custom.clockRim, "#ff0000");
  assert.equal(custom.clockText, "#00ff00");
  assert.equal(custom.clockFont, "serif");
  assert.equal(custom.clockOpacity, 0.45);
  assert.equal(custom.clockBorderOpacity, 1);
  assert.equal(custom.clockMoonOpacity, 0);
  assert.equal(custom.dayBorder, "#123456");
  assert.equal(custom.dayBorderOpacity, 0.25);
  assert.equal(custom.calendarBackground, "#abcdef");
  assert.equal(custom.calendarBackgroundOpacity, 0.4);
  assert.equal(custom.calendarDayBackground, "#fedcba");
  assert.equal(custom.calendarDayBackgroundOpacity, 0.8);
  assert.equal(custom.headerBackgroundOpacity, 0.5);
  assert.equal(custom.headerTextOpacity, 0.75);
  assert.equal(custom.weekdayOpacity, 0.6);
  assert.equal(custom.currentDayColor, "#666666");
});

test("theme presets resolve to complete palettes and seasons-auto follows the season", () => {
  const cream = resolveThemePreset({ preset: "cream" });
  assert.equal(cream.resolvedPreset, "cream");
  assert.equal(cream.background, "#f7ecd8");
  assert.equal(cream.preset, "cream");

  const winter = resolveThemePreset({ preset: "seasons-auto" }, { id: "winter", name: "Winter" });
  assert.equal(winter.resolvedPreset, "winter");
  assert.equal(winter.preset, "seasons-auto");

  assert.equal(getSeasonThemePresetId({ id: "monsoon", name: "Summer rains" }), "summer");
  assert.equal(getSeasonThemePresetId({ id: "frost", name: "Frost", themeSeason: "winter" }), "winter");
  assert.equal(getSeasonThemePresetId({ id: "festival", name: "Festival" }), "default");
  assert.equal(getSeasonThemePresetId({ id: "summer", name: "Summer", themeSeason: "" }), "default");

  const custom = normalizeTheme({ preset: "custom", background: "#123456", accent: "#654321" });
  const resolved = resolveThemePreset(custom);
  assert.equal(resolved.resolvedPreset, "custom");
  assert.equal(resolved.background, "#123456");
  assert.equal(resolved.accent, "#654321");

  const empty = resolveThemePreset({});
  assert.equal(empty.resolvedPreset, "custom");
  assert.equal(empty.background, DEFAULT_THEME.background);
});

test("external modules can register reusable theme presets", () => {
  registerThemePreset("test-theme", {
    background: "#101820",
    panel: "#182430",
    accent: "#f2aa4c",
    phaseColors: ["#f2aa4c", "#101820"]
  }, { label: "Test Theme" });
  const resolved = resolveThemePreset({ preset: "test-theme" });
  assert.equal(resolved.resolvedPreset, "test-theme");
  assert.equal(resolved.background, "#101820");
  assert.equal(resolved.accent, "#f2aa4c");
  assert.deepEqual(resolved.phaseColors, ["#f2aa4c", "#101820"]);
  assert.equal(unregisterThemePreset("test-theme"), true);
  assert.equal(unregisterThemePreset("test-theme"), false);
});

test("phases can be weighted differently", () => {
  const custom = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    phases: [
      { id: "a", name: "A", length: 2 },
      { id: "b", name: "B", length: 1 }
    ]
  });
  const layout = getPhaseLayout(custom, [], 0);
  assert.ok(Math.abs((layout.entries[0].end - layout.entries[0].start) - (2 / 3)) < 1e-9);
  assert.ok(Math.abs((layout.entries[1].end - layout.entries[1].start) - (1 / 3)) < 1e-9);
});

test("weekly weekday phases replace ordinary phases without making a day special", () => {
  const sundayPhases = [
    { id: "late-morning", name: "Late Morning", length: 1, color: "#d9a441" },
    { id: "day-off", name: "Day Off", length: 2, color: "#c94f6d" },
    { id: "evening", name: "Evening", length: 1, color: "#91628f" },
    { id: "night", name: "Night", length: 1, color: "#3f4f73" }
  ];
  const weekly = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    weekdays: ["Sunday", "Monday", "Tuesday"],
    weekdayPhases: [sundayPhases, null, []]
  });

  assert.equal(weekly.weekdayPhases.length, 3);
  assert.equal(weekly.weekdayPhases[1], null);
  assert.equal(weekly.weekdayPhases[2], null);

  // Absolute day 1 is the first Sunday with the default weekday offset.
  const sunday = getPhaseSchedule(weekly, [], 1);
  assert.equal(sunday.source, "weekday");
  assert.equal(sunday.special, null);
  assert.deepEqual(sunday.phases.map(phase => phase.name), ["Late Morning", "Day Off", "Evening", "Night"]);

  const monday = getPhaseSchedule(weekly, [], 2);
  assert.equal(monday.source, "default");
  assert.deepEqual(monday.phases.map(phase => phase.name), ["Morning", "Day", "Afternoon", "Evening", "Night"]);

  const sundayLayout = getPhaseLayout(weekly, [], 1);
  assert.equal(sundayLayout.phases.length, 4);
  assert.ok(Math.abs(sundayLayout.entries[1].end - sundayLayout.entries[1].start - 0.4) < 1e-9);
});

test("special days override weekly weekday phases", () => {
  const weekly = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    weekdays: ["Sunday", "Monday", "Tuesday"],
    weekdayPhases: [
      [
        { id: "late-morning", name: "Late Morning", length: 1 },
        { id: "day-off", name: "Day Off", length: 2 },
        { id: "evening", name: "Evening", length: 1 },
        { id: "night", name: "Night", length: 1 }
      ],
      null,
      null
    ]
  });
  const sundayDate = dateFromAbsolute(weekly, 2);
  const special = normalizeSpecialDays([{
    id: "festival",
    name: "Festival",
    month: sundayDate.month,
    day: sundayDate.day,
    repeatYearly: true,
    phases: [
      { id: "morning", name: "Morning", length: 1 },
      { id: "festival", name: "Festival", length: 1 }
    ]
  }], weekly)[0];

  const layout = getPhaseLayout(weekly, [special], 2);
  assert.equal(layout.source, "special");
  assert.equal(layout.special.name, "Festival");
  assert.deepEqual(layout.phases.map(phase => phase.name), ["Morning", "Festival"]);
});

test("stepping uses each day's own weekly phase count", () => {
  const weekly = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    weekdays: ["Sunday", "Monday", "Tuesday"],
    weekdayPhases: [
      [
        { id: "late-morning", name: "Late Morning", length: 1 },
        { id: "day-off", name: "Day Off", length: 2 },
        { id: "evening", name: "Evening", length: 1 },
        { id: "night", name: "Night", length: 1 }
      ],
      null,
      null
    ]
  });

  assert.deepEqual(stepState(weekly, [], { day: 1, phase: 4 }, 1), { day: 2, phase: 0 });
  assert.deepEqual(stepState(weekly, [], { day: 2, phase: 4 }, 1), { day: 3, phase: 0 });
  assert.deepEqual(stepState(weekly, [], { day: 2, phase: 0 }, -1), { day: 1, phase: 3 });
});

test("clicked phases follow stable phase ids across different schedules", () => {
  const friday = [
    { id: "morning", name: "Morning", length: 1 },
    { id: "day", name: "Day", length: 1 },
    { id: "evening", name: "Evening", length: 1 },
    { id: "night", name: "Night", length: 1 }
  ];
  const saturday = [
    { id: "morning", name: "Morning", length: 1 },
    { id: "day", name: "Day", length: 1 },
    { id: "night", name: "Night", length: 1 }
  ];
  const custom = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    weekdayOffset: 0,
    weekdays: ["Friday", "Saturday"],
    weekdayPhases: [friday, saturday]
  });

  // Clicking Friday's passed Evening must not become Saturday's Night just
  // because both happen to use index 2 on their own dials.
  assert.deepEqual(resolveClockPhaseClick(custom, [], { day: 0, phase: 3 }, 2),
    { day: 1, phase: 0, missing: true });
  assert.deepEqual(resolveClockPhaseClick(custom, [], { day: 0, phase: 3 }, 1),
    { day: 1, phase: 1, missing: false });
  assert.equal(resolveClockPhaseClick(custom, [], { day: 0, phase: 3 }, 3), null);

  // A phase that has not passed yet stays on the current day.
  assert.deepEqual(resolveClockPhaseClick(custom, [], { day: 0, phase: 1 }, 2),
    { day: 0, phase: 2, missing: false });
  assert.equal(resolveClockPhaseClick(custom, [], { day: 0, phase: 2 }, 2), null);
});

test("stepping forward and backward crosses phase and day boundaries", () => {
  const forward = stepState(calendar, specials, { day: 0, phase: 4 }, 1);
  assert.deepEqual(forward, { day: 1, phase: 0 });
  const backward = stepState(calendar, specials, { day: 1, phase: 0 }, -1);
  assert.deepEqual(backward, { day: 0, phase: 3 });
});

test("zero phase steps are no-ops and negative steps rewind", () => {
  const start = { day: DEFAULT_STATE.day, phase: 2 };
  assert.deepEqual(stepState(calendar, specials, start, 0), start);
  assert.deepEqual(stepState(calendar, specials, start, -2), { day: start.day, phase: 0 });
  const previousLayout = getPhaseLayout(calendar, specials, start.day - 1);
  assert.deepEqual(stepState(calendar, specials, start, -3),
    { day: start.day - 1, phase: previousLayout.phases.length - 1 });
});

test("whole-year phase counts include weekday schedules and special days", () => {
  const countDays = year => {
    const first = getDaysBeforeYear(calendar, year);
    let total = 0;
    for ( let day = 0; day < getYearLength(calendar, year); day++ ) {
      total += getPhaseLayout(calendar, specials, first + day).phases.length;
    }
    return total;
  };

  assert.equal(getYearPhaseCount(calendar, specials, 1999), countDays(1999));
  assert.equal(getYearPhaseCount(calendar, specials, 2000), countDays(2000));
});

test("year phase counts handle weekly schedules and one-off special days", () => {
  const custom = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    weekdayPhases: [
      [
        { id: "first", name: "First", length: 1 },
        { id: "second", name: "Second", length: 1 },
        { id: "third", name: "Third", length: 1 }
      ],
      [{ id: "only", name: "Only", length: 1 }],
      null,
      null,
      null,
      null,
      null
    ]
  });
  const oneOff = normalizeSpecialDays([{
    id: "one-off",
    name: "One-off",
    month: 0,
    day: 2,
    repeatYearly: false,
    year: 2000,
    phases: [
      { id: "special-a", name: "Special A", length: 1 },
      { id: "special-b", name: "Special B", length: 1 }
    ]
  }], custom);

  const countDays = year => {
    const first = getDaysBeforeYear(custom, year);
    let total = 0;
    for ( let day = 0; day < getYearLength(custom, year); day++ ) {
      total += getPhaseLayout(custom, oneOff, first + day).phases.length;
    }
    return total;
  };

  for ( const year of [1999, 2000, 2001] ) {
    assert.equal(getYearPhaseCount(custom, oneOff, year), countDays(year));
  }

  const start = { day: absoluteFromParts(custom, 2000, 0, 0), phase: 0 };
  const target = stepState(custom, oneOff, start, 50000);
  assert.deepEqual(stepState(custom, oneOff, target, -50000), start);
});

test("leap-only special days are ignored in non-leap year phase counts", () => {
  const leapSpecials = normalizeSpecialDays([{
    id: "leap-only",
    name: "Leap Only",
    month: 1,
    day: 28,
    repeatYearly: true,
    phases: [
      { id: "leap-a", name: "Leap A", length: 1 },
      { id: "leap-b", name: "Leap B", length: 1 }
    ]
  }], calendar);

  const countDays = year => {
    const first = getDaysBeforeYear(calendar, year);
    let total = 0;
    for ( let day = 0; day < getYearLength(calendar, year); day++ ) {
      total += getPhaseLayout(calendar, leapSpecials, first + day).phases.length;
    }
    return total;
  };

  assert.equal(getYearPhaseCount(calendar, leapSpecials, 2001), 1825);
  assert.equal(getYearPhaseCount(calendar, leapSpecials, 2001), countDays(2001));
  assert.equal(getYearPhaseCount(calendar, leapSpecials, 2000), countDays(2000));
  assert.equal(getYearPhaseCount(calendar, leapSpecials, 2004), countDays(2004));

  // The fast whole-year path must match stepping every phase, including the
  // leap-day special in 2000 and 2004 but not the false occurrences in between.
  const start = { day: absoluteFromParts(calendar, 2000, 0, 0), phase: 0 };
  const target = stepState(calendar, leapSpecials, start, 9999);
  let naive = { ...start };
  for ( let step = 0; step < 9999; step++ ) {
    const layout = getPhaseLayout(calendar, leapSpecials, naive.day);
    naive.phase++;
    if ( naive.phase >= layout.phases.length ) {
      naive.day++;
      naive.phase = 0;
    }
  }
  assert.deepEqual(target, naive);
  assert.deepEqual(stepState(calendar, leapSpecials, target, -9999), start);
});

test("very large Phase steps skip whole years instead of looping per phase", () => {
  const start = { day: DEFAULT_STATE.day, phase: 0 };
  const delta = 100000000;
  const began = performance.now();
  const target = stepState(calendar, specials, start, delta);
  const elapsed = performance.now() - began;

  assert.ok(Number.isInteger(target.day));
  assert.ok(target.phase >= 0 && target.phase < getPhaseLayout(calendar, specials, target.day).phases.length);
  assert.ok(elapsed < 5000, `large step took ${Math.round(elapsed)}ms`);
  assert.deepEqual(stepState(calendar, specials, target, -delta), start);
});

test("phase length is visual only and does not change phase stepping", () => {
  const weighted = normalizeCalendar({
    ...DEFAULT_CALENDAR,
    phases: [
      { id: "a", name: "A", length: 20 },
      { id: "b", name: "B", length: 1 },
      { id: "c", name: "C", length: 1 }
    ]
  });
  const layout = getPhaseLayout(weighted, [], 0);
  assert.ok((layout.entries[0].end - layout.entries[0].start) > 0.9);
  assert.deepEqual(stepState(weighted, [], { day: 0, phase: 0 }, 1), { day: 0, phase: 1 });
  assert.deepEqual(stepState(weighted, [], { day: 0, phase: 1 }, -1), { day: 0, phase: 0 });
  assert.deepEqual(stepState(weighted, [], { day: 0, phase: 2 }, 1), { day: 1, phase: 0 });
  assert.deepEqual(stepState(weighted, [], { day: 1, phase: 0 }, -1), { day: 0, phase: 2 });
});

test("transition construction and 6-second cap", () => {
  const transition = buildTransition(calendar, specials, { day: 0, phase: 0 }, { day: 160, phase: 0 });
  assert.ok(transition.segments.length > 2);
  assert.ok(transition.duration <= 6000);
  assert.ok(transition.duration >= 1000);
});

test("multi-year jumps animate only to the next year boundary", () => {
  const forward = buildTransition(calendar, specials, { day: 0, phase: 0 }, { day: 200000, phase: 0 });
  assert.equal(forward.capped, true);
  assert.ok(forward.segments.length <= 370);
  assert.equal(forward.final.day, 200000);
  assert.ok(forward.next.day < forward.final.day);
  assert.ok(forward.duration <= 6000);

  const backward = buildTransition(calendar, specials, { day: 200000, phase: 0 }, { day: 0, phase: 0 });
  assert.equal(backward.capped, true);
  assert.ok(backward.segments.length <= 370);
  assert.equal(backward.final.day, 0);
  assert.ok(backward.next.day > backward.final.day);
  assert.ok(backward.duration <= 6000);
});

test("shorter calendars preserve absent dates without moving schedules or events", () => {
  const shortened = normalizeCalendar({
    ...DEFAULT_CALENDAR, months: DEFAULT_CALENDAR.months.slice(0, 11),
    leapYear: { every: 0, month: 1, days: 0 }
  });
  const records = [
    { year: 2000, month: 1, day: 28, phases: [{ id: "festival" }] },
    { year: 2000, month: 11, day: 4, phases: [{ id: "holiday" }] }
  ];
  const holidays = normalizeSpecialDays(records, shortened);
  const events = normalizeEvents(records, shortened);
  const fallbackDays = [dateFromParts(shortened, 2000, 1, 27), dateFromParts(shortened, 2000, 10, 4)];
  for ( const [i, record] of records.entries() ) {
    const restored = dateFromParts(calendar, record.year, record.month, record.day);
    assert.equal(getSpecialDayForAbsolute(shortened, holidays, fallbackDays[i].absoluteDay), null);
    assert.equal(getEventStartAbsolute(shortened, events[i]), null);
    for ( const type of ["none", "days", "weekly", "monthly", "yearly"] ) {
      assert.equal(eventOccursOn(shortened, { ...events[i], repeat: { type } }, fallbackDays[i]), false);
    }
    assert.equal(eventOccursOn(calendar, events[i], restored), true);
    assert.equal(getSpecialDayForAbsolute(calendar, holidays, restored.absoluteDay), holidays[i]);
  }
  assert.equal(getYearPhaseCount(shortened, holidays, 2000), getYearPhaseCount(shortened, [], 2000));
});

test("an invalid one-off leap date never moves to the preceding day", () => {
  const [leapDay] = normalizeEvents([{ year: 2001, month: 1, day: 28 }], calendar);
  assert.equal(eventOccursOn(calendar, leapDay, dateFromParts(calendar, 2001, 1, 27)), false);
  const annual = { ...leapDay, repeat: { type: "yearly" } };
  assert.equal(eventOccursOn(calendar, annual, dateFromParts(calendar, 2000, 1, 28)), false);
  assert.equal(eventOccursOn(calendar, annual, dateFromParts(calendar, 2004, 1, 28)), true);
});

test("event recurrence handles fixed, weekly, monthly, and yearly events", () => {
  const start = dateFromAbsolute(calendar, absoluteFromParts(calendar, 2026, 6, 3));
  const annual = normalizeEvents([{
    id: "annual",
    year: 2026,
    month: 6,
    day: 3,
    name: "Annual Festival",
    description: "Annual",
    repeat: { type: "yearly", interval: 1 },
    phases: ["morning"]
  }], calendar)[0];
  assert.equal(annual.name, "Annual Festival");
  assert.equal(getEventLabel(annual), "Annual Festival");
  assert.equal(getEventLabel({ description: "Legacy event" }), "Legacy event");
  assert.equal(eventOccursOn(calendar, annual, dateFromAbsolute(calendar,
    absoluteFromParts(calendar, 2027, 6, 3))), true);
  assert.equal(eventOccursOn(calendar, annual, dateFromAbsolute(calendar,
    absoluteFromParts(calendar, 2027, 6, 4))), false);

  const weekly = normalizeEvents([{
    id: "weekly",
    year: 2026,
    month: 6,
    day: 3,
    description: "Weekly",
    repeat: { type: "weekly", interval: 1 },
    phases: ["morning"]
  }], calendar)[0];
  assert.equal(eventOccursOn(calendar, weekly, dateFromAbsolute(calendar, start.absoluteDay + 7)), true);
  assert.equal(eventOccursOn(calendar, weekly, dateFromAbsolute(calendar, start.absoluteDay + 6)), false);
});

test("moon phase names, illumination and SVG paths are stable", () => {
  assert.equal(resolveMoonPhaseTarget("Full Moon"), 0.5);
  assert.equal(resolveMoonPhaseTarget(0.25), 0.25);
  assert.equal(resolveMoonPhaseTarget(1.25), 0.25);
  const moon = calendar.moons[0];
  const view = getMoonView(moon, 0, 0);
  assert.equal(typeof view.phaseName, "string");
  assert.ok(view.illumination >= 0 && view.illumination <= 1);
  assert.match(moonLitPath(0), /^M /);
  assert.match(moonLitPath(0.5), /^M /);
});

test("wedge colors and paths are generated for every phase", () => {
  const layout = getPhaseLayout(calendar, specials, 2);
  const wedges = buildWedges(layout);
  assert.equal(wedges.length, 5);
  for ( const wedge of wedges ) {
    assert.match(wedge.path, /^M /);
    assert.ok(PHASE_PALETTE.length > 0);
  }
});

test("normalization repairs empty calendars enough to render", () => {
  const repaired = normalizeCalendar({ months: [], weekdays: [], phases: [], moons: [] });
  assert.ok(repaired.months.length >= 1);
  assert.ok(repaired.weekdays.length >= 1);
  assert.ok(repaired.phases.length >= 1);
  assert.equal(repaired.moons.length, 0);
});
