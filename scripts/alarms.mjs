import {
  asInteger,
  dateFromAbsolute,
  eventOccursOn,
  formatDateLong,
  getFirstEventPhaseEntry,
  getPhaseLayout,
  normalizeState
} from "./calendar-utils.mjs";

const MAX_ALARM_SCAN_DAYS = 366;
const DEFAULT_ALARM_ATTEMPTS = 3;
const DEFAULT_ALARM_RETRY_DELAY_MS = 250;

const escapeHTML = value => String(value ?? "")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#39;");

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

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

function alarmAlreadyPosted(item) {
  const messages = globalThis.game?.messages;
  const list = Array.isArray(messages) ? messages : messages?.contents;
  if ( !Array.isArray(list) ) return false;
  return list.some(message => {
    const flags = message?.flags?.["phase-clock"];
    if ( !flags
      || flags.eventId !== item.event.id
      || flags.absoluteDay !== item.date.absoluteDay ) return false;
    return flags.phaseId ? flags.phaseId === item.phase.id : true;
  });
}

/**
 * Merge delivered alarm markers into the latest event list by stable event id.
 * Event descriptions, phases, repetition, and deletions made while a chat card
 * was being sent are kept exactly as they are in `events`.
 *
 * @param {object[]} events Latest normalized events.
 * @param {object[]} firedItems Delivered alarm items from processAlarms().
 * @returns {{events: object[], changed: boolean}}
 */
export function mergeFiredMarkers(events, firedItems) {
  const keysByEvent = new Map();
  for ( const item of firedItems ?? [] ) {
    const eventId = item?.event?.id;
    const key = item?.key;
    if ( !eventId || !key ) continue;
    if ( !keysByEvent.has(eventId) ) keysByEvent.set(eventId, new Set());
    keysByEvent.get(eventId).add(key);
  }

  let changed = false;
  const merged = events.map(event => {
    const keys = keysByEvent.get(event.id);
    if ( !keys?.size ) return event;
    const fired = [...event.fired];
    const seen = new Set(fired);
    let eventChanged = false;
    for ( const key of keys ) {
      if ( seen.has(key) ) continue;
      seen.add(key);
      fired.push(key);
      eventChanged = true;
    }
    if ( !eventChanged ) return event;
    changed = true;
    return { ...event, fired: fired.slice(-100) };
  });
  return { events: merged, changed };
}

/**
 * Deliver every alarm whose phase was reached or skipped while time moved
 * forward. This is intentionally only run on a GM client so that multiple
 * players cannot all post the same alarm card.
 *
 * @param {object} options
 * @param {object} options.calendar
 * @param {object[]} options.specialDays
 * @param {object[]} options.events Events are read-only here.
 * @param {{day:number,phase:number}} options.previous
 * @param {{day:number,phase:number}} options.current
 * @param {(fired:object[]) => Promise<void>} [options.markFired] Persists delivered markers.
 * @param {boolean} [options.dryRun]
 * @param {number} [options.attempts] Delivery attempts per alarm.
 * @param {number} [options.retryDelayMs] Base delay between attempts.
 * @returns {Promise<{due:object[], fired:object[], failed:object[], markerError?:Error}>}
 */
export async function processAlarms({
  calendar,
  specialDays,
  events,
  previous,
  current,
  markFired=null,
  dryRun=false,
  attempts=DEFAULT_ALARM_ATTEMPTS,
  retryDelayMs=DEFAULT_ALARM_RETRY_DELAY_MS
}) {
  if ( !globalThis.game?.user?.isGM ) {
    return { due: [], fired: [], failed: [] };
  }

  const to = normalizeState(calendar, specialDays, current);
  const from = (previous && typeof previous === "object")
    ? normalizeState(calendar, specialDays, previous)
    : { day: to.day, phase: to.phase - 1 };

  if ( to.day < from.day || (to.day === from.day && to.phase <= from.phase) ) {
    return { due: [], fired: [], failed: [] };
  }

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

  if ( dryRun || !due.length ) return { due, fired: [], failed: [] };

  const maxAttempts = Math.max(1, Math.min(10,
    asInteger(attempts, DEFAULT_ALARM_ATTEMPTS)));
  const retryDelay = Math.max(0, Number(retryDelayMs) || 0);
  const fired = [];
  const failed = [];
  let pending = due;

  // Deliver every alarm once before retrying any failures, so one bad card
  // cannot delay the rest of the batch.
  for ( let attempt = 1; attempt <= maxAttempts && pending.length; attempt++ ) {
    const retry = [];
    for ( const item of pending ) {
      // The chat update can arrive while a failed request awaits its retry.
      if ( alarmAlreadyPosted(item) ) {
        fired.push(item);
        continue;
      }
      try {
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
        fired.push(item);
      }
      catch ( error ) {
        if ( attempt < maxAttempts ) retry.push(item);
        else if ( alarmAlreadyPosted(item) ) fired.push(item);
        else {
          failed.push({ ...item, error });
          console.error(`Phase Clock | Failed to deliver alarm for event "${item.event.id}" on day ${item.date.absoluteDay}`,
            error);
        }
      }
    }
    pending = retry;
    if ( pending.length && retryDelay > 0 ) await sleep(retryDelay * attempt);
  }

  let markerError = null;
  if ( fired.length && markFired ) {
    try {
      await markFired(fired);
    }
    catch ( error ) {
      markerError = error;
      console.error("Phase Clock | Failed to save alarm markers", error);
    }
  }

  return { due, fired, failed, markerError };
}
