import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CALENDAR } from "../scripts/constants.mjs";
import { absoluteFromParts } from "../scripts/calendar-utils.mjs";

// Exercise the production form handler and settings queue without a Foundry server.
const store = new Map();
const warnings = [];
globalThis.game = {
  user: { isGM: true },
  i18n: { localize: key => key, format: (key, data) => key + JSON.stringify(data) },
  settings: {
    get: (module, key) => store.get(key),
    set: async (module, key, value) => store.set(key, value)
  }
};
globalThis.ui = { notifications: { warn: message => { warnings.push(message); } } };
globalThis.foundry = { applications: { api: {
  ApplicationV2: class {
    async _prepareContext() { return {}; }
    async render() { this.context = await this._prepareContext({}); }
    async close() { this.closed = true; }
  },
  HandlebarsApplicationMixin: base => base
} } };
const { DeskDayEditor } = await import("../scripts/desk-day-editor.mjs");
const day = absoluteFromParts(DEFAULT_CALENDAR, 2000, 0, 7);
const event = {
  id: "watch", name: "Watch", description: "At the bridge", year: 2000, month: 0, day: 0,
  repeat: { type: "weekly", interval: 1 }, phases: ["day"], alarm: true, fired: [], createdAt: 123
};

beforeEach(() => {
  game.user.isGM = true;
  warnings.length = 0;
  store.set("calendar", DEFAULT_CALENDAR);
  store.set("specialDays", []);
  store.set("events", [event]);
});

async function submit(editor, values={}) {
  const d = editor.context;
  const message = { textContent: "", scrollIntoView() {} };
  const phases = values.phases ?? d.phases;
  const fields = {
    specialOn: { checked: values.specialOn ?? d.specialOn },
    eventOn: { checked: d.eventOn },
    specialName: { value: values.specialName ?? d.specialName },
    yearly: { checked: d.yearly },
    eventName: { value: values.name ?? d.eventName },
    description: { value: d.description },
    alarm: { checked: d.alarm },
    repeat: { value: values.repeat ?? d.repeats.find(r => r.selected).value },
    interval: { value: values.interval ?? d.interval }
  };
  editor.element = {
    reportValidity: () => true,
    elements: fields,
    querySelector: () => message,
    querySelectorAll: selector => selector === "[data-row]"
      ? phases.map(p => ({ querySelector: key => ({
        "[data-name]": { value: p.name }, "[data-length]": { value: p.length },
        "[data-phase-symbol]": { value: p.symbol },
        "[data-color]": { value: p.color }
      })[key] }))
      : [...phases, ...(d.otherPhases ?? [])].filter(p => values.selected ? values.selected.includes(p.id) : p.selected)
        .map(p => ({ value: p.id }))
  };
  await DeskDayEditor.DEFAULT_OPTIONS.form.handler.call(editor, {}, editor.element);
  return message.textContent;
}

test("edit a later occurrence, retaining start, id, alarm history and concurrent additions", async () => {
  const editor = await DeskDayEditor.open(day, { eventId: event.id });
  assert.match(editor.context.series, /January 1st/);
  const added = { ...event, id: "added" };
  store.set("events", [{ ...event, fired: ["new"] }, added]);
  assert.equal(await submit(editor, { name: "Revised", repeat: "days", interval: 4 }), "");
  assert.equal(editor.closed, true);
  assert.deepEqual(store.get("events"), [
    { ...event, name: "Revised", repeat: { type: "days", interval: 4 }, fired: ["new"] }, added
  ]);
});

test("cancel, permission loss and concurrent deletion never write a stale draft", async () => {
  const options = { eventId: event.id };
  const first = await DeskDayEditor.open(day, options);
  await first.close();
  assert.deepEqual(store.get("events"), [event]);
  const editor = await DeskDayEditor.open(day, options);
  game.user.isGM = false;
  await submit(editor, { name: "Denied" });
  await DeskDayEditor.open(day, options);
  assert.equal(warnings.length, 2);
  assert.deepEqual(store.get("events"), [event]);
  game.user.isGM = true;
  store.set("events", []);
  assert.match(await submit(editor), /Conflict/);
  assert.deepEqual(store.get("events"), []);
  assert.ok(!editor.closed);
});

test("editing a recurrence on a special day retains phases used by the rest of the series", async () => {
  const phases = [DEFAULT_CALENDAR.phases[0]];
  store.set("specialDays", [{ id:"holiday", name:"Holiday", month:0, day:7, repeatYearly:true, phases }]);
  const series = { ...event, phases:["day", phases[0].id] };
  store.set("events", [series]);
  const editor = await DeskDayEditor.open(day, { eventId:event.id });
  assert.equal(await submit(editor, { name:"New name" }), "");
  assert.deepEqual(store.get("events")[0].phases, series.phases);
  const second = await DeskDayEditor.open(day, { eventId:event.id });
  assert.equal(await submit(second, { selected:[phases[0].id] }), "");
  assert.deepEqual(store.get("events")[0].phases, [phases[0].id]);

  // An occurrence can have no matching phase. Its metadata is still editable.
  store.set("events", [event]);
  const third = await DeskDayEditor.open(day, { eventId:event.id });
  assert.equal(await submit(third, { name:"New alert" }), "");
  assert.deepEqual(store.get("events")[0].phases, ["day"]);
});

test("combined save validates both halves before updating phases and adding an event", async () => {
  const special = { id: "fair", name: "Fair", month: 0, day: 7, repeatYearly: true,
    phases: DEFAULT_CALENDAR.phases };
  store.set("specialDays", [special]);
  const editor = await DeskDayEditor.open(day, { addEvent: true });
  assert.equal(editor.context.both, true);
  assert.match(await submit(editor, { specialName: "Fair II" }), /EnterEventName/);
  assert.deepEqual(store.get("specialDays"), [special]);
  const phases = editor.context.phases;
  const selected = phases.slice(0, 2).map(p => p.id);
  phases[0].name = "First watch";
  phases[0].length = 1.75;
  phases[0].color = "#864211";
  phases[0].symbol = "eye";
  assert.equal(await submit(editor, { specialName: "Fair II", name: "Parade", selected }), "");
  const [dayData] = store.get("specialDays");
  assert.equal(dayData.id, "fair");
  assert.equal(dayData.name, "Fair II");
  assert.equal(dayData.phases[0].name, "First watch");
  assert.equal(dayData.phases[0].length, 1.75);
  assert.equal(dayData.phases[0].color, "#864211");
  assert.equal(dayData.phases[0].symbol, "eye");
  const added = store.get("events")[1];
  assert.deepEqual(added.phases, selected);
  assert.equal(added.description, "Parade");
  assert.equal(added.day, 7);
});

test("removing a special day cannot silently orphan another event on that day", async () => {
  const special = { id: "fair", name: "Fair", month: 0, day: 7, repeatYearly: true,
    phases: [{ id: "evening-show", name: "Show", length: 1, color: "#325612" }] };
  store.set("specialDays", [special]);
  store.set("events", [{ ...event, phases: ["evening-show"] }]);
  const editor = await DeskDayEditor.open(day);
  assert.match(await submit(editor, { specialOn: false }), /KeepPhase/);
  assert.deepEqual(store.get("specialDays"), [special]);
  store.set("specialDays", []);
  assert.match(await submit(editor), /Conflict/);
  assert.deepEqual(store.get("specialDays"), []);
});
