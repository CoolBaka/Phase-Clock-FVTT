import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultCalendar, PHASE_PALETTE, SEASON_PALETTE } from "../scripts/constants.mjs";
import { normalizeCalendar } from "../scripts/calendar-utils.mjs";
import {
  addBenchRow, benchCalendar, benchRows, copyBenchPhases, createBenchDraft,
  moveBenchRow, removeBenchRow, setWeekdayCustom
} from "../scripts/bench-draft.mjs";

const fresh = () => createBenchDraft(normalizeCalendar(defaultCalendar()), "trusted");

test("the Bench edits a detached draft and returns a normalized, detached calendar without permission", () => {
  const calendar = normalizeCalendar(defaultCalendar());
  calendar.weekdayPhases[2] = structuredClone(calendar.phases);
  const original = structuredClone(calendar);
  const draft = createBenchDraft(calendar, "gm");
  assert.deepEqual(draft, { ...original, permission: "gm" });
  draft.leapYear.days = 3;
  draft.months[0].abbr = "Long";
  draft.weekdayPhases[2][1].length = 0.25;
  draft.phases[1].symbol = "eye";
  draft.moons[0].offset = 1.5;
  draft.seasons[0].icon = "fa-solid fa-meteor";
  assert.deepEqual(calendar, original);
  const result = benchCalendar(draft);
  assert.equal("permission" in result, false);
  assert.equal(result.months[0].abbr, "Lon");
  assert.equal(result.weekdayPhases[2][1].length, 0.25);
  assert.equal(result.phases[1].symbol, "eye");
  assert.equal(result.moons[0].offset, 0.5);
  assert.equal(result.seasons[0].icon, "fa-solid fa-meteor");
  result.leapYear.days = 9;
  assert.equal(draft.leapYear.days, 3);
  assert.equal(draft.moons[0].offset, 1.5);
});

test("new rows use Setup defaults, palette fallbacks and stable IDs even after renames", () => {
  const d = fresh();
  const end = addBenchRow(d, "phases", null, { phaseColors: ["#ffd520", "#335599"] });
  const phase = d.phases[end];
  assert.equal(end, 5);
  assert.equal(phase.color, "#335599");
  assert.equal(phase.symbol, "number");
  assert.equal(phase.length, 1);
  assert.ok(phase.id);
  phase.name = d.phases[0].name;
  assert.equal(moveBenchRow(d, "phases", end, 0), true);
  const next = addBenchRow(d, "phases", null, { phaseColors: ["invalid"] });
  assert.equal(d.phases[next].color, PHASE_PALETTE[next % PHASE_PALETTE.length]);
  assert.notEqual(d.phases[next].id, phase.id);
  const season = d.seasons[addBenchRow(d, "seasons")];
  assert.equal(season.icon, "fa-solid fa-leaf");
  assert.equal(season.themeSeason, "");
  assert.equal(season.color, SEASON_PALETTE[0]);
  const month = d.months[addBenchRow(d, "months")];
  assert.equal(month.days, 30);
  assert.equal(month.abbr, month.name.slice(0, 3));
  assert.equal(month.season, "");
  month.season = season.id;
  season.name = "Rain";
  const moon = d.moons[addBenchRow(d, "moons")];
  assert.equal(moon.cycleDays, 29.5);
  assert.equal(moon.offset, 0);
  assert.equal(moon.color, "#e9e2c8");
  moon.name = "Ash";
  moveBenchRow(d, "moons", 1, 0);
  moveBenchRow(d, "seasons", 4, 0);
  const saved = benchCalendar(d);
  assert.equal(saved.phases[0].id, phase.id);
  assert.equal(saved.phases[1].id, "morning");
  assert.equal(saved.months.at(-1).season, saved.seasons[0].id);
  assert.equal(saved.seasons[0].id, season.id);
  assert.equal(saved.moons[0].id, moon.id);
  assert.equal(saved.moons[1].id, "luna");
});

test("weekday overrides can be disabled temporarily, copied again, or saved as default", () => {
  const d = fresh();
  const weekday = addBenchRow(d, "weekdays");
  assert.equal(weekday, 7);
  assert.equal(d.weekdayPhases[weekday], null);
  assert.deepEqual(benchRows(d, "phases", weekday), []);
  assert.equal(addBenchRow(d, "phases", weekday), -1);
  d.phases[0].name = "First watch";
  setWeekdayCustom(d, weekday, true);
  const rows = benchRows(d, "phases", weekday);
  assert.deepEqual(rows, d.phases);
  rows[0].name = "Local";
  assert.equal(d.phases[0].name, "First watch");
  const added = addBenchRow(d, "phases", weekday, { phaseColors: ["#233445"] });
  assert.equal(rows[added].color, "#233445");
  moveBenchRow(d, "phases", added, 0, weekday);
  assert.equal(rows[1].name, "Local");
  setWeekdayCustom(d, weekday, false);
  assert.equal(benchCalendar(d).weekdayPhases[weekday], null);
  assert.ok(!JSON.stringify(d).includes("Local"));
  setWeekdayCustom(d, weekday, true);
  assert.equal(d.weekdayPhases[weekday][1].name, "Local");
  d.phases[0].symbol = "anchor";
  copyBenchPhases(d, weekday);
  assert.deepEqual(d.weekdayPhases[weekday], d.phases);
  assert.notEqual(d.weekdayPhases[weekday][0], d.phases[0]);
  assert.equal(benchCalendar(d).weekdayPhases[weekday][0].symbol, "anchor");
});

test("weekday order keeps the epoch, live schedules and paused schedules aligned with duplicate names", () => {
  const d = fresh();
  d.weekdays.fill("Watch");
  d.weekdayOffset = 2;
  for ( const index of [1, 2] ) {
    setWeekdayCustom(d, index, true);
    d.weekdayPhases[index][0].name = "Schedule " + index;
  }
  setWeekdayCustom(d, 1, false);
  moveBenchRow(d, "weekdays", 2, 0);
  assert.equal(d.weekdayOffset, 0);
  assert.equal(d.weekdayPhases[0][0].name, "Schedule 2");
  removeBenchRow(d, "weekdays", 1);
  setWeekdayCustom(d, 1, true);
  assert.equal(d.weekdayPhases[1][0].name, "Schedule 1");
  moveBenchRow(d, "weekdays", 1, 0);
  assert.equal(d.weekdayOffset, 1);
  removeBenchRow(d, "weekdays", 0);
  assert.equal(d.weekdayOffset, 0);
  assert.equal(d.weekdayPhases.length, d.weekdays.length);
  assert.equal(benchCalendar(d).weekdayPhases[0][0].name, "Schedule 2");
});

test("the leap rule follows the same month and removed seasons leave no dangling assignments", () => {
  const d = fresh();
  const month = d.months[1];
  moveBenchRow(d, "months", 0, 3);
  assert.equal(d.months[d.leapYear.month], month);
  moveBenchRow(d, "months", 0, 11);
  assert.equal(d.months[d.leapYear.month], month);
  removeBenchRow(d, "months", 0);
  assert.equal(d.months[d.leapYear.month], month);
  removeBenchRow(d, "months", d.leapYear.month);
  assert.equal(d.leapYear.month, d.months.length - 1);
  removeBenchRow(d, "seasons", 3);
  assert.ok(!d.months.some(m => m.season === "winter"));
  assert.equal(d.months.find(m => m.name === "January").season, "");
  assert.equal(d.months.find(m => m.name === "June").season, "summer");
});

test("bounds checks protect required rows and allow a calendar without moons or seasons", () => {
  const d = fresh();
  for ( const section of ["months", "weekdays", "phases", "moons", "seasons"] ) {
    assert.equal(moveBenchRow(d, section, 0, -1), false);
    assert.equal(moveBenchRow(d, section, 0, d[section].length), false);
    assert.equal(removeBenchRow(d, section, -1), false);
    const required = !["moons", "seasons"].includes(section);
    while ( d[section].length > 1 ) assert.equal(removeBenchRow(d, section, 0), true);
    assert.equal(removeBenchRow(d, section, 0), !required);
  }
  setWeekdayCustom(d, 0, true);
  assert.equal(removeBenchRow(d, "phases", 0, 0), false);
  assert.equal(setWeekdayCustom(d, 1, true), false);
  const saved = benchCalendar(d);
  assert.equal(saved.weekdayOffset, 0);
  assert.equal(saved.leapYear.month, 0);
  assert.equal(saved.weekdayPhases[0].length, 1);
  assert.deepEqual(saved.moons, []);
  assert.deepEqual(saved.seasons, []);
});
