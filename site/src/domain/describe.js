/**
 * Turns derived days into the words shown for them: the uptime strip's tooltips
 * and labels, and the outage log's headings, time ranges and durations.
 */

import {
  formatDateTime,
  formatDay,
  formatDuration,
  formatLongDay,
  formatLongMonthDay,
  formatMonthDay,
  formatTimestamp,
  formatWeekday,
  formatWeekdayTime,
} from "./format.js";
import { DayStatus } from "./status.js";
import { isSameLocalDay } from "./time.js";

/**
 * An outage can run across midnight, so an endpoint outside the day being
 * described carries its date; within the day, the time alone is unambiguous.
 */
const stamp = (seconds, day) =>
  isSameLocalDay(seconds, day) ? formatTimestamp(seconds) : formatDateTime(seconds);

const formatRange = (segment, day) =>
  `${stamp(segment.start, day)} – ${segment.end == null ? "ongoing" : stamp(segment.end, day)}`;

/**
 * The grey a bar shows covers both no-data and excluded spans, so the headline
 * names whichever accounted for more of the day; `details` breaks the two apart
 * whenever the day was a mix. A tie falls to the no-data side, the weaker claim.
 *
 * That side splits again on how much of the day went unseen. "No data" is a
 * statement about the whole day and is only made when the whole day went
 * unobserved; a day the monitor saw a little of, but not enough to judge, gets
 * the weaker "Insufficient data" and leaves the detail line to say how little.
 */
function summaryLine(cell) {
  if (cell.down > 0) return `Down for ${formatDuration(cell.down)}`;
  if (cell.status !== DayStatus.Untracked) return "No downtime";
  if (cell.excluded > cell.noData) return "Excluded";
  return cell.noData >= cell.tracked ? "No data" : "Insufficient data";
}

/**
 * A bucket earns a line only when it is part of the day; a day that is entirely
 * one thing has already been named by the summary.
 */
const detailLine = (seconds, tracked, label) =>
  seconds > 0 && seconds < tracked ? `${label} for ${formatDuration(seconds)}` : null;

export function describeDay(cell) {
  const details = [
    detailLine(cell.excluded, cell.tracked, "Excluded"),
    detailLine(cell.noData, cell.tracked, "No data"),
  ].filter(Boolean);

  const notes = cell.segments
    .filter((segment) => segment.notes)
    .map((segment) => ({
      key: segment.start,
      range: formatRange(segment, cell.date),
      text: segment.notes,
    }));

  return { title: formatDay(cell.date), summary: summaryLine(cell), details, notes };
}

export const describeDayLabel = (cell) => {
  const { title, summary, details } = describeDay(cell);
  return [title, summary, ...details].join(", ");
};

/**
 * An outage-log day, named the way someone would say it: "Today",
 * "Yesterday", a weekday while that is unambiguous, and a date after that. The
 * subtitle supplies whatever the title left out.
 *
 * Each comes in two lengths, `short` and `long`, for the caller to choose
 * between by the room it has: a date spells its weekday and month out where it
 * can ("Thursday, November 13") and abbreviates them where it cannot ("Thu,
 * Nov 13"). Words with nothing to abbreviate are the same at both. A length
 * can be null, where that form goes without: an older day's age is only a
 * convenience, and gives up its room on a narrow screen.
 *
 * An older day's title is the date alone ("November 13"): past the week, its
 * weekday tells the reader nothing they are looking for.
 */
export function describeLogDay(day) {
  const same = (text) => ({ short: text, long: text });
  const date = { short: formatDay(day.date), long: formatLongDay(day.date) };

  if (day.age === 0) return { title: same("Today"), subtitle: date };
  if (day.age === 1) return { title: same("Yesterday"), subtitle: date };
  if (day.age < 7) {
    return {
      title: same(formatWeekday(day.date)),
      subtitle: { short: formatMonthDay(day.date), long: formatLongMonthDay(day.date) },
    };
  }
  return {
    title: same(formatLongMonthDay(day.date)),
    subtitle: { short: null, long: `${day.age} days ago` },
  };
}

/** Within this, a weekday names one day unambiguously either side of another. */
const WEEKDAY_REACH_SECONDS = 6 * 24 * 60 * 60;

/**
 * An endpoint of a row, read from the day it is listed under. On that day the
 * time alone is enough; off it, the time needs its day, which is a weekday
 * while that is unambiguous -- almost always, since what crosses midnight is
 * usually an outage that began late the night before.
 */
function rowStamp(seconds, day) {
  if (isSameLocalDay(seconds, day.date)) return formatTimestamp(seconds);
  return Math.abs(seconds - day.start) < WEEKDAY_REACH_SECONDS
    ? formatWeekdayTime(seconds)
    : formatDateTime(seconds);
}

/**
 * When something on a day began and ended, for anything shaped `{ start, end,
 * ongoing }` -- a row, or a highlight on the day's timeline -- so the two
 * always word the same outage the same way.
 */
export const describeSpanStart = (span, day) => rowStamp(span.start, day);

export const describeSpanEnd = (span, day) => (span.ongoing ? "now" : rowStamp(span.end, day));

/** "11:52 PM – Thu 12:32 AM", or "2:20 PM – now" while it is still open. */
export const describeRowSpan = (row, day) =>
  `${describeSpanStart(row, day)} – ${describeSpanEnd(row, day)}`;

/**
 * How long a row lasted: the figure, and the word that qualifies it, if any.
 *
 * A clipped span is a floor rather than a measurement, so it is marked. An open
 * one is still climbing, and says "so far". One that runs off either end of the
 * day it is listed under is a "total" -- the day's own strip shows only its
 * share, and the word stops the two figures reading as a contradiction.
 *
 * The two words are not equally needed, so the qualifier comes back apart from
 * the figure with `essential` saying which it is. "So far" is the only thing
 * telling the reader the figure is not final. "Total" only clarifies: the span
 * beside it already names the other day, so where room is short it can go.
 */
export function describeRowDuration(row, day) {
  const figure = `${row.clipped ? "≥" : ""}${formatDuration(row.seconds)}`;
  if (row.ongoing) return { figure, qualifier: "so far", essential: true };
  if (row.start < day.start || row.end > day.end) {
    return { figure, qualifier: "total", essential: false };
  }
  return { figure, qualifier: null, essential: false };
}
