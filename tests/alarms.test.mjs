import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeCalendar, normalizeEvents } from "../scripts/calendar-utils.mjs";
import { processAlarms } from "../scripts/alarms.mjs";
import { DEFAULT_CALENDAR } from "../scripts/constants.mjs";

const calendar = normalizeCalendar(DEFAULT_CALENDAR);
const messages = [];
const order = [];

globalThis.game = {
  user: { isGM: true },
  i18n: {
    localize: key => key,
    format: (key, data) => `${key}:${JSON.stringify(data)}`
  }
};
globalThis.ChatMessage = {
  create: async message => {
    messages.push(message);
    order.push("chat");
  }
};

test("alarms fire when a forward jump skips their phase", async () => {
  messages.length = 0;
  order.length = 0;
  const events = normalizeEvents([{
    id: "skipped",
    year: 0,
    month: 0,
    day: 0,
    name: "Skipped alarm",
    description: "The day phase was skipped.",
    phases: ["day"],
    alarm: true
  }], calendar);
  const saved = [];
  const fired = await processAlarms({
    calendar,
    specialDays: [],
    events,
    previous: { day: 0, phase: 0 },
    current: { day: 0, phase: 4 },
    saveEvents: async updated => {
      saved.push(structuredClone(updated));
      order.push("save");
    }
  });

  assert.equal(fired.length, 1);
  assert.equal(messages.length, 1);
  assert.match(messages[0].content, /Skipped alarm/);
  assert.deepEqual(order, ["chat", "save"]);
  assert.ok(saved[0][0].fired.includes("skipped:0"));
});

test("an alarm that already fired is not posted again", async () => {
  messages.length = 0;
  order.length = 0;
  const events = normalizeEvents([{
    id: "repeat",
    year: 0,
    month: 0,
    day: 0,
    name: "Repeat alarm",
    description: "Only once",
    phases: ["day"],
    alarm: true,
    fired: ["repeat:0"]
  }], calendar);
  const fired = await processAlarms({
    calendar,
    specialDays: [],
    events,
    previous: { day: 0, phase: 0 },
    current: { day: 0, phase: 4 },
    saveEvents: async () => {
      order.push("save");
    }
  });

  assert.equal(fired.length, 0);
  assert.equal(messages.length, 0);
  assert.deepEqual(order, []);
});

test("moving time backwards never fires alarms", async () => {
  messages.length = 0;
  order.length = 0;
  const events = normalizeEvents([{
    id: "backwards",
    year: 0,
    month: 0,
    day: 0,
    name: "Backwards alarm",
    description: "Should not fire",
    phases: ["morning"],
    alarm: true
  }], calendar);
  const fired = await processAlarms({
    calendar,
    specialDays: [],
    events,
    previous: { day: 0, phase: 4 },
    current: { day: 0, phase: 0 },
    saveEvents: async () => {
      order.push("save");
    }
  });

  assert.equal(fired.length, 0);
  assert.equal(messages.length, 0);
  assert.deepEqual(order, []);
});
