import { OutageKind, OutageTone, outageTone } from "../domain/status.js";

/**
 * What an outage is called, and how it is painted -- two questions of
 * different shapes, so two tables rather than one repeating itself. Four kinds
 * share three tones, and which kinds share one is OutageTone's to say rather
 * than this palette's: it follows from what the kinds mean, not from how
 * anything happens to be drawn.
 *
 * Shared by everything in the outage log that names or paints a kind: a row
 * and its pill, a day's summary pills, and the stretches of its timeline.
 */
export const OUTAGE_LABEL = {
  [OutageKind.Major]: "Major",
  [OutageKind.Minor]: "Minor",
  [OutageKind.NoData]: "No data",
  [OutageKind.Excluded]: "Excluded",
};

const TONE = {
  [OutageTone.Major]: {
    mark: "bg-major",
    pill: "bg-major-soft text-major",
  },
  [OutageTone.Minor]: {
    mark: "bg-minor",
    pill: "bg-minor-soft text-minor",
  },
  [OutageTone.Untracked]: {
    mark: "bg-untracked",
    pill: "bg-untracked-soft text-muted",
  },
};

/** The classes for a kind: `mark` for a solid swatch, `pill` for a chip. */
export const outagePaint = (kind) => TONE[outageTone(kind)];
