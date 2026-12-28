import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { benchRows, createBenchDraft } from "../scripts/bench-draft.mjs";
import { benchArt, benchPanel, benchTabs, benchTimeView, nextLeapYear, seasonIcon } from "../scripts/bench-view.mjs";
import {
  formatDateLong, formatDateShort, getPhaseLayout, normalizeCalendar, normalizeSpecialDays
} from "../scripts/calendar-utils.mjs";

// Use the shipped strings so an untranslated field or placeholder fails the test.
function language(lang) {
  const strings = JSON.parse(readFileSync(new URL(`../lang/${lang}.json`, import.meta.url), "utf8"));
  const localize = key => {
    const value = key.split(".").reduce((o, k) => o?.[k], strings);
    assert.equal(typeof value, "string", lang + ": " + key);
    return value;
  };
  const format = (key, vars) => localize(key).replace(/\{(\w+)\}/g, (_, field) => {
    assert.ok(Object.hasOwn(vars, field), key + " needs " + field);
    return vars[field];
  });
  return { lang, localize, format };
}
globalThis.foundry = { utils: {
  escapeHTML: value => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;")
} };
beforeEach(() => { globalThis.game = { i18n: language("en") }; });

function fixture() {
  const calendar = normalizeCalendar({
    startYear: 7, leapYear: { every: 4, month: 0, days: 2 },
    months: [{ name: "Mist", days: 3, season: "winter" }, { name: "Heat", days: 5 }],
    weekdays: ["Watch", "Market"], weekdayOffset: 0,
    weekdayPhases: [null, [{ name: "Open" }, { name: "Closed" }]]
  });
  const specialDays = normalizeSpecialDays([{
    name: "Fair & Feast", month: 0, day: 3, phases: [{ name: "Parade" }]
  }], calendar);
  const layout = getPhaseLayout(calendar, specialDays, 0);
  const live = {
    calendar, specialDays, layout, state: { day: 0, phase: 2 }, phase: layout.phases[2],
    dateLong: formatDateLong(calendar, 0), dateLabel: formatDateShort(calendar, 0), dayFraction: 0.5
  };
  const draft = createBenchDraft(calendar, "trusted");
  function panel(section, options={}) {
    const ctx = { section, live, draft, index: 0, weekday: null, target: live.state, ...options };
    return benchPanel({ ...ctx, rows: benchRows(draft, section, ctx.weekday) });
  }
  return { live, draft, panel };
}

test("proposed time follows the target day's special, weekly and default schedules in that order", () => {
  const { live, draft, panel } = fixture();
  const day = n => benchTimeView(live, { day: n, phase: 4 });
  assert.equal(day(0).schedule.source, "default");
  assert.equal(day(0).phase, 4);
  assert.equal(day(1).schedule.source, "weekday");
  assert.equal(day(1).phase, 1);
  assert.equal(day(3).schedule.source, "special");
  assert.equal(day(3).phase, 0);
  draft.months[0].name = "Unsaved month";
  draft.phases[2].name = "Unsaved phase";
  draft.leapYear.days = 0;
  const html = panel("time", { target: { day: 3, phase: 4 }, dirty: true });
  assert.ok(html.includes(live.dateLong + " · " + live.phase.name));
  assert.ok(html.includes(game.i18n.localize("PHASECLOCK.Bench.SavedOnly")));
  assert.match(html, /Fair &amp; Feast/);
  assert.match(html, /value="0" selected>01 · Parade/);
  assert.match(html, /data-cb-field="day"[^>]+value="4"[^>]+max="5"/);
  assert.doesNotMatch(html, /Unsaved|data-bench-command="apply" disabled/);
  assert.match(panel("time"), /data-bench-command="apply" disabled/);
  assert.deepEqual(live.state, { day: 0, phase: 2 });
});

test("custom leap cycles begin at the epoch and affect only the designated month", () => {
  const { draft, panel } = fixture();
  assert.equal(nextLeapYear(draft, -5), 7);
  assert.equal(nextLeapYear(draft, 7), 11);
  assert.equal(nextLeapYear(draft, 10), 11);
  assert.equal(nextLeapYear(draft, 11), 15);
  const rules = panel("calendar");
  assert.ok(rules.includes(game.i18n.format("PHASECLOCK.Bench.NextLeap", { days: 10, year: 11 })));
  assert.match(rules, /value="trusted" selected/);
  assert.match(rules, /value="0" selected>Watch/);
  const months = panel("months");
  assert.match(months, /3<em>\+2<\/em>/);
  assert.match(months, /value="winter" selected>Winter/);
  assert.ok(months.includes(game.i18n.format("PHASECLOCK.Bench.LeapDays", { days: 5 })));
  assert.match(panel("time", { target: { day: 10, phase: 0 } }), /data-cb-field="day"[^>]+max="3"/);
  draft.leapYear.every = 0;
  assert.equal(nextLeapYear(draft, 7), null);
  assert.doesNotMatch(panel("months"), /<em>\+2/);
  draft.leapYear.every = 4;
  draft.leapYear.days = 0;
  assert.equal(nextLeapYear(draft, 7), null);
});

test("the expanded custom weekday register, dial and inspector all select phase 28", () => {
  const { draft, panel } = fixture();
  draft.weekdayPhases[1] = Array.from({ length: 28 }, (_, i) => ({
    id: "p-" + i, name: "Watch <" + i + ">", length: i === 27 ? 0.1 : 1,
    color: "#345678", symbol: "number"
  }));
  const html = panel("phases", { expanded: true, weekday: 1, index: 27 });
  assert.match(html, /data-bench-command="copy"/);
  assert.match(html, /aria-expanded="true"/);
  assert.equal(html.match(/data-cb-row=/g).length, 28);
  assert.match(html, /data-cb-pick="27"[^>]+aria-pressed="true"/);
  assert.match(html, /data-cb-spoke="27"[^>]+aria-pressed="true"/);
  assert.match(html, /data-cb-field="name"[^>]+value="Watch &lt;27&gt;"/);
  assert.match(html, /data-bench-command="shorter" disabled/);
  assert.doesNotMatch(html, /Watch <27>/);
});

test("empty moons and seasons retain their creation controls and no stale inspector", () => {
  const { draft, panel } = fixture();
  draft.moons = [];
  draft.seasons = [];
  for ( const [section, key] of [["moons", "NoMoons"], ["seasons", "NoSeasons"]] ) {
    const html = panel(section);
    assert.ok(html.includes(game.i18n.localize("PHASECLOCK.Settings." + key)));
    assert.match(html, /data-bench-command="add"/);
    assert.doesNotMatch(html, /cb-detail|data-bench-command="remove"/);
  }
  assert.equal(benchArt(null), "");
  assert.equal(benchArt({ themeSeason: "../custom" }), "");
  assert.match(benchArt({ themeSeason: "winter" }), /desk\/winter\.svg$/);
  assert.doesNotMatch(seasonIcon('x" onclick="bad'), /onclick/);
});

test("thirteen moon readings use the current phase midpoint and fractional cycle offsets", () => {
  const { draft, panel } = fixture();
  draft.moons = Array.from({ length: 13 }, (_, i) => ({
    id: "moon-" + i, name: "Satellite " + i, cycleDays: 2, offset: 0.5, color: "#ffeedd"
  }));
  const html = panel("moons", { index: 12 });
  assert.equal(html.match(/class="cb-record"/g).length, 13);
  assert.match(html, /data-index="12" aria-pressed="true"/);
  // Half a day into a two-day cycle plus half a cycle is last quarter.
  assert.ok(html.includes(game.i18n.localize("PHASECLOCK.Desk.Moon6")));
  assert.ok(html.includes(game.i18n.format("PHASECLOCK.Bench.Illumination", { percent: 50 })));
  assert.ok(html.includes(game.i18n.format("PHASECLOCK.Bench.OffsetDays", { percent: 50, days: 1 })));
  assert.equal("illuminationPercent" in draft.moons[12], false);
});

test("all seven panels resolve labels and format placeholders in English and Russian", () => {
  const { panel } = fixture();
  for ( const lang of ["en", "ru"] ) {
    game.i18n = language(lang);
    const tabs = benchTabs();
    assert.equal(tabs.length, 7);
    for ( const tab of tabs ) {
      assert.ok(tab.name);
      assert.doesNotMatch(panel(tab.key), /PHASECLOCK\.|undefined|NaN/);
    }
    const weekly = panel("time", { target: { day: 1, phase: 1 } });
    assert.ok(weekly.includes(game.i18n.format("PHASECLOCK.Calendar.ScheduleWeekly", { weekday: "Market" })));
  }
});
