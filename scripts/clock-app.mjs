import {
  buildTransition,
  buildWedges,
  clamp,
  dateFromAbsolute,
  formatDateShort,
  formatDateLong,
  getEventLabel,
  getEventsForDate,
  getPhaseAtProgress,
  getPhaseCenterProgress,
  resolveClockPhaseClick,
  safeColor
} from "./calendar-utils.mjs";
import { phaseClockEngine } from "./engine.mjs";
import { moonIconHtml } from "./moon-icon.mjs";
import { MODULE_ID, SETTINGS } from "./constants.mjs";
import { StationTicket } from "./station-ticket.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const escape = value => foundry.utils.escapeHTML(String(value ?? ""));

const GEOMETRY = Object.freeze({ cx: 110, cy: 117, radius: 90 });
const VIEWBOX = Object.freeze({ width: 220, height: 128 });
const INNER_RADIUS = 67.5;

function pointerRotation(progress) {
  return -90 + (clamp(progress, 0, 1) * 180);
}

function updateToggleButtons(open) {
  for ( const button of document.querySelectorAll(".phase-clock-toggle") ) {
    button.classList.toggle("active", open);
    button.setAttribute("aria-pressed", String(open));
  }
}

/**
 * The always-on clock HUD. It deliberately has no close control; use the
 * clock button in Foundry's left scene-control bar to toggle it.
 */
export class PhaseClockApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;

  static DEFAULT_OPTIONS = {
    id: "phase-clock-clock",
    classes: ["phase-clock", "phase-clock-clock"],
    tag: "div",
    window: {
      frame: false,
      positioned: false
    },
    actions: {
      increase: PhaseClockApp.#onIncrease,
      decrease: PhaseClockApp.#onDecrease,
      openCalendar: PhaseClockApp.#onOpenCalendar
    }
  };

  static PARTS = {
    clock: {
      template: "modules/phase-clock/templates/clock.hbs"
    }
  };

  #animating = false;
  #busy = false;
  #raf = null;
  #transition = null;
  #segmentIndex = -1;
  #activePhaseIndex = -1;
  #hidePointerUntil = 0;
  #refreshAfterAnimation = false;
  #onStateChanged = null;
  #onDataChanged = null;
  #onThemeChanged = null;
  #dragState = null;
  #onWindowResize = null;
  #ticket = null;
  #suppressClick = false;
  #refreshMoons = () => this.#ticket?.refreshMoons();

  /* ---------------------------------------------------------------------- */
  /*  Static open/close helpers                                             */
  /* ---------------------------------------------------------------------- */

  static async open() {
    if ( this.instance?.rendered ) {
      this.instance.bringToFront();
      return this.instance;
    }
    const app = this.instance = new this();
    await app.render({ force: true });
    updateToggleButtons(true);
    return app;
  }

  static async close() {
    await this.instance?.close({ animate: false });
  }

  static async toggle() {
    if ( this.instance?.rendered ) return this.close();
    return this.open();
  }

  static refresh() {
    const app = this.instance;
    if ( !app?.rendered ) return;
    if ( app.#animating || app.#busy ) {
      app.#refreshAfterAnimation = true;
      return;
    }
    app.render();
  }

  /* ---------------------------------------------------------------------- */
  /*  Rendering                                                             */
  /* ---------------------------------------------------------------------- */

  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if ( game.settings.get(MODULE_ID, SETTINGS.CLOCK_LAYOUT) !== "classic" ) {
      parts.clock.template = "modules/phase-clock/templates/station-ticket.hbs";
    }
    return parts;
  }

  async _prepareContext(options) {
    if ( game.settings.get(MODULE_ID, SETTINGS.CLOCK_LAYOUT) !== "classic" ) return {};
    const snapshot = phaseClockEngine.getSnapshot();
    const center = getPhaseCenterProgress(snapshot.layout, snapshot.state.phase);
    return this.#contextForSnapshot(snapshot, center);
  }

  #contextForSnapshot(snapshot, progress) {
    return {
      dateLabel: snapshot.dateLabel,
      dateLong: snapshot.dateLong,
      season: snapshot.season,
      phaseName: snapshot.phase.name,
      phaseColor: snapshot.phase.color,
      pointerRotation: pointerRotation(progress),
      pointerHidden: false,
      wedges: this.#wedgesHtml(snapshot.layout, snapshot.phaseIndex),
      moons: snapshot.moons.map(moon => ({
        ...moon,
        icon: moonIconHtml(moon),
        tooltip: game.i18n.format("PHASECLOCK.Clock.MoonTooltip", {
          moon: moon.name,
          phase: moon.phaseName,
          percent: moon.illuminationPercent
        })
      })),
      moonsHtml: this.#moonsHtml(snapshot.moons, snapshot.layout),
      phaseEventsHtml: this.#phaseEventsHtml(snapshot.eventsToday, snapshot.layout),
      hasMoons: snapshot.moons.length > 0
    };
  }

  #wedgesHtml(layout, activeIndex) {
    return buildWedges(layout, GEOMETRY).map(wedge => {
      const color = safeColor(wedge.color);
      const title = game.i18n.format("PHASECLOCK.Clock.ClickToSetPhase", {
        phase: wedge.phase.name,
        length: wedge.phase.length
      });
      return `<path class="pc-wedge${wedge.index === activeIndex ? " active" : ""}"
        d="${wedge.path}" style="fill:${escape(color)}" data-phase-index="${wedge.index}">
        <title>${escape(title)}</title>
      </path>`;
    }).join("");
  }

  #moonsHtml(moons, layout) {
    if ( !moons.length || !layout?.entries?.length ) return "";
    const last = layout.entries[layout.entries.length - 1];
    const radius = (INNER_RADIUS + GEOMETRY.radius) / 2;
    const arcLength = Math.max(1, (last.end - last.start) * Math.PI * radius);
    const gap = 2;
    const maxSize = Math.floor((arcLength * 0.82 - ((moons.length - 1) * gap)) / moons.length);
    const size = clamp(maxSize, 8, 17);
    const angleStep = ((size + gap) / radius) * (180 / Math.PI);
    const halfWedge = (last.end - last.start) * 90;
    const moonMargin = (angleStep / 2) + 2;
    const centerAngle = 180 + (((last.start + last.end) / 2) * 180) + (halfWedge * 0.58);

    return moons.map((moon, index) => {
      const rawAngle = centerAngle + ((index - ((moons.length - 1) / 2)) * angleStep);
      const angle = clamp(rawAngle,
        180 + (last.start * 180) + moonMargin,
        180 + (last.end * 180) - moonMargin);
      const radians = angle * Math.PI / 180;
      const x = GEOMETRY.cx + (radius * Math.cos(radians));
      const y = GEOMETRY.cy + (radius * Math.sin(radians));
      const left = (x / VIEWBOX.width) * 100;
      const top = (y / VIEWBOX.height) * 100;
      const tooltip = game.i18n.format("PHASECLOCK.Clock.MoonTooltip", {
        moon: moon.name,
        phase: moon.phaseName,
        percent: moon.illuminationPercent
      });
      const ariaLabel = game.i18n.format("PHASECLOCK.Clock.MoonAria", {
        moon: moon.name,
        phase: moon.phaseName,
        percent: moon.illuminationPercent
      });
      return `<div class="pc-moon" style="left:${left.toFixed(2)}%;top:${top.toFixed(2)}%;--pc-moon-size:${size}px"
        data-tooltip="${escape(tooltip)}"
        aria-label="${escape(ariaLabel)}">
        ${moonIconHtml(moon)}
      </div>`;
    }).join("");
  }

  #phaseEventsHtml(events, layout) {
    if ( !events?.length || !layout?.entries?.length ) return "";
    const radius = GEOMETRY.radius - 7.25;
    const lastIndex = layout.entries.length - 1;
    const hasMoon = phaseClockEngine.calendar.moons.length > 0;
    const markers = [];

    for ( const entry of layout.entries ) {
      const phaseEvents = events.filter(event => event.phases?.includes(entry.phase.id));
      if ( !phaseEvents.length ) continue;
      const centerAngle = 180 + (((entry.start + entry.end) / 2) * 180);
      const wedgeWidth = (entry.end - entry.start) * 180;
      const edgeMargin = (9 / radius) * (180 / Math.PI);
      const moonInPhase = hasMoon && entry.index === lastIndex;
      const moonMargin = moonInPhase ? (11 / radius) * (180 / Math.PI) : 0;
      const rangeStart = (-wedgeWidth / 2) + edgeMargin;
      const rangeEnd = moonInPhase
        ? (wedgeWidth * 0.58) - moonMargin
        : (wedgeWidth / 2) - edgeMargin;
      const rangeWidth = Math.max(0, rangeEnd - rangeStart);
      const desiredStep = Math.min(14, Math.max(((14 + 3) / radius) * (180 / Math.PI), wedgeWidth / 3.4));
      const step = phaseEvents.length > 1
        ? Math.min(desiredStep, rangeWidth / (phaseEvents.length - 1))
        : 0;
      const groupCenter = (rangeStart + rangeEnd) / 2;

      phaseEvents.forEach((event, index) => {
        const offset = groupCenter + ((index - ((phaseEvents.length - 1) / 2)) * step);

        const radians = (centerAngle + offset) * Math.PI / 180;
        const x = GEOMETRY.cx + (radius * Math.cos(radians));
        const y = GEOMETRY.cy + (radius * Math.sin(radians));
        const left = (x / VIEWBOX.width) * 100;
        const top = (y / VIEWBOX.height) * 100;
        const label = getEventLabel(event);
        const description = event.description?.trim() ?? "";
        const descriptionHtml = escape(description).replaceAll("\n", "<br>");
        const tooltipHtml = description && description !== label
          ? `<strong>${escape(label)}</strong><br>${descriptionHtml}`
          : `<strong>${escape(label)}</strong>`;
        const ariaLabel = description && description !== label ? `${label}: ${description}` : label;

        markers.push(`<div class="pc-phase-event" style="left:${left.toFixed(2)}%;top:${top.toFixed(2)}%"
          data-event-id="${escape(event.id)}"
          data-tooltip-html="${tooltipHtml}"
          aria-label="${escape(ariaLabel)}">
          <i class="fa-solid fa-calendar-day"></i>
        </div>`);
      });
    }

    return markers.join("");
  }

  _onRender(context, options) {
    this.#stopDrag();
    this.#ticket?.destroy();
    const ticket = this.element.querySelector(".pc-ticket-frame");
    this.element.classList.toggle("pc-compact", !!ticket);
    this.#ticket = ticket ? new StationTicket(ticket, index => this.#selectPhase(index)) : null;
    this.#cacheElements();
    const snapshot = phaseClockEngine.getSnapshot();
    this.#applySnapshot(snapshot);
    this.element.classList.toggle("pc-animating", this.#animating || this.#busy);
    this.#onWindowResize?.();
  }

  _onFirstRender(context, options) {
    this.#onStateChanged = payload => this.#handleStateChanged(payload);
    this.#onDataChanged = () => {
      if ( this.#animating || this.#busy ) this.#refreshAfterAnimation = true;
      else this.render();
    };
    this.#onThemeChanged = () => {
      // Colors and fonts are applied through CSS custom properties. Rebuilding
      // the clock for every live-preview input event would be wasteful.
    };
    Hooks.on("phaseClockStateChanged", this.#onStateChanged);
    Hooks.on("phaseClockDataChanged", this.#onDataChanged);
    Hooks.on("phaseClockThemeChanged", this.#onThemeChanged);
    Hooks.on("phaseClockTrackedMoonChanged", this.#refreshMoons);
    this.#setupHud();
    updateToggleButtons(true);
  }

  _onClose(options) {
    Hooks.off("phaseClockTrackedMoonChanged", this.#refreshMoons);
    this.#ticket?.destroy();
    this.#ticket = null;
    if ( this.#onStateChanged ) Hooks.off("phaseClockStateChanged", this.#onStateChanged);
    if ( this.#onDataChanged ) Hooks.off("phaseClockDataChanged", this.#onDataChanged);
    if ( this.#onThemeChanged ) Hooks.off("phaseClockThemeChanged", this.#onThemeChanged);
    this.#teardownHud();
    this.#cancelAnimation();
    if ( this.constructor.instance === this ) this.constructor.instance = null;
    updateToggleButtons(false);
  }

  #cacheElements() {
    this.#wedgesElement = this.element.querySelector("[data-wedges]");
    this.#pointerElement = this.element.querySelector("[data-pointer]");
    this.#dateElement = this.element.querySelector("[data-clock-date]");
    this.#phaseElement = this.element.querySelector("[data-clock-phase]");
    this.#moonsElement = this.element.querySelector("[data-moons]");
    this.#phaseEventsElement = this.element.querySelector("[data-phase-events]");
  }

  #wedgesElement;
  #pointerElement;
  #dateElement;
  #phaseElement;
  #moonsElement;
  #phaseEventsElement;

  /* ---------------------------------------------------------------------- */
  /*  Floating HUD placement and dragging                                   */
  /* ---------------------------------------------------------------------- */

  #onDragStart = event => {
    if ( event.button !== 0 || this.#dragState || event.isPrimary === false ) return;
    this.#suppressClick = false;
    if ( event.target.closest(".st-popup") ) return;
    const button = event.target.closest("button, a, input, select, textarea");
    if ( button && !button.matches(".st-key, .st-marker, .st-hand, .st-moons") ) return;
    const scrub = !!button?.matches(".st-hand");
    if ( scrub && (this.#busy || this.#animating) ) return;
    const rect = this.element.getBoundingClientRect();
    this.#dragState = {
      id: event.pointerId, scrub, origin: event.target, moved: false,
      left: rect.left, top: rect.top, startX: event.clientX, startY: event.clientY
    };
    window.addEventListener("keydown", this.#cancelDrag, true);
    window.addEventListener("blur", this.#stopDrag);
    window.addEventListener("pointermove", this.#onDragMove, { passive: false });
    window.addEventListener("pointerup", this.#onDragEnd);
    window.addEventListener("pointercancel", this.#onDragEnd);
    if ( button ) button.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  #cancelDrag = event => {
    if ( event.key === "Escape" ) {
      event.preventDefault();
      event.stopPropagation();
      this.#stopDrag();
    }
  };

  // Suppress the native click following a drag, including pointer capture.
  #guardClick = event => {
    if ( event.detail && this.#suppressClick ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };

  #onDragMove = event => {
    const drag = this.#dragState;
    if ( !drag || drag.id !== event.pointerId ) return;
    const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY;
    if ( !drag.moved ) {
      if ( Math.hypot(dx, dy) <= 4 ) return;
      drag.moved = true;
      if ( !drag.scrub ) {
        this.element.classList.add("dragging");
        document.body.classList.add("pc-hud-dragging");
      }
    }
    event.preventDefault();
    if ( drag.scrub ) return this.#ticket?.preview(event.clientX);
    this.#applyHudPosition(drag.left + dx, drag.top + dy);
  };

  #stopDrag = () => {
    if ( !this.#dragState ) return;
    this.#suppressClick = true;
    if ( this.#dragState.scrub ) this.#ticket?.endPreview();
    this.#clearDrag();
  };

  #clearDrag() {
    window.removeEventListener("keydown", this.#cancelDrag, true);
    window.removeEventListener("blur", this.#stopDrag);
    window.removeEventListener("pointermove", this.#onDragMove);
    window.removeEventListener("pointerup", this.#onDragEnd);
    window.removeEventListener("pointercancel", this.#onDragEnd);
    this.element?.classList.remove("dragging");
    document.body.classList.remove("pc-hud-dragging");
    this.#dragState = null;
  }

  #onDragEnd = event => {
    if ( this.#dragState?.id !== event.pointerId ) return;
    const { moved, origin, scrub } = this.#dragState;
    this.#clearDrag();
    this.#suppressClick = moved || event.type === "pointercancel";
    if ( scrub ) return this.#ticket?.endPreview(event);
    if ( !moved ) {
      const wedge = origin.closest(".pc-wedge");
      if ( wedge && event.type === "pointerup" ) this.#selectPhase(Number(wedge.dataset.phaseIndex));
      return;
    }
    try {
      localStorage.setItem("phase-clock:hud-position", JSON.stringify({
        left: Number.parseFloat(this.element.style.left) || 0,
        top: Number.parseFloat(this.element.style.top) || 0
      }));
    }
    catch {
      // A browser without local storage can still use the clock this session.
    }
  };

  #selectPhase(index) {
    if ( this.#animating || this.#busy || !Number.isInteger(index) || index < 0 ) return;
    const target = resolveClockPhaseClick(
      phaseClockEngine.calendar,
      phaseClockEngine.specialDays,
      phaseClockEngine.state,
      index
    );
    if ( !target ) return;
    if ( target.missing ) {
      ui.notifications.warn(game.i18n.localize("PHASECLOCK.Clock.PhaseMissingTomorrow"));
    }
    return this.#command(() => phaseClockEngine.setTime({
      absoluteDay: target.day,
      phase: target.phase
    }));
  }

  #setupHud() {
    this.element.addEventListener("pointerdown", this.#onDragStart);
    this.element.addEventListener("click", this.#guardClick, true);
    this.#onWindowResize = () => this.#applyHudPosition(
      Number.parseFloat(this.element.style.left) || 96,
      Number.parseFloat(this.element.style.top) || 96
    );
    window.addEventListener("resize", this.#onWindowResize);

    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem("phase-clock:hud-position") ?? "null");
    }
    catch {
      saved = null;
    }
    this.#applyHudPosition(
      Number.isFinite(Number(saved?.left)) ? Number(saved.left) : 96,
      Number.isFinite(Number(saved?.top)) ? Number(saved.top) : 96
    );
  }

  #teardownHud() {
    this.element?.removeEventListener("pointerdown", this.#onDragStart);
    if ( this.#onWindowResize ) window.removeEventListener("resize", this.#onWindowResize);
    this.element?.removeEventListener("click", this.#guardClick, true);
    this.#stopDrag();
  }

  #applyHudPosition(left, top) {
    if ( !this.element ) return;
    const width = this.element.offsetWidth || 320;
    const height = this.element.offsetHeight || 280;
    const margin = 8;
    const safeLeft = clamp(left, margin, Math.max(margin, window.innerWidth - width - margin));
    const safeTop = clamp(top, margin, Math.max(margin, window.innerHeight - height - margin));
    this.element.style.left = `${Math.round(safeLeft)}px`;
    this.element.style.top = `${Math.round(safeTop)}px`;
  }

  /* ---------------------------------------------------------------------- */
  /*  Static snapshot rendering                                             */
  /* ---------------------------------------------------------------------- */

  #applySnapshot(snapshot) {
    if ( this.#ticket ) {
      this.#ticket.showDay(snapshot);
      this.#ticket.showPhase(snapshot.phaseIndex);
      this.#ticket.setPointer(snapshot.dayFraction);
      return;
    }
    if ( !this.#wedgesElement ) return;
    const layout = snapshot.layout;
    this.#renderDial(layout, snapshot.phaseIndex);
    this.#setPointer(getPhaseCenterProgress(layout, snapshot.state.phase), false);
    this.#setDate(snapshot.state.day);
    this.#setPhase(snapshot.phase);
    if ( this.#moonsElement ) this.#moonsElement.innerHTML = this.#moonsHtml(snapshot.moons, snapshot.layout);
    if ( this.#phaseEventsElement ) {
      this.#phaseEventsElement.innerHTML = this.#phaseEventsHtml(snapshot.eventsToday, snapshot.layout);
    }
  }

  #renderDial(layout, activeIndex) {
    if ( !this.#wedgesElement ) return;
    this.#wedgesElement.innerHTML = this.#wedgesHtml(layout, activeIndex);
    this.#activePhaseIndex = activeIndex;
  }

  #renderPhaseEvents(day, layout) {
    if ( !this.#phaseEventsElement ) return;
    const calendar = phaseClockEngine.calendar;
    const date = dateFromAbsolute(calendar, day);
    const events = getEventsForDate(calendar, phaseClockEngine.events, date);
    this.#phaseEventsElement.innerHTML = this.#phaseEventsHtml(events, layout);
  }

  #setActivePhase(index) {
    if ( index === this.#activePhaseIndex || !this.#wedgesElement ) return;
    for ( const wedge of this.#wedgesElement.querySelectorAll(".pc-wedge") ) {
      wedge.classList.toggle("active", Number(wedge.dataset.phaseIndex) === index);
    }
    this.#activePhaseIndex = index;
  }

  #setPointer(progress, hidden=false) {
    if ( this.#ticket ) return this.#ticket.setPointer(progress, hidden);
    if ( !this.#pointerElement ) return;
    this.#pointerElement.setAttribute("transform", `rotate(${pointerRotation(progress).toFixed(3)} ${GEOMETRY.cx} ${GEOMETRY.cy})`);
    this.#pointerElement.classList.toggle("hidden", hidden);
  }

  #setDate(absoluteDay) {
    if ( !this.#dateElement ) return;
    const calendar = phaseClockEngine.calendar;
    const long = formatDateLong(calendar, absoluteDay);
    this.#dateElement.textContent = formatDateShort(calendar, absoluteDay);
    this.#dateElement.dataset.tooltip = game.i18n.format("PHASECLOCK.Clock.OpenCalendarTooltip", { date: long });
  }

  #setPhase(phase) {
    if ( !this.#phaseElement ) return;
    this.#phaseElement.textContent = phase.name;
    this.#phaseElement.style.setProperty("--pc-current-phase", safeColor(phase.color));
  }

  /* ---------------------------------------------------------------------- */
  /*  Animation                                                             */
  /* ---------------------------------------------------------------------- */

  #handleStateChanged({ previous, current }) {
    if ( !this.rendered ) return;
    if ( !previous || !current ) return;
    this.#stopDrag();

    const calendar = phaseClockEngine.calendar;
    const specialDays = phaseClockEngine.specialDays;
    const transition = buildTransition(calendar, specialDays, previous, current);
    if ( transition.totalSpan <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches ) {
      this.#cancelAnimation();
      this.#applySnapshot(phaseClockEngine.getSnapshot());
      return;
    }
    this.#animate(transition);
  }

  #animate(transition) {
    this.#cancelAnimation();
    this.#busy = false;
    this.#animating = true;
    this.#transition = transition;
    this.#segmentIndex = -1;
    this.#activePhaseIndex = -1;
    this.#hidePointerUntil = 0;
    this.element?.classList.add("pc-animating");

    const start = performance.now();
    const tick = now => {
      if ( !this.#animating || !this.#transition ) return;
      const elapsed = now - start;
      const t = clamp(elapsed / transition.duration, 0, 1);
      this.#renderAnimationFrame(transition, t, now);
      if ( t < 1 ) this.#raf = requestAnimationFrame(tick);
      else this.#finishAnimation();
    };
    this.#raf = requestAnimationFrame(tick);
  }

  #renderAnimationFrame(transition, t, now) {
    const travel = t * transition.totalSpan;
    let remaining = travel;
    let segmentIndex = transition.segments.length - 1;
    let segmentProgress = transition.segments[segmentIndex].from;

    for ( let i = 0; i < transition.segments.length; i++ ) {
      const segment = transition.segments[i];
      const span = Math.abs(segment.to - segment.from);
      if ( remaining <= span || i === transition.segments.length - 1 ) {
        segmentIndex = i;
        const local = span > 0 ? clamp(remaining / span, 0, 1) : 1;
        segmentProgress = segment.from + ((segment.to - segment.from) * local);
        break;
      }
      remaining -= span;
    }

    const segment = transition.segments[segmentIndex];
    const progress = clamp(segmentProgress, 0, 1);

    if ( segmentIndex !== this.#segmentIndex ) {
      if ( this.#segmentIndex >= 0 ) this.#hidePointerUntil = now + 90;
      this.#segmentIndex = segmentIndex;
      if ( this.#ticket ) {
        this.#activePhaseIndex = -1;
        this.#ticket.showDay(phaseClockEngine.getSnapshot(), segment.layout);
      }
      else {
        this.#renderDial(segment.layout, -1);
        this.#setDate(segment.dayIndex);
        this.#renderPhaseEvents(segment.dayIndex, segment.layout);
      }
    }

    const entry = getPhaseAtProgress(segment.layout, progress);
    if ( entry?.index !== this.#activePhaseIndex ) {
      if ( this.#ticket ) {
        this.#activePhaseIndex = entry?.index ?? 0;
        this.#ticket.showPhase(this.#activePhaseIndex);
      }
      else {
        this.#setActivePhase(entry?.index ?? 0);
        if ( entry?.phase ) this.#setPhase(entry.phase);
      }
    }

    this.#setPointer(progress, now < this.#hidePointerUntil);
  }

  #finishAnimation() {
    this.#animating = false;
    this.#raf = null;
    this.#transition = null;
    this.element?.classList.remove("pc-animating");
    this.#applySnapshot(phaseClockEngine.getSnapshot());
    if ( this.#refreshAfterAnimation ) {
      this.#refreshAfterAnimation = false;
      this.render();
    }
  }

  #cancelAnimation() {
    if ( this.#raf ) cancelAnimationFrame(this.#raf);
    this.#raf = null;
    this.#animating = false;
    this.#transition = null;
    this.#segmentIndex = -1;
    this.element?.classList.remove("pc-animating");
  }

  /* ---------------------------------------------------------------------- */
  /*  Commands                                                              */
  /* ---------------------------------------------------------------------- */

  async #command(callback) {
    if ( this.#animating || this.#busy ) return;
    this.#busy = true;
    this.element?.classList.add("pc-animating");
    try {
      await callback();
    }
    catch ( error ) {
      console.error("Phase Clock |", error);
      ui.notifications.error(error.message);
    }
    finally {
      this.#busy = false;
      if ( !this.#animating ) {
        this.element?.classList.remove("pc-animating");
        if ( this.#refreshAfterAnimation ) {
          this.#refreshAfterAnimation = false;
          this.render();
        }
      }
    }
  }

  static #onIncrease() {
    return this.#command(() => phaseClockEngine.advance(1));
  }

  static #onDecrease() {
    return this.#command(() => phaseClockEngine.reduce(1));
  }

  static #onOpenCalendar() {
    import("./calendar-app.mjs").then(({ CalendarApp }) => CalendarApp.open());
  }
}
