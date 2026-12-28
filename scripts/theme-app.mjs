import {
  CALENDAR_LAYOUTS,
  CLOCK_LAYOUTS,
  MODULE_ID,
  SETTINGS,
  SETUP_LAYOUT_CHOICES,
  defaultTheme
} from "./constants.mjs";
import { normalizeTheme } from "./calendar-utils.mjs";
import { applyTheme, preserveColorInputs, readColorInput, setColorInput } from "./theme.mjs";
import { phaseClockEngine } from "./engine.mjs";
import {
  getThemePreset,
  listThemePresets,
  resolveThemePreset
} from "./theme-presets.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const LAYOUT_PICKERS = Object.freeze({
  [SETTINGS.CALENDAR_LAYOUT]: "[data-calendar-layout]",
  [SETTINGS.CLOCK_LAYOUT]: "[data-clock-layout]",
  [SETTINGS.SETUP_LAYOUT]: "[data-setup-layout]"
});

function layoutSettingFor(element) {
  return Object.keys(LAYOUT_PICKERS).find(key => element.matches(LAYOUT_PICKERS[key]));
}

function buildLayoutOptions(setting, choices) {
  const selected = game.settings.get(MODULE_ID, setting);
  return Object.entries(choices).map(([id, key]) => ({
    id, label: game.i18n.localize(key), selected: id === selected
  }));
}

const PRESET_LABEL_KEYS = Object.freeze({
  default: "PHASECLOCK.Theme.Presets.Default",
  cream: "PHASECLOCK.Theme.Presets.Cream",
  summer: "PHASECLOCK.Theme.Presets.Summer",
  winter: "PHASECLOCK.Theme.Presets.Winter",
  autumn: "PHASECLOCK.Theme.Presets.Autumn",
  spring: "PHASECLOCK.Theme.Presets.Spring",
  custom: "PHASECLOCK.Theme.Presets.Custom",
  "seasons-auto": "PHASECLOCK.Theme.Presets.SeasonsAuto"
});

function buildPresetOptions(selected) {
  const builtin = [
    "default",
    "cream",
    "summer",
    "winter",
    "autumn",
    "spring"
  ].map(id => ({
    id,
    label: game.i18n.localize(PRESET_LABEL_KEYS[id]),
    selected: id === selected
  }));
  const external = listThemePresets()
    .filter(preset => !preset.builtin)
    .map(preset => ({
      id: preset.id,
      label: preset.label,
      selected: preset.id === selected
    }));
  const special = ["custom", "seasons-auto"].map(id => ({
    id,
    label: game.i18n.localize(PRESET_LABEL_KEYS[id]),
    selected: id === selected
  }));
  const options = [...builtin, ...external, ...special];
  if ( selected && !options.some(option => option.id === selected) ) {
    options.unshift({ id: selected, label: selected, selected: true });
  }
  return options;
}

export class PhaseClockThemeApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;

  static DEFAULT_OPTIONS = {
    id: "phase-clock-theme",
    classes: ["phase-clock", "phase-clock-theme"],
    tag: "div",
    window: {
      title: "PHASECLOCK.Theme.WindowTitle",
      icon: "fa-solid fa-paintbrush",
      minimizable: true,
      resizable: true
    },
    position: {
      width: 720,
      height: 760,
      left: 260,
      top: 60
    },
    actions: {
      resetTheme: PhaseClockThemeApp.#onResetTheme,
      applyThemeForAll: PhaseClockThemeApp.#onApplyThemeForAll
    }
  };

  static PARTS = {
    theme: {
      template: "modules/phase-clock/templates/theme.hbs"
    }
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

  // Changing the client setting elsewhere must not discard unsaved theme edits.
  static syncLayout(setting, value) {
    const picker = this.instance?.element?.querySelector(LAYOUT_PICKERS[setting]);
    if ( picker ) picker.value = value;
  }

  async _prepareContext(options) {
    const stored = phaseClockEngine.storedTheme;
    const season = phaseClockEngine.getCurrentSeason();
    const resolved = resolveThemePreset(stored, season);
    const theme = { ...resolved, preset: stored.preset };
    return {
      theme,
      isGM: game.user.isGM,
      hasForcedTheme: Boolean(phaseClockEngine.forcedTheme),
      layoutOptions: buildLayoutOptions(SETTINGS.CALENDAR_LAYOUT, CALENDAR_LAYOUTS),
      clockLayoutOptions: buildLayoutOptions(SETTINGS.CLOCK_LAYOUT, CLOCK_LAYOUTS),
      setupLayoutOptions: game.user.isGM ? buildLayoutOptions(SETTINGS.SETUP_LAYOUT, SETUP_LAYOUT_CHOICES) : null,
      presetOptions: buildPresetOptions(theme.preset),
      phasePalette: theme.phaseColors.map((color, index) => ({ index: index + 1, color }))
    };
  }

  _onFirstRender() {
    // Foundry's module settings menu creates its own instance.
    this.constructor.instance = this;
  }

  _onRender(context, options) {
    const form = this.element.querySelector("[data-theme-form]");
    if ( !form ) return;
    preserveColorInputs(form);
    form.addEventListener("submit", event => {
      event.preventDefault();
      this.#save(form);
    });
    form.querySelector("button[type=submit]")?.addEventListener("click", event => {
      event.preventDefault();
      this.#save(form);
    });
    form.addEventListener("input", event => {
      if ( event.target.matches("[data-theme-preset]") || layoutSettingFor(event.target) ) return;
      this.#markCustom(form);
      this.#preview(form);
      this.#updateOutputs(form);
    });
    form.addEventListener("change", async event => {
      const setting = layoutSettingFor(event.target);
      if ( setting ) {
        try {
          await game.settings.set(MODULE_ID, setting, event.target.value);
        }
        catch ( error ) {
          event.target.value = game.settings.get(MODULE_ID, setting);
          ui.notifications.error(error.message);
        }
        return;
      }
      if ( event.target.matches("[data-theme-preset]") ) {
        this.#applyPreset(form, event.target.value);
        return;
      }
      this.#markCustom(form);
      this.#preview(form);
      this.#updateOutputs(form);
    });
    this.#updateOutputs(form);
  }

  #updateOutputs(form) {
    for ( const input of form.querySelectorAll("input[type=range][data-theme-number]") ) {
      const output = input.closest(".pc-range-field")?.querySelector("output");
      if ( output ) output.textContent = input.value;
    }
  }

  _onClose(options) {
    if ( this.constructor.instance === this ) this.constructor.instance = null;
    // The preview writes CSS directly, bypassing the engine's saved-theme cache.
    applyTheme(phaseClockEngine.storedTheme, phaseClockEngine.getCurrentSeason());
  }

  #markCustom(form) {
    const select = form.querySelector("[data-theme-preset]");
    if ( select && select.value !== "custom" ) select.value = "custom";
  }

  #collectTheme(form, overrides={}) {
    const color = name => readColorInput(form.querySelector(`[data-theme-color="${name}"]`));
    const number = name => Number(form.querySelector(`[data-theme-number="${name}"]`)?.value);
    const text = name => form.querySelector(`[data-theme-text="${name}"]`)?.value;
    return normalizeTheme({
      preset: overrides.preset ?? form.querySelector("[data-theme-preset]")?.value,
      background: color("background"),
      panel: color("panel"),
      text: color("text"),
      muted: color("muted"),
      accent: color("accent"),
      border: color("border"),
      clockFace: color("clockFace"),
      clockRim: color("clockRim"),
      innerFace: color("innerFace"),
      pointer: color("pointer"),
      moonShadow: color("moonShadow"),
      clockText: color("clockText"),
      clockMuted: color("clockMuted"),
      clockAccent: color("clockAccent"),
      clockBorder: color("clockBorder"),
      clockPointerOutline: color("clockPointerOutline"),
      clockEventBackground: color("clockEventBackground"),
      dayBorder: color("dayBorder"),
      calendarBackground: color("calendarBackground"),
      calendarDayBackground: color("calendarDayBackground"),
      headerBackground: color("headerBackground"),
      headerText: color("headerText"),
      weekdayColor: color("weekdayColor"),
      eventColor: color("eventColor"),
      specialDayColor: color("specialDayColor"),
      currentDayColor: color("currentDayColor"),
      panelOpacity: number("panelOpacity"),
      calendarBackgroundOpacity: number("calendarBackgroundOpacity"),
      calendarDayBackgroundOpacity: number("calendarDayBackgroundOpacity"),
      headerBackgroundOpacity: number("headerBackgroundOpacity"),
      headerTextOpacity: number("headerTextOpacity"),
      weekdayOpacity: number("weekdayOpacity"),
      eventOpacity: number("eventOpacity"),
      specialDayOpacity: number("specialDayOpacity"),
      currentDayOpacity: number("currentDayOpacity"),
      blur: number("blur"),
      radius: number("radius"),
      clockOpacity: number("clockOpacity"),
      clockFaceOpacity: number("clockFaceOpacity"),
      wedgeOpacity: number("wedgeOpacity"),
      innerFaceOpacity: number("innerFaceOpacity"),
      clockRimOpacity: number("clockRimOpacity"),
      clockBorderOpacity: number("clockBorderOpacity"),
      clockTextOpacity: number("clockTextOpacity"),
      clockPointerOpacity: number("clockPointerOpacity"),
      clockMoonOpacity: number("clockMoonOpacity"),
      clockEventOpacity: number("clockEventOpacity"),
      dayBorderOpacity: number("dayBorderOpacity"),
      fontPrimary: text("fontPrimary"),
      fontHeading: text("fontHeading"),
      clockFont: text("clockFont"),
      calendarFont: text("calendarFont"),
      calendarHeadingFont: text("calendarHeadingFont"),
      weekdayFont: text("weekdayFont"),
      phaseColors: Array.from(form.querySelectorAll("[data-theme-phase-color]"), readColorInput)
    });
  }

  #preview(form) {
    const theme = this.#collectTheme(form);
    applyTheme(theme, phaseClockEngine.getCurrentSeason());
  }

  #populateForm(form, theme) {
    for ( const [name, value] of Object.entries(theme) ) {
      if ( ["preset", "resolvedPreset", "phaseColors"].includes(name) ) continue;
      const input = form.querySelector(
        `[data-theme-color="${name}"], [data-theme-number="${name}"], [data-theme-text="${name}"]`);
      if ( input?.type === "color" ) setColorInput(input, value);
      else if ( input ) input.value = value;
    }
    form.querySelectorAll("[data-theme-phase-color]").forEach((input, index) => {
      setColorInput(input, theme.phaseColors[index % theme.phaseColors.length]);
    });
    const preset = form.querySelector("[data-theme-preset]");
    if ( preset ) preset.value = theme.preset;
  }

  #applyPreset(form, presetId) {
    let theme;
    if ( presetId === "custom" ) {
      theme = this.#collectTheme(form, { preset: "custom" });
    }
    else if ( presetId === "seasons-auto" ) {
      theme = resolveThemePreset({ preset: "seasons-auto" }, phaseClockEngine.getCurrentSeason());
      theme.preset = "seasons-auto";
    }
    else {
      theme = getThemePreset(presetId);
    }
    if ( !theme ) return;
    this.#populateForm(form, theme);
    this.#preview(form);
    this.#updateOutputs(form);
  }

  async #save(form) {
    try {
      const theme = await phaseClockEngine.saveTheme(this.#collectTheme(form));
      applyTheme(theme, phaseClockEngine.getCurrentSeason());
      ui.notifications.info(game.i18n.localize("PHASECLOCK.Theme.Saved"));
    }
    catch ( error ) {
      console.error("Phase Clock | Failed to save theme", error);
      ui.notifications.error(error.message);
    }
  }

  static #onResetTheme() {
    const defaults = defaultTheme();
    const form = this.element.querySelector("[data-theme-form]");
    if ( !form ) return;
    this.#populateForm(form, defaults);
    this.#preview(form);
    this.#updateOutputs(form);
    ui.notifications.info(game.i18n.localize("PHASECLOCK.Theme.DefaultLoaded"));
  }

  static async #onApplyThemeForAll() {
    if ( !game.user.isGM ) {
      ui.notifications.warn(game.i18n.localize("PHASECLOCK.Theme.GMOnly"));
      return;
    }
    const form = this.element.querySelector("[data-theme-form]");
    if ( !form ) return;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("PHASECLOCK.Theme.ApplyForAllTitle") },
      content: `<p>${foundry.utils.escapeHTML(game.i18n.localize("PHASECLOCK.Theme.ApplyForAllConfirm"))}</p>`,
      yes: { icon: "fa-solid fa-users", label: game.i18n.localize("PHASECLOCK.Theme.ApplyForAll") },
      no: { icon: "fa-solid fa-xmark", label: game.i18n.localize("PHASECLOCK.Common.Cancel") }
    });
    if ( !confirmed ) return;
    try {
      const theme = await phaseClockEngine.setThemeForAll(this.#collectTheme(form));
      applyTheme(theme, phaseClockEngine.getCurrentSeason());
      ui.notifications.info(game.i18n.localize("PHASECLOCK.Theme.AppliedForAll"));
    }
    catch ( error ) {
      console.error("Phase Clock | Failed to apply theme for all clients", error);
      ui.notifications.error(error.message);
    }
  }
}
