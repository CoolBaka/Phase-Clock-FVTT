import { PHASE_SYMBOLS, normalizePhaseSymbol, phaseSymbolHtml } from "./phase-symbols.mjs";

const label = key => game.i18n.localize(`PHASECLOCK.PhaseSymbols.${key}`);

function renderTrigger(button, index) {
  const symbol = normalizePhaseSymbol(button.value);
  button.value = symbol;
  button.innerHTML = phaseSymbolHtml({ symbol }, index);
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-label", `${label("Label")} ${index + 1} · ${label(symbol)}`);
  button.title = button.getAttribute("aria-label");
}

/** Recompute position numbers after inserting, removing, copying or moving rows. */
export function refreshPhaseSymbols(rows) {
  rows.querySelectorAll("[data-phase-symbol]").forEach(renderTrigger);
}

function openPicker(root, trigger) {
  const rows = trigger.closest("[data-symbol-rows]");
  const index = Array.from(rows.querySelectorAll("[data-phase-symbol]")).indexOf(trigger);
  openSymbolPalette(root, trigger, phaseSymbolOptions(index), label("Label"), symbol => {
    trigger.value = symbol;
    renderTrigger(trigger, index);
  });
}

export function phaseSymbolOptions(index) {
  return PHASE_SYMBOLS.map(value => ({
    value, label: label(value), html: phaseSymbolHtml({ symbol: value }, index)
  }));
}

/** Reuse the top-layer keyboard picker for single-record and row editors. */
export function openSymbolPalette(root, trigger, choices, title, onSelect) {
  const doc = root.ownerDocument;
  const picker = doc.createElement("div");
  picker.className = "pc-symbol-palette";
  picker.popover = "auto";
  picker.setAttribute("role", "dialog");
  picker.setAttribute("aria-label", title);
  const buttons = choices.map(choice => {
    const option = doc.createElement("button");
    option.type = "button";
    option.value = choice.value;
    option.title = choice.label;
    option.setAttribute("aria-label", option.title);
    option.setAttribute("aria-pressed", String(choice.value === trigger.value));
    option.innerHTML = choice.html;
    if ( choice.value === "number" ) option.append(option.title);
    option.addEventListener("click", () => {
      picker.hidePopover();
      trigger.focus({ preventScroll: true });
      onSelect(choice.value);
    });
    return option;
  });
  picker.append(...buttons);
  picker.addEventListener("keydown", event => {
    if ( event.key === "Escape" ) {
      event.preventDefault();
      event.stopPropagation();
      picker.hidePopover();
      trigger.focus({ preventScroll: true });
      return;
    }
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -6, ArrowDown: 6 }[event.key];
    if ( !delta ) return;
    event.preventDefault();
    event.stopPropagation();
    const next = buttons.indexOf(event.target) + delta;
    buttons[Math.max(0, Math.min(next, buttons.length - 1))].focus();
  });
  picker.addEventListener("beforetoggle", event => {
    const open = event.newState === "open";
    trigger.setAttribute("aria-expanded", String(open));
    if ( !open ) {
      trigger.popoverTargetElement = null;
      queueMicrotask(() => picker.remove());
    }
  });
  // The top layer keeps the picker out of the editor's scrolling/clipping region.
  root.append(picker);
  trigger.popoverTargetElement = picker;
  picker.showPopover();
  const rect = trigger.getBoundingClientRect();
  const { clientWidth, clientHeight } = doc.documentElement;
  const left = Math.min(rect.left, clientWidth - picker.offsetWidth - 8);
  const top = rect.bottom + 5 + picker.offsetHeight < clientHeight
    ? rect.bottom + 5 : rect.top - picker.offsetHeight - 5;
  picker.style.left = `${Math.max(8, left)}px`;
  picker.style.top = `${Math.max(8, top)}px`;
  (picker.querySelector('[aria-pressed="true"]') ?? buttons[0])?.focus({ preventScroll: true });
}

export function bindPhaseSymbols(root) {
  root.querySelectorAll("[data-symbol-rows]").forEach(refreshPhaseSymbols);
  root.addEventListener("click", event => {
    const trigger = event.target.closest("[data-phase-symbol]");
    if ( !trigger ) return;
    event.preventDefault();
    if ( trigger.popoverTargetElement ) trigger.popoverTargetElement.hidePopover();
    else openPicker(root, trigger);
  });
}
