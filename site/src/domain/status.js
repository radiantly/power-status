/**
 * Derives everything the UI renders from a raw /api/status payload.
 *
 * Pure by design: `now` is always passed in rather than read from the clock,
 * so the whole interpretation layer -- interval clipping, the excluded/untracked
 * precedence, severity, uptime -- is deterministic and testable on its own.
 */

import {
  DAY_COUNT,
  MAJOR_OUTAGE_SECONDS,
  MONITORS,
  OUTAGE_LOG_MONITORS,
  POLL_INTERVAL_MS,
  SHOWN_MONITORS,
  STALE_UPDATE_FACTOR,
  UNTRACKED_DAY_RATIO,
} from "./config.js";
import { formatList, humanizeId } from "./format.js";
import { buildDayGrid, overlap } from "./time.js";

/** Severity of a single day's bar. */
export const DayStatus = {
  Operational: "operational",
  Minor: "minor",
  Major: "major",
  Untracked: "untracked",
};

/** A monitor's state right now. */
export const MonitorState = {
  Operational: "operational",
  Down: "down",
  Unknown: "unknown",
};

/**
 * What a single outage was, as listed in the outage log.
 *
 * Deliberately its own vocabulary rather than a reuse of DayStatus: a day bar
 * shows the worst thing that happened across a whole day, where a log row
 * describes one interval and can afford to say more about it.
 *
 * Two independent facts decide a row. `untracked` is what the monitor knew, and
 * words a grey row: NoData where it was blind, Excluded where a real outage was
 * waved off by hand. `excluded` decides only whether the interval counts, and
 * so picks between grey and a severity -- an untracked stretch a human insists
 * was real reads Major or Minor like any other outage.
 *
 * Major and Minor name severity, not service level: a two-minute cut is a full
 * outage that happened to be short, so both render as "Down" and the colour
 * carries the difference.
 */
export const OutageKind = {
  Major: "major",
  Minor: "minor",
  NoData: "no-data",
  Excluded: "excluded",
};

/**
 * How severe an outage looks, as opposed to what it is called.
 *
 * Deliberately coarser than the kind: NoData and Excluded are one tone, because
 * a span the monitor could not see and one a human waved off are equally absent
 * from the uptime figure and only the wording separates them. These are the
 * outage log's three-quarters of DayStatus -- the same vocabulary a bar uses,
 * less Operational, which no logged interval can be.
 *
 * Stated here rather than left implicit in whichever palette happens to draw a
 * row, because which kinds share a colour follows from what the kinds mean and
 * not from anything the drawing of a row knows.
 */
export const OutageTone = {
  Major: "major",
  Minor: "minor",
  Untracked: "untracked",
};

const TONE = {
  [OutageKind.Major]: OutageTone.Major,
  [OutageKind.Minor]: OutageTone.Minor,
  [OutageKind.NoData]: OutageTone.Untracked,
  [OutageKind.Excluded]: OutageTone.Untracked,
};

export const outageTone = (kind) => TONE[kind];

/**
 * The kinds, worst first.
 *
 * A merged row is called after the worst thing in it, which needs an order over
 * all four kinds rather than the partial one the tones imply. Excluded outranks
 * NoData on the same reading that words a grey row: a run containing a
 * judgement somebody made by hand should not read as a stretch nobody looked
 * at.
 */
const SEVERITY = [OutageKind.Major, OutageKind.Minor, OutageKind.Excluded, OutageKind.NoData];

/** Where a kind falls in SEVERITY: 0 is the worst, higher is milder. */
export const severityRank = (kind) => SEVERITY.indexOf(kind);

/**
 * Whether an outage counts against uptime.
 *
 * `excluded` is a human judgement and overrides the system-derived `untracked`
 * in both directions; absent that, an untracked interval is one the monitor
 * could not observe and so is neither downtime nor uptime.
 */
const isCounted = (outage) => (outage.excluded == null ? !outage.untracked : !outage.excluded);

/** An outage with no end is still open, so it runs up to the present. */
const outageEnd = (outage, now) => outage.end ?? now;

function classifyDay({ tracked, down, noData, excluded }) {
  if (tracked <= 0) return DayStatus.Untracked;
  if (down > MAJOR_OUTAGE_SECONDS) return DayStatus.Major;
  if (down > 0) return DayStatus.Minor;
  if (noData + excluded >= tracked * UNTRACKED_DAY_RATIO) return DayStatus.Untracked;
  return DayStatus.Operational;
}

/**
 * A day's elapsed time in three disjoint buckets: counted downtime, and the two
 * kinds of time that leave the uptime denominator instead of counting against
 * it. Those two are split on the same reading of `untracked` that OutageKind
 * uses, since the bar has room for neither distinction but the tooltip does.
 */
function buildDayCell(day, outages, now) {
  // Today is only partly elapsed; the untraversed remainder is not "unknown",
  // it simply has not happened yet, so the day is clipped to the present.
  const end = Math.min(day.end, now);
  const tracked = Math.max(0, end - day.start);

  let down = 0;
  let noData = 0;
  let excluded = 0;
  const segments = [];

  for (const outage of outages) {
    const seconds = overlap(day.start, end, outage.start, outageEnd(outage, now));
    if (seconds <= 0) continue;

    if (isCounted(outage)) down += seconds;
    else if (outage.untracked) noData += seconds;
    else excluded += seconds;

    segments.push({
      start: outage.start,
      end: outage.end ?? null,
      notes: outage.notes ?? null,
    });
  }

  const totals = { tracked, down, noData, excluded };
  return { ...day, ...totals, segments, status: classifyDay(totals) };
}

function monitorState(monitor, ongoing, now) {
  if (
    now - monitor.last_update >
    monitor.next_update_in * STALE_UPDATE_FACTOR + POLL_INTERVAL_MS / 1000
  )
    return MonitorState.Unknown;

  if (!ongoing) return MonitorState.Operational;
  return ongoing.untracked ? MonitorState.Unknown : MonitorState.Down;
}

function buildMonitor(monitor, outages, days, now) {
  const ongoing = outages.find((outage) => outage.end == null) ?? null;

  return {
    id: monitor.monitor_id,
    label: humanizeId(monitor.monitor_id),
    description: MONITORS[monitor.monitor_id]?.description ?? null,
    state: monitorState(monitor, ongoing, now),
    lastUpdate: monitor.last_update,
    ongoingSince: ongoing?.start ?? null,
    days: days.map((day) => buildDayCell(day, outages, now)),
  };
}

function groupByMonitor(outages) {
  const grouped = new Map();
  for (const outage of outages) {
    const bucket = grouped.get(outage.monitor_id);
    if (bucket) bucket.push(outage);
    else grouped.set(outage.monitor_id, [outage]);
  }
  return grouped;
}

/**
 * The freshest report the view is built on, or null before anything has been
 * recorded. The maximum rather than the minimum: this dates the page's data as
 * a whole, and a monitor that has fallen behind says so on its own card.
 */
const lastReport = (monitors) =>
  monitors.length ? Math.max(...monitors.map((monitor) => monitor.lastUpdate)) : null;

function overallSummary(monitors) {
  const down = monitors.filter((monitor) => monitor.state === MonitorState.Down);
  const unknown = monitors.filter((monitor) => monitor.state === MonitorState.Unknown);

  let state = MonitorState.Operational;
  if (down.length) state = MonitorState.Down;
  else if (unknown.length || !monitors.length) state = MonitorState.Unknown;

  return { state, down, unknown };
}

/**
 * Aggregate a run of day cells.
 *
 * Unobserved time -- no-data and excluded spans alike -- leaves the denominator
 * entirely rather than being counted as healthy, so uptime always reads as a
 * share of what was actually observed.
 */
export function summarize(cells) {
  let tracked = 0;
  let down = 0;
  let unobserved = 0;

  for (const cell of cells) {
    tracked += cell.tracked;
    down += cell.down;
    unobserved += cell.noData + cell.excluded;
  }

  const observed = tracked - unobserved;
  return {
    tracked,
    down,
    unobserved,
    uptime: observed > 0 ? (observed - down) / observed : null,
  };
}

/**
 * Severity of one logged interval, or the reason it has none. See OutageKind
 * for why counting is read before wording.
 */
function outageKind(outage, seconds) {
  if (!isCounted(outage)) return outage.untracked ? OutageKind.NoData : OutageKind.Excluded;
  return seconds > MAJOR_OUTAGE_SECONDS ? OutageKind.Major : OutageKind.Minor;
}

/**
 * The worst kind among some entries, in SEVERITY's order.
 *
 * One reading of "worst" for everything in the log that has to name several
 * outages at once -- a merged row, a stretch of a day's timeline where two
 * monitors were down together, a monitor's summary for the day -- so the three
 * can never disagree about which outage they are describing.
 */
const worstKind = (entries) =>
  SEVERITY.find((kind) => entries.some((entry) => entry.kind === kind));

/**
 * Whether an entry is an outage that counts, rather than a stretch nobody could
 * see or one a human waved off. Read off the tone, which
 * is where "these kinds are all grey" is already stated.
 */
const isOutage = (entry) => outageTone(entry.kind) !== OutageTone.Untracked;

/**
 * Whether an entry is part of the record, which is wider than being an outage.
 * An excluded outage was seen and then judged by a person, and that judgement
 * -- and the note that usually explains it -- is history worth keeping, as well
 * as something that may need revisiting. Only a stretch the monitor never saw
 * says nothing the uptime bar does not already show.
 */
const isRecorded = (entry) => entry.kind !== OutageKind.NoData;

/**
 * The server writes a start of 0 for the stretch before a monitor was ever
 * seen. It still greys the day bars it covers -- those days really did go
 * unobserved -- but it is not an outage anyone can act on, so the log omits it.
 */
const isPreHistory = (outage) => outage.start === 0;

/**
 * One outage as the log knows it, before it is placed on any day.
 *
 * The start is clipped to the window: an outage that began before it would
 * otherwise report a span longer than the period on screen. The end needs no
 * clipping -- an open outage runs only to `now`, and a closed one cannot end
 * later than that.
 *
 * So `seconds` is a floor rather than a measurement whenever `clipped` is set,
 * which the row has to say out loud. Severity is read off the same clipped
 * span, so the duration shown and the colour shown always agree.
 *
 * This is the whole outage, not any one day's share of it: an outage that runs
 * past midnight is one event, and it is as severe on the day it ends as on the
 * day it began. See placeOnDay for the share.
 */
function buildOutageEntry(outage, label, windowStart, now) {
  const start = Math.max(outage.start, windowStart);
  const end = outageEnd(outage, now);
  const seconds = end - start;

  return {
    key: `${outage.monitor_id}:${outage.start}`,
    // The row's identity in the database is (monitor_id, start). `start` above
    // is clipped to the window for display, so the true one is carried too --
    // a patch addressed to the clipped value would not match any row.
    monitorId: outage.monitor_id,
    startedAt: outage.start,
    monitorLabel: label,
    start,
    end,
    seconds,
    kind: outageKind(outage, seconds),
    ongoing: outage.end == null,
    clipped: outage.start < windowStart,
    untracked: outage.untracked,
    excluded: outage.excluded ?? null,
    notes: outage.notes ?? null,
  };
}

/**
 * An entry as it falls on one day: the whole outage, plus the share of it that
 * the day holds.
 *
 * The share is what the day draws and totals -- its timeline and its summary
 * -- since a day can only account for its own hours. The whole is what the
 * day's rows describe, since a row names an outage and the outage did not stop
 * at midnight.
 */
const placeOnDay = (entry, dayStart, dayEnd) => ({
  ...entry,
  dayStart: Math.max(entry.start, dayStart),
  dayEnd: Math.min(entry.end, dayEnd),
});

/**
 * A day's outages as one strip, for every logged monitor at once.
 *
 * The day is cut at every boundary any entry has, so within each stretch the
 * same entries are active throughout; the stretch takes the worst kind among
 * them, and neighbours of one kind are joined back up so the strip draws as few
 * marks as it honestly can. Each stretch carries the keys of the entries behind
 * it, which is what lets a stretch and the rows listed under it point at each
 * other.
 */
function buildTimeline(entries) {
  const marks = [...new Set(entries.flatMap((entry) => [entry.dayStart, entry.dayEnd]))].sort(
    (a, b) => a - b,
  );
  const stretches = [];

  for (let index = 1; index < marks.length; index += 1) {
    const start = marks[index - 1];
    const end = marks[index];
    const active = entries.filter((entry) => entry.dayStart < end && entry.dayEnd > start);
    if (!active.length) continue;

    const kind = worstKind(active);
    const keys = active.map((entry) => entry.key);
    const last = stretches.at(-1);

    if (last && last.end === start && last.kind === kind) {
      last.end = end;
      last.keys = [...new Set([...last.keys, ...keys])];
    } else {
      stretches.push({ start, end, kind, keys });
    }
  }

  return stretches;
}

/**
 * What a day's header says about each logged monitor, in `logged` order; a
 * monitor with nothing that day is left out rather than reported as fine.
 *
 * Real outages speak for a monitor whenever it had any. Only a monitor with
 * nothing but grey stretches that day is summarised by those instead, so a
 * blind half hour beside a real outage does not dilute the total. Seconds are
 * the day's share, matching the strip drawn under the header; one monitor's
 * outages never overlap, so they sum.
 */
function buildDaySummary(entries, logged) {
  return logged.flatMap((monitorId) => {
    const own = entries.filter((entry) => entry.monitorId === monitorId);
    if (!own.length) return [];

    const outages = own.filter(isOutage);
    const counted = outages.length ? outages : own;

    return [
      {
        monitorId,
        label: own[0].monitorLabel,
        kind: worstKind(counted),
        seconds: counted.reduce((sum, entry) => sum + entry.dayEnd - entry.dayStart, 0),
        ongoing: counted.some((entry) => entry.ongoing),
      },
    ];
  });
}

/**
 * The outage log: one entry per day that had an outage, newest day first.
 *
 * Days are the uptime strip's own grid, so the log and the bars can never
 * disagree about where a day starts -- across a daylight-saving change
 * included. Each day's entries run oldest first, the direction its timeline is
 * read in.
 *
 * A day earns a place with anything recorded on it -- a real outage or an
 * excluded one. See isRecorded. One holding only no-data stretches is left
 * out: it reports nothing anyone could act on, and its bar above already shows
 * the gap.
 *
 * `age` counts back from today, which is 0. It is what the day is called and
 * whether it starts open, and the grid already knows it, so it is stated here
 * rather than worked back out of a date.
 */
function buildOutageDays(entries, days, now, logged) {
  return days
    .map((day, index) => {
      // Today stops at the present; see buildDayCell.
      const elapsedEnd = Math.min(day.end, now);
      const placed = entries
        .filter((entry) => overlap(day.start, elapsedEnd, entry.start, entry.end) > 0)
        .map((entry) => placeOnDay(entry, day.start, elapsedEnd))
        .sort((a, b) => a.start - b.start || a.monitorLabel.localeCompare(b.monitorLabel));

      return { ...day, age: days.length - 1 - index, elapsedEnd, entries: placed };
    })
    .filter((day) => day.entries.some(isRecorded))
    .map((day) => ({
      ...day,
      summary: buildDaySummary(day.entries, logged),
      timeline: buildTimeline(day.entries),
    }))
    .reverse();
}

/**
 * Raw payload -> view model.
 *
 * `shown` names which monitors the view is built from, and in what order: the
 * cards and the banner. `logged` names the monitors the outage log lists, and
 * is narrowed to the ones that were carded, so a row never appears for a
 * monitor with no card above it.
 *
 * A monitor the server has never recorded is skipped rather than carded as
 * unknown, since it has reported no cadence to be judged against.
 */
export function buildView(
  payload,
  now,
  { shown = SHOWN_MONITORS, logged = OUTAGE_LOG_MONITORS } = {},
) {
  const days = buildDayGrid(now, DAY_COUNT);
  const windowStart = days[0].start;
  const rowsById = new Map((payload.monitors ?? []).map((row) => [row.monitor_id, row]));
  const outagesByMonitor = groupByMonitor(payload.outages ?? []);

  const monitors = shown
    .filter((id) => rowsById.has(id))
    .map((id) => buildMonitor(rowsById.get(id), outagesByMonitor.get(id) ?? [], days, now));

  // Read off the monitors that were actually built rather than the list asked
  // for, so a monitor the payload has outages but no row for cannot put rows in
  // the log with no card above them.
  const carded = new Set(monitors.map((monitor) => monitor.id));
  const listed = logged.filter((id) => carded.has(id));

  const entries = (payload.outages ?? [])
    .filter(
      (outage) =>
        listed.includes(outage.monitor_id) &&
        !isPreHistory(outage) &&
        outageEnd(outage, now) > windowStart,
    )
    .map((outage) => buildOutageEntry(outage, humanizeId(outage.monitor_id), windowStart, now));
  const recentDays = buildOutageDays(entries, days, now, listed);

  return {
    monitors: markLogged(monitors, recentDays),
    overall: overallSummary(monitors),
    recentDays,
    lastUpdate: lastReport(monitors),
  };
}

/**
 * Marks each of a monitor's day cells `logged` when the outage log has that day
 * and names the monitor in it -- the days an uptime bar can lead to. A day the
 * log leaves out, or one it keeps for another monitor's outages, is not.
 */
function markLogged(monitors, recentDays) {
  const logged = new Set(
    recentDays.flatMap((day) => day.summary.map((summary) => `${summary.monitorId}:${day.start}`)),
  );
  return monitors.map((monitor) => ({
    ...monitor,
    days: monitor.days.map((cell) => ({
      ...cell,
      logged: logged.has(`${monitor.id}:${cell.start}`),
    })),
  }));
}

/**
 * Whether two neighbouring entries are one event told twice.
 *
 * A note is a person's account of what happened, so the same note on two
 * outages says they share a cause -- most often one cut that took out the power
 * and the internet together, logged once per monitor. An absent note says
 * nothing at all and so can never be that evidence.
 *
 * The note decides it alone. How severe each half turned out is a fact about
 * the monitors rather than about whether one thing caused both -- the same cut
 * can cost an hour of power and two minutes of internet -- so severity is left
 * to the merged row to report rather than made a condition of merging at all.
 * See worstKind.
 *
 * Neighbouring in the list, not merely somewhere in it: anything that happened
 * between the two is a reason to doubt they were the same event, and the list
 * is ordered so that "between" is simply the row in between.
 */
const sameEvent = (a, b) => Boolean(a.notes) && a.notes === b.notes;

/** The monitors a row speaks for, in the list's own tiebreak order. */
const rowLabel = (items) =>
  formatList(
    [...new Set(items.map((item) => item.monitorLabel))].sort((a, b) => a.localeCompare(b)),
  );

/**
 * A run of entries as one row.
 *
 * The span runs from the earliest start to the latest end, which is what an
 * event lasted -- not the sum of its members, since two monitors that went down
 * together were down once, not twice. A run of one is its own span, so a merged
 * row reads exactly like an unmerged one.
 *
 * The row is named after the worst kind in the run, because one pill stands for
 * the lot and the pill is what the reader takes away: a major outage folded
 * into a row that said "minor" -- or "no data" -- would understate what
 * happened.
 */
function buildRow(items) {
  // A day's entries run oldest first, so the run's first member began first.
  const [earliest] = items;
  const end = Math.max(...items.map((item) => item.end));

  return {
    key: earliest.key,
    label: rowLabel(items),
    notes: earliest.notes,
    start: earliest.start,
    end,
    seconds: end - earliest.start,
    kind: worstKind(items),
    ongoing: items.some((item) => item.ongoing),
    clipped: items.some((item) => item.clipped),
    items,
  };
}

/**
 * One day's rows in the outage log.
 *
 * Uniform by construction: every row carries the entries behind it, and a row
 * that merged nothing is a run of one, so the list has a single shape to draw
 * and no separate case for the common one.
 *
 * `collapse` is the caller's, because merging is a reading of the log rather
 * than a fact about it -- and one the log cannot afford while it is being
 * edited. Annotations are stored per outage, so an edit has to name one, and a
 * merged row deliberately no longer says which ones it stands for.
 */
export function toRows(entries, { collapse = true } = {}) {
  const runs = [];

  for (const entry of entries) {
    const run = runs.at(-1);
    // sameEvent is an equality on the note, so it is transitive: testing the
    // entry against the run's last member tests it against the whole run.
    if (collapse && run && sameEvent(run.at(-1), entry)) run.push(entry);
    else runs.push([entry]);
  }

  return runs.map(buildRow);
}

/*
 * Highlights: what a day's timeline draws over itself while a stretch of it, or
 * a row beneath it, is pointed at.
 *
 * `spans` are the exact extents to mark within the day.
 * `start`, `end` and `ongoing` are when the highlighted outages really began
 * and ended -- the shape a row has, so a highlight is worded as a row is.
 * `keys` are the outages behind it, which is how the rows know to light up.
 */

/**
 * A row's highlight: each outage behind it at its own extent, not the row's
 * overall span. Rows merged by note can be hours apart, and one mark across
 * the hours between them would draw downtime that never happened.
 */
export function rowHighlight(row) {
  return {
    keys: row.items.map((item) => item.key),
    spans: row.items.map((item) => ({ start: item.dayStart, end: item.dayEnd })),
    start: row.start,
    end: row.end,
    ongoing: row.ongoing,
  };
}

/**
 * A stretch's highlight: the stretch itself. Where it reaches an edge of the
 * day, that edge is only where the day stops, so the time named there is when
 * the outages behind it really began or ended -- the night before, the morning
 * after, or not yet.
 */
export function stretchHighlight(stretch, day) {
  const behind = day.entries.filter((entry) => stretch.keys.includes(entry.key));
  const runsOn = stretch.end >= day.elapsedEnd;

  return {
    keys: stretch.keys,
    spans: [{ start: stretch.start, end: stretch.end }],
    start:
      stretch.start > day.start ? stretch.start : Math.min(...behind.map((entry) => entry.start)),
    end: runsOn ? Math.max(...behind.map((entry) => entry.end)) : stretch.end,
    ongoing: runsOn && behind.some((entry) => entry.ongoing),
  };
}
