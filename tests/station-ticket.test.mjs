import { test } from "node:test";
import assert from "node:assert/strict";
import { ticketSlots, visibleMoons } from "../scripts/station-ticket.mjs";
import { getPhaseLayout, normalizeCalendar } from "../scripts/calendar-utils.mjs";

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

test("moon selection follows IDs and recovers when the tracked moon is removed", () => {
  const moons = Array.from({ length: 13 }, (_, i) => ({ id: "m" + i }));
  for ( const n of [0, 1, 2, 3] ) {
    assert.deepEqual(visibleMoons(moons.slice(0, n), "m10"), moons.slice(0, n));
  }
  assert.deepEqual(visibleMoons(moons, "m10"), [moons[10]]);
  assert.deepEqual(visibleMoons(moons.slice().reverse(), "m10"), [moons[10]]);
  assert.deepEqual(visibleMoons(moons.slice(0, 5), "m10"), [moons[0]]);
});
