import {
  asInteger,
  safeColor
} from "./calendar-utils.mjs";
import { PHASE_PALETTE } from "./constants.mjs";
import { phaseClockEngine } from "./engine.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

function makeRowFromTemplate(container, template) {
  if ( !container || !template ) return null;
  const fragment = template.content.cloneNode(true);
  container.append(fragment);
  return container.lastElementChild;
}

/**
 * GM calendar setup. All editors are plain DOM rows, collected in their
 * current visual order when the form is submitted.
 */
export class PhaseClockSettingsApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;

  static DEFAULT_OPTIONS = {
    id: "phase-clock-settings",
    classes: ["phase-clock", "phase-clock-settings"],
    tag: "div",
    window: {
      title: "Phase Clock — Calendar Settings",
      icon: "fa-solid fa-gear",
      minimizable: true,
      resizable: true
    },
    position: {
      width: 780,
      height: 740,
      left: 200,
      top: 60
    },
    actions: {
      addMonth: PhaseClockSettingsApp.#onAddMonth,
      removeMonth: PhaseClockSettingsApp.#onRemoveMonth,
      moveMonth: PhaseClockSettingsApp.#onMoveMonth,
      addWeekday: PhaseClockSettingsApp.#onAddWeekday,
      removeWeekday: PhaseClockSettingsApp.#onRemoveWeekday,
      moveWeekday: PhaseClockSettingsApp.#onMoveWeekday,
      addPhase: PhaseClockSettingsApp.#onAddPhase,
      removePhase: PhaseClockSettingsApp.#onRemovePhase,
      movePhase: PhaseClockSettingsApp.#onMovePhase,
      addMoon: PhaseClockSettingsApp.#onAddMoon,
      removeMoon: PhaseClockSettingsApp.#onRemoveMoon,
      applyTime: PhaseClockSettingsApp.#onApplyTime
    }
  };

  static PARTS = {
    settings: {
      template: "modules/phase-clock/templates/settings.hbs"
    }
  };

  #saving = false;

  static async open() {
    if ( this.instance?.rendered ) {
      this.instance.bringToFront();
      return this.instance;
    }
    const app = this.instance = new this();
    await app.render({ force: true });
    return app;
  }

  _canRender(options) {
    if ( game.user.isGM ) return true;
    ui.notifications.warn("Only a GM can change Phase Clock calendar settings.");
    return false;
  }

  async _prepareContext(options) {
    const snapshot = phaseClockEngine.getSnapshot();
    const { calendar, date, layout, state } = snapshot;

    return {
      calendarName: calendar.name,
      startYear: calendar.startYear,
      weekdayOffset: calendar.weekdayOffset,
      weekdays: calendar.weekdays,
      months: calendar.months.map((month, index) => ({ ...month, index })),
      phases: calendar.phases,
      moons: calendar.moons,
      currentTime: {
        year: date.year,
        month: date.month + 1,
        day: date.day + 1,
        phase: state.phase,
        dateLabel: snapshot.dateLabel,
        dateLong: snapshot.dateLong
      },
      weekdayOptions: calendar.weekdays.map((name, index) => ({
        value: index,
        name,
        selected: index === calendar.weekdayOffset
      })),
      monthOptions: calendar.months.map((month, index) => ({
        value: index + 1,
        name: month.name,
        selected: index === date.month
      })),
      phaseOptions: layout.entries.map(entry => ({
        value: entry.index,
        name: entry.phase.name,
        selected: entry.index === state.phase
      }))
    };
  }

  _onRender(context, options) {
    const form = this.element.querySelector("[data-settings-form]");
    if ( form ) {
      form.addEventListener("submit", event => {
        event.preventDefault();
        this.#save(form);
      });
      form.querySelector("button[type=submit]")?.addEventListener("click", event => {
        event.preventDefault();
        this.#save(form);
      });
    }
  }

  _onClose(options) {
    if ( this.constructor.instance === this ) this.constructor.instance = null;
  }

  #addRow(kind) {
    const container = this.element.querySelector(`[data-${kind}-rows]`);
    const template = this.element.querySelector(`[data-${kind}-template]`);
    const row = makeRowFromTemplate(container, template);
    if ( !row ) return;

    if ( kind === "month" ) {
      const count = container.querySelectorAll(".pc-settings-row").length;
      const name = `Month ${count}`;
      row.querySelector("[data-month-name]").value = name;
      row.querySelector("[data-month-abbr]").value = name.slice(0, 3);
      row.querySelector("[data-month-days]").value = 30;
    }
    else if ( kind === "weekday" ) {
      const count = container.querySelectorAll(".pc-settings-row").length;
      row.querySelector("[data-weekday-name]").value = `Day ${count}`;
    }
    else if ( kind === "phase" ) {
      const count = container.querySelectorAll(".pc-settings-row").length;
      const theme = phaseClockEngine.theme;
      row.querySelector("[data-phase-name]").value = `Phase ${count}`;
      row.querySelector("[data-phase-color]").value = safeColor(
        theme.phaseColors[(count - 1) % theme.phaseColors.length],
        PHASE_PALETTE[(count - 1) % PHASE_PALETTE.length]
      );
    }
    else if ( kind === "moon" ) {
      const count = container.querySelectorAll(".pc-settings-row").length;
      row.querySelector("[data-moon-name]").value = `Moon ${count}`;
    }
    row.scrollIntoView({ block: "nearest" });
  }

  static #onAddMonth() {
    this.#addRow("month");
  }

  static #onAddWeekday() {
    this.#addRow("weekday");
  }

  static #onAddPhase() {
    this.#addRow("phase");
  }

  static #onAddMoon() {
    this.#addRow("moon");
  }

  #removeRow(target, selector, minimum, label) {
    const row = target.closest(selector);
    if ( !row ) return;
    const container = row.parentElement;
    if ( container.querySelectorAll(selector).length <= minimum ) {
      ui.notifications.warn(`At least ${minimum} ${label} must remain.`);
      return;
    }
    row.remove();
  }

  static #onRemoveMonth(event, target) {
    this.#removeRow(target, ".pc-settings-row", 1, "month");
  }

  static #onRemoveWeekday(event, target) {
    this.#removeRow(target, ".pc-settings-row", 1, "weekday");
  }

  static #onRemovePhase(event, target) {
    this.#removeRow(target, ".pc-settings-row", 1, "phase");
  }

  static #onRemoveMoon(event, target) {
    this.#removeRow(target, ".pc-settings-row", 0, "moon");
  }

  static #onMoveMonth(event, target) {
    this.#moveRow(target);
  }

  static #onMoveWeekday(event, target) {
    this.#moveRow(target);
  }

  static #onMovePhase(event, target) {
    this.#moveRow(target);
  }

  #moveRow(target) {
    const row = target.closest(".pc-settings-row");
    if ( !row ) return;
    const direction = Number(target.dataset.direction) || 0;
    if ( direction < 0 && row.previousElementSibling ) {
      row.parentElement.insertBefore(row, row.previousElementSibling);
    }
    else if ( direction > 0 && row.nextElementSibling ) {
      row.parentElement.insertBefore(row.nextElementSibling, row);
    }
  }

  static async #onApplyTime() {
    if ( !game.user.isGM ) return;
    const form = this.element.querySelector("[data-settings-form]");
    if ( !form ) return;
    try {
      await phaseClockEngine.setTime({
        year: asInteger(form.querySelector("[data-current-year]")?.value, 1),
        month: Math.max(1, asInteger(form.querySelector("[data-current-month]")?.value, 1)),
        day: Math.max(1, asInteger(form.querySelector("[data-current-day]")?.value, 1)),
        phase: Math.max(0, asInteger(form.querySelector("[data-current-phase]")?.value, 0))
      });
      ui.notifications.info("Current time updated.");
      await this.render();
    }
    catch ( error ) {
      console.error("Phase Clock | Failed to set time", error);
      ui.notifications.error(error.message);
    }
  }

  #collectCalendar(form) {
    const months = Array.from(form.querySelectorAll("[data-month-rows] .pc-settings-row")).map(row => ({
      name: row.querySelector("[data-month-name]")?.value?.trim() || "Month",
      abbr: row.querySelector("[data-month-abbr]")?.value?.trim() || "",
      days: Math.max(1, asInteger(row.querySelector("[data-month-days]")?.value, 30))
    }));
    const weekdays = Array.from(form.querySelectorAll("[data-weekday-rows] .pc-settings-row")).map((row, index) =>
      row.querySelector("[data-weekday-name]")?.value?.trim() || `Day ${index + 1}`);
    const phases = Array.from(form.querySelectorAll("[data-phase-rows] .pc-settings-row")).map((row, index) => ({
      id: row.querySelector("[data-phase-id]")?.value?.trim() || "",
      name: row.querySelector("[data-phase-name]")?.value?.trim() || `Phase ${index + 1}`,
      length: Math.max(0.1, Number(row.querySelector("[data-phase-length]")?.value) || 1),
      color: safeColor(row.querySelector("[data-phase-color]")?.value,
        PHASE_PALETTE[index % PHASE_PALETTE.length])
    }));
    const moons = Array.from(form.querySelectorAll("[data-moon-rows] .pc-settings-row")).map((row, index) => ({
      id: row.querySelector("[data-moon-id]")?.value?.trim() || "",
      name: row.querySelector("[data-moon-name]")?.value?.trim() || `Moon ${index + 1}`,
      color: safeColor(row.querySelector("[data-moon-color]")?.value, "#e9e2c8"),
      cycleDays: Math.max(0.01, Number(row.querySelector("[data-moon-cycle]")?.value) || 29.5),
      offset: Number(row.querySelector("[data-moon-offset]")?.value) || 0
    }));

    return {
      id: "phase-clock-calendar",
      name: form.querySelector("[data-calendar-name]")?.value?.trim() || "Calendar",
      startYear: asInteger(form.querySelector("[data-start-year]")?.value, 1),
      weekdayOffset: asInteger(form.querySelector("[data-weekday-offset]")?.value, 0),
      weekdays,
      months,
      phases,
      moons
    };
  }

  async #save(form) {
    if ( !game.user.isGM || this.#saving ) return;
    const calendar = this.#collectCalendar(form);
    if ( !calendar.months.length || !calendar.weekdays.length || !calendar.phases.length ) {
      ui.notifications.warn("A calendar needs at least one month, one weekday, and one phase.");
      return;
    }
    this.#saving = true;
    form.classList.add("pc-saving");
    try {
      await phaseClockEngine.saveCalendar(calendar);
      ui.notifications.info("Calendar settings saved.");
      await this.render();
    }
    catch ( error ) {
      console.error("Phase Clock | Failed to save calendar", error);
      ui.notifications.error(error.message);
    }
    finally {
      this.#saving = false;
      form?.classList.remove("pc-saving");
    }
  }
}
