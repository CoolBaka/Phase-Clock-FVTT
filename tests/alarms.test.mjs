import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeCalendar, normalizeEvents } from "../scripts/calendar-utils.mjs";
import { mergeFiredMarkers, processAlarms } from "../scripts/alarms.mjs";
import { DEFAULT_CALENDAR } from "../scripts/constants.mjs";

const calendar = normalizeCalendar(DEFAULT_CALENDAR);
const messages = [];
const order = [];
let createImpl = async message => {
  messages.push(message);
  order.push("chat");
  return message;
};

globalThis.game = {
  user: { isGM: true },
  i18n: {
    localize: key => key,
    format: (key, data) => `${key}:${JSON.stringify(data)}`
  },
  messages: { contents: [] }
};
globalThis.ChatMessage = {
  create: message => createImpl(message)
};

function reset() {
  messages.length = 0;
  order.length = 0;
  game.messages.contents.length = 0;
  createImpl = async message => {
    messages.push(message);
    order.push("chat");
    return message;
  };
}

function alarmEvent(id, name, phases) {
  return normalizeEvents([{
    id,
    year: 0,
    month: 0,
    day: 0,
    name,
    description: `${name} description`,
    phases,
    alarm: true
  }], calendar);
}

test("alarms fire when a forward jump skips their phase", async () => {
  reset();
  const events = alarmEvent("skipped", "Skipped alarm", ["day"]);
  const saved = [];
  const result = await processAlarms({
    calendar,
    specialDays: [],
    events,
    previous: { day: 0, phase: 0 },
    current: { day: 0, phase: 4 },
    markFired: async fired => {
      saved.push(structuredClone(fired));
      order.push("save");
    },
    retryDelayMs: 0
  });

  assert.equal(result.fired.length, 1);
  assert.equal(result.failed.length, 0);
  assert.equal(messages.length, 1);
  assert.match(messages[0].content, /Skipped alarm/);
  assert.deepEqual(order, ["chat", "save"]);
  assert.equal(saved[0][0].key, "skipped:0");
});

test("removing a calendar date never sends its alarm on an earlier day", async () => {
  reset();
  const short = normalizeCalendar({ ...DEFAULT_CALENDAR, leapYear: { every: 0, days: 0 } });
  const events = normalizeEvents([{
    id: "leap", year: 0, month: 1, day: 28, description: "Leap day", phases: ["day"], alarm: true
  }], short);
  const result = await processAlarms({
    calendar: short, specialDays: [], events, previous: { day: 57, phase: 0 }, current: { day: 60, phase: 0 }
  });
  assert.equal(result.due.length, 0);
  assert.equal(messages.length, 0);
});

test("an alarm that already fired is not posted again", async () => {
  reset();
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
  const result = await processAlarms({
    calendar,
    specialDays: [],
    events,
    previous: { day: 0, phase: 0 },
    current: { day: 0, phase: 4 },
    markFired: async () => {
      order.push("save");
    },
    retryDelayMs: 0
  });

  assert.equal(result.fired.length, 0);
  assert.equal(result.failed.length, 0);
  assert.equal(messages.length, 0);
  assert.deepEqual(order, []);
});

test("moving time backwards never fires alarms", async () => {
  reset();
  const events = alarmEvent("backwards", "Backwards alarm", ["morning"]);
  const result = await processAlarms({
    calendar,
    specialDays: [],
    events,
    previous: { day: 0, phase: 4 },
    current: { day: 0, phase: 0 },
    markFired: async () => {
      order.push("save");
    },
    retryDelayMs: 0
  });

  assert.equal(result.fired.length, 0);
  assert.equal(result.failed.length, 0);
  assert.equal(messages.length, 0);
  assert.deepEqual(order, []);
});

test("a transient chat failure is retried", async () => {
  reset();
  let attempts = 0;
  createImpl = async message => {
    attempts++;
    if ( attempts === 1 ) throw new Error("Temporary chat failure");
    messages.push(message);
    order.push("chat");
    return message;
  };
  const events = [
    ...alarmEvent("retry", "Retry alarm", ["afternoon"]),
    ...alarmEvent("after", "After alarm", ["day"])
  ];
  const marked = [];
  const result = await processAlarms({
    calendar,
    specialDays: [],
    events,
    previous: { day: 0, phase: 0 },
    current: { day: 0, phase: 4 },
    markFired: async fired => {
      marked.push(...fired.map(item => item.event.id));
      order.push("save");
    },
    attempts: 3,
    retryDelayMs: 0
  });

  assert.equal(attempts, 3);
  assert.equal(result.fired.length, 2);
  assert.equal(result.failed.length, 0);
  assert.equal(messages.length, 2);
  assert.match(messages[0].content, /After alarm/);
  assert.match(messages[1].content, /Retry alarm/);
  assert.deepEqual(marked, ["after", "retry"]);
  assert.deepEqual(order, ["chat", "chat", "save"]);
});

test("retrying a chat write keeps a card already received after a lost acknowledgement", async () => {
  reset();
  createImpl = async message => {
    game.messages.contents.push(message);
    throw new Error("Chat acknowledgement lost");
  };
  const events = alarmEvent("late", "Late card", ["day"]);
  const marked = [];
  const result = await processAlarms({
    calendar, specialDays: [], events, previous: { day: 0, phase: 0 }, current: { day: 0, phase: 4 },
    markFired: async fired => marked.push(...fired.map(item => item.key)), retryDelayMs: 0
  });
  assert.equal(game.messages.contents.length, 1);
  assert.equal(result.failed.length, 0);
  assert.deepEqual(marked, ["late:0"]);
});

test("a failed alarm does not block later alarms and is not marked fired", async () => {
  reset();
  createImpl = async message => {
    if ( message.content.includes("Broken alarm") ) throw new Error("Permanent chat failure");
    messages.push(message);
    order.push("chat");
    return message;
  };
  const events = [
    ...alarmEvent("broken", "Broken alarm", ["afternoon"]),
    ...alarmEvent("healthy", "Healthy alarm", ["day"])
  ];
  const marked = [];
  const originalError = console.error;
  console.error = () => {};
  let result;
  try {
    result = await processAlarms({
      calendar,
      specialDays: [],
      events,
      previous: { day: 0, phase: 0 },
      current: { day: 0, phase: 4 },
      markFired: async fired => {
        marked.push(...fired.map(item => item.event.id));
        order.push("save");
      },
      attempts: 2,
      retryDelayMs: 0
    });
  }
  finally {
    console.error = originalError;
  }

  assert.equal(result.fired.length, 1);
  assert.equal(result.failed.length, 1);
  assert.equal(result.failed[0].event.id, "broken");
  assert.equal(messages.length, 1);
  assert.match(messages[0].content, /Healthy alarm/);
  assert.deepEqual(marked, ["healthy"]);
  assert.deepEqual(order, ["chat", "save"]);
});

test("fired markers merge into the latest events without restoring deleted ones", () => {
  const latest = normalizeEvents([{
    id: "edited",
    year: 0,
    month: 0,
    day: 0,
    name: "Edited event",
    description: "New description",
    phases: ["day"],
    alarm: true
  }, {
    id: "added",
    year: 0,
    month: 0,
    day: 1,
    name: "Added later",
    description: "Still present",
    phases: ["day"],
    alarm: true
  }], calendar);

  const editedItem = {
    event: { id: "edited" },
    key: "edited:0"
  };
  const deletedItem = {
    event: { id: "deleted" },
    key: "deleted:0"
  };

  const first = mergeFiredMarkers(latest, [editedItem, deletedItem]);
  assert.equal(first.changed, true);
  assert.equal(first.events.length, 2);
  const edited = first.events.find(event => event.id === "edited");
  assert.equal(edited.description, "New description");
  assert.deepEqual(edited.fired, ["edited:0"]);
  assert.ok(first.events.some(event => event.id === "added"));
  assert.equal(first.events.some(event => event.id === "deleted"), false);

  const second = mergeFiredMarkers(first.events, [editedItem]);
  assert.equal(second.changed, false);
  assert.deepEqual(second.events[0].fired, ["edited:0"]);
});
