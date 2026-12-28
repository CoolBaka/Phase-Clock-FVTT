import { PHASE_PALETTE } from "./constants.mjs";
import { phaseSymbolHtml } from "./phase-symbols.mjs";

const text = key => game.i18n.localize("PHASECLOCK." + key);
const format = (key, values) => game.i18n.format("PHASECLOCK." + key, values);
const escape = value => foundry.utils.escapeHTML(String(value));
const bindings = new WeakMap();
let serial = 0;

// Color appears in both SVG attributes and CSS declarations. Only accept literals.
function paint(value, index) {
  const raw = String(value ?? "").trim();
  const fallback = PHASE_PALETTE[index % PHASE_PALETTE.length];
  let color = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(raw) ? raw : fallback;
  // Resolve functional colors from imported calendars to RGB before choosing ink.
  if ( /^(?:rgb|hsl)a?\([\d.,%+\s/-]+\)$/i.test(raw) && globalThis.document ) {
    const style = document.createElement("span").style;
    style.color = raw;
    color = style.color || fallback;
  }
  const hex = color.length <= 5 ? color.slice(1).replace(/./g, "$&$&") : color.slice(1);
  const channels = color.startsWith("#")
    ? [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16))
    : color.match(/[\d.]+/g).slice(0, 3).map(Number);
  const [r, g, b] = channels.map(value => {
    const channel = value / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  const ink = .2126 * r + .7152 * g + .0722 * b > .203 ? "#181b17" : "#fffaf0";
  return { color, ink };
}

function schedule(phases, selected) {
  const lengths = phases.map(p => {
    const value = Number(p.length);
    return Number.isFinite(value) && value >= .1 ? value : 1;
  });
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const current = Number.isInteger(selected) && phases[selected] ? selected : 0;
  const percent = new Intl.NumberFormat(game.i18n.lang, { style: "percent", maximumFractionDigits: 1 });
  const rows = phases.map((phase, i) => {
    const ordinal = String(i + 1).padStart(2, "0");
    const name = escape(String(phase.name ?? "").trim() || format("Settings.NewPhase", { number: i + 1 }));
    const fraction = lengths[i] / total;
    const share = percent.format(fraction);
    return {
      i, ordinal, name, share, length: lengths[i], span: fraction * 360, active: i === current,
      tip: `${ordinal} · ${name} · ${share}`, symbol: phaseSymbolHtml(phase, i), ...paint(phase.color, i)
    };
  });
  return { rows, total, current: rows[current] };
}

const xy = (r, degrees) => [Math.sin(degrees * Math.PI / 180) * r, -Math.cos(degrees * Math.PI / 180) * r];
const point = (r, degrees) => xy(r, degrees).map(v => v.toFixed(3)).join(" ");
const ticks = Array.from({ length: 120 }, (_, i) =>
  `<path transform="rotate(${i * 3})" d="M0 -149v${i % 10 === 0 ? 10 : i % 5 === 0 ? 8 : 4}"
    stroke="${i % 30 === 0 ? "#a4341d" : "#56442b"}" stroke-width="${i % 5 === 0 ? 1.5 : .65}"/>`
).join("");

// The gap is proportional on narrow slices. It also keeps a single 360° phase
// from degenerating into a zero-length SVG arc.
function wedge(row, start) {
  const gap = Math.min(.38, row.span * .04);
  const a = start + gap;
  const b = start + row.span - gap;
  const large = b - a > 180 ? 1 : 0;
  return `<path data-cb-arc="${row.i}" fill="${row.color}" d="M${point(134, a)}A134 134 0 ${large} 1 ${point(134, b)}
    L${point(77, b)}A77 77 0 ${large} 0 ${point(77, a)}Z"><title>${row.tip}</title></path>`;
}

function spoke(row, angle) {
  const [x, y] = xy(105, angle);
  const size = Math.min(36, row.span * 1.68) / 3.2;
  // Keep tiny phases in the arrow-key sequence even when their symbol won't fit.
  return `<button type="button" class="cb-spoke${row.span < 8 ? " cb-tiny" : ""}" data-cb-spoke="${row.i}"
    title="${row.tip}" aria-label="${row.tip}" aria-pressed="${row.active}" tabindex="${row.active ? 0 : -1}"
    style="--cb-ink:${row.ink};--cb-size:${size}%;left:${50 + x / 3.2}%;top:${50 + y / 3.2}%">${row.symbol}</button>`;
}

/** The dial is always interactive, including when its companion register is folded. */
export function benchDial(phases, selected, expanded) {
  if ( !phases.length ) return "";
  const { rows, current } = schedule(phases, selected);
  const id = "pc-bench-dial-" + ++serial;
  const gilt = `url(#${id}-gilt)`;
  let start = 0, pointer = 0, ring = "", buttons = "";
  for ( const row of rows ) {
    const mid = start + row.span / 2;
    if ( row.active ) pointer = mid;
    ring += wedge(row, start);
    buttons += spoke(row, mid);
    start += row.span;
  }
  const screws = [45, 135, 225, 315].map(angle => `<g transform="rotate(${angle})">
    <circle cy="-143.5" r="3.6" fill="${gilt}" stroke="#785c36" stroke-width=".8"/>
    <path d="M-2 -146l4 5" stroke="#60492b"/></g>`).join("");
  return `<div class="cb-dial-wrap" role="group" aria-label="${escape(text("Common.Phases"))}">
    <svg viewBox="-160 -160 320 320" aria-hidden="true">
      <defs>
        <linearGradient id="${id}-gilt" x1="0" x2=".8" y1="0" y2="1">
          <stop stop-color="#805c30"/><stop offset=".18" stop-color="#eccd90"/>
          <stop offset=".38" stop-color="#b48b55"/><stop offset=".58" stop-color="#f6ddaa"/>
          <stop offset=".8" stop-color="#b79155"/><stop offset="1" stop-color="#826139"/>
        </linearGradient>
        <radialGradient id="${id}-enamel">
          <stop stop-color="#fffcef"/><stop offset=".8" stop-color="#f9f1dc"/><stop offset="1" stop-color="#e7d7b4"/>
        </radialGradient>
      </defs>
      <circle cy="2.5" r="155" fill="#694821" opacity=".3"/>
      <circle r="155" fill="${gilt}" stroke="#88673c"/>
      <circle r="151.5" fill="#f3e7cb" stroke="#907045"/>
      <circle r="136.7" fill="#eee7d4" stroke="#96754d" stroke-width=".8"/>
      ${ticks}${ring}
      <g pointer-events="none">
        <circle r="75" fill="${gilt}" stroke="#9d7745"/>
        <circle r="70" fill="url(#${id}-enamel)" stroke="#876134"/>
        <circle r="65" fill="none" stroke="#aa8d60" stroke-width=".65"/>
        ${screws}
        <g transform="rotate(${pointer})">
          <path d="M-8 -155h16L0 -124Z" fill="#fff5da"/>
          <path d="M-6.5 -155h13L0 -127Z" fill="var(--pc-rust)"/>
          <circle cy="-149" r="2" fill="#f4d396"/>
        </g>
      </g>
    </svg>
    ${buttons}
    <div class="cb-hub" aria-live="polite" style="--cb-hue:${current.color}">
      ${current.symbol}<b>${current.name}</b>
      <span class="cb-share">${escape(format("Bench.DayShare", { percent: current.share }))}</span>
    </div>
  </div>`;
}

const icon = d => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

/** Column-major list of every phase, including those too narrow for a dial glyph. */
export function benchRegister(phases, selected, expanded) {
  const { rows, total } = schedule(phases, selected);
  const id = "pc-bench-rows-" + ++serial;
  const plural = new Intl.PluralRules(game.i18n.lang).select(rows.length);
  const noun = text(plural === "one" ? "Desk.Phase" : plural === "few" ? "Desk.PhasesFew" : "Desk.Phases");
  const value = Math.round(total * 100) / 100;
  const units = format(value === 1 ? "Bench.Unit" : "Bench.Units", { value: value.toLocaleString(game.i18n.lang) });
  const length = escape(text("Settings.RelativePhaseLength"));
  const items = rows.map(row => `<div class="cb-regitem${row.active ? " cb-selected" : ""}" data-cb-row="${row.i}"
      style="--cb-hue:${row.color};--cb-ink:${row.ink}">
    <button type="button" class="cb-regpick" data-cb-pick="${row.i}" title="${row.tip}" aria-label="${row.tip}"
      aria-pressed="${row.active}" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" draggable="false">
      <span class="cb-rnum">${row.ordinal}</span><span class="cb-swatch">${row.symbol}</span>
      <span class="cb-itemname">${row.name}</span>
    </button>
    <input type="number" min="0.1" step="0.01" inputmode="decimal" data-cb-length="${row.i}"
      value="${row.length}" aria-label="${length} · ${row.name}">
  </div>`).join("");
  return `<section class="cb-register">
    <button type="button" class="cb-register-btn" data-cb-toggle aria-expanded="${expanded === true}" aria-controls="${id}">
      ${icon("M3 5h.3M3 12h.3M3 19h.3M8 5h13M8 12h13M8 19h13")}
      <strong>${escape(text("Bench.PhaseRegister"))}</strong>
      <span>${rows.length} ${escape(noun)} · ${escape(units)}</span>
      ${icon(expanded ? "M5 15l7-7 7 7" : "M5 9l7 7 7-7")}
    </button>
    <div id="${id}"${expanded ? "" : " hidden"}>
      <div class="cb-regcols" style="--cb-items:${rows.length}">${items}</div>
    </div>
  </section>`;
}

function bindReorder(root, move, signal) {
  let drag;
  const clear = () => {
    drag?.row.classList.remove("cb-lifting");
    drag?.over?.classList.remove("cb-over");
    drag = null;
  };
  const rowAt = event => {
    const node = root.ownerDocument.elementFromPoint(event.clientX, event.clientY);
    const target = node?.closest("[data-cb-row]");
    return target && root.contains(target) && target !== drag.row ? target : null;
  };
  signal.addEventListener("abort", clear, { once: true });
  root.addEventListener("pointerdown", event => {
    const pick = event.target.closest("[data-cb-pick]");
    if ( !pick || event.button !== 0 || drag ) return;
    drag = { id: event.pointerId, row: pick.closest("[data-cb-row]"), x: event.clientX, y: event.clientY };
    pick.setPointerCapture(event.pointerId);
  }, { signal });
  root.addEventListener("pointermove", event => {
    if ( drag?.id !== event.pointerId ) return;
    if ( !drag.active && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6 ) return;
    drag.active = true;
    drag.row.classList.add("cb-lifting");
    drag.over?.classList.remove("cb-over");
    drag.over = rowAt(event);
    drag.over?.classList.add("cb-over");
  }, { signal });
  root.addEventListener("pointerup", event => {
    if ( drag?.id !== event.pointerId ) return;
    const { row, active } = drag;
    const target = active && rowAt(event);
    clear();
    if ( !active ) return;
    // A captured pointer generates a click on the original handle after release.
    // Suppress it even if move() synchronously replaces the register.
    const suppress = e => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    root.addEventListener("click", suppress, { capture: true, once: true });
    setTimeout(() => root.removeEventListener("click", suppress, true), 0);
    if ( target ) move(Number(row.dataset.cbRow), Number(target.dataset.cbRow));
  }, { signal });
  for ( const type of ["pointercancel", "lostpointercapture"] ) {
    root.addEventListener(type, event => {
      if ( drag?.id === event.pointerId ) clear();
    }, { signal });
  }
}

/** Rebinding the same parent replaces the listeners left by an earlier render. */
export function wireBenchDial(root, { select, move, toggle, length }) {
  bindings.get(root)?.abort();
  const controller = new AbortController();
  const { signal } = controller;
  bindings.set(root, controller);
  const focus = selector => root.querySelector(selector)?.focus({ preventScroll: true });
  root.addEventListener("click", event => {
    const button = event.target.closest("[data-cb-arc],[data-cb-spoke],[data-cb-pick],[data-cb-toggle]");
    if ( !button ) return;
    const data = button.dataset;
    if ( data.cbToggle !== undefined ) {
      toggle();
      focus("[data-cb-toggle]");
    } else {
      const index = Number(data.cbArc ?? data.cbSpoke ?? data.cbPick);
      select(index);
      focus(`[data-cb-${data.cbPick === undefined ? "spoke" : "pick"}="${index}"]`);
    }
  }, { signal });

  root.addEventListener("keydown", event => {
    if ( event.target.matches("[data-cb-length]") && event.key === "Enter" ) {
      event.preventDefault();
      event.target.blur();
      return;
    }
    const button = event.target.closest("[data-cb-spoke],[data-cb-pick]");
    if ( !button || event.ctrlKey || event.metaKey ) return;
    const attr = button.hasAttribute("data-cb-pick") ? "data-cb-pick" : "data-cb-spoke";
    const from = Number(button.getAttribute(attr));
    const last = root.querySelectorAll(`[${attr}]`).length - 1;
    let to;
    switch ( event.key ) {
      case "Home": to = 0; break;
      case "End": to = last; break;
      case "ArrowUp": case "ArrowLeft": to = Math.max(0, from - 1); break;
      case "ArrowDown": case "ArrowRight": to = Math.min(last, from + 1); break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    if ( from === to ) return;
    if ( event.altKey ) move(from, to);
    else select(to);
    root.querySelector(`[${attr}="${to}"]`)?.focus();
  }, { signal });

  const edit = event => {
    const input = event.target;
    if ( !input.matches("[data-cb-length]") ) return;
    const value = input.valueAsNumber;
    if ( !input.validity.valid || !Number.isFinite(value) ) {
      if ( event.type !== "input" ) input.value = input.defaultValue;
      return;
    }
    if ( value === Number(input.defaultValue) ) return;
    const index = Number(input.dataset.cbLength);
    const typing = event.type === "input" && input.ownerDocument?.activeElement === input;
    input.defaultValue = input.value;
    length(index, value);
    if ( typing && !input.isConnected ) {
      // Chromium focuses a replacement number field at the beginning. Keep the
      // caret at the end so the next decimal digit extends the value just typed.
      const field = root.querySelector(`[data-cb-length="${index}"]`);
      if ( !field || field === input ) return;
      field.focus({ preventScroll: true });
      field.value = "";
      field.value = input.value;
    }
  };
  for ( const type of ["input", "change", "focusout"] ) root.addEventListener(type, edit, { signal });
  bindReorder(root, move, signal);
  return () => controller.abort();
}
