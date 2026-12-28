import {
  CALENDAR_LAYOUTS,
  CLOCK_LAYOUTS,
  MODULE_ID,
  SETTINGS,
  SETUP_LAYOUTS,
  SETUP_LAYOUT_CHOICES,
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
import {
  getThemePreset,
  listThemePresets,
  registerThemePreset,
  unregisterThemePreset
} from "./theme-presets.mjs";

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

  game.settings.register(MODULE_ID, SETTINGS.TIME_PERMISSION, {
    name: "Who Can Change Time",
    hint: "Controls who may move the clock without GM approval.",
    scope: "world",
    config: false,
    type: String,
    default: "all",
    onChange: () => {
      CalendarApp.refreshPermissions();
      PhaseClockSettingsApp.refreshPermissions();
    }
  });

  game.settings.register(MODULE_ID, SETTINGS.CALENDAR_LAYOUT, {
    name: "PHASECLOCK.Layout.Name",
    hint: "PHASECLOCK.Layout.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: { ...CALENDAR_LAYOUTS },
    default: "desk",
    onChange: value => {
      PhaseClockThemeApp.syncLayout(SETTINGS.CALENDAR_LAYOUT, value);
      CalendarApp.refresh();
    }
  });

  game.settings.register(MODULE_ID, SETTINGS.CLOCK_LAYOUT, {
    name: "PHASECLOCK.Layout.ClockName",
    hint: "PHASECLOCK.Layout.ClockHint",
    scope: "client",
    config: true,
    type: String,
    choices: { ...CLOCK_LAYOUTS },
    default: "compact",
    onChange: value => {
      PhaseClockThemeApp.syncLayout(SETTINGS.CLOCK_LAYOUT, value);
      PhaseClockApp.refresh();
    }
  });

  game.settings.register(MODULE_ID, SETTINGS.SETUP_LAYOUT, {
    name: "PHASECLOCK.Layout.SetupName",
    hint: "PHASECLOCK.Layout.SetupHint",
    scope: "client",
    // Foundry initializes game.user after init. Check access when Game Settings opens.
    get config() { return Boolean(game.user?.isGM); },
    type: String,
    choices: { ...SETUP_LAYOUT_CHOICES },
    default: SETUP_LAYOUTS.BENCH,
    onChange: value => {
      PhaseClockThemeApp.syncLayout(SETTINGS.SETUP_LAYOUT, value);
      PhaseClockSettingsApp.refreshLayout();
    }
  });

  game.settings.register(MODULE_ID, SETTINGS.THEME, {
    name: "Phase Clock Theme",
    hint: "Client-side colors and fonts for Phase Clock windows.",
    scope: "client",
    config: false,
    type: Object,
    default: defaultTheme()
  });

  game.settings.register(MODULE_ID, SETTINGS.THEME_FOR_ALL, {
    name: "Phase Clock Shared Theme",
    hint: "The GM theme applied to every client when it connects.",
    scope: "world",
    config: false,
    type: Object,
    default: null
  });

  game.settings.registerMenu(MODULE_ID, "calendarSettings", {
    name: "PHASECLOCK.Title",
    label: "PHASECLOCK.Menu.OpenCalendarSettings",
    hint: "PHASECLOCK.Menu.CalendarHint",
    icon: "fa-solid fa-gear",
    type: PhaseClockSettingsApp,
    restricted: true
  });

  game.settings.registerMenu(MODULE_ID, "themeSettings", {
    name: "PHASECLOCK.Theme.WindowTitle",
    label: "PHASECLOCK.Menu.OpenThemeSettings",
    hint: "PHASECLOCK.Menu.ThemeHint",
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
    button.dataset.tooltip = game.i18n.localize("PHASECLOCK.Clock.Toggle");
    button.setAttribute("aria-label", game.i18n.localize("PHASECLOCK.Clock.Toggle"));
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
      version: game.modules.get(MODULE_ID)?.version ?? "0.4.0",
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
      getTimePermission: () => phaseClockEngine.getTimePermission(),
      canChangeTime: (user) => phaseClockEngine.canChangeTime(user),
      setTimePermission: (value) => phaseClockEngine.saveTimePermission(value),
      getCurrentPhase: () => phaseClockEngine.getCurrentPhase(),
      getCurrentPhases: () => phaseClockEngine.getCurrentPhases(),
      getPhaseCountForDay: (absoluteDay) => phaseClockEngine.getPhaseCountForDay(absoluteDay),
      getCurrentSeason: () => phaseClockEngine.getCurrentSeason(),
      getPhases: () => phaseClockEngine.getCurrentPhases(),
      getMoonPhases: () => phaseClockEngine.getMoonPhases(),
      getCurrentDate: () => phaseClockEngine.getCurrentDate(),
      getCalendar: () => phaseClockEngine.getCalendar(),
      getSpecialDays: () => phaseClockEngine.getSpecialDays(),
      getEvents: () => phaseClockEngine.getEvents(),
      getTheme: () => phaseClockEngine.getTheme(),
      getResolvedTheme: () => phaseClockEngine.getResolvedTheme(),
      getThemePresets: () => listThemePresets(),
      getThemePreset: (id) => getThemePreset(id),
      registerThemePreset: (id, theme, options={}) => registerThemePreset(id, theme, options),
      unregisterThemePreset: (id) => unregisterThemePreset(id),
      setTheme: (theme) => phaseClockEngine.saveTheme(theme),
      setThemeForAll: (theme) => phaseClockEngine.setThemeForAll(theme),
      clearThemeForAll: () => phaseClockEngine.clearThemeForAll(),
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
    ui.notifications.error(game.i18n.localize("PHASECLOCK.Notifications.InitFailed"));
  }
});
