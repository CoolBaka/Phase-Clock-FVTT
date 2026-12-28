import { clone, makeId, normalizeCalendar, safeColor } from "./calendar-utils.mjs";
import { PHASE_PALETTE, SEASON_PALETTE } from "./constants.mjs";

// Keep unchecked schedules available until the editor saves or discards the draft.
// The engine and the dirty check only see the active calendar fields.
const paused = Symbol("pausedWeekdayPhases");
const inBounds = (rows, index) => Number.isInteger(index) && index >= 0 && index < rows.length;

export function createBenchDraft(calendar, permission) {
  const draft = clone(calendar);
  draft.permission = permission;
  Object.defineProperty(draft, paused, { value: draft.weekdays.map(() => null) });
  return draft;
}

export function benchRows(draft, section, weekdayIndex=null) {
  if ( section === "phases" && weekdayIndex !== null ) {
    return inBounds(draft.weekdays, weekdayIndex) ? draft.weekdayPhases[weekdayIndex] ?? [] : [];
  }
  return ["months", "weekdays", "phases", "seasons", "moons"].includes(section) ? draft[section] : [];
}

export function setWeekdayCustom(draft, index, enabled) {
  if ( !inBounds(draft.weekdays, index) || Boolean(draft.weekdayPhases[index]) === enabled ) return false;
  if ( enabled ) {
    draft.weekdayPhases[index] = draft[paused][index] ?? clone(draft.phases);
    draft[paused][index] = null;
  } else {
    draft[paused][index] = draft.weekdayPhases[index];
    draft.weekdayPhases[index] = null;
  }
  return true;
}

export function copyBenchPhases(draft, index) {
  if ( !inBounds(draft.weekdays, index) ) return false;
  draft.weekdayPhases[index] = clone(draft.phases);
  draft[paused][index] = null;
  return true;
}

function rowName(type, index) {
  const number = index + 1;
  return globalThis.game?.i18n?.format?.(`PHASECLOCK.Settings.New${type}`, { number })
    ?? `${type === "Weekday" ? "Day" : type} ${number}`;
}

export function addBenchRow(draft, section, weekdayIndex=null, theme={}) {
  const rows = benchRows(draft, section, weekdayIndex);
  const index = rows.length;
  switch ( section ) {
    case "months": {
      const name = rowName("Month", index);
      rows.push({ name, abbr: name.slice(0, 3), days: 30, season: "" });
      break;
    }
    case "weekdays":
      rows.push(rowName("Weekday", index));
      draft.weekdayPhases.push(null);
      draft[paused].push(null);
      break;
    case "phases": {
      if ( weekdayIndex !== null && !rows.length ) return -1;
      const palette = theme?.phaseColors;
      const color = safeColor(palette?.length ? palette[index % palette.length] : null,
        PHASE_PALETTE[index % PHASE_PALETTE.length]);
      rows.push({ id: makeId("phase"), name: rowName("Phase", index), length: 1, color, symbol: "number" });
      break;
    }
    case "seasons":
      rows.push({
        id: makeId("season"), name: rowName("Season", index), icon: "fa-solid fa-leaf",
        color: SEASON_PALETTE[index % SEASON_PALETTE.length], themeSeason: ""
      });
      break;
    case "moons":
      rows.push({ id: makeId("moon"), name: rowName("Moon", index), color: "#e9e2c8", cycleDays: 29.5, offset: 0 });
      break;
    default: return -1;
  }
  return index;
}

// A numeric reference follows its row, even when two rows have the same name.
// Removing that row selects its successor, or the new last row at the end.
function reorder(draft, section, rows, from, to) {
  const shift = list => {
    const [item] = list.splice(from, 1);
    if ( to !== null ) list.splice(to, 0, item);
    return item;
  };
  const item = shift(rows);
  const follow = index => {
    if ( index === from ) return to ?? Math.min(from, rows.length - 1);
    const afterRemoval = index > from ? index - 1 : index;
    return to !== null && to <= afterRemoval ? afterRemoval + 1 : afterRemoval;
  };
  if ( section === "weekdays" ) {
    shift(draft.weekdayPhases);
    shift(draft[paused]);
    draft.weekdayOffset = follow(draft.weekdayOffset);
  } else if ( section === "months" ) {
    draft.leapYear.month = follow(draft.leapYear.month);
  } else if ( section === "seasons" && to === null ) {
    for ( const month of draft.months ) if ( month.season === item.id ) month.season = "";
  }
  return true;
}

export function moveBenchRow(draft, section, from, to, weekdayIndex=null) {
  const rows = benchRows(draft, section, weekdayIndex);
  if ( !inBounds(rows, from) || !inBounds(rows, to) || from === to ) return false;
  return reorder(draft, section, rows, from, to);
}

export function removeBenchRow(draft, section, index, weekdayIndex=null) {
  const rows = benchRows(draft, section, weekdayIndex);
  if ( !inBounds(rows, index) ) return false;
  if ( rows.length === 1 && section !== "moons" && section !== "seasons" ) return false;
  return reorder(draft, section, rows, index, null);
}

/** Return the detached, normalized world setting. Permission is saved separately. */
export function benchCalendar(draft) {
  return normalizeCalendar(draft);
}
