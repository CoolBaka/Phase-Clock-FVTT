import {
  MODULE_ID,
  SETTINGS,
  defaultCalendar,
  defaultEvents,
  defaultSpecialDays,
  defaultState,
  defaultTheme
} from "./constants.mjs";
import { phaseClockEngine } from "./engine.mjs";
import { PhaseClockApp } from "./clock-app.mjs";
import { CalendarApp } from "./calendar-app.mjs";
import { PhaseClockSettingsApp } from "./settings-app.mjs";
import { PhaseClockThemeApp } from "./theme-app.mjs";

/* -------------------------------------------------------------------------- */
/*  Settings                                                                  */
/* -------------------------------------------------------------------------- */

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, SETTINGS.CALENDAR, {
    name: "Calendar",
    hint: "The live calendar definition for this world.",
    scope: "world",
    config: false,
    type: Object,
    default: defaultCalendar()
  });

  game.settings.register(MODULE_ID, SETTINGS.SPECIAL_DAYS, {
    name: "Special Days",
    hint: "Days with altered phase sequences.",
    scope: "world",
    config: false,
    type: Array,
    default: defaultSpecialDays()
  });

  game.settings.register(MODULE_ID, SETTINGS.EVENTS, {
    name: "Calendar Events",
    hint: "Events and recurring alarms.",
    scope: "world",
    config: false,
    type: Array,
    default: defaultEvents()
  });

  game.settings.register(MODULE_ID, SETTINGS.STATE, {
    name: "Current Time",
    hint: "The absolute day and phase index.",
    scope: "world",
    config: false,
    type: Object,
    default: defaultState()
  });

  game.settings.register(MODULE_ID, SETTINGS.THEME, {
    name: "Phase Clock Theme",
    hint: "Client-side colors and fonts for Phase Clock windows.",
    scope: "client",
    config: false,
    type: Object,
    default: defaultTheme()
  });

  game.settings.registerMenu(MODULE_ID, "calendarSettings", {
    name: "Phase Clock",
    label: "Open Calendar Settings",
    hint: "Configure months, weekdays, phases, moons, and the current time.",
    icon: "fa-solid fa-gear",
    type: PhaseClockSettingsApp,
    restricted: true
  });

  game.settings.registerMenu(MODULE_ID, "themeSettings", {
    name: "Phase Clock Theme",
    label: "Open Theme Settings",
    hint: "Customize this client's Phase Clock colors, fonts, and transparency.",
    icon: "fa-solid fa-paintbrush",
    type: PhaseClockThemeApp,
    restricted: false
  });
});

/* -------------------------------------------------------------------------- */
/*  World setting / theme changes                                             */
/* -------------------------------------------------------------------------- */

Hooks.on("updateSetting", (setting, changes, options, userId) => {
  phaseClockEngine.handleUpdateSetting(setting, changes, options, userId);
});

Hooks.on("createSetting", setting => {
  phaseClockEngine.handleUpdateSetting(setting, {}, {}, game.userId);
});

Hooks.on("clientSettingChanged", (key, value, options) => {
  phaseClockEngine.handleClientSettingChanged(key, value, options);
});

/* -------------------------------------------------------------------------- */
/*  Left scene-control button                                                 */
/* -------------------------------------------------------------------------- */

function ensureClockButton(app) {
  const root = app?.element ?? app?.[0];
  if ( !root ) return;
  const layerMenu = root.querySelector("#scene-controls-layers menu")
    ?? root.querySelector("nav#scene-controls-layers menu")
    ?? root.querySelector("menu");
  if ( !layerMenu ) return;

  let button = layerMenu.querySelector(".phase-clock-toggle");
  if ( !button ) {
    const item = document.createElement("li");
    item.className = "phase-clock-control-item";
    button = document.createElement("button");
    button.type = "button";
    button.className = "control ui-control layer icon fa-solid fa-clock phase-clock-toggle";
    button.dataset.tooltip = "Toggle Phase Clock";
    button.setAttribute("aria-label", "Toggle Phase Clock");
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      PhaseClockApp.toggle().catch(error => {
        console.error("Phase Clock | Failed to toggle clock", error);
        ui.notifications.error(error.message);
      });
    });
    item.append(button);
    layerMenu.append(item);
  }
  button.classList.toggle("active", PhaseClockApp.instance?.rendered === true);
  button.setAttribute("aria-pressed", String(PhaseClockApp.instance?.rendered === true));
}

Hooks.on("renderSceneControls", app => ensureClockButton(app));

/* -------------------------------------------------------------------------- */
/*  Ready                                                                     */
/* -------------------------------------------------------------------------- */

Hooks.once("ready", async () => {
  try {
    await phaseClockEngine.init();

    const api = {
      version: game.modules.get(MODULE_ID)?.version ?? "0.1.4",
      advanceTime: (phases=1, options={}) => phaseClockEngine.advance(phases, options),
      reduceTime: (phases=1, options={}) => phaseClockEngine.reduce(phases, options),
      advancePhases: (phases=1, options={}) => phaseClockEngine.advance(phases, options),
      reducePhases: (phases=1, options={}) => phaseClockEngine.reduce(phases, options),
      nextDay: (options={}) => phaseClockEngine.nextDay(options),
      jumpToDayStart: (absoluteDay, options={}) => phaseClockEngine.jumpToDayStart(absoluteDay, options),
      setTime: (data, options={}) => phaseClockEngine.setTime(data, options),
      addEvent: (eventData, options={}) => phaseClockEngine.addEvent(eventData, options),
      setMoonPhase: (moonId, phase, options={}) => phaseClockEngine.setMoonPhase(moonId, phase, options),
      changeMoonPhase: (moonId, phase, options={}) => phaseClockEngine.setMoonPhase(moonId, phase, options),
      getCurrentPhase: () => phaseClockEngine.getCurrentPhase(),
      getCurrentPhases: () => phaseClockEngine.getCurrentPhases(),
      getCurrentSeason: () => phaseClockEngine.getCurrentSeason(),
      getPhases: () => phaseClockEngine.getCurrentPhases(),
      getMoonPhases: () => phaseClockEngine.getMoonPhases(),
      getCurrentDate: () => phaseClockEngine.getCurrentDate(),
      getCalendar: () => phaseClockEngine.getCalendar(),
      getSpecialDays: () => phaseClockEngine.getSpecialDays(),
      getEvents: () => phaseClockEngine.getEvents(),
      getTheme: () => phaseClockEngine.getTheme(),
      setTheme: (theme) => phaseClockEngine.saveTheme(theme),
      setThemeForAll: (theme) => phaseClockEngine.setThemeForAll(theme),
      applyTheme: (theme) => phaseClockEngine.saveTheme(theme),
      broadcastTheme: (theme) => phaseClockEngine.setThemeForAll(theme),
      resetTheme: (options={}) => phaseClockEngine.resetTheme(options),
      resetThemeForAll: () => phaseClockEngine.resetThemeForAll(),
      openClock: () => PhaseClockApp.open(),
      closeClock: () => PhaseClockApp.close(),
      toggleClock: () => PhaseClockApp.toggle(),
      openCalendar: () => CalendarApp.open(),
      openSettings: () => PhaseClockSettingsApp.open(),
      openTheme: () => PhaseClockThemeApp.open(),
      refresh: () => {
        PhaseClockApp.refresh();
        CalendarApp.refresh();
      }
    };

    game.phaseClock = api;
    const module = game.modules.get(MODULE_ID);
    if ( module ) module.api = api;
    CONFIG.PhaseClock = { api };

    ensureClockButton(ui.controls);
    await PhaseClockApp.open();
    Hooks.callAll("phaseClockReady", api);
  }
  catch ( error ) {
    console.error("Phase Clock | Failed to initialize", error);
    ui.notifications.error("Phase Clock failed to initialize. See the console for details.");
  }
});
