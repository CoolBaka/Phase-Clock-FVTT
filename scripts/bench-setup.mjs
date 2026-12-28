import { clamp, dateFromParts, mod, normalizeState } from "./calendar-utils.mjs";
import { phaseClockEngine as engine } from "./engine.mjs";
import { openSymbolPalette, phaseSymbolOptions } from "./phase-symbol-picker.mjs";
import {
  createBenchDraft, benchCalendar, benchRows, addBenchRow, moveBenchRow, removeBenchRow,
  setWeekdayCustom, copyBenchPhases
} from "./bench-draft.mjs";
import { wireBenchDial } from "./bench-dial.mjs";
import { benchArt, benchPanel, benchTimeView, seasonIcon } from "./bench-view.mjs";

const text = key => game.i18n.localize("PHASECLOCK." + key);
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);

async function confirm(title, message, yes) {
  return foundry.applications.api.DialogV2.confirm({
    window: { title: text(title) },
    content: `<p>${foundry.utils.escapeHTML(text(message))}</p>`,
    yes: { label:text(yes) }, no: { label:text("Common.Cancel") }
  });
}

// Keep the active editor mounted during live previews. In particular, replacing
// number/color inputs interrupts decimal entry and closes native color pickers.
function paintPanel(panel, html, editing) {
  const active = panel.ownerDocument.activeElement;
  if ( !editing || !panel.contains(active) ) {
    panel.innerHTML = html;
    return;
  }
  const template = panel.ownerDocument.createElement("template");
  template.innerHTML = html;
  function update(old, next) {
    if ( old === active || old.isEqualNode(next) ) return;
    if ( !old.contains(active) || old.nodeName !== next.nodeName ) {
      old.replaceWith(next);
      return;
    }
    if ( old.nodeType === 1 ) {
      for ( const name of old.getAttributeNames() ) if ( !next.hasAttribute(name) ) old.removeAttribute(name);
      for ( const attr of next.attributes ) old.setAttribute(attr.name,attr.value);
    }
    const before = [...old.childNodes], after = [...next.childNodes];
    for ( const [i,child] of after.entries() ) {
      if ( before[i] ) update(before[i], child);
      else old.append(child);
    }
    for ( const child of before.slice(after.length) ) child.remove();
  }
  const copy = panel.cloneNode(false);
  copy.append(template.content);
  update(panel, copy);
}

export class BenchSetup {
  #app;
  #icons;
  #root;
  #panel;
  #detach;
  #listeners;
  #draft;
  #original;
  #tab = "phases";
  #weekday = null;
  #indices = {};
  #expanded = true;
  #target = null;
  #busy = false;
  #status = "";
  #conflict = false;

  constructor(app, icons) {
    this.#app = app;
    this.#icons = icons;
    const live = engine.getSnapshot();
    this.#reset(live);
    this.#indices = {
      phases:live.state.phase, weekdays:live.date.weekdayIndex, months:live.date.month,
      seasons:live.calendar.seasons.findIndex(s=>s.id===live.season?.id)
    };
  }

  get dirty() { return !same(this.#original, this.#draft); }
  get busy() { return this.#busy; }
  get #section() { return this.#weekday === null ? this.#tab : "phases"; }
  get #key() { return this.#weekday === null ? this.#tab : "custom"; }
  get #rows() { return benchRows(this.#draft, this.#section, this.#weekday); }
  get #index() { return clamp(this.#indices[this.#key] ?? 0, 0, Math.max(0, this.#rows.length - 1)); }
  get #record() { return this.#rows[this.#index]; }

  #reset(live) {
    this.#draft = createBenchDraft(live.calendar, engine.timePermission);
    this.#original = createBenchDraft(live.calendar, engine.timePermission);
    if ( !this.#draft.weekdayPhases[this.#weekday] ) this.#weekday = null;
    this.#conflict = false;
  }

  mount(root) {
    this.unmount();
    this.#root = root;
    this.#panel = root.querySelector(".cb-panel");
    this.#listeners = new AbortController();
    const { signal } = this.#listeners;
    const handle = root.querySelector("[data-bench-handle]");
    handle.addEventListener("pointerdown", event => {
      if ( event.button !== 0 || event.target.closest("button") ) return;
      const { left, top } = this.#app.position;
      const drag = next => this.#app.setPosition({
        left:left + next.clientX - event.clientX, top:top + next.clientY - event.clientY
      });
      handle.setPointerCapture(event.pointerId);
      handle.addEventListener("pointermove", drag, { signal });
      handle.addEventListener("lostpointercapture", () => handle.removeEventListener("pointermove",drag), { once:true, signal });
    }, { signal });
    handle.addEventListener("dblclick", e => {
      if ( !e.target.closest("button") ) this.#app.minimize();
    }, { signal });
    root.addEventListener("click", e => {
      const button = e.target.closest("[data-bench-command]");
      if ( !button || button.disabled || this.#busy ) return;
      // The symbol button acquires its popover target during this click. Do not
      // let the browser activate the new target a second time and close it.
      e.preventDefault();
      this.#command(button).catch(error => {
        console.error("Phase Clock | Setup action failed", error);
        ui.notifications.error(error.message);
      });
    }, { signal });
    for ( const event of ["input", "change", "focusout"] ) {
      this.#panel.addEventListener(event, e => {
        if ( e.target.matches("[data-cb-field]") ) this.#edit(e.target,e.type);
      }, { signal });
    }
    this.#detach = wireBenchDial(this.#panel, {
      select:i => this.#select(i),
      toggle:() => { this.#expanded = !this.#expanded; this.draw(); },
      move:(from,to) => this.#move(from,to),
      length:(i,value) => {
        if ( this.#section !== "phases" || !this.#rows[i] ) return;
        this.#rows[i].length = value;
        this.#indices[this.#key] = i;
        this.#status = "";
        this.draw(true);
      }
    });
    this.draw();
  }

  unmount() {
    this.#detach?.();
    this.#listeners?.abort();
    this.#root = this.#panel = null;
  }

  async confirmDiscard() {
    return !this.dirty || confirm("Bench.DiscardTitle", "Bench.DiscardMessage", "Bench.Discard");
  }

  refresh(calendarChanged=false) {
    if ( !this.#root || this.#busy ) return;
    if ( calendarChanged ) {
      if ( !this.dirty ) this.#reset(engine.getSnapshot());
      else this.#conflict = true;
    }
    this.draw(true);
  }

  #drawShell(live, dirty) {
    const root = this.#root;
    const name = this.#draft.name.trim().split(/\s+/);
    const last = root.ownerDocument.createElement("span");
    last.textContent = name.pop();
    root.querySelector("[data-bench-name]").replaceChildren(name.join(" ") + " ", last);
    const { date, phase } = live;
    root.querySelector("[data-bench-date]").textContent =
      `${date.weekdayName.slice(0,3)} ${date.day+1} ${date.monthAbbr} ${date.year} · ${phase.name}`;
    const art = benchArt(live.season);
    root.querySelector("[data-bench-art]").style.backgroundImage = art ? `url("${art}")` : "";
    root.querySelector("[data-bench-moons]").textContent = this.#draft.moons.length;
    for ( const btn of root.querySelectorAll(".cb-tabs button") ) {
      btn.setAttribute("aria-pressed", String(this.#tab === btn.dataset.section));
    }
    const status = root.querySelector(".cb-status");
    status.querySelector("span").textContent = this.#conflict ? text("Bench.Conflict") :
      (this.#status || text(dirty ? "Bench.Dirty" : "Settings.FooterNote"));
    status.querySelector("i").className = "fa-solid fa-" + (dirty ? "pen" : "users");
    status.classList.toggle("cb-dirty", dirty);
    root.querySelector('[data-bench-command="discard"]').hidden = !dirty && !this.#conflict;
  }

  draw(editing=false) {
    if ( !this.#root ) return;
    const live = engine.getSnapshot();
    const dirty = this.dirty;
    this.#drawShell(live,dirty);
    const active = this.#root.ownerDocument.activeElement;
    const command = this.#panel.contains(active) ? active.dataset.benchCommand : null;
    const domIndex = active?.dataset?.index;
    const html = benchPanel({
      draft:this.#draft, section:this.#section, weekday:this.#weekday, index:this.#index,
      rows:this.#rows, expanded:this.#expanded, target:this.#target ?? live.state, dirty, live
    });
    paintPanel(this.#panel, html, editing);
    if ( command && !editing ) {
      const buttons = [...this.#panel.querySelectorAll("[data-bench-command]")];
      buttons.find(b => b.dataset.benchCommand===command && b.dataset.index===domIndex)?.focus({ preventScroll:true });
    }
  }

  #select(i) {
    this.#indices[this.#key] = i;
    this.draw();
  }

  #move(from, to) {
    if ( !moveBenchRow(this.#draft,this.#section,from,to,this.#weekday) ) return;
    this.#status = "";
    this.#select(to);
  }

  #visit(section, weekday=null) {
    this.#tab = section;
    this.#weekday = weekday;
    this.#status = "";
    this.#panel.parentElement.scrollTop = 0;
    this.draw();
  }

  #setTarget(value) {
    const live = engine.getSnapshot();
    const normalized = normalizeState(live.calendar,live.specialDays,value);
    this.#target = same(live.state,normalized) ? null : normalized;
  }

  #edit(el, event) {
    if ( this.#busy ) return;
    const key = el.dataset.cbField;
    const numeric = el.type === "number";
    if ( numeric && (!el.validity.valid || !Number.isFinite(el.valueAsNumber)) ) {
      if ( event !== "input" ) el.value = el.defaultValue;
      return;
    }
    const value = numeric ? el.valueAsNumber : el.value;
    if ( numeric ) el.defaultValue = el.value;
    if ( event === "focusout" ) return;
    const index = this.#index;
    const section = this.#section;
    if ( section === "time" ) {
      const live = engine.getSnapshot();
      const { date, phase, day } = benchTimeView(live,this.#target ?? live.state);
      if ( key === "phase" ) this.#setTarget({ day, phase:Number(value) });
      else {
        const parts = { ...date, [key]:Number(value) - (key === "day" ? 1 : 0) };
        const target = dateFromParts(live.calendar, parts.year, parts.month, parts.day);
        this.#setTarget({ day:target.absoluteDay, phase });
      }
    } else if ( section === "weekdays" ) {
      if ( key === "custom" ) setWeekdayCustom(this.#draft,index,el.checked);
      else this.#draft.weekdays[index] = value;
    } else {
      const calendar = section === "calendar";
      const item = !calendar ? this.#record : ["every","month","days"].includes(key)
        ? this.#draft.leapYear : this.#draft;
      if ( !Object.hasOwn(item,key) ) return;
      const next = typeof item[key] === "number" ? Number(value) : value;
      if ( item[key] === next ) return;
      item[key] = next;
    }
    this.#status = "";
    this.draw(true);
  }

  #chooseSymbol(button) {
    const season = this.#section === "seasons";
    const choices = season
      ? this.#icons(this.#record.icon).map(choice => ({ ...choice, html:seasonIcon(choice.value) }))
      : phaseSymbolOptions(this.#index);
    const label = text(season ? "Settings.SeasonIcon" : "PhaseSymbols.Label");
    const record = this.#record;
    openSymbolPalette(this.#root,button,choices,label,value => {
      record[season ? "icon" : "symbol"] = value;
      this.#status = "";
      this.draw();
    });
  }

  async #command(button) {
    if ( !game.user.isGM ) return;
    const { benchCommand:cmd, index, section } = button.dataset;
    const n = this.#index;
    switch ( cmd ) {
      case "close": return this.#app.close();
      case "minimize": return this.#app.minimize();
      case "tab": return this.#visit(section);
      case "time": return this.#visit("time");
      case "row": return this.#select(Number(index));
      case "prev": case "next":
        return this.#select(mod(n+(cmd === "prev" ? -1 : 1),this.#rows.length));
      case "add": {
        const at = addBenchRow(this.#draft,this.#section,this.#weekday,engine.theme);
        this.#status = "";
        this.#select(at);
        const input = this.#panel.querySelector('[data-cb-field="name"]');
        input?.focus();
        input?.select();
        return;
      }
      case "up": return this.#move(n,n-1);
      case "down": return this.#move(n,n+1);
      case "remove":
        if ( removeBenchRow(this.#draft,this.#section,n,this.#weekday) ) {
          this.#indices[this.#key] = Math.max(0, Math.min(n,this.#rows.length-1));
        }
        break;
      case "symbol": return this.#chooseSymbol(button);
      case "shorter": case "longer":
        this.#record.length = Math.max(.1, Math.round((this.#record.length + (cmd==="longer" ? .1 : -.1))*100)/100);
        break;
      case "weekday":
        this.#indices.custom = 0;
        return this.#visit("weekdays",n);
      case "defaults": return this.#visit("phases");
      case "back": return this.#visit("weekdays");
      case "copy":
        if ( !await confirm("Settings.CopyDefaultPhases","Bench.CopyMessage","Settings.CopyDefaultPhases") ) return;
        copyBenchPhases(this.#draft,this.#weekday);
        this.#indices.custom = 0;
        break;
      case "yesterday": case "tomorrow": case "phase": {
        const { day, phase } = this.#target ?? engine.state;
        this.#setTarget(cmd === "phase" ? { day, phase:Number(index) } : {
          day:day + (cmd==="yesterday" ? -1 : 1), phase
        });
        break;
      }
      case "discard":
        if ( !await this.confirmDiscard() ) return;
        this.#reset(engine.getSnapshot());
        break;
      case "apply": case "save": return this.#commit(cmd);
      default: return;
    }
    this.#status = "";
    this.draw();
  }

  async #commit(cmd) {
    if ( !game.user.isGM || this.#busy ) return;
    this.#busy = true;
    const root = this.#root;
    root.inert = true;
    try {
      if ( cmd === "apply" ) {
        // Only the engine writes time. It also handles the clock animation and alarms.
        const live = engine.getSnapshot();
        const { day, phase } = benchTimeView(live,this.#target ?? live.state);
        await engine.setTime({ absoluteDay:day, phase });
        this.#target = null;
        this.#status = text("Settings.TimeUpdated");
      } else {
        const latest = createBenchDraft(engine.calendar,engine.timePermission);
        if ( !same(this.#original, latest) ) {
          this.#conflict = true;
          if ( !await confirm("Bench.Conflict","Bench.Overwrite","Settings.SaveSettings") ) return;
        }
        await engine.saveCalendar(benchCalendar(this.#draft));
        await engine.saveTimePermission(this.#draft.permission);
        this.#reset(engine.getSnapshot());
        this.#status = text("Settings.Saved");
      }
      ui.notifications.info(this.#status);
    } finally {
      root.inert = false;
      this.#busy = false;
      this.draw();
    }
  }
}
