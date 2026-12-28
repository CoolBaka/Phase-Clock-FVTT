import { test } from "node:test";
import assert from "node:assert/strict";
import { ticketEventSummary, ticketSlots, visibleMoons } from "../scripts/station-ticket.mjs";
import { getPhaseLayout, normalizeCalendar } from "../scripts/calendar-utils.mjs";
import { phaseClockEngine } from "../scripts/engine.mjs";

globalThis.game = {
  i18n: { localize: key => key, format: (key, values) => key + " " + Object.values(values).join(" ") },
  settings: { get: () => undefined }
};
globalThis.foundry = {
  applications: { api: { ApplicationV2: class {}, HandlebarsApplicationMixin: base => base } },
  utils: { escapeHTML: value => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;") }
};
const { classicMarkers, PhaseClockApp } = await import("../scripts/clock-app.mjs");

function schedule(count, lengths=[]) {
  const phases = Array.from({ length: count }, (_, i) => ({
    id: "p" + i, name: "Watch " + (i + 1), length: lengths[i] ?? 1
  }));
  return getPhaseLayout(normalizeCalendar({ phases }), [], 0);
}

test("the strip preserves day weights across sparse, dense and uneven custom schedules", () => {
  for ( const count of [1, 2, 5, 12, 24] ) {
    const slots = ticketSlots(schedule(count), [], 220);
    assert.equal(slots.length, count);
    assert.ok(slots.every(s => s.tick === (count === 24)));
    assert.ok(slots.every(s => s.named === (count === 2)));
    assert.ok(Math.abs(slots.reduce((sum, s) => sum + s.pixels, 0) - 220) < 1e-8);
  }
  const slots = ticketSlots(schedule(3, [0.1, 1, 1.1]), [], 220);
  assert.deepEqual(slots.map(s => Math.round(s.pixels)), [10, 100, 110]);
  assert.deepEqual(slots.map(s => s.tick), [true, false, false]);
});

test("nine events can share a slot without losing alarms or a multi-phase event", () => {
  const events = Array.from({ length: 9 }, (_, i) => ({
    id: "event" + i, phases: i ? ["p1"] : ["p0", "p1"], alarm: i === 6
  }));
  const slots = ticketSlots(schedule(5), events, 220);
  assert.equal(slots[0].group, false);
  assert.equal(slots[1].group, true);
  assert.equal(slots[0].items[0], slots[1].items[0]);
  assert.equal(slots[1].items.length, 9);
  assert.equal(slots[1].items[6].alarm, true);
  assert.equal(slots[2].items.length, 0);
  assert.equal(new Set(slots.flatMap(s => s.items)).size, 9);
});

test("short days use the whole strip and repeated phase IDs never duplicate an event", () => {
  const [single] = ticketSlots(schedule(1, [.1]), [], 220);
  assert.equal(single.fraction, 1);
  const pair = ticketSlots(schedule(2, [.1, .3]), [{ phases:["p0", "p0", "p1"] }], 220);
  assert.deepEqual(pair.map(p => Math.round(p.fraction * 220)), [55, 165]);
  assert.deepEqual(pair.map(p => p.items.length), [1, 1]);
});

test("crowded ticket previews show a short list and remaining count without concatenating descriptions", () => {
  const events = Array.from({ length:9 }, (_, i) => ({ displayName:"Title " + i, description:"Long details" }));
  assert.deepEqual(ticketEventSummary(events), ["Title 0", "Title 1", "Title 2", "+6 PHASECLOCK.Desk.More"]);
  assert.deepEqual(ticketEventSummary(events.slice(0, 1)), ["Title 0"]);
});

test("Classic separates crowded events and moons and retains all literal names in the tooltips", () => {
  const events = Array.from({ length:9 }, (_, i) => ({
    id:"event" + i, phases:["p27"], name:"Event " + i, description:"Go to <station>"
  }));
  const moons = Array.from({ length:13 }, (_, i) => ({ name:"Moon " + i, phaseIndex:3, illuminationPercent:85 }));
  const { phaseEventsHtml, moonsHtml } = classicMarkers(schedule(28), moons, events);
  assert.equal((phaseEventsHtml.match(/class="pc-phase-event"/g) ?? []).length, 1);
  assert.equal((moonsHtml.match(/class="pc-moon"/g) ?? []).length, 1);
  assert.notEqual(phaseEventsHtml.match(/left:[^;]+/)[0], moonsHtml.match(/left:[^;]+/)[0]);
  for ( const event of events ) assert.ok(phaseEventsHtml.includes(event.name));
  for ( const moon of moons ) assert.ok(moonsHtml.includes(moon.name));
  assert.match(phaseEventsHtml, /&amp;lt;station&amp;gt;/);
  const wide = classicMarkers(schedule(1), moons, []);
  assert.equal(new Set(wide.moonsHtml.match(/left:[^;]+/g)).size, moons.length);
});

test("a second time update cannot release a pending GM approval or lose a queued layout change", async t => {
  const hooks = new Map(), classes = new Set();
  globalThis.Hooks = { on: (key, fn) => hooks.set(key,fn), off: key => hooks.delete(key) };
  globalThis.window = Object.assign(new EventTarget(), {
    innerWidth:900, innerHeight:600, matchMedia: () => ({ matches:false })
  });
  globalThis.document = { querySelectorAll:() => [] };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  const app = PhaseClockApp.instance = new PhaseClockApp();
  Object.assign(app, {
    rendered:true, render:t.mock.fn(), element:Object.assign(new EventTarget(), {
      style:{}, classList:{ add:key => classes.add(key), remove:key => classes.delete(key) }
    })
  });
  app._onFirstRender();
  t.after(() => app._onClose());
  let release;
  const approval = new Promise(resolve => { release = resolve; });
  const requests = t.mock.method(phaseClockEngine, "advance", () => approval);
  const increase = () => PhaseClockApp.DEFAULT_OPTIONS.actions.increase.call(app);
  const pending = increase();
  const changed = hooks.get("phaseClockStateChanged");
  changed({ previous:{day:0,phase:0}, current:{day:0,phase:1} });
  PhaseClockApp.refresh();
  window.matchMedia = () => ({ matches:true });
  changed({ previous:{day:0,phase:1}, current:{day:0,phase:2} });
  assert.ok(classes.has("pc-animating"));
  assert.equal(app.render.mock.callCount(), 0);
  const duplicate = increase();
  release();
  await Promise.all([pending,duplicate]);
  assert.equal(requests.mock.callCount(), 1);
  assert.equal(app.render.mock.callCount(), 1);
  assert.ok(!classes.has("pc-animating"));
});

test("moon selection follows IDs and recovers when the tracked moon is removed", () => {
  const moons = Array.from({ length: 13 }, (_, i) => ({ id: "m" + i }));
  for ( const n of [0, 1, 2, 3] ) {
    assert.deepEqual(visibleMoons(moons.slice(0, n), "m10"), moons.slice(0, n));
  }
  assert.deepEqual(visibleMoons(moons, "m10"), [moons[10]]);
  assert.deepEqual(visibleMoons(moons.slice().reverse(), "m10"), [moons[10]]);
  assert.deepEqual(visibleMoons(moons.slice(0, 5), "m10"), [moons[0]]);
});
