# Phase Clock

A calendar, time-of-day, moon, and event module for **Foundry Virtual Tabletop v14**.  
It is intentionally lightweight, system-agnostic, and exposes a small API for other
modules and systems.

## Features

- A compact Station Ticket clock with a weighted phase strip and an optional Classic half-circle clock.
- Animated time changes, including long jumps that finish in at most six seconds.
- An illustrated Desk Calendar with a pinned date, compact moon phases and event
  previews. The original Classic calendar remains available.
- Clockmaker’s Bench for GM setup, with a phase dial, an expandable register and
  previews of day schedules and lunar cycles. Classic Setup remains available.
- GM-configurable calendar:
  - Any number of months, each with its own name, three-letter abbreviation, length,
    and season.
  - Optional leap years: extra days added to a chosen month at a fixed interval.
  - Any number of seasons, each with a name, icon, and color.
  - Any number of weekdays, in any order.
  - Any number of day phases, with editable order, relative length, color and symbol.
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

Both clocks are frameless. Drag the clock face, phase strip or a moon to move
the HUD. The browser remembers its position. The transparent areas around
the Classic dial let clicks through to the canvas.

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

Click the date on the clock to open the calendar. Choose **Calendar layout** in
**Module Settings → Phase Clock** or open **Theme** in the calendar to switch
layouts immediately. Each client chooses independently. Switching layouts keeps
your saved theme and leaves the clock unchanged.

| Calendar layout | Appearance |
| --- | --- |
| **Desk Calendar · Paper** (default) | Warm paper with seasonal illustrations. |
| **Desk Calendar · Selected theme** | The same desk layout in your selected theme’s colors. |
| **Classic** | The original compact grid, window frame and side rail with your selected theme. |

### Desk Calendar

- Drag the header to move the window or double-click it to minimize. The season
  menu jumps to the first month of a season.
- Click a day to select it, including a dimmed day from a neighboring month.
  The month arrows keep that date pinned while you browse. Click the back arrow
  beside the short date to return to your selection, or **Today** to find the
  current in-game date. Browsing leaves world time unchanged. When the clock
  crosses into another day, the open calendar follows it across months and years.
  Changing phases within a day keeps your selection and the month you are browsing.
- Open **Day notes** to see the schedule and every event for the selected date.
  Day tiles preview one or two events and show **+N** for the rest.
- With no moons configured, the moon controls disappear. With one to three moons,
  each tile shows every moon’s phase. With four or more, use the moon picker to choose
  which moon to follow across the month. Hover the moon on a day to inspect the
  full list of phases and illumination percentages.
- **Move time** jumps to the first phase of the selected date. If your role
  needs GM approval, **Request move** asks a connected GM to allow or deny
  that jump. Player time changes require a connected GM.

### Classic

The 58 × 50 px tiles show a star for special days, calendar icons for events
and moon phases beside the day number. When more than three events or moons
share a tile, hover the count to see the full list.
Select a day and click **Note** on the right rail to expand its day
panel. **Move** uses the same time permissions as Desk Calendar.

### Day details and editing

In either layout, everyone can read the day’s events and see whether it follows
the default phases, a weekly schedule or a special day. GMs can add or remove a
special day, edit its phases, and create, edit or delete events with phase
assignments, alarms and repetition. **Setup** opens the GM calendar settings.

## Using the clock

Choose **Clock layout** in **Module Settings → Phase Clock** or in **Theme**.
**Compact · Station Ticket** is the default. **Classic** restores the half-circle
clock. Each player can change the clock and calendar independently. A GM sharing
a theme leaves both layout choices intact.

### Compact · Station Ticket

- Click the date stub to open the calendar. Hover for the full date and season.
- Click the phase name to read its agenda, or the note count for the whole day.
  A multi-phase event appears in each matching phase and counts once in the day total.
- Dots mark events and diamonds mark alarms. Hover for details or click a marker
  to open the entry without changing time. GMs can edit it from there.
- Click the red pointer to browse the full schedule. Drag the pointer to preview
  a time change and release to apply it. Escape cancels the preview.
- Wide segments can show names alongside symbols. Very narrow segments use ticks.
  Select a tick to inspect that phase and review the destination before moving.
- Up to three moons appear together. With more moons, click the lunar display to
  choose which one to track. The ticket and Desk Calendar share the selection
  on this browser. The ticket samples illumination at the current phase and
  the calendar uses midday.

### Classic and shared controls

Classic displays phases as wedges, with moons in the last wedge and events in
their assigned phases. A narrow wedge groups events under a count and shares
the last moon icon among any remaining moons. Hover for all event names and
descriptions or each moon’s name, phase and illumination.

In both layouts the arrows step one phase backward or forward. Selecting a phase
that has already passed advances to that phase tomorrow. The clock matches by
phase ID across schedule changes. If tomorrow omits the phase, it warns you and
uses tomorrow’s first phase. Time permissions and GM approvals apply to both clocks.

## Calendar configuration

GMs can open **Setup** from the calendar or go to **Game Settings → Phase Clock**.
**Clockmaker’s Bench** is the default. Choose **Classic** under **Theme → Setup
layout** or in Phase Clock's game settings to use the original form. The layout
is local to your client. Both layouts edit the same world calendar.

The settings window controls the calendar name, start year, weekday offset, leap-year
rule, time permission, seasons (names, icons, and colors), months (names, abbreviations,
day counts, and assigned season), weekdays, default phases, and moons. It also contains a
current-time setter.

### Clockmaker’s Bench

- In **Phases**, select a dial segment or expand the **Phase register**. Edit
  lengths directly in the register. Drag a phase name or use **Earlier** and
  **Later** to reorder. Arrow keys select a phase, and Alt + Arrow moves it.
- In **Weekdays**, enable a custom schedule and choose **Edit phases** to use
  the same controls for that weekday. **Copy default phases** replaces that
  schedule with a copy of the current draft's default phases.
- In **Moons**, the preview shows illumination at the current world time.
  The offset is a fraction of a cycle, so 0.25 shifts the moon by a quarter cycle.
- Use **Save settings** to publish your calendar and time permissions. Switching
  tabs keeps your edits. **Discard** reloads the saved calendar.
- Click the date in the header or open **Time** to preview a date and its
  available phases, including special days. **Apply time** moves the world clock
  using the saved calendar and keeps unsaved settings in the editor. Discarding
  settings leaves applied time unchanged.

### Calendar rules and symbols

In **Setup → Phases**, click the symbol beside a phase name to choose
one of 24 symbols or **Phase number**. New custom phases start numbered. Numbers
follow the order in each schedule. Existing built-in phases inherit their symbols
by ID. You can also set symbols in custom weekday schedules and in the special-day
editor. Save the settings to share these choices with the world.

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

Season icons are chosen from a curated Font Awesome list. If an imported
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

A phase's length changes only the visual width of its strip segment or wedge. Advancing or
rewinding, whether from the clock buttons or through the API, always moves exactly one
phase index at a time and does not scale with phase length.

The default calendar starts at **year 0**, and the default current date is
**January 1, 2000**, phase 0. The default calendar is a Gregorian-style calendar with
leap years, a Sunday-first week, and a fixed start-of-year weekday.

## Themes and appearance

Open **Theme** from the calendar or **Game Settings → Phase Clock → Open Theme
Settings**. Themes are stored per client unless a GM applies one for everyone.
The calendar color controls apply to **Desk Calendar · Selected theme** and
**Classic**. **Desk Calendar · Paper** keeps its own palette. Sharing a theme
leaves each client’s layout choice intact.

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
- Everyone can open **Day notes** (**Note** in Classic). Only the GM can edit
  special days and events in the UI.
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
`addEvent` rejects dates that do not exist in the current calendar. Use integer
years and one-based month and day numbers. If you shorten a month or turn off
leap years, existing events keep their original dates. An event whose start
date no longer exists stays on file until that date is valid again.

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
markers. The default Compact palette matches the paper Desk Calendar. Other
presets and custom themes supply the ticket's colors and lettering. Dial-specific
options such as the pointer outline apply to Classic.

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
npm test         # calendar math, alarms, permissions and interface tests
npm run check    # syntax check every .mjs file
npm run package  # build dist/phase-clock.zip and dist/module.json for a release
```

The test world used during development is not part of the repository.

## License

MIT. See `LICENSE`.
