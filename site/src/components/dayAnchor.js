import { formatDateKey } from "../domain/format.js";

/**
 * The id of an outage day's section, and so the fragment an uptime bar links
 * to: `outages-2026-12-10`. By local date rather than timestamp, so a shared
 * link reads as the day it names.
 */
export const dayAnchor = (date) => `outages-${formatDateKey(date)}`;
