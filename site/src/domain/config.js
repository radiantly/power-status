/**
 * Tunable constants for how raw monitor data is interpreted for display.
 * The backend records intervals only; every judgement about severity,
 * staleness and window size is made here.
 */

/**
 * Every monitor the page knows how to describe, keyed by the id the server
 * records it under.
 *
 * The description is editorial: the server reports only up, down and a
 * reporting cadence, so what a monitor actually watches is named here with the
 * rest of the display vocabulary.
 */
export const MONITORS = {
  power: { description: "Tapo P110" },
  internet: { description: "ICMP Echo to 1.1.1.1, 8.8.8.8" },
  backup: { description: "Hourly backups of the status database to rsync.net" },
};

/**
 * The monitors the page draws, in the order they are drawn.
 *
 * Membership and order in one list, and deliberately not the registry's own
 * order. Anything absent from this list is dropped whole: its card, its rows in
 * the outage log, and its say in the overall banner.
 */
export const SHOWN_MONITORS = ["internet", "power", "backup"];

/**
 * The monitors the outage log lists, in the order a day's summary names them.
 *
 * Narrower than SHOWN_MONITORS on purpose: the log reads as a record of the
 * outages a person living with them would notice, and a missed backup is not
 * one of those -- its card already says when one failed. Only ever a subset:
 * a monitor listed here but not shown is left out of the log too, so a row
 * never appears with no card above it.
 */
export const OUTAGE_LOG_MONITORS = ["internet", "power"];

/** Days of history shown and aggregated over. */
export const DAY_COUNT = 90;

/**
 * The line between a major outage (red) and a minor one (orange).
 *
 * Applied twice, deliberately: to a day's total counted downtime for the bar
 * colour, and to a single interval's length for its row in the outage list.
 * One constant keeps those two readings of "major" from drifting apart.
 */
export const MAJOR_OUTAGE_SECONDS = 10 * 60;

/**
 * Share of a day's elapsed time that must be unknown before a day with no
 * counted downtime is drawn as untracked rather than operational.
 */
export const UNTRACKED_DAY_RATIO = 0.5;

/**
 * How many of its own reporting intervals a monitor may miss before it is
 * reported as unknown rather than as its last known state.
 *
 * Applied to the `next_update_in` each monitor reports, so a ten-second poll
 * and an hourly backup are judged against their own cadence rather than one
 * shared timeout. Two is the gap the server itself treats as a lapse, so the
 * page reads unknown for exactly the stretches the database records as
 * untracked.
 */
export const STALE_UPDATE_FACTOR = 2;

/** How often the status payload is refetched. */
export const POLL_INTERVAL_MS = 30_000;

/** How often the local clock used for elapsed/staleness maths advances. */
export const CLOCK_INTERVAL_MS = 5_000;

/**
 * How long a single status request may run before it is abandoned.
 *
 * Shorter than POLL_INTERVAL_MS on purpose: a request that has not answered by
 * the time the next poll is due is never going to be the freshest data, so it
 * is cut loose rather than left to race its successor.
 */
export const REQUEST_TIMEOUT_MS = 10_000;
