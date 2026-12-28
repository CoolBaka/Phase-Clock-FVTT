import { test } from "node:test";
import assert from "node:assert/strict";
import { benchDial, benchRegister, wireBenchDial } from "../scripts/bench-dial.mjs";
import { phaseSymbolHtml } from "../scripts/phase-symbols.mjs";

globalThis.game = { i18n: {
  lang: "en", localize: key => key, format: (key, values) => key + " " + Object.values(values).join(" ")
} };
globalThis.foundry = { utils: {
  escapeHTML: value => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;")
} };

const watches = n => Array.from({ length: n }, (_, i) => ({
  name: "Watch " + (i + 1), id: "watch-" + i, length: 1, symbol: "number", color: "#19584c"
}));

test("one phase spans a full dial, with a large arc on both rims and a 100% hub", () => {
  const phases = watches(1);
  const dial = benchDial(phases, 0, false);
  assert.match(dial, /A134 134 0 1 1/);
  assert.match(dial, /A77 77 0 1 0/);
  assert.match(dial, /rotate\(180\)">\s*<path d="M-8 -155/);
  assert.match(dial, /Bench.DayShare 100%/);
  const register = benchRegister(phases, 0, false);
  assert.match(register, /aria-expanded="false"/);
  assert.match(register, /<div id="[^"]+" hidden>/);
  assert.match(register, /Desk.Phase · PHASECLOCK.Bench.Unit 1/);
});

test("28 equal phases have visible symbols, numbered entries and one selected row", () => {
  const phases = watches(28);
  const dial = benchDial(phases, 27, true);
  const register = benchRegister(phases, 27, true);
  assert.equal(dial.match(/data-cb-arc=/g).length, 28);
  assert.equal(dial.match(/class="cb-spoke"/g).length, 28);
  assert.equal(dial.match(/tabindex="0"/g).length, 1);
  assert.match(dial, /<b>Watch 28<\/b>/);
  assert.ok(dial.includes(phaseSymbolHtml(phases[27], 27)));
  assert.equal(register.match(/data-cb-length=/g).length, 28);
  assert.equal(register.match(/aria-pressed="true"/g).length, 1);
  assert.match(register, /data-cb-pick="27"[^>]+aria-pressed="true"/);
  assert.match(register, /Desk.Phases · PHASECLOCK.Bench.Units 28/);
  assert.match(register, /aria-controls="([^"]+)"[\s\S]*<div id="\1">/);
});

test("fractional lengths scale slices and preserve even a very narrow selected phase", () => {
  const phases = watches(3);
  phases[0].length = .1;
  phases[1].length = 1.5;
  phases[2].length = 8.4;
  const dial = benchDial(phases, 0, true);
  const register = benchRegister(phases, 0, true);
  assert.match(dial, /cb-tiny" data-cb-spoke="0"[^>]*tabindex="0"/);
  assert.match(dial, /rotate\(1.8\)">\s*<path d="M-8 -155/);
  assert.match(register, /Watch 2 · 15%/);
  assert.match(register, /Watch 3 · 84%/);
  assert.match(register, /min="0.1" step="0.01"[^>]+data-cb-length="0"\s+value="0.1"/);
});

test("editable labels, colors and symbols cannot inject markup or CSS", () => {
  const phases = [{
    id: "night", name: '"><script>1</script>', symbol: '"><svg onload="alert(1)">',
    color: 'rgb(5,6,7);background:url(unsafe)" onload="alert(1)', length: '"><script>'
  }];
  const dial = benchDial(phases, 0, true);
  for ( const html of [dial, benchRegister(phases, 0, true)] ) {
    assert.doesNotMatch(html, /<script>|onload|unsafe|NaN/);
    assert.match(html, /&quot;&gt;&lt;script&gt;/);
  }
  assert.notEqual(dial.match(/id="([^"]+)"/)[1], benchDial(phases, 0, true).match(/id="([^"]+)"/)[1]);
});

// Exercise the delegated listeners on a stable parent without loading an FVTT world.
function editor() {
  const calls = [];
  const callbacks = Object.fromEntries(["select", "move", "toggle", "length"].map(action =>
    [action, (...args) => calls.push([action, ...args])]));
  const root = new EventTarget();
  root.querySelector = () => null;
  root.querySelectorAll = () => watches(3);
  const send = (type, target, props={}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), props);
    Object.defineProperty(event, "target", { value: target });
    root.dispatchEvent(event);
  };
  wireBenchDial(root, callbacks);
  const cleanup = wireBenchDial(root, callbacks);
  return { calls, root, send, cleanup };
}

test("rebinding does not duplicate edits, and invalid or incomplete lengths revert on commit", () => {
  const { calls, send, cleanup } = editor();
  const input = {
    dataset: { cbLength: "2" }, matches: () => true, validity: { valid: true },
    valueAsNumber: 1.5, value: "1.5", defaultValue: "1"
  };
  send("input", input);
  send("change", input);
  Object.assign(input, { validity: { valid: false }, valueAsNumber: NaN, value: "" });
  send("input", input);
  assert.equal(input.value, "");
  send("change", input);
  assert.equal(input.value, "1.5");
  cleanup();
  send("click", { closest: () => ({ dataset: { cbToggle: "" } }) });
  assert.deepEqual(calls, [["length", 2, 1.5]]);
});

test("the keyboard selects and reorders phases while the fold button only toggles the register", () => {
  const { calls, send } = editor();
  const pick = {
    matches: () => false, closest: () => pick, hasAttribute: () => true,
    getAttribute: () => "1", dataset: { cbPick: "1" }
  };
  send("click", pick);
  send("keydown", pick, { key: "Home" });
  send("keydown", pick, { key: "ArrowDown", altKey: true });
  send("click", { closest: () => ({ dataset: { cbToggle: "" } }) });
  assert.deepEqual(calls, [["select", 1], ["select", 0], ["move", 1, 2], ["toggle"]]);
});

test("dragging a register item commits only a drop within the same editor", () => {
  const { root, send, calls } = editor();
  const row = cbRow => ({ dataset: { cbRow }, classList: { add() {}, remove() {} } });
  const source = row("0"), dest = row("2");
  const pick = { closest: selector => selector === "[data-cb-row]" ? source : pick, setPointerCapture() {} };
  root.ownerDocument = { elementFromPoint: () => ({ closest: () => dest }) };
  const pointer = { pointerId: 1, button: 0, clientX: 10, clientY: 10 };
  for ( const inside of [false, true] ) {
    root.contains = () => inside;
    send("pointerdown", pick, pointer);
    send("pointermove", pick, { ...pointer, clientY: 80 });
    send("pointerup", pick, { ...pointer, clientY: 80 });
  }
  assert.deepEqual(calls, [["move", 0, 2]]);
});
