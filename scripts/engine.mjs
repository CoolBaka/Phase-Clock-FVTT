import {
  MODULE_ID,
  SETTINGS,
  SOCKET_CHANNEL,
  defaultCalendar,
  defaultEvents,
  defaultSpecialDays,
  defaultState,
  defaultTheme
} from "./constants.mjs";
import {
  absoluteFromParts,
  advanceToNextDay,
  asInteger,
  clone,
  dateFromAbsolute,
  dateFromParts,
  formatDateLong,
  formatDateShort,
  getDayProgress,
  getEventPhaseNames,
  getEventsForDate,
  getMoonView,
  getPhaseLayout,
  getSeasonForMonth,
  makeId,
  normalizeCalendar,
  normalizeEvents,
  normalizeSpecialDays,
  normalizeState,
  normalizeTheme,
  resolveMoonPhaseTarget,
  stepState
} from "./calendar-utils.mjs";
import { processAlarms } from "./alarms.mjs";
import { applyTheme } from "./theme.mjs";
import { getThemePreset, resolveThemePreset } from "./theme-presets.mjs";

const TIMEOUT_MS = 8000;

function sameState(a, b) {
  return Boolean(a && b) && (a.day === b.day) && (a.phase === b.phase);
}

/**
 * Reads and writes the Phase Clock world data, coordinates player requests
 * through a GM client, and notifies every open UI after a setting change.
 */
export class PhaseClockEngine {
  #lastState = null;
  #socketReady = false;
  #rpcPending = new Map();
  #lastReason = "external";
  #lastResolvedThemeKey = null;

  /* ---------------------------------------------------------------------- */
  /*  Raw settings                                                          */
  /* ---------------------------------------------------------------------- */

  get rawCalendar() {
    return game.settings.get(MODULE_ID, SETTINGS.CALENDAR);
  }

  get rawSpecialDays() {
    return game.settings.get(MODULE_ID, SETTINGS.SPECIAL_DAYS);
  }

  get rawEvents() {
    return game.settings.get(MODULE_ID, SETTINGS.EVENTS);
  }

  get rawState() {
    return game.settings.get(MODULE_ID, SETTINGS.STATE);
  }

  get storedTheme() {
    return normalizeTheme(game.settings.get(MODULE_ID, SETTINGS.THEME));
  }

  get forcedTheme() {
    const value = game.settings.get(MODULE_ID, SETTINGS.THEME_FOR_ALL);
    if ( !value || (typeof value !== "object") ) return null;
    return normalizeTheme(value);
  }

  get theme() {
    return resolveThemePreset(this.storedTheme, this.getCurrentSeason());
  }

  get calendar() {
    return normalizeCalendar(this.rawCalendar);
  }

  get specialDays() {
    return normalizeSpecialDays(this.rawSpecialDays, this.calendar);
  }

  get events() {
    return normalizeEvents(this.rawEvents, this.calendar);
  }

  get state() {
    return normalizeState(this.calendar, this.specialDays, this.rawState);
  }

  /* ---------------------------------------------------------------------- */
  /*  Snapshots and read-only API                                           */
  /* ---------------------------------------------------------------------- */

  getSnapshot() {
    const calendar = this.calendar;
    const specialDays = normalizeSpecialDays(this.rawSpecialDays, calendar);
    const events = normalizeEvents(this.rawEvents, calendar);
    const state = normalizeState(calendar, specialDays, this.rawState);
    const date = dateFromAbsolute(calendar, state.day);
    const layout = getPhaseLayout(calendar, specialDays, state.day);
    const current = layout.entries[state.phase] ?? layout.entries[0];
    const dayFraction = getDayProgress(calendar, specialDays, state, "center");
    const season = getSeasonForMonth(calendar, date.month);
    const special = specialDays.find(entry => {
      if ( entry.month !== date.month || entry.day !== date.day ) return false;
      return entry.repeatYearly !== false || entry.year === date.year;
    }) ?? null;

    return {
      calendar,
      specialDays,
      events,
      state,
      date,
      layout,
      phase: current.phase,
      phaseIndex: current.index,
      phases: layout.entries.map(entry => ({
        ...entry.phase,
        index: entry.index,
        active: entry.index === current.index,
        width: (entry.end - entry.start)
      })),
      special,
      season,
      dayFraction,
      dateLabel: formatDateShort(calendar, state.day),
      dateLong: formatDateLong(calendar, state.day),
      moons: calendar.moons.map(moon => getMoonView(moon, state.day, dayFraction)),
      eventsToday: getEventsForDate(calendar, events, date)
    };
  }

  getCurrentDate() {
    const snapshot = this.getSnapshot();
    return {
      ...snapshot.date,
      month: snapshot.date.month + 1,
      day: snapshot.date.day + 1,
      monthIndex: snapshot.date.month,
      dayIndex: snapshot.date.day,
      dateLabel: snapshot.dateLabel,
      dateLong: snapshot.dateLong,
      dayPhaseCount: snapshot.layout.phases.length,
      schedule: snapshot.layout.source,
      weeklySchedule: snapshot.layout.source === "weekday"
    };
  }

  getCurrentPhase() {
    const snapshot = this.getSnapshot();
    return {
      ...snapshot.phase,
      index: snapshot.phaseIndex,
      date: this.getCurrentDate(),
      dayPhases: this.getCurrentPhases()
    };
  }

  getCurrentPhases() {
    return this.getSnapshot().phases.map(phase => ({
      ...phase,
      current: phase.active
    }));
  }

  getCurrentSeason() {
    const season = this.getSnapshot().season;
    return season ? clone(season) : null;
  }

  getMoonPhases() {
    return this.getSnapshot().moons.map(moon => ({
      id: moon.id,
      name: moon.name,
      color: moon.color,
      cycleDays: moon.cycleDays,
      phase: moon.fraction,
      phaseIndex: moon.phaseIndex,
      phaseName: moon.phaseName,
      illumination: moon.illumination,
      illuminationPercent: moon.illuminationPercent
    }));
  }

  getCalendar() {
    return clone(this.calendar);
  }

  getSpecialDays() {
    return clone(this.specialDays);
  }

  getEvents() {
    const calendar = this.calendar;
    const specialDays = normalizeSpecialDays(this.rawSpecialDays, calendar);
    return clone(normalizeEvents(this.rawEvents, calendar)).map(event => {
      const date = dateFromAbsolute(calendar, absoluteFromParts(calendar, event.year, event.month, event.day));
      return {
        ...event,
        startDate: {
          year: date.year,
          month: date.month + 1,
          day: date.day + 1,
          monthIndex: date.month,
          dayIndex: date.day
        },
        phaseNames: getEventPhaseNames(calendar, specialDays, event, date.absoluteDay)
      };
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Lifecycle                                                             */
  /* ---------------------------------------------------------------------- */

  async init() {
    this.#lastState = this.state;
    this.#setupSocket();
    await this.#applyForcedTheme();
    this.applyCurrentTheme();
  }

  async #applyForcedTheme() {
    const forced = this.forcedTheme;
    if ( !forced ) return false;
    const current = this.storedTheme;
    if ( JSON.stringify(current) !== JSON.stringify(forced) ) {
      await game.settings.set(MODULE_ID, SETTINGS.THEME, forced);
    }
    this.#lastResolvedThemeKey = null;
    this.applyCurrentTheme();
    return true;
  }

  applyCurrentTheme() {
    const stored = this.storedTheme;
    const season = this.getCurrentSeason();
    const resolved = resolveThemePreset(stored, season);
    const key = `${resolved.preset}:${resolved.resolvedPreset}:${resolved.background}:${resolved.panel}:${resolved.accent}`;
    if ( key === this.#lastResolvedThemeKey ) return;
    this.#lastResolvedThemeKey = key;
    applyTheme(resolved, season);
  }

  /**
   * Called by the module-level updateSetting hook.
   */
  handleUpdateSetting(setting, changes, options, userId) {
    const prefix = `${MODULE_ID}.`;
    if ( setting.key === `${prefix}${SETTINGS.STATE}` ) {
      const next = this.state;
      const previous = this.#lastState;
      this.#lastState = next;
      if ( sameState(previous, next) ) return;

      this.#lastReason = options?.phaseClockReason ?? "external";
      Hooks.callAll("phaseClockStateChanged", {
        previous,
        current: next,
        reason: this.#lastReason,
        userId
      });
      this.applyCurrentTheme();

      if ( game.user.isGM ) this.#checkAlarms(next).catch(err => console.error(`${MODULE_ID} | Alarm check failed`, err));
      return;
    }

    if ( setting.key === `${prefix}${SETTINGS.THEME_FOR_ALL}` ) {
      this.#applyForcedTheme().catch(err => console.error(`${MODULE_ID} | Forced theme failed`, err));
      return;
    }

    if ( [SETTINGS.CALENDAR, SETTINGS.SPECIAL_DAYS, SETTINGS.EVENTS].includes(setting.key.slice(prefix.length)) ) {
      Hooks.callAll("phaseClockDataChanged", {
        type: setting.key.slice(prefix.length),
        userId
      });
      if ( setting.key === `${prefix}${SETTINGS.CALENDAR}` ) this.applyCurrentTheme();
    }
  }

  handleClientSettingChanged(key, value) {
    if ( key !== `${MODULE_ID}.${SETTINGS.THEME}` ) return;
    const theme = normalizeTheme(value);
    const season = this.getCurrentSeason();
    const resolved = resolveThemePreset(theme, season);
    this.#lastResolvedThemeKey = null;
    applyTheme(resolved, season);
    Hooks.callAll("phaseClockThemeChanged", { theme: resolved });
  }

  /* ---------------------------------------------------------------------- */
  /*  Public time API                                                       */
  /* ---------------------------------------------------------------------- */

  async advance(phases=1, options={}) {
    const count = Math.max(1, asInteger(phases, 1));
    if ( !game.user.isGM ) return this.#rpc("advance", { phases: count }, options);
    const current = this.state;
    const next = stepState(this.calendar, this.specialDays, current, count);
    await this.#writeState(next, "advance");
    return { ...next };
  }

  async reduce(phases=1, options={}) {
    const count = Math.max(1, asInteger(phases, 1));
    if ( !game.user.isGM ) return this.#rpc("reduce", { phases: count }, options);
    const current = this.state;
    const next = stepState(this.calendar, this.specialDays, current, -count);
    await this.#writeState(next, "reduce");
    return { ...next };
  }

  async nextDay(options={}) {
    if ( !game.user.isGM ) return this.#rpc("nextDay", {}, options);
    const next = advanceToNextDay(this.calendar, this.specialDays, this.state);
    await this.#writeState(next, "nextDay");
    return { ...next };
  }

  async jumpToDayStart(absoluteDay, options={}) {
    if ( !game.user.isGM ) return this.#rpc("jumpToDayStart", { absoluteDay }, options);
    const next = normalizeState(this.calendar, this.specialDays, {
      day: asInteger(absoluteDay, this.state.day),
      phase: 0
    });
    await this.#writeState(next, "jumpToDayStart");
    return { ...next };
  }

  async setTime({ year, month, day, phase=0, absoluteDay=null } = {}, options={}) {
    if ( !game.user.isGM ) return this.#rpc("setTime", { year, month, day, phase, absoluteDay }, options);
    const calendar = this.calendar;
    const hasAbsoluteDay = absoluteDay !== null && absoluteDay !== undefined && absoluteDay !== "";
    const targetDay = hasAbsoluteDay
      ? asInteger(absoluteDay, 0)
      : absoluteFromParts(calendar, asInteger(year, calendar.startYear), Math.max(0, asInteger(month, 1) - 1),
        Math.max(0, asInteger(day, 1) - 1));
    const next = normalizeState(calendar, this.specialDays, { day: targetDay, phase: asInteger(phase, 0) });
    await this.#writeState(next, "setTime");
    return { ...next };
  }

  /* ---------------------------------------------------------------------- */
  /*  Events API                                                            */
  /* ---------------------------------------------------------------------- */

  async addEvent(input={}, options={}) {
    if ( !game.user.isGM ) return this.#rpc("addEvent", input, options);
    return this.#performAddEvent(input);
  }

  /* ---------------------------------------------------------------------- */
  /*  Moon API                                                              */
  /* ---------------------------------------------------------------------- */

  async setMoonPhase(moonId, phase, options={}) {
    if ( !game.user.isGM ) return this.#rpc("setMoonPhase", { moonId, phase }, options);
    return this.#performSetMoonPhase(moonId, phase);
  }

  /* ---------------------------------------------------------------------- */
  /*  Mutation implementations                                              */
  /* ---------------------------------------------------------------------- */

  async #writeState(next, reason) {
    const normalized = normalizeState(this.calendar, this.specialDays, next);
    if ( sameState(this.#lastState, normalized) ) return normalized;
    await game.settings.set(MODULE_ID, SETTINGS.STATE, normalized, { phaseClockReason: reason });
    return normalized;
  }

  async #performAddEvent(input) {
    const calendar = this.calendar;
    const specialDays = this.specialDays;
    let date;
    const hasAbsoluteDay = input.absoluteDay !== null && input.absoluteDay !== undefined && input.absoluteDay !== "";
    if ( hasAbsoluteDay ) {
      date = dateFromAbsolute(calendar, asInteger(input.absoluteDay, this.state.day));
    }
    else {
      date = dateFromParts(
        calendar,
        asInteger(input.year, dateFromAbsolute(calendar, this.state.day).year),
        Math.max(0, asInteger(input.month, 1) - 1),
        Math.max(0, asInteger(input.day, 1) - 1)
      );
    }

    const layout = getPhaseLayout(calendar, specialDays, date.absoluteDay);
    const requestedPhases = Array.isArray(input.phases) ? input.phases : [];
    const phaseIds = requestedPhases.map(value => {
      if ( typeof value === "number" ) return layout.phases[value]?.id;
      const wanted = String(value);
      const matched = layout.phases.find(phase =>
        phase.id === wanted || phase.name.toLowerCase() === wanted.toLowerCase());
      return matched?.id;
    }).filter(Boolean);
    if ( !phaseIds.length ) phaseIds.push(layout.phases[0].id);

    let repeat = { type: "none", interval: 1 };
    if ( input.repeat && typeof input.repeat === "object" ) {
      repeat.type = ["none", "days", "weekly", "monthly", "yearly"].includes(input.repeat.type)
        ? input.repeat.type : "none";
      repeat.interval = Math.max(1, asInteger(input.repeat.interval, 1));
    }
    else if ( typeof input.repeat === "string" ) {
      const value = input.repeat.toLowerCase();
      if ( ["daily", "days", "weekly", "monthly", "yearly"].includes(value) ) {
        repeat.type = value === "daily" ? "days" : value;
      }
    }
    else if ( input.repeatable === true ) {
      repeat.type = ["days", "weekly", "monthly", "yearly"].includes(input.repeatType)
        ? input.repeatType : "yearly";
      repeat.interval = Math.max(1, asInteger(input.repeatEvery, 1));
    }

    const events = normalizeEvents(this.rawEvents, calendar);
    const name = String(input.name ?? "").trim();
    const event = {
      id: input.id || makeId("event"),
      year: date.year,
      month: date.month,
      day: date.day,
      name,
      description: String(input.description ?? "").trim() || name
        || game.i18n.localize("PHASECLOCK.Calendar.EventFallback"),
      phases: phaseIds,
      alarm: input.alarm === true,
      repeat,
      fired: [],
      createdAt: Date.now()
    };
    events.push(event);
    await game.settings.set(MODULE_ID, SETTINGS.EVENTS, events);
    return clone({
      ...event,
      startDate: {
        year: date.year,
        month: date.month + 1,
        day: date.day + 1,
        monthIndex: date.month,
        dayIndex: date.day
      }
    });
  }

  async #performSetMoonPhase(moonRef, phaseInput) {
    const calendar = clone(this.calendar);
    const target = resolveMoonPhaseTarget(phaseInput);
    if ( target === null ) {
      throw new Error(game.i18n.localize("PHASECLOCK.Notifications.InvalidMoonPhase"));
    }

    const wanted = String(moonRef ?? "").trim().toLowerCase();
    const moon = calendar.moons.find(entry =>
      entry.id.toLowerCase() === wanted || entry.name.toLowerCase() === wanted);
    if ( !moon ) {
      throw new Error(game.i18n.format("PHASECLOCK.Notifications.MoonNotFound", { moon: moonRef }));
    }

    const snapshot = this.getSnapshot();
    const base = ((snapshot.state.day + snapshot.dayFraction) / moon.cycleDays);
    moon.offset = ((target - base) % 1 + 1) % 1;
    await game.settings.set(MODULE_ID, SETTINGS.CALENDAR, calendar);
    const updated = this.calendar.moons.find(entry => entry.id === moon.id);
    const view = getMoonView(updated, snapshot.state.day, snapshot.dayFraction);
    return {
      id: view.id,
      name: view.name,
      color: view.color,
      cycleDays: view.cycleDays,
      phase: view.fraction,
      phaseIndex: view.phaseIndex,
      phaseName: view.phaseName,
      illumination: view.illumination,
      illuminationPercent: view.illuminationPercent
    };
  }

  /* ---------------------------------------------------------------------- */
  /*  Alarm delivery                                                        */
  /* ---------------------------------------------------------------------- */

  async #checkAlarms(state) {
    const calendar = this.calendar;
    const specialDays = this.specialDays;
    const events = normalizeEvents(this.rawEvents, calendar);
    if ( !events.some(event => event.alarm) ) return;
    const date = dateFromAbsolute(calendar, state.day);
    const fired = await processAlarms({
      calendar,
      specialDays,
      events,
      state,
      date,
      saveEvents: async updated => {
        await game.settings.set(MODULE_ID, SETTINGS.EVENTS, updated);
      }
    });
    if ( fired.length ) Hooks.callAll("phaseClockAlarmsFired", fired);
  }

  /* ---------------------------------------------------------------------- */
  /*  Request bridge for players                                            */
  /* ---------------------------------------------------------------------- */

  #setupSocket() {
    if ( this.#socketReady ) return;
    this.#socketReady = true;
    game.socket.on(SOCKET_CHANNEL, message => {
      if ( !message || (typeof message !== "object") ) return;

      if ( message.type === "rpc" && game.user.isGM ) {
        if ( message.requesterId === game.user.id ) return;
        this.#handleRpcRequest(message).catch(err => console.error(`${MODULE_ID} | RPC failed`, err));
        return;
      }

      if ( message.type === "rpc-result" && message.targetUserId === game.user.id ) {
        const pending = this.#rpcPending.get(message.requestId);
        if ( !pending ) return;
        clearTimeout(pending.timeout);
        this.#rpcPending.delete(message.requestId);
        if ( message.ok ) pending.resolve(message.result);
        else pending.reject(new Error(message.error
          || game.i18n.localize("PHASECLOCK.Notifications.RequestFailed")));
        return;
      }

      if ( message.type === "theme" && message.theme ) {
        const sender = game.users.get(message.senderId);
        if ( !sender?.isGM ) return;
        this.#receiveTheme(message.theme).catch(err => console.error(`${MODULE_ID} | Theme update failed`, err));
      }
    });
  }

  async #receiveTheme(rawTheme) {
    const normalized = normalizeTheme(rawTheme);
    await game.settings.set(MODULE_ID, SETTINGS.THEME, normalized);
    this.#lastResolvedThemeKey = null;
    this.applyCurrentTheme();
  }

  async #handleRpcRequest(message) {
    const allowed = ["advance", "reduce", "nextDay", "jumpToDayStart", "setTime", "addEvent", "setMoonPhase"];
    let response;
    try {
      if ( !allowed.includes(message.action) ) {
        throw new Error(game.i18n.localize("PHASECLOCK.Notifications.UnsupportedAction"));
      }
      response = { type: "rpc-result", requestId: message.requestId, targetUserId: message.requesterId, ok: true, result: null };
      switch ( message.action ) {
        case "advance":
          response.result = await this.advance(Math.max(1, asInteger(message.payload?.phases, 1)));
          break;
        case "reduce":
          response.result = await this.reduce(Math.max(1, asInteger(message.payload?.phases, 1)));
          break;
        case "nextDay":
          response.result = await this.nextDay();
          break;
        case "jumpToDayStart":
          response.result = await this.jumpToDayStart(asInteger(message.payload?.absoluteDay, this.state.day));
          break;
        case "setTime":
          response.result = await this.setTime(message.payload ?? {});
          break;
        case "addEvent":
          response.result = await this.#performAddEvent(message.payload ?? {});
          break;
        case "setMoonPhase":
          response.result = await this.#performSetMoonPhase(message.payload?.moonId, message.payload?.phase);
          break;
      }
    }
    catch ( error ) {
      response = {
        type: "rpc-result",
        requestId: message.requestId,
        targetUserId: message.requesterId,
        ok: false,
        error: error.message
      };
    }
    game.socket.emit(SOCKET_CHANNEL, response);
  }

  #rpc(action, payload, options={}) {
    if ( !game.users.some(user => user.isGM && user.active) ) {
      return Promise.reject(new Error(game.i18n.localize("PHASECLOCK.Notifications.NoActiveGM")));
    }
    const requestId = foundry.utils.randomID();
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.#rpcPending.delete(requestId);
        reject(new Error(game.i18n.localize("PHASECLOCK.Notifications.GMTimeout")));
      }, TIMEOUT_MS);
      this.#rpcPending.set(requestId, { resolve, reject, timeout });
      game.socket.emit(SOCKET_CHANNEL, {
        type: "rpc",
        requestId,
        requesterId: game.user.id,
        action,
        payload
      });
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Settings helpers used by the settings app                             */
  /* ---------------------------------------------------------------------- */

  async saveCalendar(calendar) {
    if ( !game.user.isGM ) {
      throw new Error(game.i18n.localize("PHASECLOCK.Notifications.OnlyGMCalendar"));
    }
    await game.settings.set(MODULE_ID, SETTINGS.CALENDAR, normalizeCalendar(calendar));
  }

  async saveSpecialDays(specialDays) {
    if ( !game.user.isGM ) {
      throw new Error(game.i18n.localize("PHASECLOCK.Notifications.OnlyGMSpecialDays"));
    }
    await game.settings.set(MODULE_ID, SETTINGS.SPECIAL_DAYS,
      normalizeSpecialDays(specialDays, this.calendar));
  }

  async saveEvents(events) {
    if ( !game.user.isGM ) {
      throw new Error(game.i18n.localize("PHASECLOCK.Notifications.OnlyGMEvents"));
    }
    await game.settings.set(MODULE_ID, SETTINGS.EVENTS, normalizeEvents(events, this.calendar));
  }

  async saveTheme(theme) {
    let source = theme;
    if ( typeof theme === "string" ) {
      if ( theme === "seasons-auto" ) source = { preset: "seasons-auto" };
      else if ( theme === "custom" ) source = { ...this.storedTheme, preset: "custom" };
      else {
        source = getThemePreset(theme);
        if ( !source ) {
          throw new Error(game.i18n.format("PHASECLOCK.Notifications.PresetNotFound", { preset: theme }));
        }
      }
    }
    const normalized = normalizeTheme(source);
    await game.settings.set(MODULE_ID, SETTINGS.THEME, normalized);
    this.#lastResolvedThemeKey = null;
    this.applyCurrentTheme();
    return normalized;
  }

  getTheme() {
    return clone(this.storedTheme);
  }

  getResolvedTheme() {
    return clone(this.theme);
  }

  /**
   * Save a theme for this client and broadcast it to every connected client.
   * The theme is also stored as a world setting, so clients that connect later
   * receive the GM's choice on join. Players may still customize their local
   * theme until the next time they connect.
   */
  async setThemeForAll(theme) {
    if ( !game.user.isGM ) {
      throw new Error(game.i18n.localize("PHASECLOCK.Notifications.OnlyGMThemeAll"));
    }
    const normalized = await this.saveTheme(theme);
    await game.settings.set(MODULE_ID, SETTINGS.THEME_FOR_ALL, normalized);
    game.socket.emit(SOCKET_CHANNEL, {
      type: "theme",
      theme: normalized,
      senderId: game.user.id
    });
    return normalized;
  }

  async clearThemeForAll() {
    if ( !game.user.isGM ) {
      throw new Error(game.i18n.localize("PHASECLOCK.Notifications.OnlyGMThemeAll"));
    }
    await game.settings.set(MODULE_ID, SETTINGS.THEME_FOR_ALL, null);
  }

  async resetTheme({ broadcast=false } = {}) {
    const theme = defaultTheme();
    if ( broadcast ) return this.setThemeForAll(theme);
    await game.settings.set(MODULE_ID, SETTINGS.THEME, theme);
    this.#lastResolvedThemeKey = null;
    this.applyCurrentTheme();
    return theme;
  }

  async resetThemeForAll() {
    return this.setThemeForAll(defaultTheme());
  }

  async resetCalendarDefaults() {
    if ( !game.user.isGM ) {
      throw new Error(game.i18n.localize("PHASECLOCK.Notifications.OnlyGMResetCalendar"));
    }
    await game.settings.set(MODULE_ID, SETTINGS.CALENDAR, defaultCalendar());
    await game.settings.set(MODULE_ID, SETTINGS.SPECIAL_DAYS, defaultSpecialDays());
    await game.settings.set(MODULE_ID, SETTINGS.EVENTS, defaultEvents());
    await game.settings.set(MODULE_ID, SETTINGS.STATE, defaultState());
  }
}

export const phaseClockEngine = new PhaseClockEngine();
