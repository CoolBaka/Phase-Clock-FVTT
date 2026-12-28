import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_CALENDAR, DEFAULT_SPECIAL_DAYS } from "../scripts/constants.mjs";
import {
  getPhaseLayout, normalizeCalendar, normalizeSpecialDays, resolveClockPhaseClick
} from "../scripts/calendar-utils.mjs";
import { PHASE_SYMBOLS, normalizePhaseSymbol, phaseSymbolHtml } from "../scripts/phase-symbols.mjs";

test("the phase symbol chooser labels each option in English and Russian", () => {
  for ( const locale of ["en", "ru"] ) {
    const json = readFileSync(new URL(`../lang/${locale}.json`, import.meta.url), "utf8");
    const labels = JSON.parse(json).PHASECLOCK.PhaseSymbols;
    for ( const key of ["Label", ...PHASE_SYMBOLS] ) assert.ok(labels[key]?.trim(), `${locale}: ${key}`);
  }
});

test("legacy calendars resolve built-in symbols by ID and number unknown phases by position", () => {
  const phases = [
    { id: "watch", name: "Morning" },
    { id: "night", name: "Late shift" },
    { id: "morning", name: "Dawn" },
    { id: "night", name: "Second night" }
  ];
  const result = normalizeCalendar({ phases });
  assert.deepEqual(result.phases.map(p => p.symbol), ["number", "night", "morning", "number"]);
  assert.equal(result.phases[3].id, "night-2");
  assert.match(phaseSymbolHtml(result.phases[0], 0), />1<\/span>/);
  assert.match(phaseSymbolHtml(result.phases[0], 23), />24<\/span>/);
  assert.equal(phases[0].symbol, undefined);
  for ( const phase of [...DEFAULT_CALENDAR.phases, ...DEFAULT_SPECIAL_DAYS[0].phases] ) {
    assert.equal(normalizePhaseSymbol(undefined, phase.id), phase.symbol);
    assert.match(phaseSymbolHtml(phase, 1), /^<svg/);
  }
});

test("phase settings survive the full ordinary, weekly and special-day normalization cycle", () => {
  const ordinary = [
    { id: "morning", name: "Watch", symbol: "number", length: 1.5 },
    { id: "crossing", name: "Crossing", symbol: "anchor", length: 3 }
  ];
  const next = [ordinary[1], { ...ordinary[0], symbol: "eye" }];
  const calendar = normalizeCalendar({
    weekdays: ["A", "B"], weekdayOffset: 0, phases: ordinary, weekdayPhases: [null, next]
  });
  const calendarCopy = normalizeCalendar(JSON.parse(JSON.stringify(calendar)));
  assert.deepEqual(calendarCopy, calendar);
  assert.deepEqual(getPhaseLayout(calendar, [], 0).phases.map(p => p.symbol), ["number", "anchor"]);
  assert.deepEqual(getPhaseLayout(calendar, [], 1).phases.map(p => p.symbol), ["anchor", "eye"]);
  assert.deepEqual(resolveClockPhaseClick(calendar, [], { day: 0, phase: 1 }, 0),
    { day: 1, phase: 1, missing: false });
  const holidays = normalizeSpecialDays([{
    id: "parade", month: 0, day: 1, phases: [{ id: "festival" }, { id: "night", symbol: "lamp" }]
  }], calendar);
  assert.deepEqual(normalizeSpecialDays(JSON.parse(JSON.stringify(holidays)), calendar), holidays);
  assert.deepEqual(getPhaseLayout(calendar, holidays, 1).phases.map(p => p.symbol), ["star", "lamp"]);
});

test("only fixed symbol paths and positive ordinal numbers can be rendered", () => {
  assert.equal(new Set(PHASE_SYMBOLS).size, PHASE_SYMBOLS.length);
  for ( const symbol of PHASE_SYMBOLS ) {
    assert.equal(normalizePhaseSymbol(symbol), symbol);
    const html = phaseSymbolHtml({ symbol }, 8);
    assert.match(html, symbol === "number" ? />9<\/span>/ : /<path d="[Mm][0-9a-z. -]+"\/>/i);
  }
  for ( const symbol of ["number", "", "constructor", "__proto__", "other", "<svg>", {}, [], null] ) {
    assert.equal(normalizePhaseSymbol(symbol, "day"), "number");
    const html = phaseSymbolHtml({ id: "day", symbol }, "<b>2</b>");
    assert.match(html, /^<span [^>]+>1<\/span>$/);
  }
});
