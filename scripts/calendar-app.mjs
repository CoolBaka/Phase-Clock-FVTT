import {
  asInteger,
  clone,
  dateFromAbsolute,
  dateFromParts,
  formatDateLong,
  formatRepeat,
  getEventLabel,
  getEventPhaseNames,
  getEventsForDate,
  getMoonView,
  getMonthDays,
  getPhaseLayout,
  getPhaseSchedule,
  getSeasonForMonth,
  getSpecialDayForDate,
  makeId,
  safeColor
} from "./calendar-utils.mjs";
import { MODULE_ID, PHASE_PALETTE, SETTINGS } from "./constants.mjs";
import { bindMoonPreviews, deskEvents, prepareDeskView } from "./desk-calendar.mjs";
import { DeskDayEditor } from "./desk-day-editor.mjs";
import { phaseClockEngine } from "./engine.mjs";
import { bindPhaseSymbols, refreshPhaseSymbols } from "./phase-symbol-picker.mjs";
import { moonIconHtml, trackedMoonId, trackMoon } from "./moon-icon.mjs";

// Calendar cells represent a whole date, so use midday as the moon-phase sample.
const CALENDAR_MOON_DAY_FRACTION = 0.5;

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const escape = value => foundry.utils.escapeHTML(String(value ?? ""));

function compareSpecialToDate(special, date) {
  if ( special.month !== date.month || special.day !== date.day ) return false;
  if ( special.repeatYearly !== false ) return true;
  return special.year === date.year;
}

/**
 * Full calendar view with the right-side day, settings, theme, and time rails.
 */
export class CalendarApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;

  static DEFAULT_OPTIONS = {
    id: "phase-clock-calendar",
    classes: ["phase-clock", "phase-clock-calendar"],
    tag: "div",
    window: {
      title: "PHASECLOCK.Calendar.WindowTitle",
      icon: "fa-solid fa-calendar-days",
      minimizable: true,
      resizable: false
    },
    position: {
      width: 548,
      height: "auto",
      left: 160,
      top: 72
    },
    actions: {
      prevMonth: CalendarApp.#onPrevMonth,
      nextMonth: CalendarApp.#onNextMonth,
      selectDay: CalendarApp.#onSelectDay,
      toggleDayPanel: CalendarApp.#onToggleDayPanel,
      closeDayPanel: CalendarApp.#onCloseDayPanel,
      saveDay: CalendarApp.#onSaveDay,
      editEvent: CalendarApp.#onEditEvent,
      deleteEvent: CalendarApp.#onDeleteEvent,
      addSpecialPhase: CalendarApp.#onAddSpecialPhase,
      removeSpecialPhase: CalendarApp.#onRemoveSpecialPhase,
      moveSpecialPhase: CalendarApp.#onMoveSpecialPhase,
      openSettings: CalendarApp.#onOpenSettings,
      openTheme: CalendarApp.#onOpenTheme,
      jumpToSelected: CalendarApp.#onJumpToSelected
    }
  };

  static PARTS = {
    calendar: {
      template: "modules/phase-clock/templates/calendar.hbs"
    }
  };

  #displayYear = null;
  #displayMonth = null;
  #clockDate = null;
  #selectedDay = null;
  #retainedEditor = null;
  #dayPanelOpen = false;
  #eventDraft = null;
  #saving = false;
  #refreshAfterSave = false;
  #onStateChanged = null;
  #onDataChanged = null;
  #layout = "desk";
  #onMoonChanged = null;
  #popup = null;
  #moving = false;

  get #desk() {
    return this.#layout !== "classic";
  }

  /* ---------------------------------------------------------------------- */
  /*  Static helpers                                                        */
  /* ---------------------------------------------------------------------- */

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

  static refresh() {
    if ( this.instance?.rendered && !this.instance.#saving ) this.instance.render();
  }

  static refreshPermissions() {
    if ( this.instance?.#desk ) this.refresh();
  }

  /* ---------------------------------------------------------------------- */
  /*  Render context                                                        */
  /* ---------------------------------------------------------------------- */

  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    this.#layout = game.settings.get(MODULE_ID, SETTINGS.CALENDAR_LAYOUT) ?? "desk";
    if ( this.#desk ) {
      parts.calendar.template = "modules/phase-clock/templates/desk-calendar.hbs";
      // Restore scroll during refresh, never carry a long agenda's offset to a new day.
      parts.calendar.scrollable = [
        `.dc-month[data-month="${this.#displayYear}-${this.#displayMonth}"]`,
        `.dc-notes[data-day="${this.#selectedDay}"] .dc-events`,
        ".dc-dialog"
      ];
    }
    else this.#popup = null;
    return parts;
  }

  async _prepareContext(options) {
    const snapshot = phaseClockEngine.getSnapshot();
    const { calendar, specialDays, events, state, date } = snapshot;

    // Paging and same-day phase updates keep the user's selection. A real
    // date change follows the clock, including jumps over months and years.
    // Saving a different year length can also remap the same absolute day.
    const previous = this.#clockDate;
    if ( !previous || state.day !== previous.absoluteDay || date.year !== previous.year
      || date.month !== previous.month || date.day !== previous.day ) {
      this.#clockDate = date;
      this.#displayYear = date.year;
      this.#displayMonth = date.month;
      this.#popup = null;
      if ( previous && !this.#desk && this.#dayPanelOpen ) {
        // Classic edits in place. Keep an unsaved form tied to its original
        // date while the grid and Today label move. Desk edits separately.
        this.#retainedEditor = this.element?.querySelector("[data-day-panel][data-editing]");
      }
      if ( !this.#retainedEditor && (previous || this.#desk) ) {
        this.#selectedDay = state.day;
        this.#eventDraft = null;
        if ( !previous ) this.#dayPanelOpen = true;
      }
    }
    this.#displayMonth = Math.min(this.#displayMonth, calendar.months.length - 1);
    this.#displayYear = asInteger(this.#displayYear, date.year);

    const firstOfMonth = dateFromParts(calendar, this.#displayYear, this.#displayMonth, 0);
    const daysInMonth = getMonthDays(calendar, this.#displayMonth, this.#displayYear);
    const weekLength = calendar.weekdays.length;
    const leadingDays = firstOfMonth.weekdayIndex;
    const gridDays = Math.ceil((leadingDays + daysInMonth) / weekLength) * weekLength;
    const cells = [];

    for ( let cellIndex = 0; cellIndex < gridDays; cellIndex++ ) {
      const absoluteDay = firstOfMonth.absoluteDay + cellIndex - leadingDays;
      const cellDate = dateFromAbsolute(calendar, absoluteDay);
      const outside = cellDate.year !== this.#displayYear || cellDate.month !== this.#displayMonth;
      const schedule = getPhaseSchedule(calendar, specialDays, absoluteDay);
      const special = schedule.special;
      const dayEvents = getEventsForDate(calendar, events, cellDate);
      const dayMoons = this.#desk ? [] : calendar.moons.map(moon => {
        const view = getMoonView(moon, absoluteDay, CALENDAR_MOON_DAY_FRACTION);
        const tooltip = game.i18n.format("PHASECLOCK.Calendar.MoonTooltip", {
          moon: view.name,
          phase: view.phaseName,
          percent: view.illuminationPercent
        });
        return {
          id: view.id,
          tooltip,
          icon: moonIconHtml(view)
        };
      });
      const classes = [];
      if ( outside ) classes.push("outside");
      if ( absoluteDay === state.day ) classes.push("current");
      if ( absoluteDay === this.#selectedDay ) classes.push("selected");
      if ( special ) classes.push("special");
      if ( schedule.source === "weekday" ) classes.push("weekly-schedule");
      if ( dayEvents.length ) classes.push("has-events");

      const cellEvents = this.#desk ? deskEvents(calendar, schedule.phases, dayEvents) : dayEvents.map(event => {
        const label = getEventLabel(event);
        const description = event.description?.trim() ?? "";
        return {
          id: event.id,
          label,
          tooltip: description && description !== label ? `${label} — ${description}` : label
        };
      });

      cells.push({
        blank: false,
        day: cellDate.day + 1,
        weekdayIndex: cellDate.weekdayIndex,
        absoluteDay,
        outside,
        classes: classes.join(" "),
        selected: absoluteDay === this.#selectedDay,
        current: absoluteDay === state.day,
        specialName: special?.name ?? "",
        specialTooltip: special
          ? game.i18n.format("PHASECLOCK.Calendar.SpecialTooltip", { name: special.name })
          : "",
        weeklySchedule: schedule.source === "weekday",
        weeklyTooltip: schedule.source === "weekday"
          ? game.i18n.format("PHASECLOCK.Calendar.WeeklyTooltip", { weekday: schedule.weekdayName })
          : "",
        moons: dayMoons,
        events: cellEvents,
        hasMarkers: Boolean(special) || schedule.source === "weekday" || cellEvents.length > 0,
        title: [
          formatDateLong(calendar, absoluteDay),
          schedule.source === "weekday"
            ? game.i18n.format("PHASECLOCK.Calendar.WeeklyTooltip", { weekday: schedule.weekdayName })
            : "",
          special ? game.i18n.format("PHASECLOCK.Calendar.SpecialPrefix", { name: special.name }) : "",
          dayEvents.length
            ? game.i18n.format(
              dayEvents.length === 1 ? "PHASECLOCK.Calendar.EventCountOne" : "PHASECLOCK.Calendar.EventCountMany",
              { count: dayEvents.length })
            : ""
        ].filter(Boolean).join(" · ")
      });
    }

    const selectedDate = this.#selectedDay === null ? null : dateFromAbsolute(calendar, this.#selectedDay);
    const selectedSpecial = selectedDate ? getSpecialDayForDate(calendar, specialDays, selectedDate) : null;
    const panel = selectedDate ? this.#prepareDayPanel(snapshot, selectedDate, selectedSpecial) : null;

    const context = {
      calendarName: calendar.name,
      monthIndex: this.#displayMonth,
      monthName: calendar.months[this.#displayMonth].name,
      year: this.#displayYear,
      season: getSeasonForMonth(calendar, this.#displayMonth),
      weekdays: calendar.weekdays,
      weekLength,
      cells,
      todayLabel: snapshot.dateLabel,
      todayLong: snapshot.dateLong,
      hasMoons: calendar.moons.length > 0,
      hasWeeklySchedules: calendar.weekdayPhases.some(Boolean),
      isGM: game.user.isGM,
      hasSelection: this.#selectedDay !== null,
      noteDisabled: this.#selectedDay === null,
      noteTooltip: this.#selectedDay === null
        ? game.i18n.localize("PHASECLOCK.Calendar.NoteSelectTooltip")
        : game.i18n.localize("PHASECLOCK.Calendar.NoteTooltip"),
      hourglassDisabled: this.#selectedDay === null,
      hourglassTooltip: this.#selectedDay === null
        ? game.i18n.localize("PHASECLOCK.Calendar.HourglassSelectTooltip")
        : game.i18n.localize("PHASECLOCK.Calendar.HourglassTooltip"),
      dayPanelOpen: this.#dayPanelOpen,
      noteActive: this.#dayPanelOpen,
      panel
    };
    if ( !this.#desk ) return context;
    return prepareDeskView({ ...context, moving: this.#moving }, snapshot, {
      month: this.#displayMonth, selected: selectedDate, tracked: trackedMoonId(),
      popup: this.#popup, canMove: phaseClockEngine.canChangeTime()
    });
  }

  #prepareDayPanel(snapshot, selectedDate, selectedSpecial) {
    const { calendar, specialDays, events } = snapshot;
    const selectedAbs = selectedDate.absoluteDay;
    const layout = getPhaseLayout(calendar, specialDays, selectedAbs);
    const eventsForDay = getEventsForDate(calendar, events, selectedDate);

    const specialPhases = layout.phases.map((phase, index) => ({
      ...phase,
      color: safeColor(phase.color, PHASE_PALETTE[index % PHASE_PALETTE.length])
    }));

    const schedule = {
      type: layout.source,
      label: layout.source === "special"
        ? game.i18n.format("PHASECLOCK.Calendar.ScheduleSpecial", {
          name: layout.special?.name ?? game.i18n.localize("PHASECLOCK.Calendar.SpecialDayFallback")
        })
        : layout.source === "weekday"
          ? game.i18n.format("PHASECLOCK.Calendar.ScheduleWeekly", { weekday: layout.weekdayName })
          : game.i18n.localize("PHASECLOCK.Calendar.ScheduleDefault"),
      icon: layout.source === "special"
        ? "fa-solid fa-star"
        : layout.source === "weekday"
          ? "fa-solid fa-calendar-week"
          : "fa-solid fa-calendar-day",
      ordinary: layout.source !== "special",
      weekly: layout.source === "weekday"
    };

    const panel = {
      selectedLabel: formatDateLong(calendar, selectedAbs),
      selectedMonth: selectedDate.monthName,
      selectedOrdinal: selectedDate.day + 1,
      selectedWeekday: selectedDate.weekdayName,
      selectedYear: selectedDate.year,
      selectedAbsolute: selectedAbs,
      special: {
        id: selectedSpecial?.id ?? "",
        checked: Boolean(selectedSpecial),
        name: selectedSpecial?.name ?? "",
        repeatYearly: selectedSpecial ? selectedSpecial.repeatYearly !== false : true
      },
      schedule,
      specialPhases
    };
    if ( this.#desk ) return { ...panel, events: deskEvents(calendar, specialPhases, eventsForDay) };

    const draft = this.#eventDraft ? clone(this.#eventDraft) : null;
    const repeatable = Boolean(draft && draft.repeat?.type && draft.repeat.type !== "none");
    const repeatType = draft?.repeat?.type ?? "none";
    const repeatInterval = Math.max(1, asInteger(draft?.repeat?.interval, 1));
    const draftPhases = draft?.phases ?? [];
    const eventStart = draft
      ? { year: draft.year, month: draft.month, day: draft.day }
      : { year: selectedDate.year, month: selectedDate.month, day: selectedDate.day };
    return {
      ...panel,
      events: eventsForDay.map(event => {
        const displayName = getEventLabel(event);
        return {
          id: event.id,
          name: event.name,
          displayName,
          description: event.description,
          hasSeparateDescription: Boolean(
            event.name?.trim() && event.description?.trim()
            && event.name.trim() !== event.description.trim()
          ),
          phaseNames: getEventPhaseNames(calendar, specialDays, event, selectedAbs),
          alarm: event.alarm,
          repeatLabel: formatRepeat(calendar, event),
          isRecurring: (event.repeat?.type ?? "none") !== "none"
        };
      }),
      eventOpen: Boolean(draft),
      eventEditing: Boolean(draft),
      eventId: draft?.id ?? "",
      eventName: draft?.name ?? "",
      eventDescription: draft?.description ?? "",
      eventAlarm: draft?.alarm === true,
      eventRepeatable: repeatable,
      eventRepeatType: repeatType,
      eventRepeatInterval: repeatInterval,
      eventStart,
      eventPhaseOptions: layout.phases.map(phase => ({
        id: phase.id,
        name: phase.name,
        color: safeColor(phase.color),
        checked: draftPhases.includes(phase.id)
      })),
      repeatOptions: [
        {
          value: "days",
          label: game.i18n.format("PHASECLOCK.Calendar.RepeatEveryDays", { count: repeatInterval }),
          selected: repeatType === "days"
        },
        { value: "weekly", label: game.i18n.localize("PHASECLOCK.Calendar.RepeatWeekly"), selected: repeatType === "weekly" },
        { value: "monthly", label: game.i18n.localize("PHASECLOCK.Calendar.RepeatMonthly"), selected: repeatType === "monthly" },
        { value: "yearly", label: game.i18n.localize("PHASECLOCK.Calendar.RepeatYearly"), selected: repeatType === "yearly" }
      ]
    };
  }

  _onRender(context, options) {
    this.element.classList.toggle("desk-calendar", this.#desk);
    this.element.classList.toggle("desk-themed", this.#layout === "desk-themed");
    if ( this.#desk ) this.#bindDesk(context);
    else if ( this.#retainedEditor ) this.element.querySelector("[data-day-panel]")?.replaceWith(this.#retainedEditor);
    else this.#bindDayPanel();
    this.#retainedEditor = null;
    this.element.classList.toggle("pc-saving", this.#saving);
    if ( !this.minimized ) this.#applyWindowWidth(context.weekLength, options);
  }

  #applyWindowWidth(weekLength, options) {
    const gridWidth = (weekLength * 58) + (Math.max(0, weekLength - 1) * 5);
    const baseWidth = gridWidth + 32 + 68 + 2 + 10;
    const deskWidth = Math.max(548, 48 + weekLength * 69) + (this.#dayPanelOpen ? 418 : 0);
    const target = this.#desk ? deskWidth : baseWidth + (this.#dayPanelOpen ? 322 : 0);
    if ( options.position ) options.position.width = target;
    else if ( this.position.width !== target ) this.setPosition({ width: target, height: "auto" });
  }

  #bindDesk(context) {
    const root = this.element.querySelector(".pc-desk");
    if ( context.hasMoons && !context.modal ) bindMoonPreviews(root, phaseClockEngine.calendar, context.focusMoon.id);
    const header = root.querySelector(".dc-head");
    const interactive = event => event.target.closest("button, label, select");
    header.addEventListener("pointerdown", event => {
      if ( event.button !== 0 || interactive(event) ) return;
      const { left, top } = this.position;
      const move = next => this.setPosition({
        left: left + next.clientX - event.clientX,
        top: top + next.clientY - event.clientY
      });
      header.setPointerCapture(event.pointerId);
      header.addEventListener("pointermove", move);
      header.addEventListener("lostpointercapture", () => header.removeEventListener("pointermove", move), { once: true });
    });
    header.addEventListener("dblclick", event => {
      if ( !interactive(event) ) this.minimize();
    });
    root.querySelector("[data-season]")?.addEventListener("change", event => {
      this.#displayMonth = Number(event.target.value);
      this.render();
    });
    const dialog = root.querySelector(".dc-dialog");
    if ( dialog ) {
      dialog.addEventListener("keydown", event => {
        if ( event.key !== "Escape" ) return;
        event.stopPropagation();
        event.preventDefault();
        this.#popup = null;
        this.render();
      });
      if ( !dialog.contains(root.ownerDocument.activeElement) ) dialog.focus({ preventScroll: true });
    }
  }

  _onFirstRender(context, options) {
    this.#onStateChanged = () => {
      if ( this.#saving ) return;
      if ( !this.#desk && this.#dayPanelOpen && this.#clockDate?.absoluteDay === phaseClockEngine.state.day ) return;
      this.render();
    };
    this.#onDataChanged = payload => {
      if ( this.#saving ) {
        this.#refreshAfterSave = true;
        return;
      }
      if ( payload?.type === "calendar" ) {
        if ( !this.#desk ) this.#dayPanelOpen = false;
        this.#popup = null;
        this.#eventDraft = null;
        this.render();
        return;
      }
      if ( this.#desk || !this.#dayPanelOpen ) this.render();
    };
    Hooks.on("phaseClockStateChanged", this.#onStateChanged);
    Hooks.on("phaseClockDataChanged", this.#onDataChanged);
    this.#onMoonChanged = () => { if ( this.#desk && !this.#popup ) this.render(); };
    Hooks.on("phaseClockTrackedMoonChanged", this.#onMoonChanged);
  }

  _onClose(options) {
    if ( this.#onStateChanged ) Hooks.off("phaseClockStateChanged", this.#onStateChanged);
    if ( this.#onDataChanged ) Hooks.off("phaseClockDataChanged", this.#onDataChanged);
    if ( this.#onMoonChanged ) Hooks.off("phaseClockTrackedMoonChanged", this.#onMoonChanged);
    if ( this.constructor.instance === this ) this.constructor.instance = null;
  }

  #bindDayPanel() {
    const panel = this.element?.querySelector("[data-day-panel]");
    if ( !panel ) return;
    bindPhaseSymbols(panel);
    const markEditing = () => panel.setAttribute("data-editing", "");
    panel.addEventListener("input", markEditing, { once:true });
    panel.addEventListener("click", event => {
      if ( event.target.closest("[data-action$=SpecialPhase], .pc-symbol-palette button") ) markEditing();
    });

    const specialToggle = panel.querySelector("[data-special-toggle]");
    specialToggle?.addEventListener("change", event => {
      const settings = panel.querySelector("[data-special-settings]");
      settings?.toggleAttribute("hidden", !event.currentTarget.checked);
    });

    const eventToggle = panel.querySelector("[data-event-toggle]");
    eventToggle?.addEventListener("change", event => {
      const form = panel.querySelector("[data-event-form]");
      form?.toggleAttribute("hidden", !event.currentTarget.checked);
      if ( event.currentTarget.checked && form ) {
        const checked = form.querySelectorAll("[data-event-phase]:checked");
        if ( !checked.length ) form.querySelector("[data-event-phase]")?.setAttribute("checked", "checked");
      }
    });

    const repeatToggle = panel.querySelector("[data-event-repeatable]");
    repeatToggle?.addEventListener("change", event => {
      const options = panel.querySelector("[data-repeat-options]");
      options?.toggleAttribute("hidden", !event.currentTarget.checked);
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Navigation and selection                                              */
  /* ---------------------------------------------------------------------- */

  #changeMonth(delta) {
    const calendar = phaseClockEngine.calendar;
    let month = this.#displayMonth + delta;
    let year = this.#displayYear;
    if ( month < 0 ) {
      month = calendar.months.length - 1;
      year--;
    }
    else if ( month >= calendar.months.length ) {
      month = 0;
      year++;
    }
    this.#displayMonth = month;
    this.#displayYear = year;
    if ( !this.#desk ) {
      this.#selectedDay = null;
      this.#dayPanelOpen = false;
    }
    this.#eventDraft = null;
    this.render();
  }

  static #onPrevMonth() {
    this.#changeMonth(-1);
  }

  static #onNextMonth() {
    this.#changeMonth(1);
  }

  _onClickAction(event, target) {
    if ( !this.#desk || event.button !== 0 ) return super._onClickAction(event, target);
    const { action, absoluteDay, moonId } = target.dataset;
    switch ( action ) {
      case "today":
      case "back": {
        if ( action === "today" ) {
          this.#selectedDay = phaseClockEngine.state.day;
          this.#dayPanelOpen = true;
        }
        if ( this.#selectedDay === null ) return;
        const date = dateFromAbsolute(phaseClockEngine.calendar, this.#selectedDay);
        this.#displayYear = date.year;
        this.#displayMonth = date.month;
        break;
      }
      case "clear":
        this.#selectedDay = null;
        this.#dayPanelOpen = false;
        break;
      case "more":
        this.#selectedDay = Number(absoluteDay);
        this.#dayPanelOpen = true;
        this.#popup = { type: "agenda" };
        break;
      case "moons":
        this.#popup = { type: "moons", day: absoluteDay === undefined ? null : Number(absoluteDay) };
        break;
      case "track":
        trackMoon(moonId);
        this.#popup = null;
        break;
      case "agenda":
      case "phases":
      case "move":
        if ( this.#selectedDay === null ) return;
        this.#popup = { type: action };
        break;
      case "dismiss":
        this.#popup = null;
        break;
      case "editDay":
      case "newEvent":
        if ( !game.user.isGM || this.#selectedDay === null ) return;
        return DeskDayEditor.open(this.#selectedDay, { addEvent: action === "newEvent" });
      default:
        return super._onClickAction(event, target);
    }
    this.render();
  }

  static #onSelectDay(event, target) {
    const absoluteDay = Number(target.dataset.absoluteDay);
    if ( !Number.isFinite(absoluteDay) ) return;
    this.#dayPanelOpen = this.#desk && (this.#dayPanelOpen || this.#selectedDay === null || this.#selectedDay === absoluteDay);
    this.#selectedDay = absoluteDay;
    this.#eventDraft = null;
    this.render();
  }

  static #onToggleDayPanel() {
    if ( this.#selectedDay === null ) {
      ui.notifications.info(game.i18n.localize("PHASECLOCK.Calendar.SelectDayFirst"));
      return;
    }
    this.#dayPanelOpen = !this.#dayPanelOpen;
    if ( !this.#dayPanelOpen ) this.#eventDraft = null;
    this.render();
  }

  static #onCloseDayPanel() {
    this.#dayPanelOpen = false;
    this.#eventDraft = null;
    this.render();
  }

  /* ---------------------------------------------------------------------- */
  /*  Day editor                                                            */
  /* ---------------------------------------------------------------------- */

  static #onAddSpecialPhase(event, target) {
    const editor = target.closest("[data-special-settings]");
    const rows = editor?.querySelector("[data-special-phase-rows]");
    const template = editor?.querySelector("[data-special-phase-template]");
    if ( !rows || !template ) return;
    const fragment = template.content.cloneNode(true);
    const row = fragment.querySelector(".pc-phase-row");
    const count = rows.querySelectorAll(".pc-phase-row").length + 1;
    row.querySelector("[data-phase-name]").value = game.i18n.format("PHASECLOCK.Settings.NewPhase", { number: count });
    const theme = phaseClockEngine.theme;
    row.querySelector("[data-phase-color]").value = safeColor(
      theme.phaseColors[(count - 1) % theme.phaseColors.length],
      PHASE_PALETTE[(count - 1) % PHASE_PALETTE.length]
    );
    rows.append(fragment);
    refreshPhaseSymbols(rows);
  }

  static #onRemoveSpecialPhase(event, target) {
    const editor = target.closest("[data-special-settings]");
    const rows = editor?.querySelector("[data-special-phase-rows]");
    if ( !rows ) return;
    if ( rows.querySelectorAll(".pc-phase-row").length <= 1 ) {
      ui.notifications.warn(game.i18n.localize("PHASECLOCK.Calendar.DayNeedsPhase"));
      return;
    }
    target.closest(".pc-phase-row")?.remove();
    refreshPhaseSymbols(rows);
  }

  static #onMoveSpecialPhase(event, target) {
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

  #readSpecialPhases() {
    const rows = this.element.querySelectorAll("[data-special-phase-rows] .pc-phase-row");
    return Array.from(rows).map((row, index) => ({
      id: row.querySelector("[data-phase-id]")?.value?.trim() || "",
      symbol: row.querySelector("[data-phase-symbol]").value,
      name: row.querySelector("[data-phase-name]")?.value?.trim()
        || game.i18n.format("PHASECLOCK.Settings.NewPhase", { number: index + 1 }),
      length: Math.max(0.1, Number(row.querySelector("[data-phase-length]")?.value) || 1),
      color: safeColor(row.querySelector("[data-phase-color]")?.value,
        PHASE_PALETTE[index % PHASE_PALETTE.length])
    }));
  }

  #readEventForm(panel, selectedDate) {
    const form = panel.querySelector("[data-event-form]");
    if ( !form || form.hasAttribute("hidden") ) return null;

    const name = form.querySelector("[data-event-name]")?.value?.trim() ?? "";
    const description = form.querySelector("[data-event-description]")?.value?.trim() ?? "";
    if ( !name && !description ) {
      ui.notifications.warn(game.i18n.localize("PHASECLOCK.Calendar.EnterEventName"));
      return false;
    }
    const phases = Array.from(form.querySelectorAll("[data-event-phase]:checked")).map(input => input.value);
    if ( !phases.length ) {
      ui.notifications.warn(game.i18n.localize("PHASECLOCK.Calendar.SelectEventPhase"));
      return false;
    }

    const repeatable = form.querySelector("[data-event-repeatable]")?.checked === true;
    const repeatType = repeatable ? (form.querySelector("[data-event-repeat]")?.value ?? "none") : "none";
    const repeatInterval = Math.max(1, asInteger(form.querySelector("[data-event-repeat-interval]")?.value, 1));

    return {
      id: form.querySelector("[data-event-id]")?.value ?? "",
      name,
      description: description || name,
      phases,
      alarm: form.querySelector("[data-event-alarm]")?.checked === true,
      repeat: { type: repeatType, interval: repeatInterval },
      year: asInteger(form.querySelector("[data-event-start-year]")?.value, selectedDate.year),
      month: asInteger(form.querySelector("[data-event-start-month]")?.value, selectedDate.month),
      day: asInteger(form.querySelector("[data-event-start-day]")?.value, selectedDate.day)
    };
  }

  static async #onSaveDay() {
    if ( !game.user.isGM ) {
      ui.notifications.warn(game.i18n.localize("PHASECLOCK.Calendar.OnlyGMEdit"));
      return;
    }
    const panel = this.element.querySelector("[data-day-panel]");
    if ( !panel || this.#selectedDay === null ) return;

    const calendar = phaseClockEngine.calendar;
    const selectedDate = dateFromAbsolute(calendar, this.#selectedDay);
    const specialDays = clone(phaseClockEngine.specialDays);
    const makeSpecial = panel.querySelector("[data-special-toggle]")?.checked === true;
    const specialId = panel.querySelector("[data-special-id]")?.value ?? "";
    const existingSpecialIndex = specialDays.findIndex(entry =>
      (specialId && entry.id === specialId) || compareSpecialToDate(entry, selectedDate));

    if ( makeSpecial ) {
      const name = panel.querySelector("[data-special-name]")?.value?.trim()
        || game.i18n.localize("PHASECLOCK.Calendar.SpecialDayFallback");
      const repeatYearly = panel.querySelector("[data-special-yearly]")?.checked !== false;
      const phases = this.#readSpecialPhases();
      if ( !phases.length ) {
        ui.notifications.warn(game.i18n.localize("PHASECLOCK.Calendar.SpecialNeedsPhase"));
        return;
      }
      const special = {
        id: existingSpecialIndex >= 0 ? specialDays[existingSpecialIndex].id : makeId("special"),
        name,
        month: selectedDate.month,
        day: selectedDate.day,
        year: repeatYearly ? null : selectedDate.year,
        repeatYearly,
        phases
      };
      if ( existingSpecialIndex >= 0 ) specialDays[existingSpecialIndex] = special;
      else specialDays.push(special);
    }
    else if ( existingSpecialIndex >= 0 ) {
      specialDays.splice(existingSpecialIndex, 1);
    }

    const eventData = this.#readEventForm(panel, selectedDate);
    if ( eventData === false ) return;
    const events = clone(phaseClockEngine.events);
    if ( eventData ) {
      if ( eventData.id ) {
        const existingIndex = events.findIndex(event => event.id === eventData.id);
        if ( existingIndex >= 0 ) {
          events[existingIndex] = {
            ...events[existingIndex],
            ...eventData,
            description: eventData.description,
            repeat: eventData.repeat
          };
        }
        else {
          events.push({
            ...eventData,
            id: eventData.id,
            fired: [],
            createdAt: Date.now()
          });
        }
      }
      else {
        events.push({
          ...eventData,
          id: makeId("event"),
          fired: [],
          createdAt: Date.now()
        });
      }
    }

    this.#saving = true;
    this.element.classList.add("pc-saving");
    try {
      await phaseClockEngine.saveSpecialDays(specialDays);
      if ( eventData ) await phaseClockEngine.saveEvents(events);
      panel.removeAttribute("data-editing");
      this.#eventDraft = null;
      this.#refreshAfterSave = false;
    }
    catch ( error ) {
      console.error("Phase Clock | Failed to save day", error);
      ui.notifications.error(error.message);
      return;
    }
    finally {
      this.#saving = false;
      this.element?.classList.remove("pc-saving");
    }
    await this.render();
  }

  static #onEditEvent(event, target) {
    if ( !game.user.isGM ) return;
    const id = target.dataset.eventId;
    if ( this.#desk ) return DeskDayEditor.open(this.#selectedDay, { eventId: id });
    const found = phaseClockEngine.events.find(entry => entry.id === id);
    if ( !found ) return;
    this.#eventDraft = clone(found);
    this.#dayPanelOpen = true;
    this.render();
  }

  static async #onDeleteEvent(event, target) {
    if ( !game.user.isGM ) return;
    const id = target.dataset.eventId;
    const found = phaseClockEngine.events.find(entry => entry.id === id);
    if ( !found ) return;
    const recurring = found.repeat?.type !== "none"
      ? game.i18n.localize("PHASECLOCK.Calendar.DeleteEventRecurring")
      : "";
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("PHASECLOCK.Calendar.DeleteEventTitle") },
      content: `<p>${game.i18n.format("PHASECLOCK.Calendar.DeleteEventConfirm", {
        name: escape(getEventLabel(found)),
        recurring
      })}</p>`,
      yes: {
        icon: "fa-solid fa-trash",
        label: game.i18n.localize("PHASECLOCK.Common.Delete")
      },
      no: {
        icon: "fa-solid fa-xmark",
        label: game.i18n.localize("PHASECLOCK.Common.Cancel")
      }
    });
    if ( !confirmed ) return;

    try {
      await phaseClockEngine.saveEvents(events => events.filter(entry => entry.id !== id));
      if ( this.#eventDraft?.id === id ) this.#eventDraft = null;
      this.render();
    }
    catch ( error ) {
      console.error("Phase Clock | Failed to delete event", error);
      ui.notifications.error(error.message);
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Rail actions                                                          */
  /* ---------------------------------------------------------------------- */

  static async #onJumpToSelected() {
    if ( this.#selectedDay === null ) {
      ui.notifications.info(game.i18n.localize("PHASECLOCK.Calendar.SelectDayFirst"));
      return;
    }
    if ( this.#moving ) return;
    const target = this.#selectedDay;
    this.#moving = true;
    if ( this.#desk ) {
      this.#popup = null;
      this.render();
    }
    try {
      await phaseClockEngine.jumpToDayStart(target);
    }
    catch ( error ) {
      console.error("Phase Clock | Failed to jump to day", error);
      ui.notifications.error(error.message);
    }
    finally {
      this.#moving = false;
      if ( this.#desk && this.rendered ) this.render();
    }
  }

  static #onOpenSettings() {
    import("./settings-app.mjs").then(({ PhaseClockSettingsApp }) => PhaseClockSettingsApp.open());
  }

  static #onOpenTheme() {
    import("./theme-app.mjs").then(({ PhaseClockThemeApp }) => PhaseClockThemeApp.open());
  }
}
