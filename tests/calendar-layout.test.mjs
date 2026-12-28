import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

// Exercise the real init hook and editor listeners without a running Foundry client.
const hooks = {};
const settings = {};
const values = {};
class ApplicationV2 {
  _configureRenderParts() {
    return structuredClone(this.constructor.PARTS);
  }
  render() {
    this.rendered = true;
    this.template = this._configureRenderParts({}).calendar.template;
    return this;
  }
}
globalThis.Hooks = {
  once: (name, callback) => { hooks[name] = callback; },
  on() {},
  callAll: (name, ...args) => hooks[name]?.(...args)
};
globalThis.foundry = {
  applications: { api: { ApplicationV2, HandlebarsApplicationMixin: base => base } },
  utils: { deepClone: structuredClone, escapeHTML: value => value }
};
globalThis.game = {
  user: { isGM: false },
  i18n: { localize: key => key, format: key => key },
  settings: {
    register: (_module, key, definition) => {
      settings[key] = definition;
      values[key] = structuredClone(definition.default);
    },
    registerMenu() {},
    get: (_module, key) => values[key],
    set: async (module, key, value) => {
      assert.equal(module, "phase-clock");
      values[key] = value;
      await settings[key].onChange?.(value);
      return value;
    }
  }
};

await import("../scripts/phase-clock.mjs");
const { CalendarApp } = await import("../scripts/calendar-app.mjs");
const { PhaseClockApp } = await import("../scripts/clock-app.mjs");
const { PhaseClockSettingsApp } = await import("../scripts/settings-app.mjs");
const { PhaseClockThemeApp } = await import("../scripts/theme-app.mjs");
const { phaseClockEngine } = await import("../scripts/engine.mjs");
const deskTemplate = "modules/phase-clock/templates/desk-calendar.hbs";
const classicTemplate = "modules/phase-clock/templates/calendar.hbs";
beforeEach(() => hooks.init());

test("the paper Desk Calendar is the client default in Module Settings and Theme", async () => {
  const layout = settings.calendarLayout;
  assert.equal(layout.scope, "client");
  assert.equal(layout.config, true);
  assert.equal(layout.type, String);
  assert.equal(layout.default, "desk");
  assert.deepEqual(Object.keys(layout.choices), ["desk", "desk-themed", "classic"]);
  const { layoutOptions } = await new PhaseClockThemeApp()._prepareContext();
  assert.deepEqual(layoutOptions, Object.entries(layout.choices).map(([id, label]) => ({
    id, label, selected: id === "desk"
  })));
  const calendar = new CalendarApp();
  calendar.render();
  assert.equal(calendar.template, deskTemplate);
  const { panel } = await calendar._prepareContext();
  assert.equal(panel.selectedAbsolute, values.state.day);
});

test("native color controls preserve imported alpha until edited or replaced by a preset", async () => {
  const { preserveColorInputs, readColorInput, setColorInput } = await import("../scripts/theme.mjs");
  const input = {
    defaultValue: "#33445599",
    swatch: "#334455",
    get value() { return this.swatch; },
    set value(color) { this.swatch = color.slice(0, 7); }
  };
  preserveColorInputs({ querySelectorAll: () => [input] });
  assert.equal(readColorInput(input), "#33445599");
  input.value = "#abcdef";
  assert.equal(readColorInput(input), "#abcdef");
  setColorInput(input, "#aabbcc77");
  assert.equal(readColorInput(input), "#aabbcc77");
  setColorInput(input, "#aabbcc");
  assert.equal(readColorInput(input), "#aabbcc");
});

test("closing an unsaved Theme preview restores the saved palette even after a cached render", async t => {
  const { applyTheme } = await import("../scripts/theme.mjs");
  const colors = new Map();
  const root = { style: { setProperty: (key, value) => colors.set(key, value) }, dataset: {} };
  globalThis.document = { documentElement: root };
  globalThis.window = { dispatchEvent() {} };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
    PhaseClockThemeApp.instance = null;
  });
  values.theme = { ...values.theme, preset: "cream" };
  phaseClockEngine.applyCurrentTheme();
  const saved = colors.get("--pc-bg");
  const editor = new PhaseClockThemeApp();
  editor._onFirstRender();
  editor.rendered = editor.minimized = true;
  editor.maximize = t.mock.fn();
  editor.bringToFront = t.mock.fn();
  assert.equal(await PhaseClockThemeApp.open(), editor);
  assert.equal(editor.maximize.mock.callCount(), 1);
  applyTheme({ preset: "winter" });
  assert.notEqual(colors.get("--pc-bg"), saved);
  editor._onClose();
  assert.equal(root.dataset.phaseClockTheme, "cream");
  assert.equal(colors.get("--pc-bg"), saved);
  assert.equal(PhaseClockThemeApp.instance, null);
});

test("Classic Setup keeps leap month and weekday references when duplicate names move", () => {
  const app = new PhaseClockSettingsApp();
  const actions = PhaseClockSettingsApp.DEFAULT_OPTIONS.actions;
  for ( const kind of ["Month", "Weekday"] ) {
    const select = { selectedIndex: 1 };
    const rows = [];
    const container = {
      querySelectorAll: () => rows,
      insertBefore(row, before) {
        row.remove();
        rows.splice(rows.indexOf(before), 0, row);
      }
    };
    for ( const value of ["A", "A", "B"] ) {
      rows.push({
        parentElement: container,
        querySelector: () => ({ value }),
        get nextElementSibling() { return rows[rows.indexOf(this) + 1]; },
        remove() { rows.splice(rows.indexOf(this), 1); }
      });
    }
    app.element = { querySelector: () => select, querySelectorAll: () => rows };
    const selected = rows[1];
    actions["move" + kind].call(app, null, { closest: () => selected, dataset: { direction: "1" } });
    assert.equal(select.selectedIndex, 2);
    assert.equal(rows[select.selectedIndex], selected);
    actions["remove" + kind].call(app, null, { closest: () => rows[0] });
    assert.equal(rows[select.selectedIndex], selected);
    actions["remove" + kind].call(app, null, { closest: () => selected });
    assert.equal(select.selectedIndex, 0);
    assert.match(select.innerHTML, />B<\/option>/);
  }
});

test("the Compact clock is the client default in Module Settings and Theme", async () => {
  const layout = settings.clockLayout;
  assert.equal(layout.scope, "client");
  assert.equal(layout.config, true);
  assert.equal(layout.type, String);
  assert.equal(layout.default, "compact");
  assert.deepEqual(Object.keys(layout.choices), ["compact", "classic"]);
  const clock = new PhaseClockApp();
  const template = () => clock._configureRenderParts({}).clock.template;
  assert.equal(template(), "modules/phase-clock/templates/station-ticket.hbs");
  values.clockLayout = "classic";
  assert.equal(template(), "modules/phase-clock/templates/clock.hbs");
  values.clockLayout = "compact";
  assert.equal(template(), "modules/phase-clock/templates/station-ticket.hbs");
  const { clockLayoutOptions } = await new PhaseClockThemeApp()._prepareContext();
  assert.deepEqual(clockLayoutOptions, Object.entries(layout.choices).map(([id, label]) => ({
    id, label, selected: id === "compact"
  })));
});

test("Setup defaults to Clockmaker’s Bench and only GMs see its layout selector", async t => {
  const layout = settings.setupLayout;
  assert.equal(layout.scope, "client");
  assert.equal(layout.type, String);
  assert.equal(layout.default, "bench");
  assert.deepEqual(Object.keys(layout.choices), ["bench", "classic"]);
  const editor = new PhaseClockThemeApp();
  assert.equal(layout.config, false);
  assert.equal((await editor._prepareContext()).setupLayoutOptions, null);
  game.user.isGM = true;
  t.after(() => { game.user.isGM = false; });
  assert.equal(layout.config, true);
  const { setupLayoutOptions } = await editor._prepareContext();
  assert.deepEqual(setupLayoutOptions, Object.entries(layout.choices).map(([id, label]) => ({
    id, label, selected: id === "bench"
  })));
});

test("changing a layout refreshes only that app and keeps local, draft and shared themes intact", async t => {
  game.user.isGM = true;
  t.after(() => { game.user.isGM = false; });
  values.theme = { ...values.theme, preset: "custom", calendarBackground: "#104152", clockRim: "#637486" };
  values.themeForAll = { ...values.theme, preset: "winter" };
  const original = structuredClone(values);
  const calendar = await CalendarApp.open();
  const editor = PhaseClockThemeApp.instance = new PhaseClockThemeApp();
  t.after(() => {
    PhaseClockThemeApp.instance = null;
    CalendarApp.instance = null;
  });

  const listeners = {};
  const clockRefresh = t.mock.method(PhaseClockApp, "refresh");
  const calendarRefresh = t.mock.method(CalendarApp, "refresh");
  const setupRefresh = t.mock.method(PhaseClockSettingsApp, "refreshLayout");
  const picker = { value: "desk", matches: selector => selector.includes("[data-calendar-layout]") };
  const clock = { value: "compact", matches: selector => selector.includes("[data-clock-layout]") };
  const setup = { value: "bench", matches: selector => selector.includes("[data-setup-layout]") };
  const draft = { value: "cream" };
  const form = {
    addEventListener: (type, callback) => { listeners[type] = callback; },
    querySelector: selector => selector === "[data-theme-preset]" ? draft : null,
    querySelectorAll: () => []
  };
  const fields = {
    "[data-theme-form]": form,
    "[data-calendar-layout]": picker,
    "[data-clock-layout]": clock,
    "[data-setup-layout]": setup
  };
  editor.element = { querySelector: selector => fields[selector] };
  editor._onRender();

  for ( const layout of ["classic", "desk-themed", "desk"] ) {
    picker.value = layout;
    listeners.input({ target: picker });
    await listeners.change({ target: picker });
    assert.deepEqual(values, { ...original, calendarLayout: layout });
    assert.equal(calendar.template, layout === "classic" ? classicTemplate : deskTemplate);
    assert.equal(draft.value, "cream");
    const context = await editor._prepareContext();
    assert.equal(context.layoutOptions.find(option => option.selected).id, layout);
    assert.equal(context.theme.calendarBackground, original.theme.calendarBackground);
    assert.equal(context.theme.clockRim, original.theme.clockRim);
  }

  // A change from Module Settings also updates the open editor without replacing the draft.
  await game.settings.set("phase-clock", "calendarLayout", "classic");
  assert.equal(picker.value, "classic");
  assert.equal(draft.value, "cream");
  assert.equal(calendar.template, classicTemplate);
  assert.equal(clockRefresh.mock.callCount(), 0);
  assert.equal(clock.value, "compact");
  const calls = calendarRefresh.mock.callCount();

  clock.value = "classic";
  listeners.input({ target: clock });
  await listeners.change({ target: clock });
  assert.equal(clockRefresh.mock.callCount(), 1);
  assert.deepEqual(values, { ...original, calendarLayout: "classic", clockLayout: "classic" });
  const context = await editor._prepareContext();
  assert.equal(context.clockLayoutOptions.find(option => option.selected).id, "classic");
  await game.settings.set("phase-clock", "clockLayout", "compact");
  assert.equal(clock.value, "compact");
  assert.equal(setupRefresh.mock.callCount(), 0);

  setup.value = "classic";
  listeners.input({ target: setup });
  await listeners.change({ target: setup });
  assert.equal(setupRefresh.mock.callCount(), 1);
  assert.deepEqual(values, { ...original, calendarLayout: "classic", setupLayout: "classic" });
  const { setupLayoutOptions } = await editor._prepareContext();
  assert.equal(setupLayoutOptions.find(option => option.selected).id, "classic");
  await game.settings.set("phase-clock", "setupLayout", "bench");
  assert.equal(setup.value, "bench");
  assert.equal(setupRefresh.mock.callCount(), 2);
  assert.equal(clockRefresh.mock.callCount(), 2);
  assert.equal(calendarRefresh.mock.callCount(), calls);
  assert.equal(picker.value, "classic");
  assert.equal(draft.value, "cream");
});

test("preset changes, resets and sharing preserve all three client layouts", async t => {
  game.user.isGM = true;
  game.socket = { emit: t.mock.fn() };
  t.mock.method(phaseClockEngine, "applyCurrentTheme", () => {});
  t.after(() => {
    game.user.isGM = false;
    delete game.socket;
  });
  values.calendarLayout = "desk-themed";
  values.clockLayout = "classic";
  values.setupLayout = "classic";
  await phaseClockEngine.saveTheme("summer");
  assert.equal(values.setupLayout, "classic");
  await phaseClockEngine.resetTheme();
  assert.equal(values.setupLayout, "classic");
  await phaseClockEngine.setThemeForAll({
    ...values.theme, clockLayout: "compact", calendarLayout: "desk", setupLayout: "bench"
  });
  assert.equal(values.setupLayout, "classic");
  assert.equal(values.clockLayout, "classic");
  assert.equal(values.calendarLayout, "desk-themed");
  const broadcast = game.socket.emit.mock.calls[0].arguments[1];
  for ( const theme of [values.theme, values.themeForAll, broadcast.theme] ) {
    assert.ok(!("clockLayout" in theme));
    assert.ok(!("calendarLayout" in theme));
    assert.ok(!("setupLayout" in theme));
  }
});

test("both desk layouts keep a selected date pinned while paging across a year boundary", async () => {
  const { selectDay, prevMonth } = CalendarApp.DEFAULT_OPTIONS.actions;
  const day = values.state.day + 2;
  for ( const layout of ["desk", "desk-themed"] ) {
    values.calendarLayout = layout;
    const calendar = new CalendarApp();
    calendar.render();
    const current = await calendar._prepareContext();
    selectDay.call(calendar, null, { dataset: { absoluteDay: String(day) } });
    prevMonth.call(calendar);
    const previous = await calendar._prepareContext();
    assert.equal(previous.year, current.year - 1);
    assert.equal(previous.panel.selectedAbsolute, day);
    assert.equal(previous.showReturn, true);
    assert.equal(values.state.day, day - 2);
  }
});

test("open calendars follow the clock in either direction across years, including discontiguous jumps", async t => {
  const { selectDay, nextMonth, toggleDayPanel } = CalendarApp.DEFAULT_OPTIONS.actions;
  const start = values.state.day;
  const callbacks = {};
  t.mock.method(Hooks, "on", (key, fn) => { callbacks[key] = fn; });
  for ( const layout of ["desk", "desk-themed", "classic"] ) {
    values.state = { day:start, phase:0 };
    values.calendarLayout = layout;
    const app = new CalendarApp();
    app.render();
    const initial = await app._prepareContext();
    app._onFirstRender();
    nextMonth.call(app);
    selectDay.call(app, null, { dataset:{ absoluteDay:String(start + 35) } });
    if ( layout === "classic" ) toggleDayPanel.call(app);
    else act(app, "move");
    values.state = { day:start, phase:1 };
    callbacks.phaseClockStateChanged();
    const pinned = await app._prepareContext();
    assert.equal(pinned.monthIndex, 1);
    assert.equal(pinned.panel.selectedAbsolute, start + 35);
    const render = t.mock.method(app, "render");
    for ( const delta of [-1, 0, 1, 401, -365] ) {
      values.state = { day:start + delta, phase:0 };
      callbacks.phaseClockStateChanged();
      assert.equal(render.mock.callCount(), 1);
      render.mock.resetCalls();
      const current = phaseClockEngine.getSnapshot().date;
      const view = await app._prepareContext();
      assert.equal(view.year, current.year);
      assert.equal(view.monthIndex, current.month);
      assert.equal(view.panel.selectedAbsolute, values.state.day);
      assert.ok(view.cells.some(cell => cell.current && cell.selected && !cell.outside));
      assert.ok(!view.modal);
    }
    assert.equal(initial.year, 2000);
  }
});

test("calendar rule changes remap the clock date even if the absolute day stays fixed", async () => {
  const app = new CalendarApp();
  app.render();
  const before = await app._prepareContext();
  values.calendar = { ...values.calendar, leapYear:{ every:0, days:0, month:1 } };
  const remapped = await app._prepareContext();
  assert.notEqual(remapped.year, before.year);
  assert.equal(remapped.year, phaseClockEngine.getSnapshot().date.year);
  assert.equal(remapped.monthIndex, phaseClockEngine.getSnapshot().date.month);
  assert.equal(remapped.panel.selectedAbsolute, before.panel.selectedAbsolute);
  assert.ok(remapped.cells.some(cell => cell.current && cell.selected && !cell.outside));
});

async function openClassicEdit(t) {
  values.calendarLayout = "classic";
  values.specialDays = [];
  game.user.isGM = true;
  const warnings = [];
  globalThis.ui = { notifications: { error: x => warnings.push(x), warn: x => warnings.push(x) } };
  t.after(() => { game.user.isGM = false; delete globalThis.ui; });
  const app = new CalendarApp();
  const { selectDay, toggleDayPanel, editEvent, saveDay } = CalendarApp.DEFAULT_OPTIONS.actions;
  app.render();
  await app._prepareContext();
  selectDay.call(app, null, { dataset:{ absoluteDay:String(values.state.day) } });
  toggleDayPanel.call(app);
  editEvent.call(app, null, { dataset:{ eventId:"watch" } });
  const { panel } = await app._prepareContext();
  const fields = {
    "[data-event-name]":{ value:"Updated" },
    "[data-event-description]":{ value:panel.eventDescription },
    "[data-event-repeatable]":{ checked:panel.eventRepeatable },
    "[data-event-repeat]":{ value:panel.eventRepeatType },
    "[data-event-alarm]":{ checked:panel.eventAlarm }
  };
  const form = {
    hasAttribute: () => false,
    querySelector: key => fields[key] ?? null,
    querySelectorAll: () => panel.eventPhaseOptions.filter(p => p.checked).map(p => ({ value:p.id }))
  };
  const root = { querySelector: key => key === "[data-event-form]" ? form : null, removeAttribute() {} };
  app.element = { querySelector: () => root, classList:{ add() {}, remove() {} } };
  return { save: () => saveDay.call(app), warnings, panel };
}

const watch = { id:"watch", name:"Watch", year:2000, month:0, day:0, phases:["day"], alarm:true,
  repeat:{ type:"weekly", interval:1 }, createdAt:17, fired:[] };

test("Classic Save Day cannot resurrect a deleted event or overwrite a newer edit", async t => {
  values.events = [watch];
  const { save, warnings } = await openClassicEdit(t);
  values.events = [];
  await save();
  assert.deepEqual(values.events, []);
  values.events = [{ ...watch, name:"Another GM" }];
  await save();
  assert.equal(values.events[0].name, "Another GM");
  assert.deepEqual(warnings, ["PHASECLOCK.DeskEditor.Conflict", "PHASECLOCK.DeskEditor.Conflict"]);
});

test("Classic Save Day preserves simultaneous additions, alarm history and series-only phases", async t => {
  const current = (values.state.day + values.calendar.weekdayOffset) % values.calendar.weekdays.length;
  values.calendar.weekdayPhases[current] = [values.calendar.phases[0]];
  values.events = [{ ...watch, phases:["day", "morning"] }];
  const { save } = await openClassicEdit(t);
  values.events = [{ ...values.events[0], fired:["once"] }];
  const add = phaseClockEngine.saveEvents(events => [...events, { ...watch, id:"new" }]);
  await Promise.all([add, save()]);
  assert.deepEqual(values.events.map(e => e.id), ["watch", "new"]);
  assert.equal(values.events[0].name, "Updated");
  assert.deepEqual(values.events[0].fired, ["once"]);
  assert.deepEqual(values.events[0].phases, ["day", "morning"]);
});

test("desk weekend ink follows Saturday and Sunday in Sunday-first and Monday-first calendars", async () => {
  for ( const shift of [0,1] ) {
    const weekdays = values.calendar.weekdays.slice();
    weekdays.push(...weekdays.splice(0, shift));
    values.calendar = { ...values.calendar, weekdays };
    const app = new CalendarApp();
    app.render();
    const { headers, cells } = await app._prepareContext();
    assert.deepEqual(headers.filter(h => h.weekend).map(h => h.name).sort(), ["Saturday", "Sunday"]);
    assert.ok(cells.every(cell => cell.weekend === headers[cell.weekdayIndex].weekend));
  }
});

test("Classic tiles retain every event and moon in their overflow summaries", async t => {
  values.calendarLayout = "classic";
  t.mock.method(game.i18n, "format", (key, args) => args.moon ?? key);
  const [moon] = values.calendar.moons;
  values.calendar.moons = Array.from({ length: 13 }, (_, i) => ({
    ...moon, id: "m" + i, name: "Moon " + i
  }));
  values.events = Array.from({ length: 9 }, (_, i) => ({
    ...watch, id: "e" + i, name: "Event " + i
  }));
  const calendar = new CalendarApp();
  calendar.render();
  const { cells } = await calendar._prepareContext();
  const today = cells.find(cell => cell.current);
  assert.deepEqual(today.moonSummary.split("<br>"), values.calendar.moons.map(m => m.name));
  assert.deepEqual(today.eventSummary.split("<br>"), values.events.map(e => e.name));
});

test("desk tiles compact busy dates without losing moons or day events", async () => {
  const [moon] = values.calendar.moons;
  values.events = Array.from({ length: 9 }, (_, i) => ({
    id: "event-" + i, name: "Event " + i, year: 2000, month: 0, day: 0, phases: ["day"]
  }));
  for ( const count of [0, 3, 13] ) {
    const moons = Array.from({ length: count }, (_, i) => ({ ...moon, id: "moon-" + i, name: "Moon " + i }));
    values.calendar = { ...values.calendar, moons };
    const calendar = new CalendarApp();
    calendar.render();
    const { cells, hasMoons, moonStrip, panel } = await calendar._prepareContext();
    const today = cells.find(cell => cell.current);
    assert.equal(hasMoons, count > 0);
    assert.equal(today.moons.length, count > 3 ? 1 : count);
    assert.equal(moonStrip.length, count);
    assert.ok(today.preview.length === 1 || today.preview.length === 2);
    assert.equal(today.preview.length + today.extra, 9);
    assert.equal(panel.events.length, 9);
  }
});

function act(app, action, dataset={}) {
  return app._onClickAction({ button: 0 }, { dataset: { action, ...dataset } });
}

test("moon inspection and tracking do not replace the pinned day", async () => {
  const [moon] = values.calendar.moons;
  values.calendar.moons = Array.from({ length: 14 }, (_, i) => ({ ...moon, id: "m" + i, offset: i / 14 }));
  const app = new CalendarApp();
  app.render();
  const initial = await app._prepareContext();
  act(app, "moons", { absoluteDay: String(values.state.day + 5) });
  const inspected = await app._prepareContext();
  assert.equal(inspected.modal.list.length, 14);
  assert.notEqual(inspected.modal.list[0].percent, initial.focusMoon.percent);
  let tracked;
  hooks.phaseClockTrackedMoonChanged = id => { tracked = id; };
  act(app, "track", { moonId: "m13" });
  assert.equal(tracked, "m13");
  delete hooks.phaseClockTrackedMoonChanged;
  const updated = await app._prepareContext();
  assert.equal(updated.modal, null);
  assert.equal(updated.panel.selectedAbsolute, initial.panel.selectedAbsolute);
  assert.equal(updated.focusMoon.id, "m13");
  assert.ok(updated.cells.every(cell => cell.moons.length === 1 && cell.moons[0].id === "m13"));
});

test("the desk agenda follows phase order, including unmatched events and alarms", async () => {
  const base = { year: 2000, month: 0, day: 0 };
  values.specialDays = [{ ...base, name: "Market", phases: values.calendar.phases }];
  values.events = [
    { ...base, id: "late", name: "Last ferry", phases: ["night"], alarm: true },
    { ...base, id: "unmatched", name: "Postponed", phases: ["unknown"] },
    { ...base, id: "early", name: "Market opening", phases: ["day", "morning"], repeat: { type: "weekly" } }
  ];
  const app = new CalendarApp();
  app.render();
  const today = (await app._prepareContext()).cells.find(cell => cell.current);
  assert.equal(today.specialName, "Market");
  assert.equal(today.preview[0].id, "early");
  assert.equal(today.extra, 2);
  act(app, "more", { absoluteDay: String(today.absoluteDay) });
  const { panel, modal } = await app._prepareContext();
  assert.ok(modal.agenda);
  assert.deepEqual(panel.events.map(event => event.id), ["early", "late", "unmatched"]);
  assert.equal(panel.events[0].phaseLabel, "Morning, Day");
  assert.ok(panel.events[0].isRecurring);
  assert.ok(panel.events[1].alarm);
  assert.equal(panel.events[2].phaseLabel, "PHASECLOCK.Desk.NoMatch");
});

test("a restricted player can inspect but cannot edit or move without approval", async () => {
  values.timePermission = "gm";
  const app = new CalendarApp();
  app.render();
  const original = structuredClone(values);
  const initial = await app._prepareContext();
  assert.equal(initial.isGM, false);
  assert.equal(initial.request, true);
  for ( const action of ["editDay", "newEvent"] ) assert.equal(act(app, action), undefined);
  act(app, "move");
  assert.ok((await app._prepareContext()).modal.move);
  act(app, "dismiss");
  act(app, "clear");
  act(app, "move");
  const cleared = await app._prepareContext();
  assert.equal(cleared.hasSelection, false);
  assert.equal(cleared.dayPanelOpen, false);
  assert.equal(cleared.modal, null);
  act(app, "today");
  assert.equal((await app._prepareContext()).panel.selectedAbsolute, values.state.day);
  assert.deepEqual(values, original);
});

test("season illustrations follow the displayed month, independently of the clock", async () => {
  const app = new CalendarApp();
  app.render();
  const original = structuredClone(values.state);
  const art = new Set();
  for ( let month = 0; month < values.calendar.months.length; month++ ) {
    const view = await app._prepareContext();
    assert.equal(view.art, "modules/phase-clock/assets/desk/" + view.season.themeSeason + ".svg");
    art.add(view.art);
    CalendarApp.DEFAULT_OPTIONS.actions.nextMonth.call(app);
  }
  assert.equal(art.size, 4);
  act(app, "back");
  assert.equal((await app._prepareContext()).showReturn, false);
  assert.deepEqual(values.state, original);
});
