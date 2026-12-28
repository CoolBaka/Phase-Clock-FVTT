import { DEFAULT_PHASE_SYMBOLS } from "./constants.mjs";

// Only these keys are stored in the world. The line art is shared by the ticket and its editors.
const paths = Object.freeze({
  morning: "M2 18h20M6 15a6 6 0 0 1 12 0M12 2v3M4 6l2 2M20 6l-2 2M2 13h1m18 0h1M6 21h12",
  sun: "M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
  afternoon: "M4 14a7 7 0 1 1 15-1M2 18h15M6 21h16M9 15h13M12 1v2M3 4l2 2M22 4l-2 2",
  evening: "M1 16h22M7 16a5 5 0 0 1 10 0M12 1v6M9 4l3 3 3-3M3 9l2 2M21 9l-2 2M4 19h16m-12 3h8",
  night: "M10 3A9.1 9.1 0 1 0 21 14Q9 17 10 3ZM17 2v6m-3-3h6m1 4v2m-1-1h2",
  star: "m12 2 3 6.5 7 .9-5.2 5 1.3 7-6.1-3.5-6.1 3.5 1.3-7L2 9.4l7-.9Z",
  lamp: "M9 6V4a3 3 0 1 1 6 0v2M5 8h14l-3-2H8ZM7 9l1 10h8l1-10M6 21h12m-6-4v-5m-2 2 2-2 2 2",
  eye: "M2 12Q12-4 22 12 12 28 2 12M15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0",
  waves: "M2 6q3 4 6 0 3-4 6 0 4 4 8 0M2 12q3 4 6 0 3-4 6 0 4 4 8 0M2 18q3 4 6 0 3-4 6 0 4 4 8 0",
  anchor: "M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M12 8v14M6 11h12M2 14q2 7 10 8 8-1 10-8M2 18v-4h4m12 0h4v4",
  compass: "M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M16 8l-2.7 5.3L8 16l2.7-5.3z",
  mountain: "m1 19 9-15 9 15ZM15 9l2-3 6 13h-4M7 10l3 2 3-2",
  flame: "M12 22c-7 0-11-8-4-16-1 4 2 5 2 5 3-3 3-6 2-10 12 9 10 21 0 21Zm0 0c-3-1-3-4 1-8 3 5 2 7-1 8Z",
  shield: "M12 2c3 2 6 3 9 3 0 9-2 13-9 17C5 18 3 14 3 5c3 0 6-1 9-3Zm-3 10 2 2 4-5",
  key: "M14 4a5 5 0 1 1-1 8l-9 9-2-2 2-2-1-1 3-3 1 1 4-4a5 5 0 0 1 3-6Zm3 3h.1",
  flag: "M5 22V3q4-2 8 0t7 0v11q-3 2-7 0t-8 0",
  move: "M5 2h14M5 22h14M7 2v5q0 2 5 5 5-3 5-5V2M7 22v-5q0-2 5-5 5 3 5 5v5M9 19h6M10 7h4",
  alarm: "M18 9a6 6 0 1 0-12 0c0 5-1 6-3 8h18c-2-2-3-3-3-8M10 20q2 3 4 0M12 2V1",
  snow: "M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3",
  leaf: "M20 3C14 6 2 3 4 14c1 7 12 7 14 0 2-6 1-8 2-11ZM2 21l13-12",
  drop: "M12 2q-7 9-7 13a7 7 0 0 0 14 0q0-4-7-13Z",
  cloud: "M5 18a4.5 4.5 0 0 1 0-9 6.8 6.8 0 0 1 13.5.8A4.1 4.1 0 1 1 19 18Z",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2",
  circle: "M21 12a9 9 0 1 0-18 0 9 9 0 0 0 18 0M12 12h.2"
});

export const PHASE_SYMBOLS = Object.freeze([...Object.keys(paths), "number"]);

export function normalizePhaseSymbol(value, id) {
  // Old worlds have no symbol field. Match shipped IDs even on reordered schedules.
  if ( value === undefined && Object.hasOwn(DEFAULT_PHASE_SYMBOLS, id) ) return DEFAULT_PHASE_SYMBOLS[id];
  return typeof value === "string" && Object.hasOwn(paths, value) ? value : "number";
}

/** Render from the allowlist only. The numeric fallback follows the current phase order. */
export function phaseSymbolHtml(phase, index) {
  const key = normalizePhaseSymbol(phase.symbol, phase.id);
  if ( key === "number" ) {
    const number = Number.isSafeInteger(index) && index >= 0 ? index + 1 : 1;
    return `<span class="pc-phase-symbol pc-phase-number" aria-hidden="true">${number}</span>`;
  }
  const fill = key === "star" ? "currentColor" : "none";
  return `<svg class="pc-phase-symbol" viewBox="0 0 24 24" fill="${fill}" aria-hidden="true"
    stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
}
