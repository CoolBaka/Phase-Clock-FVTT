# Phase Clock

A calendar, time-of-day, moon, and event module for **Foundry Virtual Tabletop v14**.  
It is intentionally lightweight, system-agnostic, and exposes a small API for other
modules and systems.

## Features

- A themeable half-circle phase clock with a weighted pie chart.
- Animated time changes, including long jumps that finish in at most six seconds.
- A full calendar view with selectable days, including grayed-out days from the
  adjacent months and moon-phase icons on every day tile.
- GM-configurable calendar:
  - Any number of months, each with its own name, three-letter abbreviation, length,
    and season.
  - Optional leap years: extra days added to a chosen month at a fixed interval.
  - Any number of seasons, each with a name, icon, and color.
  - Any number of weekdays, in any order.
  - Any number of day phases, with editable order, relative length, and color.
  - An optional phase sequence for any weekday, so school days, weekends, and other
    weekly routines can use different phases while still counting as ordinary days.
  - Any number of moons, with a name, color, cycle length, and starting offset.
- Special days with their own phase sequence. The module ships with fixed-date
  American holidays (New Year's Day, Juneteenth, Independence Day, Halloween,
  Veterans Day, and Christmas), and every one can be removed or edited. Special days
  override any weekly sequence.
- Calendar events with:
  - Multiple selected phases.
  - Optional chat alarms.
  - One-time, every-X-days, weekly, monthly, and yearly repetition.
  - Alarms still fire when a forward jump skips their phase (for example, Morning to
    Night when an alarm was set for Day).
  - A failed alarm card is retried and does not stop the remaining alarms in the batch.
  - Alarm de-duplication across reloads and re-entry.
- A GM-configurable time permission setting: everyone, trusted players and GMs, or GMs
  only. Players without permission send a time-change request that a GM can allow or deny.
- A client-side theme editor with presets, colors, fonts, opacity, blur, and corner radius.
  - Built-in themes: Default, Cream, Summer, Winter, Autumn, and Spring.
  - **Seasons-Auto** follows the current in-game season through each season's
    **Auto-theme as** setting.
  - Calendar background, day-tile background, header background, header text, weekday
    text, event markers, special-day markers, and the current-day marker each have
    their own color and transparency controls.
  - Separate calendar body, calendar heading, and weekday fonts.
  - A GM can apply the selected theme to every client. The choice is stored as a world
    setting and replaces each client's local theme whenever that client connects.
- English and Russian localization.
- A clock button in Foundry's left scene-control bar.
- The clock opens automatically after joining a world. It has no close button of its
  own; use the scene-control clock button to open or close it.

The clock itself is a frameless HUD. It has no window header or square background.
Only the painted clock face, moon icons, date link, and controls receive pointer
input, so tokens and canvas objects remain selectable through the transparent parts
of the HUD. Drag the clock by its face or a moon icon to move it; its position is
remembered for the current browser. Hover a moon icon for its name, phase, and
illumination percentage.

## Installation

### Foundry module manager

1. In Foundry Setup, open **Add-on Modules → Install Module**.
2. Paste this manifest URL:
   `https://github.com/CoolBaka/Phase-Clock-FVTT/releases/latest/download/module.json`
3. Install **Phase Clock**, enable it in your world, and reload.

### Manual install

1. Download `phase-clock.zip` from the latest release.
2. Extract it into `Data/modules/phase-clock` so `module.json` sits at the root.
3. Enable **Phase Clock** in the world's module configuration and reload.

The module manifest is at the repository root.

## Using the calendar

- Click the date inside the clock to open the calendar.
- Days use compact 58 × 50 px tiles with a subtle, themeable border. Special days show
  a star marker; each event on a day shows a calendar icon, with hover details.
- Weekdays with their own phase sequence are tinted and marked as a weekly schedule.
  They remain ordinary days, so they do not get the special-day star.
- Each day tile shows its moon phases as small icons beside the day number. The first
  moon is on the right; additional moons stack to its left. Hover an icon for the moon
  name, phase name, and illumination percentage.
- The calendar header shows the displayed month's season name and icon. The clock shows
  the current season as colored icons on both sides of its date.
- Days from the previous and next months fill the first and last rows. They are grayed
  out but remain selectable.
- Click a day to select it.
- The right-side rail contains:
  - **Note** — opens the selected day's menu. It is disabled until a day is selected.
  - **Setup** — GM-only calendar configuration.
  - **Theme** — opens the per-client theme editor.
  - **Move** — jumps the world time to the first phase of the selected day.
- Drag the clock by its face or moon icons. The HUD position is stored locally.
- Hover a moon icon to see the moon name, phase name, and illumination. Moons are
  drawn inside the final phase wedge, offset toward its end so the clock hand does not
  cover them.
- Events attached to a phase appear as small calendar icons inside that phase slice.
  Hover one for the event name and description.
- The previous/next phase arrows sit directly beside the current phase name and use a
  borderless, background-free style.
- Click any phase wedge to set the clock to that phase. If the phase has already
  passed today, the clock advances to that phase on the next day instead. Phases are
  matched by their stable id, so different weekday schedules keep the intended phase
  even when their wedge positions differ. If that phase does not exist in the next
  day's schedule, the clock moves to the first phase of the next day and shows a
  warning.
- The calendar opens at its normal size. Opening the Note panel expands the window to
  the right instead of compressing the calendar grid.
- In a day menu, the GM can:
  - See whether the day uses the default phases, its weekday's weekly sequence, or a
    special day.
  - Mark the day as special and edit its phases.
  - Create or edit events, choose phases, enable alarms, and configure repetition.
  - Delete events or remove a special day.
- The clock arrows move one phase backward or forward.
- The clock rim color is part of the theme editor.

## Calendar configuration

Open **Setup** from the calendar rail, or go to **Game Settings → Phase Clock**.

The settings window controls the calendar name, start year, weekday offset, leap-year
rule, time permission, seasons (names, icons, and colors), months (names, abbreviations,
day counts, and assigned season), weekdays, default phases, and moons. It also contains a
current-time setter.

Leap years add a configurable number of extra days to one month at a fixed interval. Set
the interval to `0` to disable them. The default calendar adds one day to February every
four years. Calendars saved before leap-year rules existed stay on fixed-length years
until the GM enables a rule, so upgrading a world does not shift its dates.

Each weekday can use the default day phases or enable **Custom** weekly phases. A weekly
sequence has its own ordered phase list, lengths, and colors. Weekly sequences do not
make a date special: the date keeps ordinary-day behavior and no special-day star is
shown. If a date is also a special day, the special day's phases take precedence for
that date. This is useful for school schedules, where most days might be
morning-school-afternoon-night while weekends use a longer day-off sequence.

Season icons are chosen from a curated Font Awesome drop-down list. If an imported
calendar contains an icon outside that list, the editor keeps it as a custom option.
Each season also has an **Auto-theme as** choice (Spring, Summer, Autumn, Winter, or
None). The **Seasons-Auto** theme preset uses this mapping to recolor the module for the
current month's season. If no mapping is set, the preset falls back to Default. If an
icon class is invalid, the module falls back to a leaf icon. Removing a season clears
that assignment from any month that used it.

Month abbreviations are limited to three characters and are used by the clock's date
label. Full month names remain in the calendar header and long date labels.

Month lengths are fixed per month, except for the configured leap-year extra days. If a
special day or event refers to a month/day that no longer exists after a calendar change,
it simply does not occur on that date. Events on a leap day occur only in leap years.

A phase's length changes only the visual width of its clock wedge. Advancing or
rewinding, whether from the clock buttons or through the API, always moves exactly one
phase index at a time and does not scale with phase length.

The default calendar starts at **year 0**, and the default current date is
**January 1, 2000**, phase 0. The default calendar is a Gregorian-style calendar with
leap years, a Sunday-first week, and a fixed start-of-year weekday.

## Themes and appearance

Open **Theme** from the calendar rail or **Game Settings → Phase Clock → Open Theme
Settings**. Themes are stored per client unless a GM applies one for everyone.

The preset drop-down contains:

| Preset | Description |
| --- | --- |
| **Default (Current)** | The original dark Phase Clock palette. |
| **Cream** | Warm parchment colors adapted from YAUS's Cream theme. |
| **Summer** | Warm golden daylight palette. |
| **Winter** | Cool blue night palette. |
| **Autumn** | Dark amber and rust palette. |
| **Spring** | Light green palette. |
| **Custom** | Your own combination of every color, font, and opacity. |
| **Seasons-Auto** | Uses the current season's **Auto-theme as** choice. |

Selecting any preset fills every control, so it can be used as a starting point. Changing
a color, font, or transparency automatically switches the preset to **Custom**.

Systems can also register their own presets through the API. While the YAUS system and
Phase Clock are both active, YAUS adds its Dark, White, Transparent White, and
Dark Transparent palettes to this list.

The calendar has its own appearance controls:

- Calendar background color and transparency.
- Day-tile background color and transparency.
- Header background color and transparency.
- Header text color and transparency.
- Weekday color, transparency, and font.
- Event color and transparency.
- Special-day color and transparency.
- Current-day marker color and transparency.
- Calendar body and heading fonts.
- Day-border color and opacity.

**Apply for all clients** is visible to GMs. It saves the selected theme (including a
fully custom theme) as a world setting. Every client receives it immediately, and each
client's local theme is replaced with the GM's choice the next time that client connects.
Players may still change their own theme afterwards; their change lasts until the next
connection.

## Permissions

- Calendar configuration is GM-only.
- **Who can change time?** controls normal time commands:
  - **All** — every player can move the clock.
  - **Trusted players and GMs** — only trusted players, assistant GMs, and GMs.
  - **Only GMs** — players must ask a GM.
- When a player without permission tries to change time, the requesting player's target
  date and phase are sent to one connected GM. The GM sees a dialog naming the player and
  can **Allow** or **Deny** the request. Allowing it moves the world clock to that exact
  time. A denial returns an error to the requesting player.
- The Note day menu is visible to everyone, but only the GM can edit special days and
  events in the UI.
- Event creation through the API and moon changes made by a non-GM are relayed to a
  connected GM through a module socket and then written as world settings.
- Themes are stored as a **client** setting, so each user can customize their own view.
  A GM can apply a theme for every client through the Theme window or the API. The chosen
  GM theme is stored in the world setting `themeForAll` and overrides each client's local
  theme whenever that client connects.

## API

The API is available in several equivalent places:

```js
game.phaseClock;
game.modules.get("phase-clock").api;
CONFIG.PhaseClock.api;
```

### Reading time

```js
game.phaseClock.getCurrentDate();
// {
//   year, month, day, monthIndex, dayIndex, weekdayIndex, weekdayName,
//   weekdayAbbr, monthName, monthAbbr, monthDays, absoluteDay, dateLabel,
//   dateLong, dayPhaseCount, schedule, weeklySchedule
// }
// schedule is "default", "weekday", or "special".

game.phaseClock.getCurrentPhase();
// { id, name, length, color, index, active, width, date, dayPhases }

game.phaseClock.getCurrentPhases();
// Array of every phase for the current day. Exactly one has current: true.

game.phaseClock.getPhaseCountForDay(absoluteDay);
// Number of phases in that day's layout (default, weekday, or special day).

game.phaseClock.getCurrentSeason();
// { id, name, icon, color, themeSeason } for the current month's season, or null.

game.phaseClock.getCalendar();
game.phaseClock.getSpecialDays();
game.phaseClock.getEvents();
```

Notes:

- `month` and `day` in `getCurrentDate()` are **1-based** for caller convenience.
- `monthIndex` and `dayIndex` are the zero-based internal values.
- `getEvents()` includes a friendly `startDate` object plus resolved `phaseNames`.

### Changing time

```js
// Advance or rewind by one phase.
await game.phaseClock.advanceTime(1);
await game.phaseClock.reduceTime(1);

// Advance or rewind by any number of phases.
await game.phaseClock.advanceTime(8);
await game.phaseClock.reduceTime(3);

// A count of 0 is a no-op. Negative counts move the other way, so
// advanceTime(-3) and reduceTime(3) are equivalent.
await game.phaseClock.advanceTime(0);
await game.phaseClock.advanceTime(-3);

// Start the next day at phase 0.
await game.phaseClock.nextDay();

// Go to phase 0 of an absolute day.
await game.phaseClock.jumpToDayStart(42);

// Go to a calendar date and phase.
await game.phaseClock.setTime({
  year: 2026,
  month: 7,  // 1-based month
  day: 4,    // 1-based day
  phase: 0
});
```

All time-changing methods return the resulting internal state, for example
`{ day: 12, phase: 2 }`. Whole-year jumps are calculated with year-sized steps rather
than visiting every phase, so even very large counts complete quickly.

If a non-GM calls one of these methods, the request is sent to a connected GM. The
returned promise resolves after the GM has written the new state. If the time permission
setting does not allow that player to change time, the GM is asked to approve the exact
target first.

```js
game.phaseClock.getTimePermission(); // "all", "trusted", or "gm"
game.phaseClock.canChangeTime();     // whether the current user may move time
await game.phaseClock.setTimePermission("trusted"); // GM only
```

### Adding events

```js
await game.phaseClock.addEvent({
  year: 2026,
  month: 7,       // 1-based
  day: 4,         // 1-based
  name: "Harbor fireworks",
  description: "Fireworks over the harbor",
  phases: ["evening", "night"], // phase ids (or phase names, or zero-based indices)
  alarm: true,
  repeat: { type: "yearly", interval: 1 }
});
```

`repeat.type` can be `"none"`, `"days"`, `"weekly"`, `"monthly"`, or `"yearly"`.
For `"days"`, set `repeat.interval` to the number of days. The API also accepts a few
convenience input forms:

- `repeat: "yearly"`, `"weekly"`, `"monthly"`, `"daily"`, or `"days"`.
- `repeatable: true`, `repeatType: "weekly"`, `repeatEvery: 2`.

The method returns the created event, including a friendly `startDate` object.
`name` is optional; when omitted, the description is used as the event's title. When a
name is provided, the description may be omitted too.

Event writes are serialized. Alarm delivery markers are merged into the latest event
data by event id, so a card finishing while the GM edits, adds, or deletes an event does
not undo that change.

### Moon phases

```js
game.phaseClock.getMoonPhases();
// [{ id, name, color, cycleDays, phase (0..1), phaseIndex,
//    phaseName, illumination, illuminationPercent }]

await game.phaseClock.setMoonPhase("Luna", "Full Moon");
await game.phaseClock.changeMoonPhase("Luna", 0.25); // alias, 25% through the cycle
```

`phase` is a fraction of the lunar cycle from 0 to 1. Strings such as `"Full Moon"`
or `"Waxing Crescent"` are also accepted. The setter adjusts the moon's stored offset
so its phase at the current world time becomes the requested value.

### Themes

Themes use the same shape as the client theme editor. Any missing field falls back to
the default theme. All methods accept a full or partial theme object.

```js
game.phaseClock.getTheme();          // saved/local theme, including preset
game.phaseClock.getResolvedTheme(); // effective colors after preset/season resolution
```

Built-in presets are available by id, so a system can apply one directly:

```js
await game.phaseClock.setTheme("cream");
await game.phaseClock.setTheme("seasons-auto");
```

A partial custom theme still works; unspecified fields keep their defaults:

```js
await game.phaseClock.setTheme({
  preset: "custom",
  accent: "#5fa8d3",
  pointer: "#5fa8d3",
  calendarBackground: "#10203a",
  calendarBackgroundOpacity: 0.85,
  calendarDayBackground: "#1c2c46",
  calendarDayBackgroundOpacity: 0.7,
  headerBackground: "#162844",
  headerBackgroundOpacity: 0.95,
  headerText: "#e8f4ff",
  headerTextOpacity: 1,
  weekdayColor: "#9fc4e8",
  weekdayOpacity: 0.85,
  eventColor: "#ffb86b",
  specialDayColor: "#f6d365",
  currentDayColor: "#5fa8d3",
  calendarFont: "Signika, sans-serif",
  calendarHeadingFont: "Modesto Condensed, Signika, serif",
  weekdayFont: "Modesto Condensed, Signika, serif"
});
```

To share a theme with every client (GM only):

```js
await game.phaseClock.setThemeForAll(mySystemTheme);
await game.phaseClock.clearThemeForAll(); // stop forcing a GM theme on connect
await game.phaseClock.broadcastTheme(mySystemTheme); // alias for setThemeForAll
await game.phaseClock.resetTheme();                  // this client
await game.phaseClock.resetThemeForAll();            // every client (GM only)
```

`setThemeForAll` saves the theme locally for the GM, stores it in the world setting
`themeForAll`, and emits it over the module socket. Every client applies it immediately.
On the next connection, each client's local theme is replaced with the stored world theme.
Players can still customize their own theme afterwards. This makes it safe for a system
to call `setThemeForAll` when the GM wants a shared look, without touching calendar data.

#### Importing a theme from another module or system

`getTheme()` returns a complete JSON-safe object. Export that object, pass it to
`setTheme()`, or register it as a reusable preset:

```js
// A module can ship a complete palette and register it on init/ready.
game.phaseClock.registerThemePreset("my-system-theme", {
  background: "#101820",
  panel: "#182430",
  text: "#f7f2e8",
  muted: "#a8b0bc",
  accent: "#f2aa4c",
  border: "#39506b",
  calendarBackground: "#101820",
  calendarDayBackground: "#182430",
  headerBackground: "#182430",
  headerText: "#f7f2e8",
  weekdayColor: "#a8b0bc",
  eventColor: "#ff9f68",
  specialDayColor: "#f2aa4c",
  currentDayColor: "#f2aa4c",
  clockFace: "#0c141c",
  clockRim: "#060a10",
  innerFace: "#182430",
  pointer: "#f2aa4c",
  clockText: "#f7f2e8",
  clockMuted: "#a8b0bc",
  clockAccent: "#f2aa4c",
  clockBorder: "#39506b",
  phaseColors: ["#f2aa4c", "#8fb8d8", "#c97b4a", "#7fb069"]
}, { label: "My System" });

await game.phaseClock.setTheme("my-system-theme");

// Copy another world/client theme.
const exported = game.phaseClock.getTheme();
await game.phaseClock.setTheme(exported);

// List every built-in and registered preset.
game.phaseClock.getThemePresets();
game.phaseClock.getThemePreset("cream");
game.phaseClock.unregisterThemePreset("my-system-theme");
```

Registered presets live for the current session. A system should register its preset
again whenever the world loads. See `scripts/theme-presets.mjs` for the complete built-in
palette definitions.

Clock-specific theme fields include text, muted text, highlight, border, face, rim,
inner half-disc, pointer, pointer outline, moon shadow, and event marker background
colors. The clock also has its own font and individual opacities for the overall HUD,
outer face, wedges, inner half-disc, rim, detail borders, text, pointer, moons, and event
markers.

Calendar-specific fields include:

- `calendarBackground`, `calendarBackgroundOpacity`
- `calendarDayBackground`, `calendarDayBackgroundOpacity`
- `headerBackground`, `headerBackgroundOpacity`
- `headerText`, `headerTextOpacity`
- `weekdayColor`, `weekdayOpacity`, `weekdayFont`
- `eventColor`, `eventOpacity`
- `specialDayColor`, `specialDayOpacity`
- `currentDayColor`, `currentDayOpacity`
- `calendarFont`, `calendarHeadingFont`
- `dayBorder`, `dayBorderOpacity`

The `preset` field stores `"default"`, `"cream"`, `"summer"`, `"winter"`, `"autumn"`,
`"spring"`, `"custom"`, `"seasons-auto"`, or a registered external preset id. A theme
without a `preset` field is treated as `"custom"`, so old saved themes keep their colors.

### UI helpers

```js
await game.phaseClock.openClock();
await game.phaseClock.closeClock();
await game.phaseClock.toggleClock();
await game.phaseClock.openCalendar();
await game.phaseClock.openSettings();
await game.phaseClock.openTheme();
game.phaseClock.refresh();
```

### Hooks

```js
Hooks.on("phaseClockStateChanged", ({ previous, current, reason, userId }) => {});
Hooks.on("phaseClockDataChanged", ({ type, userId }) => {});
Hooks.on("phaseClockAlarmsFired", fired => {});
Hooks.on("phaseClockReady", api => {});
```

`phaseClockDataChanged` fires when the calendar, special days, or events setting
changes. `type` is `"calendar"`, `"specialDays"`, or `"events"`.

## Data shapes

Internal world settings store months, weekdays, seasons, phase ids, moon offsets, and
event dates using zero-based month/day indices. Public date and event methods use
1-based months and days so they read naturally to other module authors. Each month
stores the id of its season, so renaming a season keeps existing assignments.

`calendar.leapYear` is `{ every, month, days }` with zero-based `month`. `every: 0` or
`days: 0` disables leap years. Leap years are aligned to `calendar.startYear`; years
before the start year keep the base month lengths. A calendar object without `leapYear`
is treated as fixed-length, matching calendars saved before this feature existed.

Default phases are configured as ordinary calendar data, while a special day stores
its own copy of the phase list. `calendar.weekdayPhases` is an array aligned with
`calendar.weekdays`; each entry is either `null` (use the default phases) or a complete
phase list for that weekday. Weekly lists are still ordinary days. Events refer to
phase **ids**, not positions, so reordering the phases of a day does not silently change
which phase an existing event belongs to.

Each season stores `themeSeason` (`"spring"`, `"summer"`, `"autumn"`, `"winter"`, or
`""`) for the **Seasons-Auto** theme preset. Existing calendars without this field infer
it from the season id or name when possible.

## Development

The module is plain JavaScript and has no build step.

```bash
npm test         # pure calendar math and alarm tests
npm run check    # syntax check every .mjs file
npm run package  # build dist/phase-clock.zip and dist/module.json for a release
```

The test world used during development is not part of the repository.

## License

MIT. See `LICENSE`.
