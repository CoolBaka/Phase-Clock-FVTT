import { MODULE_ID, SEASON_THEME_IDS } from "./constants.mjs";
import {
  clamp, formatDateLong, formatDateShort, getEventsForDate, getMoonView, getPhaseAtProgress,
  getPhaseCenterProgress, getPhasesForAbsolute, getSeasonForMonth, resolveClockPhaseClick, safeColor, safeIconClass
} from "./calendar-utils.mjs";
import { deskEvents } from "./desk-calendar.mjs";
import { moonIconHtml, trackedMoonId, trackMoon } from "./moon-icon.mjs";
import { phaseSymbolHtml } from "./phase-symbols.mjs";

const text = key => game.i18n.localize("PHASECLOCK." + key);
const format = (key, values) => game.i18n.format("PHASECLOCK." + key, values);
const escape = value => foundry.utils.escapeHTML(String(value ?? ""));
const join = (...labels) => labels.filter(Boolean).join(" · ");

function label(button, value) {
  button.setAttribute("aria-label", value);
  button.dataset.tooltipText = value;
}

function control(action, body, title, attrs="", tooltipHtml="") {
  const tooltip = tooltipHtml ? `data-tooltip-html="${escape(tooltipHtml)}"` : `data-tooltip-text="${escape(title)}"`;
  return `<button type="button" data-ticket="${action}" ${attrs}
    aria-label="${escape(title)}" ${tooltip}>${body}</button>`;
}

function link(action, icon, key, attrs="") {
  return control(action, `<i class="fa-solid fa-${icon}"></i>${escape(text(key))}`, text(key), attrs);
}

// Keep the weighted positions, even when a phase is too narrow for a symbol.
// Every phase is also accessible from the full-size schedule.
export function ticketSlots(layout, events, width) {
  const assigned = new Map(layout.phases.map(p => [p.id, []]));
  for ( const event of events ) {
    for ( const id of new Set(event.phases) ) assigned.get(id)?.push(event);
  }
  return layout.entries.map(entry => {
    const fraction = entry.end - entry.start;
    const pixels = fraction * width;
    const items = assigned.get(entry.phase.id);
    return {
      ...entry, items, fraction, pixels,
      tick: pixels < 15,
      named: layout.entries.length === 2 && pixels >= 78,
      group: items.length > Math.max(1, Math.floor(pixels / 10))
    };
  });
}

export function visibleMoons(moons, id) {
  if ( moons.length <= 3 ) return moons;
  return [moons.find(moon => moon.id === id) ?? moons[0]];
}

function phaseColors(element, phase) {
  const color = safeColor(phase.color);
  element.style.setProperty("--st-paint", color);
  // Imported calendars can also use shorthand hex, RGB and HSL colors.
  let channels;
  if ( color.startsWith("#") ) {
    const hex = color.length <= 5 ? color.slice(1).replace(/./g, "$&$&") : color.slice(1);
    channels = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  } else {
    const swatch = element.ownerDocument.createElement("span").style;
    swatch.color = color;
    channels = swatch.color.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255];
  }
  const [r, g, b] = channels;
  element.style.setProperty("--st-letter", (299*r + 587*g + 114*b) < 135000 ? "#fff7e2" : "#352719");
}

// A dense tick may represent an entire agenda. Keep its hover preview short,
// with the full descriptions one click away.
export function ticketEventSummary(items) {
  const lines = items.slice(0, 3).map(item => {
    const name = item.displayName;
    return name.length > 60 ? name.slice(0, 59) + "…" : name;
  });
  if ( items.length > lines.length ) lines.push(`+${items.length - lines.length} ${text("Desk.More")}`);
  return lines;
}

function eventMarkers({ items, phase, index, group, pixels }) {
  if ( !items.length ) return "";
  const buttons = (group ? [null] : items).map(event => {
    const alarm = event ? event.alarm : items.some(item => item.alarm);
    const title = event?.tooltip ?? join(phase.name, text("Common.Events"), String(items.length),
      alarm && text("Desk.ChatAlarm"));
    const tooltip = group ? [`<strong>${escape(title)}</strong>`, ...ticketEventSummary(items).map(escape)].join("<br>") : "";
    const count = group && pixels >= 22 ? items.length : "";
    const attrs = `class="st-marker${alarm ? " alarm" : ""}" data-index="${index}"`
      + (event ? ` data-event-id="${escape(event.id)}"` : "");
    return control("events", count, title, attrs, tooltip);
  });
  return `<div class="st-marks">${buttons.join("")}</div>`;
}

function moonLabel(moon) {
  return format("Clock.MoonTooltip", {
    moon: moon.name, phase: text("Desk.Moon" + moon.phaseIndex), percent: moon.illuminationPercent
  });
}

/** Compact clock face. All changes to world time go through the normal HUD command path. */
export class StationTicket {
  #root;
  #rail;
  #panel;
  #select;
  #calendar;
  #specialDays;
  #layout;
  #slots;
  #events;
  #moons;
  #active;
  #selected;
  #width = 0;
  #size;
  #abort = new AbortController();

  constructor(root, selectPhase) {
    this.#root = root;
    this.#rail = root.querySelector(".st-rail");
    this.#panel = root.querySelector(".st-popup");
    this.#select = selectPhase;
    const { signal } = this.#abort;
    // Releasing pointer capture on a marker emits another pointerenter after
    // the click. Cancel that new hover so it cannot cover the open agenda.
    root.addEventListener("pointerenter", event => {
      if ( this.#panel.matches(":popover-open") && !this.#panel.contains(event.target)
        && event.target.matches("[data-tooltip], [data-tooltip-html], [data-tooltip-text]") ) {
        game.tooltip?.deactivate();
      }
    }, { capture: true, signal });
    root.addEventListener("click", event => {
      const button = event.target.closest("button[data-ticket]");
      if ( !button ) return;
      event.stopPropagation();
      this.#click(button).catch(error => {
        console.error("Phase Clock | Station Ticket", error);
        ui.notifications.error(error.message);
      });
    }, { signal });
    this.#panel.addEventListener("keydown", event => {
      if ( event.key === "Escape" ) {
        event.preventDefault();
        event.stopPropagation();
        this.dismiss();
      }
    }, { signal });
    this.#size = new ResizeObserver(() => {
      if ( this.#layout && this.#rail.clientWidth !== this.#width ) {
        this.#drawStrip();
        this.showPhase(this.#active);
      }
      this.placePanel();
    });
    this.#size.observe(this.#rail);
    this.#size.observe(this.#panel);
  }

  destroy() {
    this.#abort.abort();
    this.#size.disconnect();
    this.dismiss();
  }

  dismiss() {
    if ( this.#panel.matches(":popover-open") ) this.#panel.hidePopover();
  }

  get #day() { return this.#layout.date.absoluteDay; }

  showDay(snapshot, layout=snapshot.layout) {
    this.dismiss();
    this.#calendar = snapshot.calendar;
    this.#specialDays = snapshot.specialDays;
    this.#layout = layout;
    const { date } = layout;
    const events = layout === snapshot.layout ? snapshot.eventsToday :
      getEventsForDate(snapshot.calendar, snapshot.events, date);
    this.#events = deskEvents(snapshot.calendar, layout.phases, events);
    const season = getSeasonForMonth(snapshot.calendar, date.month);
    const el = this.#root;
    el.querySelector("[data-weekday]").textContent = date.weekdayName.slice(0, 3);
    el.querySelector("[data-day]").textContent = date.day + 1;
    el.querySelector("[data-month]").textContent = date.monthAbbr;
    const sign = el.querySelector("[data-season]");
    sign.hidden = !season;
    sign.className = safeIconClass(season?.icon);
    sign.style.color = safeColor(season?.color);
    const long = formatDateLong(snapshot.calendar, date.absoluteDay);
    label(el.querySelector(".st-date"), join(format("Clock.OpenCalendarTooltip", { date: long }),
      season?.name, layout.special?.name, layout.source === "weekday" && text("Common.WeeklySchedule")));
    const art = el.querySelector(".st-art");
    art.hidden = !SEASON_THEME_IDS.includes(season?.themeSeason);
    art.style.backgroundImage = art.hidden ? "" : `url("modules/${MODULE_ID}/assets/desk/${season.themeSeason}.svg")`;
    const notes = el.querySelector(".st-notes");
    const alarm = this.#events.some(event => event.alarm);
    notes.classList.toggle("alarm", alarm);
    notes.querySelector("b").textContent = events.length;
    label(notes, join(text("Desk.Notes"), String(events.length), alarm && text("Desk.ChatAlarm")));
    this.#drawStrip();
  }

  #drawStrip() {
    this.#width = this.#rail.clientWidth;
    const slots = this.#slots = ticketSlots(this.#layout, this.#events, this.#width);
    this.#rail.classList.toggle("st-busy-day", slots.some(slot => slot.items.length));
    this.#rail.classList.toggle("st-single", slots.length === 1);
    const strip = this.#rail.querySelector(".st-slots");
    strip.innerHTML = slots.map(slot => {
      const { phase, index, tick, named } = slot;
      const body = (tick ? "" : phaseSymbolHtml(phase, index)) + (named ? `<span>${escape(phase.name)}</span>` : "");
      const key = control("phase", body, phase.name, `class="st-key" data-index="${index}"`);
      return `<div class="st-slot${tick ? " st-tick" : ""}">${key}${eventMarkers(slot)}</div>`;
    }).join("");
    for ( const slot of slots ) {
      const cell = strip.children[slot.index];
      // Flex leaves space unassigned when the sum of grow factors is below 1.
      // Use the same normalized spans as the clock hand and hit testing.
      cell.style.flexBasis = slot.fraction * 100 + "%";
      phaseColors(cell, slot.phase);
      slot.cell = cell;
    }
  }

  showPhase(index) {
    const active = this.#slots[index];
    if ( !active ) return;
    this.#active = index;
    const { phase } = active;
    const name = this.#root.querySelector(".st-name");
    name.querySelector("[data-name]").textContent = phase.name;
    name.querySelector("[data-stamp]").innerHTML = active.tick ? phaseSymbolHtml(phase, index) : "";
    name.style.setProperty("--st-current", safeColor(phase.color));
    name.closest(".st-header").classList.toggle("st-long", phase.name.length > 9);
    label(name, join(phase.name, text("Common.Events") + " · " + active.items.length));
    for ( const slot of this.#slots ) {
      const key = slot.cell.querySelector(".st-key");
      key.setAttribute("aria-pressed", String(slot.index === index));
      const inspect = slot.index === index || slot.tick;
      label(key, join(slot.phase.name + " ×" + slot.phase.length, text(inspect ? "Common.Events" : "Ticket.Set"),
        !inspect && slot.index < index && text("Ticket.Tomorrow"), ...ticketEventSummary(slot.items)));
    }
    const progress = getPhaseCenterProgress(this.#layout, index);
    this.#moons = this.#calendar.moons.map(m => getMoonView(m, this.#day, progress));
    this.refreshMoons();
  }

  refreshMoons() {
    if ( !this.#moons ) return;
    const button = this.#root.querySelector(".st-moons");
    const shown = visibleMoons(this.#moons, trackedMoonId());
    button.hidden = !shown.length;
    const extra = this.#moons.length - shown.length;
    button.classList.toggle("st-few", shown.length > 1);
    button.innerHTML = shown.map(m => `<span data-tooltip-text="${escape(moonLabel(m))}">${moonIconHtml(m)}</span>`).join("")
      + (extra ? `<b>+${extra}</b>` : "");
    label(button, join(...shown.map(moonLabel), text("Desk.Moons") + " · " + this.#moons.length));
  }

  setPointer(progress, hidden=false) {
    this.#rail.style.setProperty("--st-progress", clamp(progress, 0, 1) * 100 + "%");
    this.#rail.classList.toggle("st-crossing", hidden);
  }

  #target(index) {
    const target = resolveClockPhaseClick(this.#calendar, this.#specialDays,
      { day: this.#day, phase: this.#active }, index);
    if ( !target ) return this.#slots[this.#active].phase.name;
    const date = formatDateShort(this.#calendar, target.day);
    const destination = target.day === this.#day ? this.#layout.phases
      : getPhasesForAbsolute(this.#calendar, this.#specialDays, target.day);
    return join(date, target.missing && text("Ticket.FirstPhase"), destination[target.phase].name);
  }

  preview(x) {
    const rect = this.#rail.querySelector(".st-slots").getBoundingClientRect();
    const { index } = getPhaseAtProgress(this.#layout, (x - rect.left) / rect.width);
    if ( index === this.#selected ) return;
    this.#selected = index;
    for ( const slot of this.#slots ) slot.cell.classList.toggle("st-prospect", slot.index === index);
    this.setPointer(getPhaseCenterProgress(this.#layout, index));
    const message = this.#root.querySelector(".st-preview");
    message.textContent = this.#target(index);
    message.hidden = false;
  }

  endPreview(event) {
    const index = this.#selected;
    this.#selected = undefined;
    this.#root.querySelector(".st-preview").hidden = true;
    for ( const slot of this.#slots ) slot.cell.classList.remove("st-prospect");
    this.setPointer(getPhaseCenterProgress(this.#layout, this.#active));
    if ( event?.type !== "pointerup" || index === undefined || index === this.#active ) return;
    const r = this.#rail.getBoundingClientRect();
    if ( event.clientX >= r.left-12 && event.clientX <= r.right+12
      && event.clientY >= r.top-40 && event.clientY <= r.bottom+30 ) this.#select(index);
  }

  // Native light dismissal and the top layer keep the popup clear of Foundry
  // window clipping and let users inspect a list without handling canvas input.
  placePanel() {
    const panel = this.#panel;
    if ( !panel.matches(":popover-open") ) return;
    const hud = this.#root.getBoundingClientRect();
    const width = panel.offsetWidth, height = panel.offsetHeight;
    const x = hud.left + (hud.width - width) / 2;
    const y = hud.bottom + height + 16 <= innerHeight ? hud.bottom + 9 : hud.top - height - 9;
    panel.style.left = clamp(x, 6, innerWidth - width - 6) + "px";
    panel.style.top = clamp(y, 6, innerHeight - height - 6) + "px";
  }

  #open(title, body, footer="") {
    // Foundry schedules hover tooltips independently of native popovers.
    // Cancel both active and pending ones before showing the agenda.
    game.tooltip?.deactivate();
    const panel = this.#panel;
    const date = formatDateLong(this.#calendar, this.#day);
    panel.setAttribute("aria-label", title);
    panel.innerHTML = `<header><div><h3>${escape(title)}</h3><span>${escape(date)}</span></div>
      ${control("close", '<i class="fa-solid fa-xmark"></i>', text("Common.Close"))}</header>
      <div class="st-list">${body}</div>${footer ? `<footer>${footer}</footer>` : ""}`;
    if ( !panel.matches(":popover-open") ) panel.showPopover();
    this.placePanel();
    panel.querySelector('button[data-ticket="close"]').focus({ preventScroll: true });
    const target = panel.querySelector('details[open], [aria-pressed="true"], [aria-current="true"]');
    target?.scrollIntoView({ block: "nearest" });
  }

  #showMoons() {
    const tracked = this.#moons.find(m => m.id === trackedMoonId()) ?? this.#moons[0];
    const rows = this.#moons.map((m, i) => {
      const active = m === tracked;
      const check = active ? '<i class="fa-solid fa-check"></i>' : "";
      const body = `${moonIconHtml(m)}<b>${escape(m.name)}</b><span>${escape(text("Desk.Moon" + m.phaseIndex))}</span>
        <span>${m.illuminationPercent}%</span>${check}`;
      return control("track", body, join(moonLabel(m), text("Desk.Track")),
        `class="st-moon-row" data-index="${i}" aria-pressed="${active}"`);
    });
    this.#open(join(text("Desk.Moons"), this.#moons.length), rows.join(""));
  }

  #schedule() {
    const rows = this.#slots.map(({ phase, index, items }) => {
      const body = `<span class="st-symbol">${phaseSymbolHtml(phase, index)}</span>
        <b>${escape(phase.name)}</b><small>×${phase.length}</small>
        <span>${items.length ? '<i class="fa-regular fa-note-sticky"></i> ' + items.length : ""}</span>`;
      return control("inspect", body, join(phase.name, text("Common.Events"), String(items.length)),
        `class="st-schedule-row" data-index="${index}" aria-current="${index === this.#active}"`);
    });
    this.#open(this.#layout.special?.name || text("Calendar.PhasesForDay"), rows.join(""),
      (game.user.isGM ? link("setup", "gear", "Calendar.RailSetup") : "") +
      link("events", "list", "Common.Events"));
    this.#panel.querySelectorAll(".st-symbol").forEach((el, i) => phaseColors(el, this.#slots[i].phase));
  }

  #agenda(slot, eventId, preview=false) {
    const items = slot?.items ?? this.#events;
    const rows = items.map(event => {
      const flags = join(event.repeatLabel, event.alarm && text("Desk.ChatAlarm"));
      const edit = game.user.isGM
        ? link("edit", "pen", "Common.Edit", `data-event-id="${escape(event.id)}"`) : "";
      const alarm = event.alarm ? '<i class="fa-solid fa-bell"></i>' :
        event.isRecurring ? '<i class="fa-solid fa-repeat"></i>' : "";
      const open = event.id === eventId || (slot && items.length === 1);
      return `<details${open ? " open" : ""}><summary><b>${escape(event.displayName)}</b>${alarm}
        <small>${escape(event.phaseLabel)}</small><i class="fa-solid fa-chevron-down"></i></summary>
        <p>${escape(event.description)}</p><div class="st-meta"><small>${escape(flags)}</small>${edit}</div></details>`;
    });
    let footer = link("schedule", "layer-group", "Common.Phases");
    if ( slot ) footer += link("events", "list", "Common.Events");
    if ( preview && slot.index !== this.#active ) {
      const target = this.#target(slot.index);
      footer += control("move", `<i class="fa-solid fa-hourglass"></i>${escape(target)}`,
        join(text("Desk.Move"), target), `class="st-go" data-index="${slot.index}"`);
    }
    else footer += link("calendar", "calendar", "OpenCalendar");
    this.#open(join(slot?.phase.name || text("Common.Events"), String(items.length)),
      rows.join("") || `<p>${escape(text("Calendar.NoEvents"))}</p>`, footer);
  }

  async #click(button) {
    const { ticket, index, eventId } = button.dataset;
    const slot = this.#slots[index];
    switch ( ticket ) {
      case "current": return this.#agenda(this.#slots[this.#active]);
      case "events": return this.#agenda(slot, eventId);
      case "schedule": return this.#schedule();
      case "inspect": return this.#agenda(slot, null, true);
      case "moons": return this.#showMoons();
      case "phase":
        if ( slot.index === this.#active ) return this.#agenda(slot);
        if ( slot.tick || (slot.pixels < 32 && matchMedia("(pointer:coarse)").matches) ) {
          return this.#agenda(slot, null, true);
        }
        return this.#select(slot.index);
    }
    this.dismiss();
    switch ( ticket ) {
      case "move": return this.#select(slot.index);
      case "track": return trackMoon(this.#moons[index].id);
      case "calendar": return game.phaseClock.openCalendar();
      case "setup": if ( game.user.isGM ) return game.phaseClock.openSettings(); break;
      case "edit": {
        if ( !game.user.isGM ) return;
        const { DeskDayEditor } = await import("./desk-day-editor.mjs");
        return DeskDayEditor.open(this.#day, { eventId });
      }
    }
  }
}
