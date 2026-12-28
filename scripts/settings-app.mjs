import {
  asInteger,
  clamp,
  makeId,
  safeColor
} from "./calendar-utils.mjs";
import { MODULE_ID, PHASE_PALETTE, SEASON_ICONS, SEASON_PALETTE, SETTINGS, SETUP_LAYOUTS } from "./constants.mjs";
import { BenchSetup } from "./bench-setup.mjs";
import { benchTabs } from "./bench-view.mjs";
import { phaseClockEngine } from "./engine.mjs";
import { preserveColorInputs, readColorInput, setColorInput } from "./theme.mjs";
import { bindPhaseSymbols, refreshPhaseSymbols } from "./phase-symbol-picker.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const escape = value => foundry.utils.escapeHTML(String(value ?? ""));

function makeRowFromTemplate(container, template) {
  if ( !container || !template ) return null;
  const fragment = template.content.cloneNode(true);
  container.append(fragment);
  return container.lastElementChild;
}

function readPhaseRows(container) {
  if ( !container ) return [];
  return Array.from(container.querySelectorAll(".pc-phase-row")).map((row, index) => ({
    id: row.querySelector("[data-phase-id]")?.value?.trim() || "",
    symbol: row.querySelector("[data-phase-symbol]").value,
    name: row.querySelector("[data-phase-name]")?.value?.trim()
      || game.i18n.format("PHASECLOCK.Settings.NewPhase", { number: index + 1 }),
    length: Math.max(0.1, Number(row.querySelector("[data-phase-length]")?.value) || 1),
    color: safeColor(readColorInput(row.querySelector("[data-phase-color]")),
      PHASE_PALETTE[index % PHASE_PALETTE.length])
  }));
}

function replacePhaseRows(rows, sources, template) {
  if ( !rows || !template ) return;
  rows.replaceChildren();
  for ( const source of sources ) {
    const row = makeRowFromTemplate(rows, template);
    if ( !row ) continue;
    for ( const field of ["data-phase-id", "data-phase-name", "data-phase-length", "data-phase-color", "data-phase-symbol"] ) {
      const input = row.querySelector(`[${field}]`);
      const sourceInput = source.querySelector(`[${field}]`);
      if ( !input || !sourceInput ) continue;
      if ( input.type === "color" ) setColorInput(input, readColorInput(sourceInput));
      else input.value = sourceInput.value;
    }
  }
  refreshPhaseSymbols(rows);
}

export function seasonIconOptions(selected) {
  const current = String(selected ?? "").trim();
  const options = SEASON_ICONS.map(icon => ({
    value: icon.value,
    label: game.i18n.localize(`PHASECLOCK.SeasonIcons.${icon.key}`),
    selected: icon.value === current
  }));
  if ( current && !SEASON_ICONS.some(icon => icon.value === current) ) {
    options.push({ value: current, label: current, selected: true });
  }
  return options;
}

export function seasonThemeOptions(selected) {
  const current = String(selected ?? "").trim().toLowerCase();
  return [
    { value: "", label: game.i18n.localize("PHASECLOCK.Common.None"), selected: !current },
    { value: "spring", label: game.i18n.localize("PHASECLOCK.Theme.Presets.Spring"), selected: current === "spring" },
    { value: "summer", label: game.i18n.localize("PHASECLOCK.Theme.Presets.Summer"), selected: current === "summer" },
    { value: "autumn", label: game.i18n.localize("PHASECLOCK.Theme.Presets.Autumn"), selected: current === "autumn" },
    { value: "winter", label: game.i18n.localize("PHASECLOCK.Theme.Presets.Winter"), selected: current === "winter" }
  ];
}

export function timePermissionOptions(selected) {
  const current = String(selected ?? "").trim().toLowerCase();
  const options = [
    { value: "all", key: "All" },
    { value: "trusted", key: "Trusted" },
    { value: "gm", key: "GM" }
  ];
  return options.map(option => ({
    value: option.value,
    label: game.i18n.localize(`PHASECLOCK.Permissions.${option.key}`),
    selected: option.value === current
  }));
}

/**
 * Both Setup layouts share one GM-only ApplicationV2 and the same world engine.
 * Classic collects the DOM rows on submit. Bench owns a draft across tabs.
 */
export class PhaseClockSettingsApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;

  static DEFAULT_OPTIONS = {
    id: "phase-clock-settings",
    classes: ["phase-clock", "phase-clock-settings"],
    tag: "div",
    window: {
      title: "PHASECLOCK.Settings.WindowTitle",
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
      addSeason: PhaseClockSettingsApp.#onAddSeason,
      removeSeason: PhaseClockSettingsApp.#onRemoveSeason,
      moveSeason: PhaseClockSettingsApp.#onMoveSeason,
      addWeekday: PhaseClockSettingsApp.#onAddWeekday,
      removeWeekday: PhaseClockSettingsApp.#onRemoveWeekday,
      moveWeekday: PhaseClockSettingsApp.#onMoveWeekday,
      addPhase: PhaseClockSettingsApp.#onAddPhase,
      removePhase: PhaseClockSettingsApp.#onRemovePhase,
      movePhase: PhaseClockSettingsApp.#onMovePhase,
      addWeekdayPhase: PhaseClockSettingsApp.#onAddWeekdayPhase,
      removeWeekdayPhase: PhaseClockSettingsApp.#onRemoveWeekdayPhase,
      moveWeekdayPhase: PhaseClockSettingsApp.#onMoveWeekdayPhase,
      copyWeekdayPhases: PhaseClockSettingsApp.#onCopyWeekdayPhases,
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
  #benchLayout = false;
  #bench;
  #classicDirty = false;
  #onState = () => {
    if ( this.#bench ) this.#bench.refresh();
    else this.#syncClassicTime();
  };
  #onData = change => {
    if ( change.type !== SETTINGS.EVENTS ) this.#bench?.refresh(change.type === SETTINGS.CALENDAR);
  };

  static async open() {
    if ( this.instance?.rendered ) {
      if ( this.instance.minimized ) await this.instance.maximize();
      this.instance.bringToFront();
      return this.instance;
    }
    const app = this.instance = new this();
    await app.render({ force: true });
    return app;
  }

  static refreshLayout() {
    const app = this.instance;
    if ( !app?.rendered ) return;
    if ( app.#saving || app.#classicDirty || app.#bench?.dirty || app.#bench?.busy ) {
      ui.notifications.info(game.i18n.localize("PHASECLOCK.Bench.LayoutPending"));
      return;
    }
    return app.render().catch(error => ui.notifications.error(error.message));
  }

  static refreshPermissions() {
    const app = this.instance;
    if ( !app?.rendered || app.#saving ) return;
    if ( app.#bench ) return app.#bench.refresh(true);
    const permission = app.element.querySelector("[data-time-permission]");
    if ( permission && !app.#classicDirty ) permission.value = phaseClockEngine.timePermission;
  }

  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    this.#benchLayout = game.settings.get(MODULE_ID, SETTINGS.SETUP_LAYOUT) !== SETUP_LAYOUTS.CLASSIC;
    if ( this.#benchLayout ) parts.settings.template = "modules/phase-clock/templates/bench-setup.hbs";
    return parts;
  }

  _canRender(options) {
    if ( game.user.isGM ) return true;
    ui.notifications.warn(game.i18n.localize("PHASECLOCK.Settings.OnlyGM"));
    return false;
  }

  async _prepareContext(options) {
    if ( this.#benchLayout ) return { benchTabs:benchTabs() };
    const snapshot = phaseClockEngine.getSnapshot();
    const { calendar, date, layout, state } = snapshot;

    return {
      calendarName: calendar.name,
      startYear: calendar.startYear,
      weekdayOffset: calendar.weekdayOffset,
      leapYear: calendar.leapYear,
      leapMonthOptions: calendar.months.map((month, index) => ({
        value: index,
        name: month.name,
        selected: index === calendar.leapYear.month
      })),
      timePermission: phaseClockEngine.timePermission,
      timePermissionOptions: timePermissionOptions(phaseClockEngine.timePermission),
      weekdays: calendar.weekdays.map((name, index) => {
        const customPhases = calendar.weekdayPhases[index];
        return {
          name,
          index,
          custom: Boolean(customPhases),
          phases: customPhases ?? calendar.phases
        };
      }),
      months: calendar.months.map((month, index) => ({
        ...month,
        index,
        seasonOptions: calendar.seasons.map(season => ({
          ...season,
          selected: season.id === month.season
        }))
      })),
      seasons: calendar.seasons.map(season => ({
        ...season,
        iconOptions: seasonIconOptions(season.icon),
        themeSeasonOptions: seasonThemeOptions(season.themeSeason)
      })),
      seasonIcons: seasonIconOptions("fa-solid fa-leaf"),
      defaultThemeSeasonOptions: seasonThemeOptions(""),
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

  _onFirstRender(context, options) {
    this.constructor.instance = this;
    Hooks.on("phaseClockStateChanged",this.#onState);
    Hooks.on("phaseClockDataChanged",this.#onData);
  }

  _onRender(context, options) {
    this.element.classList.toggle("clockmaker-bench",this.#benchLayout);
    this.#classicDirty = false;
    if ( this.#benchLayout ) {
      if ( !this.#bench ) {
        const { phases, moons } = phaseClockEngine.calendar;
        // Make space for long registers where the viewport allows it.
        if ( phases.length > 16 || moons.length > 12 ) {
          const height = Math.min(860, this.element.ownerDocument.documentElement.clientHeight - this.position.top - 10);
          if ( height > this.position.height ) this.setPosition({ height });
        }
      }
      this.#bench ??= new BenchSetup(this,seasonIconOptions);
      this.#bench.mount(this.element.querySelector("[data-bench]"));
      return;
    }
    this.#bench?.unmount();
    this.#bench = null;
    const form = this.element.querySelector("[data-settings-form]");
    if ( form ) {
      preserveColorInputs(form);
      // Avoid replacing a partly edited Classic form when the layout changes.
      form.addEventListener("input", e => {
        const time = e.target.closest(".pc-current-time");
        if ( time ) time.setAttribute("data-proposed", "");
        else this.#classicDirty = true;
      });
      form.addEventListener("click", e => {
        if ( e.target.closest("[data-action]:not([data-action=applyTime]), .pc-symbol-palette button") ) this.#classicDirty = true;
      });
      bindPhaseSymbols(form);
      form.addEventListener("submit", event => {
        event.preventDefault();
        this.#save(form);
      });
      form.querySelector("button[type=submit]")?.addEventListener("click", event => {
        event.preventDefault();
        this.#save(form);
      });
    }

    const seasonRows = this.element.querySelector("[data-season-rows]");
    const onSeasonRowChange = event => {
      const row = event.target.closest(".pc-season-row");
      if ( !row ) return;
      if ( event.target.matches("[data-season-icon]") ) {
        const preview = row.querySelector("[data-season-icon-preview]");
        if ( preview ) preview.className = event.target.value.trim() || "fa-solid fa-leaf";
      }
      if ( event.target.matches("[data-season-name]") ) this.#syncMonthSeasonOptions();
      if ( event.target.matches("[data-season-color]") ) {
        const preview = row.querySelector(".pc-season-icon-preview");
        if ( preview ) preview.style.color = event.target.value;
      }
    };
    seasonRows?.addEventListener("input", onSeasonRowChange);
    seasonRows?.addEventListener("change", onSeasonRowChange);

    const weekdayRows = this.element.querySelector("[data-weekday-rows]");
    weekdayRows?.addEventListener("change", event => {
      if ( event.target.matches("[data-weekday-name]") ) return this.#syncCalendarOptions("weekday");
      if ( !event.target.matches("[data-weekday-custom]") ) return;
      const row = event.target.closest(".pc-weekday-row");
      const editor = row?.querySelector("[data-weekday-phase-editor]");
      editor?.toggleAttribute("hidden", !event.target.checked);
    });

    const monthRows = this.element.querySelector("[data-month-rows]");
    monthRows?.addEventListener("change", event => {
      if ( event.target.matches("[data-month-name]") ) this.#syncCalendarOptions("month");
    });
  }

  #syncMonthSeasonOptions() {
    const rows = this.element.querySelectorAll("[data-season-rows] .pc-season-row");
    const seasons = Array.from(rows).map((row, index) => ({
      id: row.querySelector("[data-season-id]")?.value?.trim() || `season-${index + 1}`,
      name: row.querySelector("[data-season-name]")?.value?.trim() || `Season ${index + 1}`
    }));
    for ( const select of this.element.querySelectorAll("[data-month-season]") ) {
      const current = select.value;
      select.innerHTML = `<option value="">${escape(game.i18n.localize("PHASECLOCK.Common.None"))}</option>`
        + seasons.map(season => `<option value="${escape(season.id)}">${escape(season.name)}</option>`).join("");
      select.value = seasons.some(season => season.id === current) ? current : "";
    }
  }

  #syncCalendarOptions(kind, change) {
    const weekday = kind === "weekday";
    const select = this.element.querySelector(weekday ? "[data-weekday-offset]" : "[data-leap-month]");
    const rows = () => Array.from(this.element.querySelectorAll(`[data-${kind}-rows] > .pc-settings-row`));
    // Both settings store indices. Follow the actual row, even with duplicate
    // names. If it was removed, use its successor or the new last row.
    const index = select.selectedIndex;
    const selected = rows()[index];
    change?.();
    const items = rows();
    select.innerHTML = items.map((row, i) => {
      const name = row.querySelector(`[data-${kind}-name]`).value.trim()
        || game.i18n.format(weekday ? "PHASECLOCK.Settings.NewWeekday" : "PHASECLOCK.Settings.NewMonth", { number:i+1 });
      if ( weekday ) {
        row.querySelector(".pc-phase-editor-heading span").textContent =
          game.i18n.format("PHASECLOCK.Settings.PhasesFor", { name });
      }
      return `<option value="${i}">${escape(name)}</option>`;
    }).join("");
    const retained = items.indexOf(selected);
    select.selectedIndex = retained >= 0 ? retained : clamp(index, 0, items.length - 1);
  }

  async close(options={}) {
    if ( this.#bench?.busy ) return;
    if ( this.#bench?.dirty && !await this.#bench.confirmDiscard() ) return;
    return super.close(options);
  }

  _onClose(options) {
    Hooks.off("phaseClockStateChanged",this.#onState);
    Hooks.off("phaseClockDataChanged",this.#onData);
    this.#bench?.unmount();
    this.#bench = null;
    if ( this.constructor.instance === this ) this.constructor.instance = null;
  }

  #addRow(kind) {
    const container = this.element.querySelector(`[data-${kind}-rows]`);
    const template = this.element.querySelector(`[data-${kind}-template]`);
    const row = makeRowFromTemplate(container, template);
    if ( !row ) return;

    if ( kind === "month" ) {
      const count = container.querySelectorAll(".pc-settings-row").length;
      const name = game.i18n.format("PHASECLOCK.Settings.NewMonth", { number: count });
      row.querySelector("[data-month-name]").value = name;
      row.querySelector("[data-month-abbr]").value = name.slice(0, 3);
      row.querySelector("[data-month-days]").value = 30;
    }
    else if ( kind === "weekday" ) {
      const count = container.querySelectorAll(".pc-settings-row").length;
      row.querySelector("[data-weekday-name]").value = game.i18n.format("PHASECLOCK.Settings.NewWeekday", { number: count });
      const editor = row.querySelector("[data-weekday-phase-editor]");
      replacePhaseRows(
        editor?.querySelector("[data-weekday-phase-rows]"),
        Array.from(this.element.querySelectorAll("[data-phase-rows] .pc-phase-row")),
        this.element.querySelector("[data-global-weekday-phase-template]")
      );
    }
    else if ( kind === "phase" ) {
      const count = container.querySelectorAll(".pc-settings-row").length;
      refreshPhaseSymbols(container);
      const theme = phaseClockEngine.theme;
      row.querySelector("[data-phase-name]").value = game.i18n.format("PHASECLOCK.Settings.NewPhase", { number: count });
      setColorInput(row.querySelector("[data-phase-color]"), safeColor(
        theme.phaseColors[(count - 1) % theme.phaseColors.length],
        PHASE_PALETTE[(count - 1) % PHASE_PALETTE.length]
      ));
    }
    else if ( kind === "moon" ) {
      const count = container.querySelectorAll(".pc-settings-row").length;
      row.querySelector("[data-moon-name]").value = game.i18n.format("PHASECLOCK.Settings.NewMoon", { number: count });
    }
    else if ( kind === "season" ) {
      const count = container.querySelectorAll(".pc-settings-row").length;
      const icon = "fa-solid fa-leaf";
      row.querySelector("[data-season-id]").value = makeId("season");
      row.querySelector("[data-season-name]").value = game.i18n.format("PHASECLOCK.Settings.NewSeason", { number: count });
      row.querySelector("[data-season-icon]").value = icon;
      row.querySelector("[data-season-theme-season]").value = "";
      row.querySelector("[data-season-icon-preview]").className = icon;
      row.querySelector("[data-season-color]").value = SEASON_PALETTE[(count - 1) % SEASON_PALETTE.length];
      row.querySelector(".pc-season-icon-preview").style.color = SEASON_PALETTE[(count - 1) % SEASON_PALETTE.length];
    }
    this.#syncMonthSeasonOptions();
    if ( kind === "month" || kind === "weekday" ) this.#syncCalendarOptions(kind);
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

  static #onAddWeekdayPhase(event, target) {
    const editor = target.closest("[data-weekday-phase-editor]");
    const container = editor?.querySelector("[data-weekday-phase-rows]");
    const template = editor?.querySelector("[data-weekday-phase-template]")
      ?? this.element.querySelector("[data-global-weekday-phase-template]");
    const row = makeRowFromTemplate(container, template);
    if ( !row ) return;
    const count = container.querySelectorAll(".pc-phase-row").length;
    refreshPhaseSymbols(container);
    const theme = phaseClockEngine.theme;
    row.querySelector("[data-phase-name]").value = game.i18n.format("PHASECLOCK.Settings.NewPhase", { number: count });
    setColorInput(row.querySelector("[data-phase-color]"), safeColor(
      theme.phaseColors[(count - 1) % theme.phaseColors.length],
      PHASE_PALETTE[(count - 1) % PHASE_PALETTE.length]
    ));
    row.scrollIntoView({ block: "nearest" });
  }

  static #onRemoveWeekdayPhase(event, target) {
    const editor = target.closest("[data-weekday-phase-editor]");
    const rows = editor?.querySelector("[data-weekday-phase-rows]");
    if ( !rows ) return;
    if ( rows.querySelectorAll(".pc-phase-row").length <= 1 ) {
      ui.notifications.warn(game.i18n.localize("PHASECLOCK.Settings.WeeklyNeedsPhase"));
      return;
    }
    target.closest(".pc-phase-row")?.remove();
    refreshPhaseSymbols(rows);
  }

  static #onMoveWeekdayPhase(event, target) {
    const row = target.closest(".pc-phase-row");
    if ( !row ) return;
    const direction = Number(target.dataset.direction) || 0;
    if ( direction < 0 && row.previousElementSibling ) {
      row.parentElement.insertBefore(row, row.previousElementSibling);
    }
    else if ( direction > 0 && row.nextElementSibling ) {
      row.parentElement.insertBefore(row.nextElementSibling, row);
    }
    refreshPhaseSymbols(row.parentElement);
  }

  static #onCopyWeekdayPhases(event, target) {
    const editor = target.closest("[data-weekday-phase-editor]");
    const form = target.closest("[data-settings-form]");
    const rows = editor?.querySelector("[data-weekday-phase-rows]");
    const template = editor?.querySelector("[data-weekday-phase-template]")
      ?? this.element.querySelector("[data-global-weekday-phase-template]");
    if ( !rows || !template || !form ) return;
    replacePhaseRows(rows, Array.from(form.querySelectorAll("[data-phase-rows] .pc-phase-row")), template);
  }

  static #onAddMoon() {
    this.#addRow("moon");
  }

  static #onAddSeason() {
    this.#addRow("season");
  }

  #removeRow(target, selector, minimum, label) {
    const row = target.closest(selector);
    if ( !row ) return;
    const container = row.parentElement;
    if ( container.querySelectorAll(selector).length <= minimum ) {
      ui.notifications.warn(game.i18n.format("PHASECLOCK.Settings.AtLeastRows", {
        minimum,
        label: game.i18n.localize(label)
      }));
      return;
    }
    row.remove();
  }

  static #onRemoveMonth(event, target) {
    this.#syncCalendarOptions("month", () => this.#removeRow(target, ".pc-settings-row", 1, "PHASECLOCK.Settings.RowLabelMonth"));
  }

  static #onRemoveWeekday(event, target) {
    this.#syncCalendarOptions("weekday", () => this.#removeRow(target, ".pc-settings-row", 1, "PHASECLOCK.Settings.RowLabelWeekday"));
  }

  static #onRemovePhase(event, target) {
    const rows = target.closest("[data-phase-rows]");
    this.#removeRow(target, ".pc-settings-row", 1, "PHASECLOCK.Settings.RowLabelPhase");
    refreshPhaseSymbols(rows);
  }

  static #onRemoveMoon(event, target) {
    this.#removeRow(target, ".pc-settings-row", 0, "PHASECLOCK.Settings.RowLabelMoon");
  }

  static #onRemoveSeason(event, target) {
    const row = target.closest(".pc-season-row");
    if ( !row ) return;
    row.remove();
    this.#syncMonthSeasonOptions();
  }

  static #onMoveMonth(event, target) {
    this.#syncCalendarOptions("month", () => this.#moveRow(target));
  }

  static #onMoveSeason(event, target) {
    this.#moveRow(target);
    this.#syncMonthSeasonOptions();
  }

  static #onMoveWeekday(event, target) {
    this.#syncCalendarOptions("weekday", () => this.#moveRow(target));
  }

  static #onMovePhase(event, target) {
    this.#moveRow(target);
    refreshPhaseSymbols(target.closest("[data-phase-rows]"));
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

  #syncClassicTime(applied=false) {
    const time = this.element?.querySelector(".pc-current-time");
    if ( !time ) return;
    const { state, date, layout, dateLong, dateLabel } = phaseClockEngine.getSnapshot();
    time.nextElementSibling.textContent = game.i18n.format("PHASECLOCK.Settings.Currently", { dateLong, dateLabel });
    if ( applied ) time.removeAttribute("data-proposed");
    if ( time.hasAttribute("data-proposed") ) return;
    time.querySelector("[data-current-year]").value = date.year;
    time.querySelector("[data-current-month]").value = date.month + 1;
    time.querySelector("[data-current-day]").value = date.day + 1;
    const phase = time.querySelector("[data-current-phase]");
    phase.replaceChildren(...layout.entries.map(entry => {
      const option = time.ownerDocument.createElement("option");
      option.value = entry.index;
      option.textContent = entry.phase.name;
      return option;
    }));
    phase.value = state.phase;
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
      ui.notifications.info(game.i18n.localize("PHASECLOCK.Settings.TimeUpdated"));
      this.#syncClassicTime(true);
    }
    catch ( error ) {
      console.error("Phase Clock | Failed to set time", error);
      ui.notifications.error(error.message);
    }
  }

  #collectCalendar(form) {
    const months = Array.from(form.querySelectorAll("[data-month-rows] .pc-settings-row")).map(row => ({
      name: row.querySelector("[data-month-name]")?.value?.trim()
        || game.i18n.localize("PHASECLOCK.Settings.MonthPlaceholder"),
      abbr: row.querySelector("[data-month-abbr]")?.value?.trim() || "",
      days: Math.max(1, asInteger(row.querySelector("[data-month-days]")?.value, 30)),
      season: row.querySelector("[data-month-season]")?.value?.trim() || ""
    }));
    const seasons = Array.from(form.querySelectorAll("[data-season-rows] .pc-settings-row")).map((row, index) => ({
      id: row.querySelector("[data-season-id]")?.value?.trim() || "",
      name: row.querySelector("[data-season-name]")?.value?.trim()
        || game.i18n.format("PHASECLOCK.Settings.NewSeason", { number: index + 1 }),
      icon: row.querySelector("[data-season-icon]")?.value?.trim() || "fa-solid fa-leaf",
      color: safeColor(readColorInput(row.querySelector("[data-season-color]")),
        SEASON_PALETTE[index % SEASON_PALETTE.length]),
      themeSeason: row.querySelector("[data-season-theme-season]")?.value?.trim() || ""
    }));
    const weekdays = Array.from(form.querySelectorAll("[data-weekday-rows] .pc-weekday-row")).map((row, index) =>
      row.querySelector("[data-weekday-name]")?.value?.trim()
        || game.i18n.format("PHASECLOCK.Settings.NewWeekday", { number: index + 1 }));
    const phases = readPhaseRows(form.querySelector("[data-phase-rows]"));
    const weekdayPhases = Array.from(form.querySelectorAll("[data-weekday-rows] .pc-weekday-row")).map(row => {
      if ( row.querySelector("[data-weekday-custom]")?.checked !== true ) return null;
      return readPhaseRows(row.querySelector("[data-weekday-phase-rows]"));
    });
    const moons = Array.from(form.querySelectorAll("[data-moon-rows] .pc-settings-row")).map((row, index) => ({
      id: row.querySelector("[data-moon-id]")?.value?.trim() || "",
      name: row.querySelector("[data-moon-name]")?.value?.trim()
        || game.i18n.format("PHASECLOCK.Settings.NewMoon", { number: index + 1 }),
      color: safeColor(readColorInput(row.querySelector("[data-moon-color]")), "#e9e2c8"),
      cycleDays: Math.max(0.01, Number(row.querySelector("[data-moon-cycle]")?.value) || 29.5),
      offset: Number(row.querySelector("[data-moon-offset]")?.value) || 0
    }));

    return {
      id: phaseClockEngine.calendar.id,
      name: form.querySelector("[data-calendar-name]")?.value?.trim()
        || game.i18n.localize("PHASECLOCK.Settings.Calendar"),
      startYear: asInteger(form.querySelector("[data-start-year]")?.value, 1),
      weekdayOffset: asInteger(form.querySelector("[data-weekday-offset]")?.value, 0),
      leapYear: {
        every: Math.max(0, asInteger(form.querySelector("[data-leap-every]")?.value, 0)),
        month: clamp(asInteger(form.querySelector("[data-leap-month]")?.value, 1), 0,
          Math.max(0, months.length - 1)),
        days: Math.max(0, asInteger(form.querySelector("[data-leap-days]")?.value, 0))
      },
      weekdays,
      months,
      seasons,
      phases,
      weekdayPhases,
      moons
    };
  }

  async #save(form) {
    if ( !game.user.isGM || this.#saving ) return;
    const calendar = this.#collectCalendar(form);
    if ( !calendar.months.length || !calendar.weekdays.length || !calendar.phases.length ) {
      ui.notifications.warn(game.i18n.localize("PHASECLOCK.Settings.NeedsOneOfEach"));
      return;
    }
    const permission = form.querySelector("[data-time-permission]")?.value ?? "all";
    this.#saving = true;
    form.classList.add("pc-saving");
    try {
      await phaseClockEngine.saveCalendar(calendar);
      await phaseClockEngine.saveTimePermission(permission);
      ui.notifications.info(game.i18n.localize("PHASECLOCK.Settings.Saved"));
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
