import {
  MODULE_ID,
  SETTINGS,
  SOCKET_CHANNEL,
  TIME_PERMISSIONS,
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
  getEventStartAbsolute,
  getEventsForDate,
  getMoonView,
  getMonthDays,
  getPhaseLayout,
  getSeasonForMonth,
  getSpecialDayForDate,
  makeId,
  normalizeCalendar,
  normalizeEvents,
  normalizeSpecialDays,
  normalizeState,
  normalizeTheme,
  resolveMoonPhaseTarget,
  stepState
} from "./calendar-utils.mjs";
import { mergeFiredMarkers, processAlarms } from "./alarms.mjs";
import { applyTheme } from "./theme.mjs";
import { getThemePreset, resolveThemePreset } from "./theme-presets.mjs";

const TIMEOUT_MS = 8000;
const APPROVAL_TIMEOUT_MS = 120000;

// Keep explicit GM decisions distinct from network and settings failures.
export class TimeChangeDenied extends Error {
  constructor() {
    super(game.i18n.localize("PHASECLOCK.Permissions.Denied"));
  }
}

function sameState(a, b) {
  return Boolean(a && b) && (a.day === b.day) && (a.phase === b.phase);
}

function eventStartDate({ year, month, day }) {
  return { year, month: month + 1, day: day + 1, monthIndex: month, dayIndex: day };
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
  #alarmQueue = Promise.resolve();
  #eventQueue = Promise.resolve();

  /*
   * Normalized world data is immutable until the matching setting changes.
   * Keeping it here avoids rebuilding the calendar, events, state, and the
   * complete snapshot for every small getter and every render.
   */
  #cache = {
    calendarRaw: undefined,
    calendar: null,
    specialDaysRaw: undefined,
    specialDaysCalendar: null,
    specialDays: null,
    eventsRaw: undefined,
    eventsCalendar: null,
    events: null,
    stateRaw: undefined,
    stateCalendar: null,
    stateSpecialDays: null,
    state: null,
    storedThemeSignature: undefined,
    storedTheme: null,
    forcedThemeRaw: undefined,
    forcedTheme: undefined,
    resolvedThemeStored: null,
    resolvedThemeSeason: undefined,
    resolvedTheme: null,
    snapshot: null
  };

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
    const raw = game.settings.get(MODULE_ID, SETTINGS.THEME);
    const signature = (raw && typeof raw === "object") ? JSON.stringify(raw) : String(raw);
    const cache = this.#cache;
    if ( !cache.storedTheme || signature !== cache.storedThemeSignature ) {
      cache.storedThemeSignature = signature;
      cache.storedTheme = normalizeTheme(raw);
    }
    return cache.storedTheme;
  }

  get forcedTheme() {
    const raw = game.settings.get(MODULE_ID, SETTINGS.THEME_FOR_ALL);
    const cache = this.#cache;
    if ( cache.forcedTheme === undefined || raw !== cache.forcedThemeRaw ) {
      cache.forcedThemeRaw = raw;
      cache.forcedTheme = (raw && typeof raw === "object") ? normalizeTheme(raw) : null;
    }
    return cache.forcedTheme;
  }

  get theme() {
    const stored = this.storedTheme;
    const season = this.#currentSeason();
    const seasonKey = season
      ? `${season.id}:${season.themeSeason ?? ""}:${season.name ?? ""}`
      : "";
    const cache = this.#cache;
    if ( cache.resolvedTheme
      && cache.resolvedThemeStored === stored
      && cache.resolvedThemeSeason === seasonKey ) {
      return cache.resolvedTheme;
    }
    cache.resolvedThemeStored = stored;
    cache.resolvedThemeSeason = seasonKey;
    cache.resolvedTheme = resolveThemePreset(stored, season);
    return cache.resolvedTheme;
  }

  get calendar() {
    const raw = this.rawCalendar;
    const cache = this.#cache;
    if ( !cache.calendar || raw !== cache.calendarRaw ) {
      cache.calendarRaw = raw;
      cache.calendar = normalizeCalendar(raw);
    }
    return cache.calendar;
  }

  get specialDays() {
    const raw = this.rawSpecialDays;
    const calendar = this.calendar;
    const cache = this.#cache;
    if ( !cache.specialDays
      || raw !== cache.specialDaysRaw
      || calendar !== cache.specialDaysCalendar ) {
      cache.specialDaysRaw = raw;
      cache.specialDaysCalendar = calendar;
      cache.specialDays = normalizeSpecialDays(raw, calendar);
    }
    return cache.specialDays;
  }

  get events() {
    const raw = this.rawEvents;
    const calendar = this.calendar;
    const cache = this.#cache;
    if ( !cache.events || raw !== cache.eventsRaw || calendar !== cache.eventsCalendar ) {
      cache.eventsRaw = raw;
      cache.eventsCalendar = calendar;
      cache.events = normalizeEvents(raw, calendar);
    }
    return cache.events;
  }

  get state() {
    const raw = this.rawState;
    const calendar = this.calendar;
    const specialDays = this.specialDays;
    const cache = this.#cache;
    if ( !cache.state
      || raw !== cache.stateRaw
      || calendar !== cache.stateCalendar
      || specialDays !== cache.stateSpecialDays ) {
      cache.stateRaw = raw;
      cache.stateCalendar = calendar;
      cache.stateSpecialDays = specialDays;
      cache.state = normalizeState(calendar, specialDays, raw);
    }
    return cache.state;
  }

  get timePermission() {
    const value = game.settings.get(MODULE_ID, SETTINGS.TIME_PERMISSION);
    return TIME_PERMISSIONS.includes(value) ? value : "all";
  }

  /* ---------------------------------------------------------------------- */
  /*  Event mutation queue                                                  */
  /* ---------------------------------------------------------------------- */

  #readLatestEvents() {
    return normalizeEvents(game.settings.get(MODULE_ID, SETTINGS.EVENTS), this.calendar);
  }

  /**
   * Serialize every event write so alarm markers, new events, edits, and
   * deletions cannot overwrite each other. The queue keeps running after a
   * failed operation so one rejected write does not block later ones.
   */
  #queueEventWrite(operation) {
    const run = () => operation();
    const queued = this.#eventQueue.then(run, run);
    this.#eventQueue = queued.then(() => undefined, () => undefined);
    return queued;
  }

  /* ---------------------------------------------------------------------- */
  /*  Cache invalidation                                                    */
  /* ---------------------------------------------------------------------- */

  #invalidateCalendar() {
    const cache = this.#cache;
    cache.calendar = null;
    cache.specialDays = null;
    cache.events = null;
    cache.state = null;
    cache.snapshot = null;
    cache.resolvedTheme = null;
  }

  #invalidateSpecialDays() {
    const cache = this.#cache;
    cache.specialDays = null;
    cache.state = null;
    cache.snapshot = null;
  }

  #invalidateEvents() {
    const cache = this.#cache;
    cache.events = null;
    cache.snapshot = null;
  }

  #invalidateState() {
    const cache = this.#cache;
    cache.state = null;
    cache.snapshot = null;
  }

  #invalidateStoredTheme() {
    const cache = this.#cache;
    cache.storedTheme = null;
    cache.resolvedTheme = null;
  }

  /* ---------------------------------------------------------------------- */
  /*  Snapshots and read-only API                                           */
  /* ---------------------------------------------------------------------- */

  getSnapshot() {
    const calendar = this.calendar;
    const specialDays = this.specialDays;
    const events = this.events;
    const state = this.state;
    const cache = this.#cache;
    if ( cache.snapshot
      && cache.snapshot.calendar === calendar
      && cache.snapshot.specialDays === specialDays
      && cache.snapshot.events === events
      && cache.snapshot.state === state ) {
      return cache.snapshot;
    }

    const date = dateFromAbsolute(calendar, state.day);
    const layout = getPhaseLayout(calendar, specialDays, state.day);
    const current = layout.entries[state.phase] ?? layout.entries[0];
    const dayFraction = getDayProgress(calendar, specialDays, state, "center");
    const season = getSeasonForMonth(calendar, date.month);
    const special = getSpecialDayForDate(calendar, specialDays, date);

    cache.snapshot = {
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
    return cache.snapshot;
  }

  #currentSeason() {
    const state = this.state;
    const calendar = this.calendar;
    const date = dateFromAbsolute(calendar, state.day);
    return getSeasonForMonth(calendar, date.month);
  }

  #dateApi(snapshot) {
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

  getCurrentDate() {
    return this.#dateApi(this.getSnapshot());
  }

  getCurrentPhase() {
    const snapshot = this.getSnapshot();
    return {
      ...snapshot.phase,
      index: snapshot.phaseIndex,
      date: this.#dateApi(snapshot),
      dayPhases: snapshot.phases.map(phase => ({
        ...phase,
        current: phase.active
      }))
    };
  }

  getCurrentPhases() {
    return this.getSnapshot().phases.map(phase => ({
      ...phase,
      current: phase.active
    }));
  }

  /** Number of phases used by a specific absolute day. */
  getPhaseCountForDay(absoluteDay) {
    const layout = getPhaseLayout(
      this.calendar,
      this.specialDays,
      asInteger(absoluteDay, this.state.day)
    );
    return layout.phases.length;
  }

  getCurrentSeason() {
    const season = this.#currentSeason();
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
    const specialDays = this.specialDays;
    return clone(this.events).map(event => {
      const start = getEventStartAbsolute(calendar, event);
      return {
        ...event,
        startDate: eventStartDate(event),
        phaseNames: start === null ? [] : getEventPhaseNames(calendar, specialDays, event, start)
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
      this.#invalidateStoredTheme();
    }
    this.#lastResolvedThemeKey = null;
    this.applyCurrentTheme();
    return true;
  }

  applyCurrentTheme() {
    const season = this.#currentSeason();
    const resolved = this.theme;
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
    if ( !setting.key?.startsWith(prefix) ) return;
    if ( setting.key === `${prefix}${SETTINGS.STATE}` ) {
      this.#invalidateState();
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

      if ( game.user.isGM ) {
        const designatedGM = game.users.activeGM;
        if ( !designatedGM || designatedGM.id === game.user.id ) {
          this.#queueAlarmCheck(previous, next);
        }
      }
      return;
    }

    if ( setting.key === `${prefix}${SETTINGS.THEME_FOR_ALL}` ) {
      this.#cache.forcedTheme = undefined;
      this.#applyForcedTheme().catch(err => console.error(`${MODULE_ID} | Forced theme failed`, err));
      return;
    }

    const dataKey = setting.key.slice(prefix.length);
    if ( [SETTINGS.CALENDAR, SETTINGS.SPECIAL_DAYS, SETTINGS.EVENTS].includes(dataKey) ) {
      if ( dataKey === SETTINGS.CALENDAR ) {
        this.#invalidateCalendar();
        this.#lastState = this.state;
      }
      else if ( dataKey === SETTINGS.SPECIAL_DAYS ) {
        this.#invalidateSpecialDays();
        this.#lastState = this.state;
      }
      else {
        this.#invalidateEvents();
      }
      Hooks.callAll("phaseClockDataChanged", {
        type: dataKey,
        userId
      });
      if ( dataKey === SETTINGS.CALENDAR ) this.applyCurrentTheme();
    }
  }

  handleClientSettingChanged(key) {
    if ( key !== `${MODULE_ID}.${SETTINGS.THEME}` ) return;
    this.#invalidateStoredTheme();
    const theme = this.theme;
    const season = this.#currentSeason();
    this.#lastResolvedThemeKey = null;
    applyTheme(theme, season);
    Hooks.callAll("phaseClockThemeChanged", { theme });
  }

  /* ---------------------------------------------------------------------- */
  /*  Public time API                                                       */
  /* ---------------------------------------------------------------------- */

  canChangeTime(user=game.user) {
    if ( user?.isGM ) return true;
    const permission = this.timePermission;
    if ( permission === "all" ) return true;
    if ( permission === "trusted" ) {
      const trustedRole = globalThis.CONST?.USER_ROLES?.TRUSTED ?? 2;
      return Number(user?.role ?? 0) >= trustedRole;
    }
    return false;
  }

  #resolveTimeTarget({ year, month, day, phase=0, absoluteDay=null }={}) {
    const calendar = this.calendar;
    const hasAbsoluteDay = absoluteDay !== null && absoluteDay !== undefined && absoluteDay !== "";
    const targetDay = hasAbsoluteDay
      ? asInteger(absoluteDay, 0)
      : absoluteFromParts(calendar, asInteger(year, calendar.startYear),
        Math.max(0, asInteger(month, 1) - 1), Math.max(0, asInteger(day, 1) - 1));
    return normalizeState(calendar, this.specialDays, {
      day: targetDay,
      phase: asInteger(phase, 0)
    });
  }

  async #commitTime(next, reason, options={}) {
    const normalized = normalizeState(this.calendar, this.specialDays, next);
    if ( game.user.isGM ) return this.#writeState(normalized, reason);

    const payload = { absoluteDay: normalized.day, phase: normalized.phase };
    if ( this.canChangeTime(game.user) ) return this.#rpc("setTime", payload, options);
    return this.#rpc("requestTime", payload, {
      ...options,
      timeout: Math.max(Number(options.timeout) || 0, APPROVAL_TIMEOUT_MS)
    });
  }

  #phaseStepTarget(phases, direction=1) {
    const count = asInteger(phases, 1) * direction;
    if ( !count ) return null;
    return {
      next: stepState(this.calendar, this.specialDays, this.state, count),
      reason: count > 0 ? "advance" : "reduce"
    };
  }

  async advance(phases=1, options={}) {
    const target = this.#phaseStepTarget(phases, 1);
    if ( !target ) return { ...this.state };
    return this.#commitTime(target.next, target.reason, options);
  }

  async reduce(phases=1, options={}) {
    const target = this.#phaseStepTarget(phases, -1);
    if ( !target ) return { ...this.state };
    return this.#commitTime(target.next, target.reason, options);
  }

  async nextDay(options={}) {
    const next = advanceToNextDay(this.calendar, this.specialDays, this.state);
    return this.#commitTime(next, "nextDay", options);
  }

  async jumpToDayStart(absoluteDay, options={}) {
    const next = normalizeState(this.calendar, this.specialDays, {
      day: asInteger(absoluteDay, this.state.day),
      phase: 0
    });
    return this.#commitTime(next, "jumpToDayStart", options);
  }

  async setTime(data={}, options={}) {
    const next = this.#resolveTimeTarget(data);
    return this.#commitTime(next, "setTime", options);
  }

  /* ---------------------------------------------------------------------- */
  /*  Events API                                                            */
  /* ---------------------------------------------------------------------- */

  async addEvent(input={}, options={}) {
    if ( !game.user.isGM ) return this.#rpc("addEvent", input, options);
    return this.#queueEventWrite(() => this.#performAddEvent(input));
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
    this.#invalidateState();
    return normalized;
  }

  async #performAddEvent(input) {
    const calendar = this.calendar;
    const specialDays = this.specialDays;
    const invalidDate = () => new RangeError(game.i18n.localize("PHASECLOCK.Notifications.InvalidEventDate"));
    let date;
    const hasAbsoluteDay = input.absoluteDay !== null && input.absoluteDay !== undefined && input.absoluteDay !== "";
    if ( hasAbsoluteDay ) {
      const absoluteDay = Number(input.absoluteDay);
      if ( !Number.isSafeInteger(absoluteDay) ) throw invalidDate();
      date = dateFromAbsolute(calendar, absoluteDay);
    }
    else {
      // Unlike a date picker, an API call must not silently schedule an
      // event on a different day. Omitted components retain their defaults.
      const year = Number(input.year ?? dateFromAbsolute(calendar, this.state.day).year);
      const month = Number(input.month ?? 1) - 1;
      const day = Number(input.day ?? 1) - 1;
      if ( ![year, month, day].every(Number.isSafeInteger) || !calendar.months[month]
        || day < 0 || day >= getMonthDays(calendar, month, year) ) throw invalidDate();
      date = dateFromParts(calendar, year, month, day);
      if ( !Number.isSafeInteger(date.absoluteDay) ) throw invalidDate();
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

    const events = this.#readLatestEvents();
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
    // Resolve duplicate and noncanonical ids before returning the new record.
    const saved = normalizeEvents([...events, event], calendar);
    await game.settings.set(MODULE_ID, SETTINGS.EVENTS, saved);
    this.#invalidateEvents();
    return clone({ ...saved.at(-1), startDate: eventStartDate(date) });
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
    this.#invalidateCalendar();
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

  #queueAlarmCheck(previous, current) {
    const run = () => this.#checkAlarms(previous, current)
      .catch(err => console.error(`${MODULE_ID} | Alarm check failed`, err));
    this.#alarmQueue = this.#alarmQueue.then(run, run);
    return this.#alarmQueue;
  }

  async #checkAlarms(previous, current) {
    const events = this.events;
    if ( !events.some(event => event.alarm) ) return;
    const result = await processAlarms({
      calendar: this.calendar,
      specialDays: this.specialDays,
      events,
      previous,
      current,
      markFired: fired => this.#markAlarmsFired(fired)
    });
    if ( result.fired.length ) Hooks.callAll("phaseClockAlarmsFired", result.fired);
  }

  /**
   * Save delivered alarm keys without replacing the event list. The latest
   * world data is read again inside the event queue, so edits or deletions
   * made while chat cards were being posted are preserved.
   */
  async #markAlarmsFired(firedItems) {
    return this.#queueEventWrite(async () => {
      const latest = this.#readLatestEvents();
      const { events, changed } = mergeFiredMarkers(latest, firedItems);
      if ( changed ) await game.settings.set(MODULE_ID, SETTINGS.EVENTS, events);
      this.#invalidateEvents();
      return changed;
    });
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
        if ( message.targetUserId && message.targetUserId !== game.user.id ) return;
        this.#handleRpcRequest(message).catch(err => console.error(`${MODULE_ID} | RPC failed`, err));
        return;
      }

      if ( message.type === "rpc-result" && message.targetUserId === game.user.id ) {
        const pending = this.#rpcPending.get(message.requestId);
        if ( !pending ) return;
        clearTimeout(pending.timeout);
        this.#rpcPending.delete(message.requestId);
        if ( message.ok ) pending.resolve(message.result);
        else if ( message.denied ) pending.reject(new TimeChangeDenied());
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
    this.#invalidateStoredTheme();
    this.#lastResolvedThemeKey = null;
    this.applyCurrentTheme();
  }

  async #handleRpcRequest(message) {
    const allowed = ["advance", "reduce", "nextDay", "jumpToDayStart", "setTime",
      "requestTime", "addEvent", "setMoonPhase"];
    let response;
    try {
      if ( !allowed.includes(message.action) ) {
        throw new Error(game.i18n.localize("PHASECLOCK.Notifications.UnsupportedAction"));
      }
      const requester = game.users.get(message.requesterId);
      // An unresolved player must never fall back to canChangeTime()'s
      // default user, which on the receiving client is the GM.
      if ( !requester || requester.active === false ) {
        throw new Error(game.i18n.localize("PHASECLOCK.Notifications.RequestFailed"));
      }
      response = { type: "rpc-result", requestId: message.requestId, targetUserId: message.requesterId, ok: true, result: null };
      switch ( message.action ) {
        case "advance": {
          const target = this.#phaseStepTarget(message.payload?.phases, 1);
          if ( !target ) {
            response.result = { ...this.state };
            break;
          }
          response.result = await this.#handleRemoteTimeChange(requester, target.next, target.reason);
          break;
        }
        case "reduce": {
          const target = this.#phaseStepTarget(message.payload?.phases, -1);
          if ( !target ) {
            response.result = { ...this.state };
            break;
          }
          response.result = await this.#handleRemoteTimeChange(requester, target.next, target.reason);
          break;
        }
        case "nextDay": {
          const next = advanceToNextDay(this.calendar, this.specialDays, this.state);
          response.result = await this.#handleRemoteTimeChange(requester, next, "nextDay");
          break;
        }
        case "jumpToDayStart": {
          const next = normalizeState(this.calendar, this.specialDays, {
            day: asInteger(message.payload?.absoluteDay, this.state.day),
            phase: 0
          });
          response.result = await this.#handleRemoteTimeChange(requester, next, "jumpToDayStart");
          break;
        }
        case "setTime": {
          const next = this.#resolveTimeTarget(message.payload ?? {});
          response.result = await this.#handleRemoteTimeChange(requester, next, "setTime");
          break;
        }
        case "requestTime": {
          const next = this.#resolveTimeTarget(message.payload ?? {});
          response.result = await this.#handleRemoteTimeChange(requester, next, "setTime", true);
          break;
        }
        case "addEvent":
          response.result = await this.addEvent(message.payload ?? {});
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
        denied: error instanceof TimeChangeDenied,
        error: error.message
      };
    }
    game.socket.emit(SOCKET_CHANNEL, response);
  }

  async #handleRemoteTimeChange(requester, next, reason, forceApproval=false) {
    const normalized = normalizeState(this.calendar, this.specialDays, next);
    if ( !forceApproval && this.canChangeTime(requester) ) {
      return this.#writeState(normalized, reason);
    }
    const approved = await this.#requestTimeApproval(requester, normalized);
    if ( !approved ) throw new TimeChangeDenied();
    return this.#writeState(normalized, "permission");
  }

  async #requestTimeApproval(requester, target) {
    const calendar = this.calendar;
    const layout = getPhaseLayout(calendar, this.specialDays, target.day);
    const phaseName = layout.entries[target.phase]?.phase.name ?? "";
    const playerName = String(requester?.name ?? "").trim()
      || game.i18n.localize("PHASECLOCK.Permissions.UnknownPlayer");
    const targetLabel = game.i18n.format("PHASECLOCK.Permissions.Target", {
      date: formatDateLong(calendar, target.day),
      phase: phaseName
    });
    return foundry.applications.api.DialogV2.confirm({
      rejectClose: false,
      window: { title: game.i18n.localize("PHASECLOCK.Permissions.RequestTitle") },
      content: `<p>${game.i18n.format("PHASECLOCK.Permissions.RequestMessage", {
        player: foundry.utils.escapeHTML(playerName),
        target: foundry.utils.escapeHTML(targetLabel)
      })}</p>`,
      yes: {
        icon: "fa-solid fa-check",
        label: game.i18n.localize("PHASECLOCK.Permissions.Allow")
      },
      no: {
        icon: "fa-solid fa-xmark",
        label: game.i18n.localize("PHASECLOCK.Permissions.Deny")
      }
    });
  }

  #rpc(action, payload, options={}) {
    const gm = game.users.activeGM;
    if ( !gm ) {
      return Promise.reject(new Error(game.i18n.localize("PHASECLOCK.Notifications.NoActiveGM")));
    }
    const requestId = foundry.utils.randomID();
    const timeoutMs = Math.max(1000, Number(options.timeout) || TIMEOUT_MS);
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.#rpcPending.delete(requestId);
        reject(new Error(game.i18n.localize("PHASECLOCK.Notifications.GMTimeout")));
      }, timeoutMs);
      this.#rpcPending.set(requestId, { resolve, reject, timeout });
      game.socket.emit(SOCKET_CHANNEL, {
        type: "rpc",
        requestId,
        requesterId: game.user.id,
        targetUserId: gm.id,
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
    this.#invalidateCalendar();
  }

  async saveSpecialDays(specialDays) {
    if ( !game.user.isGM ) {
      throw new Error(game.i18n.localize("PHASECLOCK.Notifications.OnlyGMSpecialDays"));
    }
    await game.settings.set(MODULE_ID, SETTINGS.SPECIAL_DAYS,
      normalizeSpecialDays(specialDays, this.calendar));
    this.#invalidateSpecialDays();
  }

  /** Accept a full list or a synchronous update against the latest queued list. */
  async saveEvents(events) {
    if ( !game.user.isGM ) {
      throw new Error(game.i18n.localize("PHASECLOCK.Notifications.OnlyGMEvents"));
    }
    return this.#queueEventWrite(async () => {
      const calendar = this.calendar;
      const latest = this.#readLatestEvents();
      const latestById = new Map(latest.map(event => [event.id, event]));
      const updated = typeof events === "function" ? events(clone(latest)) : events;
      if ( !Array.isArray(updated) ) throw new TypeError("Expected an array of calendar events");
      const incoming = normalizeEvents(updated, calendar);

      // A caller may have copied the list before an alarm finished posting.
      // Keep the markers written in the meantime instead of losing them.
      const merged = incoming.map(event => {
        const current = latestById.get(event.id);
        if ( !current ) return event;
        const fired = [...new Set([...current.fired, ...event.fired])].slice(-100);
        return { ...event, fired };
      });

      await game.settings.set(MODULE_ID, SETTINGS.EVENTS, merged);
      this.#invalidateEvents();
      return clone(merged);
    });
  }

  async saveTimePermission(value) {
    if ( !game.user.isGM ) {
      throw new Error(game.i18n.localize("PHASECLOCK.Notifications.OnlyGMTimePermission"));
    }
    const permission = TIME_PERMISSIONS.includes(value) ? value : "all";
    await game.settings.set(MODULE_ID, SETTINGS.TIME_PERMISSION, permission);
    return permission;
  }

  getTimePermission() {
    return this.timePermission;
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
    this.#invalidateStoredTheme();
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
    this.#cache.forcedTheme = undefined;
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
    this.#cache.forcedTheme = undefined;
  }

  async resetTheme({ broadcast=false } = {}) {
    const theme = defaultTheme();
    if ( broadcast ) return this.setThemeForAll(theme);
    await game.settings.set(MODULE_ID, SETTINGS.THEME, theme);
    this.#invalidateStoredTheme();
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
    await this.#queueEventWrite(async () => {
      await game.settings.set(MODULE_ID, SETTINGS.EVENTS, defaultEvents());
      this.#invalidateEvents();
    });
    await game.settings.set(MODULE_ID, SETTINGS.STATE, defaultState());
    this.#invalidateCalendar();
    this.#invalidateState();
    this.#lastState = this.state;
  }
}

export const phaseClockEngine = new PhaseClockEngine();
