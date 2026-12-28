import { test } from "node:test";
import assert from "node:assert/strict";

let permission = "all";
globalThis.game = {
  settings: {
    get: () => permission
  },
  user: { isGM: false, role: 1 }
};
globalThis.CONST = { USER_ROLES: { TRUSTED: 2 } };

const { phaseClockEngine, PhaseClockEngine, TimeChangeDenied } = await import("../scripts/engine.mjs");

test("time permissions allow, trust, or restrict users", () => {
  permission = "all";
  assert.equal(phaseClockEngine.getTimePermission(), "all");
  assert.equal(phaseClockEngine.canChangeTime({ isGM: false, role: 1 }), true);

  permission = "trusted";
  assert.equal(phaseClockEngine.canChangeTime({ isGM: false, role: 1 }), false);
  assert.equal(phaseClockEngine.canChangeTime({ isGM: false, role: 2 }), true);
  assert.equal(phaseClockEngine.canChangeTime({ isGM: true, role: 4 }), true);

  permission = "gm";
  assert.equal(phaseClockEngine.canChangeTime({ isGM: false, role: 2 }), false);
  assert.equal(phaseClockEngine.canChangeTime({ isGM: true, role: 4 }), true);

  permission = "invalid";
  assert.equal(phaseClockEngine.getTimePermission(), "all");
});

test("the receiving GM rejects requests with missing or disconnected users", async t => {
  const originalGame = globalThis.game;
  t.after(() => { globalThis.game = originalGame; });
  let receive, respond;
  const writes = [];
  const settings = { state: { day: 0, phase: 0 }, timePermission: "gm" };
  globalThis.game = {
    user: { id: "host", isGM: true },
    users: new Map([["offline", { id: "offline", active: false }], ["present", { id: "present", active: true }]]),
    settings: { get: (_, key) => settings[key], set: async (_, key, value) => writes.push({ key, value }) },
    i18n: { localize: key => key },
    socket: { on: (_, listener) => { receive = listener; }, emit: (_, message) => respond(message) }
  };
  const engine = new PhaseClockEngine();
  t.mock.method(engine, "applyCurrentTheme", () => {});
  await engine.init();
  const request = requesterId => new Promise(resolve => {
    respond = resolve;
    receive({ type: "rpc", action: "setTime", requesterId, requestId: "test",
      targetUserId: "host", payload: { absoluteDay: 1, phase: 0 } });
  });
  for ( const player of ["absent", "offline"] ) {
    assert.equal((await request(player)).ok, false);
  }
  assert.deepEqual(writes, []);
  settings.timePermission = "all";
  assert.equal((await request("present")).ok, true);
  assert.deepEqual(writes, [{ key: "state", value: { day: 1, phase: 0 } }]);
});

test("a GM declining a time change reaches the player as a localized decision", async t => {
  const originalGame = globalThis.game;
  t.after(() => {
    globalThis.game = originalGame;
    delete globalThis.foundry;
  });
  const host = { id: "host", isGM: true };
  const player = { id: "player", name: "Player", isGM: false, active: true };
  const users = new Map([[host.id, host], [player.id, player]]);
  users.activeGM = host;
  const settings = { state: { day: 0, phase: 0 }, timePermission: "gm" };
  const messages = [];
  let receive;
  globalThis.foundry = {
    applications: { api: { DialogV2: { confirm: async () => false } } },
    utils: { randomID: () => "request", escapeHTML: value => value }
  };
  globalThis.game = {
    user: player, users,
    settings: { get: (_, key) => settings[key] },
    i18n: { localize: key => game.user.id + ":" + key, format: key => key },
    socket: { on: (_, listener) => { receive = listener; }, emit: (_, message) => messages.push(message) }
  };
  const engine = new PhaseClockEngine();
  t.mock.method(engine, "applyCurrentTheme", () => {});
  await engine.init();
  const request = engine.jumpToDayStart(1);
  const [change] = messages;
  assert.equal(change.action, "requestTime");
  game.user = host;
  receive(change);
  await new Promise(resolve => setImmediate(resolve));
  const response = messages[1];
  game.user = player;
  receive(response);
  await assert.rejects(request, error => error instanceof TimeChangeDenied
    && error.message === "player:PHASECLOCK.Permissions.Denied");
  assert.equal(response.denied, true);
  assert.equal(response.ok, false);
  assert.equal(response.error, "host:PHASECLOCK.Permissions.Denied");

  const failure = engine.jumpToDayStart(1);
  receive({ ...response, denied: false, error: "Write failed" });
  await assert.rejects(failure, error => !(error instanceof TimeChangeDenied) && error.message === "Write failed");
});
