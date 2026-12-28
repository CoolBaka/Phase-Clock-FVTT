import {
  asInteger, clone, formatDateLong, getEventLabel, getEventsForDate, getEventStartAbsolute,
  getPhaseSchedule, makeId
} from "./calendar-utils.mjs";
import { MODULE_ID, PHASE_PALETTE, SETTINGS } from "./constants.mjs";
import { phaseClockEngine as engine } from "./engine.mjs";
import { bindPhaseSymbols } from "./phase-symbol-picker.mjs";
import { preserveColorInputs, readColorInput } from "./theme.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const localize = key => game.i18n.localize("PHASECLOCK." + key);
const phaseLabel = index => game.i18n.format("PHASECLOCK.Settings.NewPhase", { number: index + 1 });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const conflict = () => new Error(localize("DeskEditor.Conflict"));

/** Check only user-editable data. Firing an alarm must not invalidate an open draft. */
export function isCurrentEvent(events, original) {
  if ( !original ) return true;
  const current = events.find(e => e.id === original.id);
  return Boolean(current && same({ ...current, fired: original.fired }, original));
}

// A recurring event can use phases absent on this particular weekday or holiday.
// Keep those assignments visible and editable without adding them to today's dial.
export function otherEventPhases(calendar, event, phases, selected) {
  if ( !event || event.repeat.type === "none" ) return [];
  const known = [...calendar.phases, ...calendar.weekdayPhases.flat().filter(Boolean)];
  return event.phases.filter(id => !phases.some(p => p.id === id)).map(id => ({
    id, selected: selected.includes(id),
    name: (known.find(p => p.id === id)?.name ?? id) + " · " + localize("Desk.NoMatch")
  }));
}

/** A schedule edit must not orphan an existing event on this day. */
export function checkScheduleEvents(calendar, date, oldPhases, phases, editingId) {
  const missing = getEventsForDate(calendar, engine.events, date).find(e =>
    e.id !== editingId && oldPhases.some(p => e.phases.includes(p.id))
    && !phases.some(p => e.phases.includes(p.id)));
  if ( missing ) throw new Error(game.i18n.format("PHASECLOCK.DeskEditor.KeepPhase", {
    name: getEventLabel(missing)
  }));
}

/** Both editors must update the latest queued event list, including alarm history. */
export function saveDayEvent(original, changes, { year, month, day }) {
  return engine.saveEvents(events => {
    if ( !isCurrentEvent(events, original) ) throw conflict();
    if ( !original ) return [...events, {
      ...changes, id: makeId("event"), year, month, day, fired: [], createdAt: Date.now()
    }];
    // Editing an occurrence keeps the series start. Its schedule may also
    // present the same phase IDs in a different order than the original.
    const unchanged = original.phases.length === changes.phases.length
      && original.phases.every(id => changes.phases.includes(id));
    const phases = unchanged ? original.phases : changes.phases;
    return events.map(e => e.id === original.id ? { ...e, ...changes, phases } : e);
  });
}

/** One standalone, private draft per window, independent of any calendar redraw. */
export class DeskDayEditor extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "phase-clock-day-editor-{id}",
    classes: ["phase-clock-day-editor"],
    tag: "form",
    window: {
      title: "PHASECLOCK.DeskEditor.Title", icon: "fa-solid fa-pen",
      minimizable: true, resizable: false
    },
    position: { width: 450, height: "auto" },
    actions: { changePhases: DeskDayEditor.#onChangePhases },
    form: { handler: DeskDayEditor.#onSave, closeOnSubmit: false }
  };

  static PARTS = {
    editor: { template: "modules/phase-clock/templates/desk-day-editor.hbs" }
  };

  #draft;
  #saving = false;

  static async open(absoluteDay, { eventId=null, addEvent=false }={}) {
    if ( !game.user.isGM ) return ui.notifications.warn(localize("Calendar.OnlyGMEdit"));
    const calendar = engine.calendar;
    const schedule = getPhaseSchedule(calendar, engine.specialDays, absoluteDay);
    const { date, special, phases } = schedule;
    const event = eventId ? getEventsForDate(calendar, engine.events, date).find(e => e.id === eventId) : null;
    if ( eventId && !event ) return ui.notifications.warn(localize("DeskEditor.Conflict"));

    const app = new this();
    app.#draft = {
      calendar, absoluteDay, date, special, event,
      base: getPhaseSchedule(calendar, [], absoluteDay),
      specialOn: Boolean(special), specialName: special?.name ?? "",
      yearly: special?.repeatYearly ?? true, phases: clone(phases),
      eventOn: Boolean(event || addEvent), eventName: event?.name ?? "",
      description: event?.description ?? "", alarm: event?.alarm ?? false,
      selected: event?.phases ?? [phases[0].id],
      repeat: event?.repeat.type ?? "none", interval: event?.repeat.interval ?? 1
    };
    await app.render({ force: true, position: { width: app.#width } });
    return app;
  }

  get #width() {
    return this.#draft.specialOn && this.#draft.eventOn ? 808 : 450;
  }

  get #phases() {
    return this.#draft.specialOn ? this.#draft.phases : this.#draft.base.phases;
  }

  async _prepareContext(options) {
    const d = this.#draft;
    return {
      ...await super._prepareContext(options),
      date: formatDateLong(d.calendar, d.absoluteDay),
      specialOn: d.specialOn, eventOn: d.eventOn,
      both: d.specialOn && d.eventOn, ordinary: !d.specialOn && !d.eventOn,
      specialName: d.specialName, yearly: d.yearly,
      clearing: !d.specialOn && d.special, editing: Boolean(d.event),
      eventName: d.eventName, description: d.description, alarm: d.alarm,
      interval: d.interval, days: d.repeat === "days",
      series: d.event && d.event.repeat.type !== "none"
        ? game.i18n.format("PHASECLOCK.DeskEditor.Series", {
          date: formatDateLong(d.calendar, getEventStartAbsolute(d.calendar, d.event))
        }) : "",
      schedule: d.base.source === "weekday"
        ? game.i18n.format("PHASECLOCK.Calendar.ScheduleWeekly", { weekday: d.base.weekdayName })
        : localize("Calendar.ScheduleDefault"),
      repeats: [
        ["none", "Calendar.RepeatOnce"], ["days", "DeskEditor.EveryNDays"],
        ["weekly", "Calendar.RepeatWeekly"], ["monthly", "Calendar.RepeatMonthly"],
        ["yearly", "Calendar.RepeatYearly"]
      ].map(([value, key]) => ({ value, label: localize(key), selected: value === d.repeat })),
      single: this.#phases.length === 1,
      otherPhases: otherEventPhases(d.calendar, d.event, this.#phases, d.selected),
      phases: this.#phases.map((p, index) => ({
        ...p, fallback: phaseLabel(index), selected: d.selected.includes(p.id), number: index + 1
      }))
    };
  }

  _onRender(context, options) {
    super._onRender(context, options);
    this.element.classList.toggle("pc-themed", game.settings.get(MODULE_ID, SETTINGS.CALENDAR_LAYOUT) === "desk-themed");
    const panel = this.element.querySelector("[data-editor]");
    bindPhaseSymbols(panel);
    preserveColorInputs(panel);
    panel.addEventListener("change", event => this.#onChange(event.target));
    panel.addEventListener("input", event => {
      panel.querySelector("[role=alert]").textContent = "";
      if ( event.target.matches("[data-name], [data-color]") ) {
        const row = event.target.closest("[data-row]");
        const choice = panel.querySelectorAll("[data-choice]")[row.dataset.row];
        if ( !choice ) return;
        const name = row.querySelector("[data-name]");
        choice.querySelector("span").textContent = name.value.trim() || name.placeholder;
        choice.querySelector("i").style.backgroundColor = readColorInput(row.querySelector("[data-color]"));
      }
    });
    panel.querySelectorAll("[data-dot]").forEach((el, i) => {
      el.style.backgroundColor = this.#phases[i].color;
    });
  }

  #read() {
    const d = this.#draft;
    const form = this.element;
    const fields = form.elements;
    if ( d.specialOn ) {
      d.specialName = fields.specialName.value;
      d.yearly = fields.yearly.checked;
      d.phases = Array.from(form.querySelectorAll("[data-row]"), (row, i) => {
        const color = row.querySelector("[data-color]");
        return {
          id: d.phases[i].id, name: row.querySelector("[data-name]").value,
          length: row.querySelector("[data-length]").value,
          color: readColorInput(color),
          symbol: row.querySelector("[data-phase-symbol]").value
        };
      });
    }
    if ( d.eventOn ) {
      d.eventName = fields.eventName.value;
      d.description = fields.description.value;
      d.alarm = fields.alarm.checked;
      d.selected = Array.from(form.querySelectorAll("[data-selected]:checked"), input => input.value);
      d.repeat = fields.repeat.value;
      d.interval = fields.interval.value;
    }
    d.specialOn = fields.specialOn.checked;
    d.eventOn = fields.eventOn.checked;
  }

  async #onChange(target) {
    if ( target.name === "repeat" ) {
      const interval = this.element.elements.interval;
      interval.disabled = interval.closest("label").hidden = target.value !== "days";
    }
    if ( !["specialOn", "eventOn"].includes(target.name) ) return;
    this.#read();
    const left = this.position.left + (this.position.width - this.#width) / 2;
    await this.render({ position: { width: this.#width, height: "auto", left: Math.max(0, left) } });
    this.element.elements[target.name].focus({ preventScroll: true });
  }

  static async #onChangePhases(event, target) {
    if ( !game.user.isGM || this.#saving || !this.#draft.specialOn || target.disabled ) return;
    this.#read();
    const phases = this.#draft.phases;
    const operation = target.dataset.operation;
    const index = Number(target.closest("[data-row]")?.dataset.row);
    let focus;
    if ( operation === "add" ) {
      focus = phases.length;
      phases.push({ id: makeId("phase"), name: phaseLabel(focus), length: 1,
        color: PHASE_PALETTE[focus % PHASE_PALETTE.length], symbol: "number" });
    }
    else if ( operation === "remove" && phases.length > 1 ) {
      phases.splice(index, 1);
      focus = Math.min(index, phases.length - 1);
    }
    else {
      focus = index + Number(operation);
      if ( !phases[focus] ) return;
      [phases[index], phases[focus]] = [phases[focus], phases[index]];
    }
    await this.render({ position: { height: "auto" } });
    const input = this.element.querySelectorAll("[data-name]")[focus];
    input.focus({ preventScroll: true });
    if ( operation === "add" ) input.select();
    input.scrollIntoView({ block: "nearest" });
  }

  #eventChanges(phases) {
    const d = this.#draft;
    if ( !d.eventOn ) return null;
    const name = d.eventName.trim();
    const description = d.description.trim() || name;
    if ( !description ) throw new Error(localize("Calendar.EnterEventName"));
    const options = [...phases, ...otherEventPhases(d.calendar, d.event, phases, d.selected)];
    const selected = options.map(p => p.id).filter(id => d.selected.includes(id));
    if ( !selected.length ) throw new Error(localize("Calendar.SelectEventPhase"));
    return {
      name, description, phases: selected, alarm: d.alarm,
      repeat: { type: d.repeat, interval: Math.max(1, asInteger(d.interval, 1)) }
    };
  }

  async #save() {
    const d = this.#draft;
    const current = getPhaseSchedule(engine.calendar, engine.specialDays, d.absoluteDay);
    if ( !same(engine.calendar, d.calendar) || !same(current.special, d.special) ) throw conflict();
    const { year, month, day } = d.date;
    const phases = this.#phases.map((p, i) => ({
      ...p, name: p.name.trim() || phaseLabel(i), length: Number(p.length)
    }));
    const special = d.specialOn ? {
      id: d.special?.id ?? makeId("special"),
      name: d.specialName.trim() || localize("Calendar.SpecialDayFallback"),
      month, day, year: d.yearly ? null : year, repeatYearly: d.yearly, phases
    } : null;
    const changes = this.#eventChanges(phases);
    if ( changes && !isCurrentEvent(engine.events, d.event) ) throw conflict();

    const changeSchedule = !same(d.special, special);
    if ( changeSchedule ) {
      checkScheduleEvents(d.calendar, d.date, current.phases, phases, changes ? d.event?.id : null);
      const days = engine.specialDays.slice();
      const index = days.findIndex(entry => entry.id === d.special?.id);
      if ( index < 0 ) days.push(special);
      else if ( special ) days[index] = special;
      else days.splice(index, 1);
      await engine.saveSpecialDays(days);
      d.special = special;
    }

    if ( !changes ) return;
    try {
      await saveDayEvent(d.event, changes, d.date);
    }
    catch ( error ) {
      if ( changeSchedule ) ui.notifications.warn(localize("DeskEditor.PartialSave"));
      throw error;
    }
  }

  static async #onSave(event, form) {
    if ( this.#saving || !form.reportValidity() ) return;
    if ( !game.user.isGM ) return ui.notifications.warn(localize("Calendar.OnlyGMEdit"));
    this.#saving = true;
    try {
      this.#read();
      form.inert = true;
      await this.#save();
    }
    catch ( error ) {
      const message = form.querySelector("[role=alert]");
      message.textContent = error.message;
      message.scrollIntoView({ block: "nearest" });
      return;
    }
    finally {
      this.#saving = false;
      form.inert = false;
    }
    await this.close();
  }
}
