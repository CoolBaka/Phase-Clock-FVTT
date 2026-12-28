import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeCalendar,
  normalizeEvents,
  normalizeSpecialDays,
  normalizeState,
  stepState
} from "../scripts/calendar-utils.mjs";
import {
  DEFAULT_CALENDAR,
  DEFAULT_SPECIAL_DAYS,
  DEFAULT_STATE
} from "../scripts/constants.mjs";

const calendar = normalizeCalendar(DEFAULT_CALENDAR);
const specialDays = normalizeSpecialDays(DEFAULT_SPECIAL_DAYS, calendar);
const store = new Map([
  ["calendar", DEFAULT_CALENDAR],
  ["specialDays", DEFAULT_SPECIAL_DAYS],
  ["events", []],
  ["state", { ...DEFAULT_STATE }]
]);
let writes = 0;

globalThis.game = {
  user: { isGM: true, role: 4 },
  settings: {
    get: (_module, key) => store.get(key),
    set: async (_module, key, value) => {
      writes++;
      store.set(key, value);
      return value;
    }
  },
  i18n: {
    localize: key => key,
    format: (key, data) => `${key}:${JSON.stringify(data)}`
  }
};

const { phaseClockEngine } = await import("../scripts/engine.mjs");

function eventData(overrides={}) {
  return {
    id: "edited",
    year: 2000,
    month: 0,
    day: 0,
    name: "Edited event",
    description: "Old description",
    phases: ["day"],
    alarm: true,
    repeat: { type: "none", interval: 1 },
    fired: ["edited:0"],
    createdAt: 1,
    ...overrides
  };
}

test("saving a stale event list keeps alarm markers written in the meantime", async () => {
  store.set("events", [eventData()]);
  const stale = [eventData({ description: "New description", fired: [] })];

  await phaseClockEngine.saveEvents(stale);

  const saved = store.get("events");
  assert.equal(saved.length, 1);
  assert.equal(saved[0].description, "New description");
  assert.deepEqual(saved[0].fired, ["edited:0"]);
});

test("concurrent event saves and additions are serialized", async () => {
  store.set("events", [eventData({ fired: [] })]);

  const edit = phaseClockEngine.saveEvents([
    eventData({ description: "Edited while adding", fired: [] })
  ]);
  const added = phaseClockEngine.addEvent({
    year: 2000,
    month: 1,
    day: 1,
    name: "Added at the same time",
    description: "Must not be lost",
    phases: ["day"]
  });
  await Promise.all([edit, added]);

  const saved = store.get("events");
  assert.equal(saved.length, 2);
  assert.equal(saved.find(event => event.id === "edited").description, "Edited while adding");
  assert.ok(saved.some(event => event.name === "Added at the same time"));
});

test("queued updates preserve unrelated additions and never restore a deleted event", async () => {
  store.set("events", [eventData()]);
  const add = phaseClockEngine.addEvent({ id: "another", name: "Added", month: 1, day: 1 });
  const edit = phaseClockEngine.saveEvents(events => events.map(event =>
    event.id === "edited" ? { ...event, name: "Changed", fired: [] } : event));
  await Promise.all([add, edit]);
  const saved = store.get("events");
  assert.equal(saved.length, 2);
  assert.ok(saved.some(event => event.name === "Added"));
  assert.deepEqual(saved.find(event => event.name === "Changed").fired, ["edited:0"]);

  const remove = phaseClockEngine.saveEvents(events => events.filter(event => event.id !== "edited"));
  const staleEdit = phaseClockEngine.saveEvents(events => {
    if ( !events.some(event => event.id === "edited") ) throw new Error("Deleted");
    return events;
  });
  await remove;
  await assert.rejects(staleEdit, /Deleted/);
  await assert.rejects(phaseClockEngine.saveEvents(() => undefined), TypeError);
  assert.deepEqual(store.get("events").map(event => event.name), ["Added"]);
});

test("the event API preserves an unavailable date through unrelated writes", async () => {
  store.set("events", [eventData({ year: 2000, month: 1, day: 28 })]);
  store.set("calendar", { ...DEFAULT_CALENDAR, leapYear: { every: 0, month: 1, days: 0 } });
  try {
    await phaseClockEngine.addEvent({ name: "Ordinary date", year: 2000, month: 1, day: 3 });
    const saved = phaseClockEngine.getEvents()[0];
    assert.deepEqual(saved.startDate, { year: 2000, month: 2, day: 29, monthIndex: 1, dayIndex: 28 });
    assert.deepEqual(saved.phaseNames, []);
    assert.equal(store.get("events")[0].day, 28);
  }
  finally {
    store.set("calendar", DEFAULT_CALENDAR);
  }
  assert.deepEqual(phaseClockEngine.getEvents()[0].phaseNames, ["Day"]);
});

test("addEvent rejects nonexistent dates, retaining defaults for omitted date components", async () => {
  store.set("events", []);
  for ( const date of [
    { year: 2001, month: 2, day: 29 }, { month: 13 }, { month: 0 }, { day: 0 },
    { day: 1.5 }, { day: "bad" }, { year: Infinity }, { year: Number.MAX_SAFE_INTEGER }, { absoluteDay: "invalid" }
  ] ) {
    await assert.rejects(phaseClockEngine.addEvent({ name: "Invalid", ...date }), /InvalidEventDate/);
  }
  assert.deepEqual(store.get("events"), []);
  const partial = await phaseClockEngine.addEvent({ name: "First day", month: "2" });
  assert.deepEqual(partial.startDate, { year: 2000, month: 2, day: 1, monthIndex: 1, dayIndex: 0 });
  const leap = await phaseClockEngine.addEvent({ name: "Leap day", month: 2, day: 29 });
  assert.equal(leap.startDate.day, 29);
  const epoch = await phaseClockEngine.addEvent({ name: "Epoch", absoluteDay: 0 });
  assert.equal(epoch.startDate.year, 0);
});

test("addEvent returns the stable id stored for a duplicate or noncanonical event id", async () => {
  store.set("events", []);
  const first = await phaseClockEngine.addEvent({ id: "Same Name", name: "One" });
  const second = await phaseClockEngine.addEvent({ id: "Same Name", name: "Two" });
  assert.notEqual(first.id, second.id);
  const ids = phaseClockEngine.getEvents().map(event => event.id);
  assert.deepEqual(ids, [first.id, second.id]);
  assert.deepEqual(store.get("events").map(event => event.id), ids);
});

test("zero advances are no-ops and negative advances rewind", async () => {
  const start = { day: DEFAULT_STATE.day, phase: 2 };
  store.set("state", { ...start });
  writes = 0;

  assert.deepEqual(await phaseClockEngine.advance(0), start);
  assert.equal(writes, 0);

  const expected = stepState(calendar, specialDays, start, -1);
  assert.deepEqual(await phaseClockEngine.advance(-1), expected);
  assert.deepEqual(store.get("state"), expected);

  store.set("state", { ...start });
  assert.deepEqual(await phaseClockEngine.reduce(0), start);
  assert.deepEqual(await phaseClockEngine.reduce(-1), normalizeState(
    calendar, specialDays, stepState(calendar, specialDays, start, 1)));
});
