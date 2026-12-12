/** Presentation-only helpers. No interval maths lives here. */

const DAY_LABEL = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
});

const TIME_LABEL = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});

const DATE_TIME_LABEL = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const LONG_DAY_LABEL = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
});

const LONG_MONTH_DAY_LABEL = new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric" });

const WEEKDAY_LABEL = new Intl.DateTimeFormat(undefined, { weekday: "long" });

const MONTH_DAY_LABEL = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const WEEKDAY_TIME_LABEL = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
});

const HOUR_LABEL = new Intl.DateTimeFormat(undefined, { hour: "numeric" });

export const formatDay = (date) => DAY_LABEL.format(date);

/** "2026-12-10": a local calendar day, for addresses rather than for reading. */
export const formatDateKey = (date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

/** "Thursday, November 13": formatDay spelled out in full, where there is room. */
export const formatLongDay = (date) => LONG_DAY_LABEL.format(date);

/** "Thursday". */
export const formatWeekday = (date) => WEEKDAY_LABEL.format(date);

/** "Dec 10". */
export const formatMonthDay = (date) => MONTH_DAY_LABEL.format(date);

/** "December 10": formatMonthDay spelled out in full, where there is room. */
export const formatLongMonthDay = (date) => LONG_MONTH_DAY_LABEL.format(date);

/** "Wed 11:52 PM": a moment on a nearby day, named by its weekday. */
export const formatWeekdayTime = (seconds) => WEEKDAY_TIME_LABEL.format(new Date(seconds * 1000));

/** "6 AM": a timeline's axis label. */
export const formatHour = (seconds) => HOUR_LABEL.format(new Date(seconds * 1000));

export const formatTimestamp = (seconds) => TIME_LABEL.format(new Date(seconds * 1000));

export const formatDateTime = (seconds) => DATE_TIME_LABEL.format(new Date(seconds * 1000));

/** Machine-readable form for a <time datetime> attribute. */
export const formatIso = (seconds) => new Date(seconds * 1000).toISOString();

/** Coarse, human duration: "48s", "12m", "3h 05m", "2d 4h". */
export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total}s`;

  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}m`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `${hours}h ${String(rest).padStart(2, "0")}m` : `${hours}h`;
  }

  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest ? `${days}d ${rest}h` : `${days}d`;
}

/**
 * Uptime as a percentage, truncated rather than rounded so that a window
 * containing any downtime can never display as a flat 100%.
 */
export function formatUptime(ratio) {
  if (ratio == null) return "N/A";
  return `${(Math.floor(ratio * 10_000) / 100).toFixed(2)}%`;
}

/** "power" -> "Power", "backup_power" -> "Backup Power". */
export const humanizeId = (id) =>
  id
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

/**
 * "A", "A and B", "A, B and C" -- built by Intl so the separator and the final
 * conjunction follow the viewer's locale rather than a hardcoded " and ".
 */
const LIST_LABEL = new Intl.ListFormat(undefined, {
  style: "long",
  type: "conjunction",
});

export const formatList = (items) => LIST_LABEL.format(items);
