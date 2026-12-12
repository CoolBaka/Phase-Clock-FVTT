import { defaultTheme } from "./constants.mjs";
import { normalizeTheme } from "./calendar-utils.mjs";
import { applyTheme } from "./theme.mjs";
import { phaseClockEngine } from "./engine.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class PhaseClockThemeApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;

  static DEFAULT_OPTIONS = {
    id: "phase-clock-theme",
    classes: ["phase-clock", "phase-clock-theme"],
    tag: "div",
    window: {
      title: "Phase Clock — Theme",
      icon: "fa-solid fa-paintbrush",
      minimizable: true,
      resizable: true
    },
    position: {
      width: 660,
      height: 720,
      left: 260,
      top: 70
    },
    actions: {
      resetTheme: PhaseClockThemeApp.#onResetTheme
    }
  };

  static PARTS = {
    theme: {
      template: "modules/phase-clock/templates/theme.hbs"
    }
  };

  static async open() {
    if ( this.instance?.rendered ) {
      this.instance.bringToFront();
      return this.instance;
    }
    const app = this.instance = new this();
    await app.render({ force: true });
    return app;
  }

  async _prepareContext(options) {
    const theme = phaseClockEngine.theme;
    return {
      theme,
      phasePalette: theme.phaseColors.map((color, index) => ({ index: index + 1, color }))
    };
  }

  _onRender(context, options) {
    const form = this.element.querySelector("[data-theme-form]");
    if ( !form ) return;
    form.addEventListener("submit", event => {
      event.preventDefault();
      this.#save(form);
    });
    form.querySelector("button[type=submit]")?.addEventListener("click", event => {
      event.preventDefault();
      this.#save(form);
    });
    form.addEventListener("input", () => {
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
    phaseClockEngine.applyCurrentTheme();
  }

  #collectTheme(form) {
    const color = name => form.querySelector(`[data-theme-color="${name}"]`)?.value;
    return normalizeTheme({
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
      panelOpacity: Number(form.querySelector("[data-theme-number=\"panelOpacity\"]")?.value),
      blur: Number(form.querySelector("[data-theme-number=\"blur\"]")?.value),
      radius: Number(form.querySelector("[data-theme-number=\"radius\"]")?.value),
      clockOpacity: Number(form.querySelector("[data-theme-number=\"clockOpacity\"]")?.value),
      clockFaceOpacity: Number(form.querySelector("[data-theme-number=\"clockFaceOpacity\"]")?.value),
      wedgeOpacity: Number(form.querySelector("[data-theme-number=\"wedgeOpacity\"]")?.value),
      innerFaceOpacity: Number(form.querySelector("[data-theme-number=\"innerFaceOpacity\"]")?.value),
      clockRimOpacity: Number(form.querySelector("[data-theme-number=\"clockRimOpacity\"]")?.value),
      clockBorderOpacity: Number(form.querySelector("[data-theme-number=\"clockBorderOpacity\"]")?.value),
      clockTextOpacity: Number(form.querySelector("[data-theme-number=\"clockTextOpacity\"]")?.value),
      clockPointerOpacity: Number(form.querySelector("[data-theme-number=\"clockPointerOpacity\"]")?.value),
      clockMoonOpacity: Number(form.querySelector("[data-theme-number=\"clockMoonOpacity\"]")?.value),
      clockEventOpacity: Number(form.querySelector("[data-theme-number=\"clockEventOpacity\"]")?.value),
      dayBorderOpacity: Number(form.querySelector("[data-theme-number=\"dayBorderOpacity\"]")?.value),
      fontPrimary: form.querySelector("[data-theme-text=\"fontPrimary\"]")?.value,
      fontHeading: form.querySelector("[data-theme-text=\"fontHeading\"]")?.value,
      clockFont: form.querySelector("[data-theme-text=\"clockFont\"]")?.value,
      phaseColors: Array.from(form.querySelectorAll("[data-theme-phase-color]")).map(input => input.value)
    });
  }

  #preview(form) {
    applyTheme(this.#collectTheme(form));
  }

  async #save(form) {
    try {
      const theme = await phaseClockEngine.saveTheme(this.#collectTheme(form));
      applyTheme(theme);
      ui.notifications.info("Theme saved for this client.");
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
    for ( const [name, value] of Object.entries(defaults) ) {
      if ( name === "phaseColors" ) continue;
      const input = form.querySelector(
        `[data-theme-color="${name}"], [data-theme-number="${name}"], [data-theme-text="${name}"]`);
      if ( input ) input.value = value;
    }
    form.querySelectorAll("[data-theme-phase-color]").forEach((input, index) => {
      input.value = defaults.phaseColors[index % defaults.phaseColors.length];
    });
    this.#preview(form);
    this.#updateOutputs(form);
    ui.notifications.info("Default theme loaded. Save the theme to keep it.");
  }
}
