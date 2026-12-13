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

const { phaseClockEngine } = await import("../scripts/engine.mjs");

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
