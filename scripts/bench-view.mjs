import {
  dateFromAbsolute, formatDateLong, getBaseYearLength, getMonthDays, getMoonView,
  getPhaseSchedule, getSeasonForMonth, normalizeState, safeIconClass
} from "./calendar-utils.mjs";
import { MODULE_ID, SEASON_THEME_IDS, TIME_PERMISSIONS } from "./constants.mjs";
import { benchDial, benchRegister } from "./bench-dial.mjs";
import { moonIconHtml } from "./moon-icon.mjs";
import { phaseSymbolHtml } from "./phase-symbols.mjs";

const text = key => game.i18n.localize("PHASECLOCK." + key);
const fmt = (key, vars) => game.i18n.format("PHASECLOCK." + key, vars);
const esc = value => foundry.utils.escapeHTML(String(value ?? ""));
const pad = n => String(n).padStart(2, "0");
const icon = name => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
export const seasonIcon = value => `<i class="${esc(safeIconClass(value))}" aria-hidden="true"></i>`;
const nameOf = item => typeof item === "string" ? item : item.name;
const names = rows => rows.map((row, i) => [i, nameOf(row)]);
const phaseCount = n => `${n} ${text(n === 1 ? "Desk.Phase" : "Desk.Phases")}`;
const color = value => /^#[0-9a-f]{3,8}$/i.test(value) || /^(rgb|hsl)a?\([0-9.,% +\/-]+\)$/i.test(value)
  ? value : "#987643";
const tint = value => `style="--cb-hue:${color(value)}"`;
const units = val => +Number(val).toFixed(6);
const note = (message, glyph="circle-info") => `<div class="cb-hint">${icon(glyph)}<span>${esc(message)}</span></div>`;
const heading = key => `<h2>${esc(text(key))}</h2>`;
const field = (label, body, full=false) => `<div class="cb-field${full ? " cb-full" : ""}"><span>${esc(label)}</span>${body}</div>`;

const tabs = [
  ["calendar", "compass", "Settings.Calendar"],
  ["time", "clock", "Bench.Time"],
  ["seasons", "leaf", "Settings.Seasons"],
  ["months", "calendar-days", "Settings.Months"],
  ["weekdays", "calendar-week", "Bench.Weekdays"],
  ["phases", "sun", "Common.Phases"],
  ["moons", "moon", "Settings.Moons"]
];
export const benchTabs = () => tabs.map(([key, glyph, label]) => ({
  key, name: text(label), icon: "fa-solid fa-" + glyph, moons: key === "moons"
}));
export const benchArt = season => SEASON_THEME_IDS.includes(season?.themeSeason)
  ? `modules/${MODULE_ID}/assets/desk/${season.themeSeason}.svg` : "";

function button(cmd, glyph, key, cls="cb-out", disabled=false) {
  const title = esc(text(key));
  const compact = cls.includes("cb-icon");
  return `<button type="button" class="${cls}" data-bench-command="${cmd}"${disabled ? " disabled" : ""}
    ${compact ? `aria-label="${title}" data-tooltip="${title}"` : ""}>${icon(glyph)}${compact ? "" : title}</button>`;
}

function control(key, value, label, options={}) {
  const { type="text", choices, step=1, min, max } = options;
  const attrs = `data-cb-field="${key}" aria-label="${esc(label)}"`;
  if ( choices ) {
    const list = choices.map(([id, name]) =>
      `<option value="${esc(id)}"${id === value ? " selected" : ""}>${esc(name)}</option>`);
    return `<select ${attrs}>${list.join("")}</select>`;
  }
  const limits = type === "number" ? `step="${step}" ${min == null ? "" : `min="${min}"`} ${max == null ? "" : `max="${max}"`}` : "";
  return `<input ${attrs} type="${type}" value="${esc(value)}" ${key === "abbr" ? 'maxlength="3"' : ""} ${limits}>`;
}
const numeric = (key, value, label, min, step=1, max) => control(key, value, label, { type:"number", min, step, max });
const select = (key, value, label, choices) => control(key, value, label, { choices });
function entry(key, value, labelKey, options={}, full=false) {
  const label = text(labelKey);
  return field(label, control(key, value, label, options), full);
}
function palette(row, full=false) {
  const label = text("Common.Color");
  return field(label, `<div class="cb-pair">${control("color", row.color, label, { type:"color" })}
    <span class="cb-hex">${esc(row.color)}</span></div>`, full);
}

export function nextLeapYear(calendar, year) {
  const { every, days } = calendar.leapYear;
  if ( !every || !days ) return null;
  const n = Math.max(0, Math.ceil((year + 1 - calendar.startYear) / every));
  return calendar.startYear + n * every;
}

function calendarView(draft, live) {
  const leap = draft.leapYear;
  const year = dateFromAbsolute(draft, live.state.day).year;
  const next = nextLeapYear(draft, year);
  const regular = getBaseYearLength(draft);
  const perms = TIME_PERMISSIONS.map(p => [p, text("Permissions." + ({all:"All", trusted:"Trusted", gm:"GM"})[p])]);
  const summary = next === null ? text("Bench.NoLeap") : fmt("Bench.NextLeap", { days:regular + leap.days, year:next });
  return `<div class="cb-sheet"><div class="cb-form">
    ${entry("name", draft.name, "Settings.CalendarName")}
    ${entry("startYear", draft.startYear, "Settings.StartYear", { type:"number" })}
    ${entry("weekdayOffset", draft.weekdayOffset, "Settings.WeekdayFirstDay", { choices:names(draft.weekdays) })}
    ${entry("permission", draft.permission, "Settings.TimePermission", { choices:perms })}
  </div>
  <div class="cb-summary">${icon("calendar-week")} ${esc(text("Settings.WeekLength"))} <b>${draft.weekdays.length}</b> ·
    ${esc(fmt("Bench.NormalYear", { days:regular }))}</div>
  ${heading("Settings.LeapYears")}
  <div class="cb-form cb-three">
    ${entry("every", leap.every, "Settings.LeapEvery", { type:"number", min:0 })}
    ${entry("month", leap.month, "Settings.LeapMonth", { choices:names(draft.months) })}
    ${entry("days", leap.days, "Settings.LeapDays", { type:"number", min:0 })}
  </div>
  <div class="cb-summary">${icon("calendar-days")} ${esc(summary)}</div>
  ${note(text("Settings.LeapYearsDesc"))}</div>`;
}

export function benchTimeView(live, target) {
  const { calendar, specialDays } = live;
  const state = normalizeState(calendar, specialDays, target);
  const schedule = getPhaseSchedule(calendar, specialDays, state.day);
  return { ...state, schedule, date:schedule.date };
}

function scheduleLabel(schedule) {
  if ( schedule.special ) return fmt("Calendar.ScheduleSpecial", { name:schedule.special.name });
  if ( schedule.source === "weekday" ) return fmt("Calendar.ScheduleWeekly", { weekday:schedule.weekdayName });
  return text("Calendar.ScheduleDefault");
}

function timeView({ live, target, dirty }) {
  const { calendar, state } = live;
  const { day, phase, date, schedule } = benchTimeView(live, target);
  const phases = schedule.phases;
  const same = state.day === day && state.phase === phase;
  const total = phases.reduce((sum,p) => sum + p.length, 0);
  const buttons = phases.map((p,i) => `<button type="button" data-bench-command="phase" data-index="${i}"
    aria-label="${esc(p.name)}" aria-pressed="${i === phase}" data-tooltip="${esc(p.name)}"
    style="background-color:${color(p.color)};flex:${p.length * 10}">
    ${p.length / total >= 0.1 ? phaseSymbolHtml(p,i) : ""}</button>`).join("");
  return `<div class="cb-sheet">
    <div class="cb-world">
      <div class="cb-caption">${icon("clock")} ${esc(text("Bench.WorldTime"))}</div>
      <strong>${esc(live.dateLong)} · ${esc(live.phase.name)}</strong>
      <span>${esc(live.dateLabel)} · ${esc(scheduleLabel(live.layout))}</span>
    </div>
    <div class="cb-caption">${esc(text("Bench.Proposed"))}</div>
    <div class="cb-time-bar">
      ${button("yesterday", "chevron-left", "Bench.PreviousDay", "cb-icon cb-out")}
      <b>${esc(formatDateLong(calendar, day))}</b>
      ${button("tomorrow", "chevron-right", "Bench.NextDay", "cb-icon cb-out")}
    </div>
    <div class="cb-form cb-three">
      ${entry("year", date.year, "Common.Year", { type:"number" })}
      ${entry("month", date.month, "Common.Month", { choices:names(calendar.months) })}
      ${entry("day", date.day + 1, "Common.Day", { type:"number", min:1, max:getMonthDays(calendar, date.month, date.year) })}
    </div>
    ${field(scheduleLabel(schedule), `<div class="cb-pair" ${tint(phases[phase].color)}>
      ${phaseSymbolHtml(phases[phase], phase)}
      ${select("phase", phase, text("Common.Phase"), phases.map((p,i)=>[i,pad(i+1)+" · "+p.name]))}</div>`)}
    <div class="cb-track">${buttons}</div>
    <div class="cb-apply"><span>${esc(text(dirty ? "Bench.SavedOnly" : "Settings.CurrentTimeDesc"))}</span>
      ${button("apply", "clock", "Settings.ApplyTime", "cb-primary", same)}</div>
  </div>`;
}

const kinds = {
  phases:["Settings.DefaultPhases", "Settings.AddPhase", "Common.Phase"],
  weekdays:["Settings.Weekdays", "Settings.AddWeekday", "Bench.Weekday"],
  months:["Settings.Months", "Settings.AddMonth", "Common.Month"],
  seasons:["Settings.Seasons", "Settings.AddSeason", "Common.Season"],
  moons:["Settings.Moons", "Settings.AddMoon", "Settings.MoonColumn"]
};

function toolbar({ section, rows, draft, weekday }) {
  if ( section === "time" || section === "calendar" ) {
    return `<div class="cb-bar">${heading(section === "time" ? "Settings.CurrentTime" : "Bench.Rules")}</div>`;
  }
  const [title, add] = kinds[section];
  const custom = weekday !== null;
  return `<div class="cb-bar"><h2>${esc(custom ? fmt("Settings.PhasesFor",{name:draft.weekdays[weekday]}) : text(title))}
    <span class="cb-count">${rows.length}</span></h2>
    <div class="cb-tools">${custom ? button("back","chevron-left","Settings.Weekdays","cb-out cb-icon")
      + button("copy","copy","Settings.CopyDefaultPhases") : ""}
    ${button("add","plus",add)}</div></div>`;
}

function strip(phases) {
  return `<div class="cb-mini-strip" aria-hidden="true">${phases.map(p =>
    `<span style="background-color:${color(p.color)};flex:${p.length * 10}"></span>`).join("")}</div>`;
}
const moonLabel = moon => text("Desk.Moon" + moon.phaseIndex);
function moonReading(moon) {
  return `<div class="cb-moon-reading" aria-live="polite">${moonIconHtml(moon)}
    <div><b>${esc(moonLabel(moon))}</b>
    <span>${esc(fmt("Bench.Illumination", { percent:moon.illuminationPercent }))}</span></div></div>`;
}

function recordList({ section, draft, rows, index }) {
  const header = { moons:["Settings.MoonColumn","Bench.CycleLight"], months:["Common.Month","Bench.DaysSeason"] }[section];
  const labels = header ? `<div class="cb-list-head"><span>${esc(text(header[0]))}</span>${esc(text(header[1]))}</div>` : "";
  const records = rows.map((p,i) => {
    let before = `<span class="cb-ordinal">${pad(i+1)}</span>`;
    let hint = "", title = nameOf(p);
    if ( section === "moons" ) {
      before = moonIconHtml(p);
      hint = `${units(p.cycleDays)} ${esc(text("Bench.DayUnit"))} <span>${p.illuminationPercent}%</span>`;
      title = fmt("Calendar.MoonTooltip", {moon:p.name, phase:moonLabel(p), percent:p.illuminationPercent});
    } else if ( section === "seasons" ) {
      before = `<span style="color:${color(p.color)}">${seasonIcon(p.icon)}</span>`;
      hint = esc(themeName(p.themeSeason));
    } else if ( section === "months" ) {
      const season = getSeasonForMonth(draft,i), leap = draft.leapYear;
      const extra = leap.month === i && leap.every && leap.days ? `<em>+${leap.days}</em>` : "";
      hint = `<span>${p.days}${extra}</span><span class="cb-month-season">${season ?
        `<span style="color:${color(season.color)}">${seasonIcon(season.icon)}</span> ${esc(season.name)}` : esc(text("Common.None"))}</span>`;
      if ( season ) title += " · " + season.name;
    } else {
      const custom = draft.weekdayPhases[i];
      hint = esc(text(custom ? "Common.Custom" : "Bench.Default")) + strip(custom ?? draft.phases);
      title += " · " + phaseCount((custom ?? draft.phases).length);
    }
    return `<button type="button" class="cb-record" data-bench-command="row" data-index="${i}" aria-pressed="${index === i}"
      data-tooltip="${esc(title)}">${before}<span class="cb-item-name">${esc(nameOf(p))}</span><span class="cb-minor">${hint}</span></button>`;
  });
  return `<div class="cb-records">${labels}${records.join("")}</div>`;
}

function themeName(key) {
  if ( !SEASON_THEME_IDS.includes(key) ) return text("Common.None");
  return text("Theme.Presets." + key[0].toUpperCase() + key.slice(1));
}

function recordFields({ draft, section, index, rows }) {
  const row = rows[index];
  const phases = section === "phases";
  const label = text(phases ? "Bench.PhaseName" : section === "seasons" ? "Bench.SeasonName" : "Common.Name");
  const name = control("name", nameOf(row), label);
  const title = field(label, name, true);
  if ( phases || section === "seasons" ) {
    const tip = text(phases ? "PhaseSymbols.Label" : "Settings.SeasonIcon");
    const symbol = `<button type="button" class="cb-symbol" data-bench-command="symbol"
      value="${esc(phases ? row.symbol : row.icon)}" aria-label="${esc(tip)}" aria-haspopup="dialog" data-tooltip="${esc(tip)}"
      ${tint(row.color)}>${phases ? phaseSymbolHtml(row,index) : seasonIcon(row.icon)}</button>`;
    const pair = field(label, `<div class="cb-pair">${symbol}${name}</div>`, true);
    if ( phases ) {
      const length = `<div class="cb-step">
        ${button("shorter","minus","Bench.Shorten","cb-icon cb-out",row.length <= 0.1)}
        ${numeric("length", row.length, text("Settings.RelativePhaseLength"), 0.1, 0.01)}
        ${button("longer","plus","Bench.Lengthen","cb-icon cb-out")}</div>`;
      return pair + field(text("Settings.RelativePhaseLength"), length) + palette(row);
    }
    const art = benchArt(row);
    const months = draft.months.filter(m=>m.season===row.id).map(m=>m.abbr || m.name.slice(0,3));
    return pair + entry("themeSeason",row.themeSeason,"Settings.SeasonTheme", {
      choices:["", ...SEASON_THEME_IDS].map(k=>[k,themeName(k)])
    }) + palette(row) + `<div class="cb-art-preview cb-full">${art ? `<img src="${art}" alt="">` : esc(text("Bench.NoArt"))}</div>
      <span class="cb-full">${esc(months.join(" · ") || text("Bench.Unassigned"))}</span>`;
  }
  if ( section === "months" ) {
    const rule = draft.leapYear;
    const leap = rule.every && rule.days && rule.month === index;
    return title + entry("abbr",row.abbr,"Bench.ShortName") + entry("days", row.days, "Common.Days", { type:"number", min:1 })
      + entry("season",row.season,"Common.Season", {choices:[["", text("Common.None")], ...draft.seasons.map(s=>[s.id,s.name])]}, true)
      + (leap ? `<span class="cb-full">${esc(fmt("Bench.LeapDays", { days:row.days + rule.days }))}</span>` : "");
  }
  if ( section === "weekdays" ) {
    const custom = draft.weekdayPhases[index];
    const a = custom ?? draft.phases;
    return title + `<label class="cb-check cb-full"><input type="checkbox" data-cb-field="custom" ${custom ? "checked" : ""}>
      ${esc(text("Settings.CustomTooltip"))}</label><div class="cb-full">${strip(a)}
      <div class="cb-schedule"><span>${esc(phaseCount(a.length))}</span>
      ${custom ? button("weekday","pen","Bench.EditPhases") : button("defaults","sun","Bench.EditDefault")}</div></div>`;
  }
  return title + entry("cycleDays", row.cycleDays, "Settings.CycleDays", { type:"number", min:0.01, step:"any" })
    + entry("offset", units(row.offset), "Bench.Offset", { type:"number", min:0, max:1, step:"any" })
    + `<span class="cb-full">${esc(fmt("Bench.OffsetDays", {
      percent:Math.round(row.offset*10000)/100, days:Math.round(row.offset*row.cycleDays*100)/100
    }))}</span>` + palette(row,true);
}

function inspector(ctx) {
  const { section, index, rows } = ctx;
  const moon = section === "moons";
  const singular = kinds[section][2];
  const lock = rows.length === 1 && !moon && section !== "seasons";
  return `<div class="cb-detail"><div class="cb-detail-head">
    ${button("prev","chevron-left","Bench.Previous","cb-icon cb-out", rows.length===1)}
    <div class="cb-caption">${esc(text(singular))} ${pad(index+1)} <span>/</span> ${pad(rows.length)}</div>
    ${button("next","chevron-right","Bench.Next","cb-icon cb-out", rows.length===1)}
  </div>
  ${moon ? moonReading(rows[index]) : ""}
  <div class="cb-form">${recordFields(ctx)}</div>
  <div class="cb-detail-actions">
    ${moon ? "" : button("up","arrow-left","Bench.Earlier","cb-out",index===0)
      + button("down","arrow-right","Bench.Later","cb-out",index===rows.length-1)}
    ${button("remove","trash","Common.Remove","cb-icon cb-danger",lock)}
  </div></div>`;
}

export function benchPanel(ctx) {
  const { section, draft, rows, index, live, expanded } = ctx;
  const head = toolbar(ctx);
  if ( section === "calendar" ) return head + calendarView(draft,live);
  if ( section === "time" ) return head + timeView(ctx);
  if ( !rows.length ) return head + note(text(section === "moons" ? "Settings.NoMoons" : "Settings.NoSeasons"));
  if ( section === "phases" ) {
    return head + `<div class="cb-dialgrid">${benchDial(rows,index,expanded)}${inspector(ctx)}</div>`
      + benchRegister(rows,index,expanded) + note(text("Bench.WidthHint"), "clock");
  }
  if ( section === "moons" ) {
    ctx = { ...ctx, rows:rows.map(m=>getMoonView(m,live.state.day,live.dayFraction)) };
  }
  const message = {
    months:"Settings.MonthsDesc", seasons:"Bench.SeasonHelp",
    weekdays:"Settings.WeekdaysDesc", moons:"Bench.MoonHelp"
  }[section];
  return head + `<div class="cb-spread cb-${section}">${recordList(ctx)}${inspector(ctx)}</div>`
    + note(text(message));
}
