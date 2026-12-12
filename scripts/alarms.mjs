import { formatDateLong, getPhaseLayout } from "./calendar-utils.mjs";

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
 * Deliver due alarms. This is intentionally only run on a GM client so that
 * multiple players cannot all post the same alarm card.
 *
 * @param {object} options
 * @param {object} options.calendar
 * @param {object[]} options.specialDays
 * @param {object[]} options.events Events are a mutable clone owned by the caller.
 * @param {{day:number,phase:number}} options.state
 * @param {object} options.date
 * @param {(events:object[]) => Promise<void>} options.saveEvents
 * @param {boolean} [options.dryRun]
 * @returns {Promise<object[]>}
 */
export async function processAlarms({
  calendar,
  specialDays,
  events,
  state,
  date,
  saveEvents,
  dryRun=false
}) {
  if ( !game.user?.isGM ) return [];

  const layout = getPhaseLayout(calendar, specialDays, state.day);
  const current = layout.entries[state.phase];
  if ( !current ) return [];

  const due = [];
  for ( const event of events ) {
    if ( !event.alarm || !event.description ) continue;
    const occurrence = eventOccursOnDate(calendar, event, date);
    if ( !occurrence ) continue;

    const selected = layout.entries
      .filter(entry => event.phases.includes(entry.phase.id))
      .sort((a, b) => a.index - b.index);
    if ( !selected.length || selected[0].index !== state.phase ) continue;

    const key = `${event.id}:${date.absoluteDay}`;
    if ( event.fired?.includes(key) ) continue;

    if ( !dryRun ) {
      event.fired ??= [];
      event.fired.push(key);
      event.fired = event.fired.slice(-100);
    }
    due.push({ event, phase: current.phase, date, key });
  }

  if ( dryRun || !due.length ) return due;

  // Persist the fired marker before posting so a duplicate hook/race cannot
  // produce two chat cards for the same occurrence.
  await saveEvents(events);

  for ( const item of due ) {
    const phaseName = item.phase.name;
    await ChatMessage.create({
      content: chatContent(calendar, item.event, item.date, phaseName),
      speaker: { alias: globalThis.game?.i18n?.localize("PHASECLOCK.Common.AlarmSpeaker") ?? "Phase Clock" },
      flags: {
        "phase-clock": {
          eventId: item.event.id,
          absoluteDay: item.date.absoluteDay,
          phaseId: item.phase.id
        }
      }
    });
  }

  return due;
}

/**
 * Small, independent occurrence test to avoid importing the world store into
 * the alarm processor.
 */
export function eventOccursOnDate(calendar, event, date) {
  const start = absoluteDayForEvent(calendar, event);
  if ( date.absoluteDay < start ) return false;
  switch ( event.repeat?.type ?? "none" ) {
    case "none":
      return date.absoluteDay === start;
    case "days":
      return ((date.absoluteDay - start) % Math.max(1, Number(event.repeat.interval) || 1)) === 0;
    case "weekly":
      return ((date.absoluteDay - start) % calendar.weekdays.length) === 0;
    case "monthly":
      return date.day === event.day;
    case "yearly":
      return (date.month === event.month) && (date.day === event.day);
    default:
      return date.absoluteDay === start;
  }
}

function absoluteDayForEvent(calendar, event) {
  const yearLength = calendar.months.reduce((sum, month) => sum + month.days, 0);
  let monthStart = 0;
  for ( let i = 0; i < event.month; i++ ) monthStart += calendar.months[i]?.days ?? 0;
  return ((Number(event.year) - calendar.startYear) * yearLength) + monthStart + Number(event.day);
}
