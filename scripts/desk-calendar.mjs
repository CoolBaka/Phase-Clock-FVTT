import { formatDateLong, formatRepeat, getEventLabel, getMoonView } from "./calendar-utils.mjs";
import { MODULE_ID, SEASON_THEME_IDS } from "./constants.mjs";
import { moonIconHtml } from "./moon-icon.mjs";

const label = key => game.i18n.localize("PHASECLOCK.Desk." + key);
const shortDate = date => `${date.day + 1} ${date.monthAbbr}`;

// Group adjacent months, keeping distinct stretches of the same season reachable.
function seasonOptions(calendar, month) {
  const starts = [];
  for ( const [index, item] of calendar.months.entries() ) {
    if ( index && item.season === calendar.months[index - 1].season ) continue;
    const season = calendar.seasons.find(entry => entry.id === item.season);
    starts.push({ index, id: item.season, name: season?.name || label("NoSeason") });
  }
  starts.filter(item => item.index <= month).at(-1).selected = true;
  for ( const start of starts ) {
    if ( starts.some(other => other !== start && other.id === start.id) ) {
      start.name += " · " + calendar.months[start.index].abbr;
    }
  }
  return starts;
}

// Sample midday as in Classic, independently of the clock's current phase.
function moonsForDay(calendar, day, tracked, compact=false) {
  const moons = compact ? calendar.moons.filter(m => m.id === tracked) : calendar.moons;
  return moons.map(moon => {
    const view = getMoonView(moon, day, 0.5);
    const phase = label("Moon" + view.phaseIndex);
    const percent = view.illuminationPercent;
    return {
      id: view.id, name: view.name, phase, percent, icon: moonIconHtml(view),
      tracked: view.id === tracked,
      tooltip: game.i18n.format("PHASECLOCK.Calendar.MoonTooltip", { moon: view.name, phase, percent })
    };
  });
}

// Keep the preview in the calendar part. Foundry's global tooltip strips SVG
// glyphs and can outlive the button when the moon picker replaces the part.
export function bindMoonPreviews(root, calendar, tracked) {
  const document = root.ownerDocument;
  for ( const button of root.querySelectorAll(".dc-probe") ) {
    let timer, peek;
    function show() {
      if ( !button.isConnected || peek ) return;
      const day = Number(button.dataset.absoluteDay);
      peek = document.createElement("div");
      peek.className = "dc-peek";
      peek.textContent = formatDateLong(calendar, day);
      for ( const moon of moonsForDay(calendar, day, tracked) ) {
        const row = document.createElement("span");
        row.className = "dc-item";
        row.insertAdjacentHTML("afterbegin", moon.icon);
        for ( const text of [moon.name, moon.phase, moon.percent + "%"] ) {
          const item = document.createElement(row.children.length === 1 ? "b" : "span");
          item.textContent = text;
          row.append(item);
        }
        if ( moon.tracked ) row.classList.add("dc-tracked");
        peek.append(row);
      }
      root.append(peek);
      const area = root.getBoundingClientRect();
      const source = button.getBoundingClientRect();
      const right = source.right - area.left + 6;
      const left = source.left - area.left - peek.offsetWidth - 6;
      peek.style.left = Math.max(0, right + peek.offsetWidth < area.width ? right : left) + "px";
      const top = source.top - area.top - peek.offsetHeight / 2;
      peek.style.top = Math.max(0, Math.min(top, area.height - peek.offsetHeight)) + "px";
    }
    function hide() {
      clearTimeout(timer);
      peek?.remove();
      peek = null;
    }
    button.addEventListener("pointerenter", () => { timer = setTimeout(show, 230); });
    button.addEventListener("pointerleave", hide);
    button.addEventListener("pointerdown", hide);
  }
}

export function deskEvents(calendar, phases, events) {
  return events.map(event => {
    const matches = phases.filter(phase => event.phases.includes(phase.id));
    const displayName = getEventLabel(event);
    const description = event.description?.trim() === displayName ? "" : event.description?.trim();
    const phaseLabel = matches.map(phase => phase.name).join(", ") || label("NoMatch");
    const repeatLabel = formatRepeat(calendar, event);
    const alarm = event.alarm;
    return {
      id: event.id, phases: event.phases, displayName, description, phaseLabel, repeatLabel, alarm,
      isRecurring: event.repeat?.type !== "none",
      order: matches.length ? phases.indexOf(matches[0]) : phases.length,
      color: matches[0]?.color,
      tooltip: [displayName, description, phaseLabel, repeatLabel, alarm && label("ChatAlarm")]
        .filter(Boolean).join(" · ")
    };
  }).sort((a, b) => a.order - b.order);
}

export function prepareDeskView(context, snapshot, { month, selected, tracked, popup, canMove }) {
  const { calendar, date, state, phase } = snapshot;
  const { panel, season, cells } = context;
  const focus = calendar.moons.find(m => m.id === tracked)?.id ?? calendar.moons[0]?.id;
  const compact = calendar.moons.length > 3;
  const rows = cells.length / context.weekLength;
  // The built-in calendar starts on Sunday. Custom seven-day weeks with
  // unrecognized names keep their previous last-two-columns convention.
  const names = calendar.weekdays.map(name => name.trim().toLowerCase());
  const saturday = names.findIndex(name => ["saturday", "суббота"].includes(name));
  const sunday = names.findIndex(name => ["sunday", "воскресенье"].includes(name));
  const weekend = i => context.weekLength === 7 &&
    (saturday >= 0 && sunday >= 0 ? i === saturday || i === sunday : i >= 5);

  for ( const cell of cells ) {
    const limit = cell.specialName || cell.weeklySchedule ? 1 : 2;
    cell.moons = moonsForDay(calendar, cell.absoluteDay, focus, compact);
    cell.extra = Math.max(0, cell.events.length - limit);
    cell.preview = cell.events.slice(0, limit);
    cell.weekend = weekend(cell.weekdayIndex);
  }

  const moons = moonsForDay(calendar, selected?.absoluteDay ?? state.day, focus);
  const moonStrip = moons.length > 1 ? moons.slice(0, 13) : [];
  const focusMoon = moons.find(moon => moon.tracked);
  if ( moonStrip.length && !moonStrip.includes(focusMoon) ) moonStrip[moonStrip.length - 1] = focusMoon;
  const plural = new Intl.PluralRules(game.i18n.lang ?? "en").select(panel?.specialPhases.length ?? 0);
  const target = selected ? shortDate(selected) + (selected.year !== context.year ? " " + selected.year : "") : "";
  const probe = popup?.day ?? selected?.absoluteDay ?? state.day;
  const modal = popup && {
    agenda: popup.type === "agenda",
    phases: popup.type === "phases",
    move: popup.type === "move",
    moons: popup.type === "moons",
    date: formatDateLong(calendar, probe),
    list: popup.type === "moons" ? moonsForDay(calendar, probe, focus) : []
  };
  return {
    ...context, rows, compact, modal, target,
    showReturn: selected && (selected.year !== context.year || selected.month !== month),
    firstPhase: panel?.specialPhases[0]?.name,
    phaseUnit: label(plural === "one" ? "Phase" : plural === "few" ? "PhasesFew" : "Phases"),
    moveLabel: label(canMove ? "Move" : "Request"),
    request: !canMove,
    currentPhase: phase.name,
    today: `${date.weekdayName.slice(0, 3)} ${shortDate(date)} · ${phase.name}`,
    headers: calendar.weekdays.map((name, i) => ({
      name, short: name.slice(0, 3), weekend: weekend(i)
    })),
    rowHeight: rows > 5 ? 66 : 74,
    choices: seasonOptions(calendar, month),
    art: SEASON_THEME_IDS.includes(season?.themeSeason)
      ? `modules/${MODULE_ID}/assets/desk/${season.themeSeason}.svg` : "",
    focusMoon, moonStrip, moonCount: moons.length
  };
}
