import {
  dateFromAbsolute,
  eventOccursOn,
  formatDateLong,
  getFirstEventPhaseEntry,
  getPhaseLayout,
  normalizeState
} from "./calendar-utils.mjs";

const MAX_ALARM_SCAN_DAYS = 366;

const escapeHTML = value => String(value ?? "")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#39;");

function chatContent(calendar, event, date, phaseName) {
  const i18n = globalThis.game?.i18n;
  const noDescription = i18n?.localize("PHASECLOCK.Common.NoDescription") ?? "(No description)";
  const name = String(event.name ?? "").trim();
  const label = name ? `${escapeHTML(name)} · ` : "";
  const description = escapeHTML(event.description || noDescription)
    .replace(/\n/g, "<br>");
  const phaseLabel = event.phases?.length ? ` · ${escapeHTML(phaseName)}` : "";
  return `<div class="phase-clock-chat-card">
    <header class="phase-clock-chat-header">
      <i class="fa-solid fa-bell"></i>
      <strong>${label}${escapeHTML(formatDateLong(calendar, date.absoluteDay))}${phaseLabel}</strong>
    </header>
    <p class="phase-clock-chat-description">${description}</p>
  </div>`;
}

/**
 * Deliver every alarm whose phase was reached or skipped while time moved
 * forward. This is intentionally only run on a GM client so that multiple
 * players cannot all post the same alarm card.
 *
 * @param {object} options
 * @param {object} options.calendar
 * @param {object[]} options.specialDays
 * @param {object[]} options.events Events are a mutable clone owned by the caller.
 * @param {{day:number,phase:number}} options.previous
 * @param {{day:number,phase:number}} options.current
 * @param {(events:object[]) => Promise<void>} options.saveEvents
 * @param {boolean} [options.dryRun]
 * @returns {Promise<object[]>}
 */
export async function processAlarms({
  calendar,
  specialDays,
  events,
  previous,
  current,
  saveEvents,
  dryRun=false
}) {
  if ( !globalThis.game?.user?.isGM ) return [];

  const to = normalizeState(calendar, specialDays, current);
  const from = (previous && typeof previous === "object")
    ? normalizeState(calendar, specialDays, previous)
    : { day: to.day, phase: to.phase - 1 };

  if ( to.day < from.day || (to.day === from.day && to.phase <= from.phase) ) return [];

  // A huge jump should not scan thousands of years of missed alarms. Only the
  // current day is checked in that case; ordinary day-to-day movement can scan
  // up to a full year of crossed phases.
  const scanAllDays = (to.day - from.day) <= MAX_ALARM_SCAN_DAYS;
  const firstDay = scanAllDays ? from.day : to.day;
  const due = [];

  for ( let day = firstDay; day <= to.day; day++ ) {
    const layout = getPhaseLayout(calendar, specialDays, day);
    const date = dateFromAbsolute(calendar, day);
    const startPhase = (day === from.day && scanAllDays) ? from.phase + 1 : 0;
    const endPhase = day === to.day ? to.phase : layout.entries.length - 1;
    if ( startPhase > endPhase ) continue;

    for ( const event of events ) {
      if ( !event.alarm || !event.description ) continue;
      if ( !eventOccursOn(calendar, event, date) ) continue;

      const alarm = getFirstEventPhaseEntry(layout, event);
      if ( !alarm || alarm.index < startPhase || alarm.index > endPhase ) continue;

      const key = `${event.id}:${date.absoluteDay}`;
      if ( event.fired?.includes(key) ) continue;
      due.push({ event, phase: alarm.phase, date, key });
    }
  }

  if ( dryRun || !due.length ) return due;

  // Mark each occurrence only after its chat card was actually created. The
  // markers are saved once at the end so a failed card does not consume the
  // alarm, while a successful card is never intentionally re-posted.
  const sent = [];
  try {
    for ( const item of due ) {
      await globalThis.ChatMessage.create({
        content: chatContent(calendar, item.event, item.date, item.phase.name),
        speaker: { alias: globalThis.game?.i18n?.localize("PHASECLOCK.Common.AlarmSpeaker") ?? "Phase Clock" },
        flags: {
          "phase-clock": {
            eventId: item.event.id,
            absoluteDay: item.date.absoluteDay,
            phaseId: item.phase.id
          }
        }
      });
      item.event.fired ??= [];
      item.event.fired.push(item.key);
      item.event.fired = item.event.fired.slice(-100);
      sent.push(item);
    }
  }
  finally {
    if ( sent.length ) await saveEvents(events);
  }

  return due;
}
