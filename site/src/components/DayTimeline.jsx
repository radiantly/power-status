import { useLayoutEffect, useRef, useState } from "react";

import { describeSpanEnd, describeSpanStart } from "../domain/describe.js";
import { formatHour } from "../domain/format.js";
import { severityRank, stretchHighlight } from "../domain/status.js";
import { atLocalHour } from "../domain/time.js";
import { outagePaint } from "./outagePalette.js";

/** Where the axis is marked and labelled. The last is the next midnight. */
const AXIS_HOURS = [0, 6, 12, 18, 24];

/**
 * The narrowest a mark is drawn, so an outage of seconds still shows. Read by
 * the drawing and by the pointer, which has to know where a mark really ends.
 */
const MIN_MARK_PX = 4;

/** Clear space kept between a highlight's start and end times. */
const LABEL_CLEARANCE_PX = 6;

/**
 * Where a highlight's times sit on the axis: the start of its first span and
 * the end of its last -- for a row merged from outages hours apart, the same
 * two moments the row's own text names.
 */
const reachOf = (highlight) => ({
  start: Math.min(...highlight.spans.map((span) => span.start)),
  end: Math.max(...highlight.spans.map((span) => span.end)),
});

/**
 * A highlight's start and, where there is room, its end, named in ink over the
 * axis hours on a backdrop (`text-backdrop`) that covers an hour beneath them.
 *
 * Whether the end fits is read off the labels' boxes after layout and before
 * paint, since the stylesheet places them but cannot tell when two meet. The
 * end gives way: the start says which outage this is, and the lit row says how
 * long it ran. Only its text is hidden, at once and inside the fade, so there
 * is always a box to read.
 */
function HighlightTimes({ highlight, day, active, at }) {
  const reach = reachOf(highlight);
  const start = describeSpanStart(highlight, day);
  const end = describeSpanEnd(highlight, day);

  const startLabel = useRef(null);
  const endLabel = useRef(null);
  const [endFits, setEndFits] = useState(false);
  useLayoutEffect(() => {
    const startBox = startLabel.current.getBoundingClientRect();
    const endBox = endLabel.current.getBoundingClientRect();
    setEndFits(endBox.left >= startBox.right + LABEL_CLEARANCE_PX);
  }, [start, end, reach.start, reach.end]);

  return (
    <>
      <span
        ref={startLabel}
        data-active={active}
        className="axis-label text-backdrop fade z-10 font-medium whitespace-nowrap text-ink"
        style={at(reach.start)}
      >
        {start}
      </span>
      <span
        ref={endLabel}
        data-active={active}
        className="axis-label fade z-10 font-medium whitespace-nowrap text-ink"
        style={at(reach.end)}
      >
        <span className={`text-backdrop relative ${endFits ? "" : "invisible"}`}>{end}</span>
      </span>
    </>
  );
}

/**
 * One day as a strip, with every logged monitor's outages drawn into it.
 *
 * Positions are fractions of the day's real length, handed to the stylesheet
 * (`timeline-mark`, `axis-label`) to place; the axis hours are placed by the
 * calendar, so a daylight-saving day draws its outages, and its "6 AM", where
 * they happened. Today stops at the present: the rest is hatched, since an
 * empty stretch would claim an evening without outages that has not happened.
 *
 * Something pointed at is drawn over the dimmed strip in ink, at its exact
 * extent, with its times on the axis -- all fading in and out (`fade`). How it
 * moves to the next thing depends on where the pointing happens:
 *
 * - Along the strip, `pointed` (see stretchHighlight) is drawn by one set of
 *   marks and times that is carried from stretch to stretch at once, and kept
 *   showing the last stretch while it fades out after the pointer leaves.
 * - In the rows beneath, each of `rows` (see rowHighlight) has marks and times
 *   of its own, shown while it is `activeRow`, so moving from row to row fades
 *   one out as the next fades in.
 *
 * Hidden from assistive technology: every stretch is also a row beneath, which
 * says the same in words.
 */
export default function DayTimeline({ day, pointed, rows, activeRow, onPoint, onSelect }) {
  const length = day.end - day.start;
  const today = day.elapsedEnd < day.end;
  const dimmed = pointed !== null || activeRow !== null;

  // A moment's place along the day, and a span's, as fractions for the
  // stylesheet.
  const at = (seconds) => ({ "--at": (seconds - day.start) / length });
  const extent = (span) => ({ ...at(span.start), "--span": (span.end - span.start) / length });
  const markExtent = (span) => ({ ...extent(span), minWidth: MIN_MARK_PX });

  // Shared by the stretches and the highlights drawn over them, so the two are
  // the same shape where they coincide. An end at midnight or at the present
  // is squared off: the outage carries on past it.
  const markShape = (span) =>
    `timeline-mark inset-y-0 rounded-[3px] ${span.start <= day.start ? "rounded-l-none" : ""} ${
      span.end >= day.elapsedEnd ? "rounded-r-none" : ""
    }`;

  // A highlight in ink, which stands apart from every tone in both schemes. A
  // fill, since an outline on a 4px mark leaves nothing inside it to see.
  const marks = (highlight, active, key) =>
    highlight.spans.map((span, index) => (
      <span
        key={`${key}-${index}`}
        data-active={active}
        className={`${markShape(span)} fade z-10 bg-ink`}
        style={markExtent(span)}
      />
    ));

  // What the strip's own marks and times show: the stretch pointed at, or the
  // last one while they fade out -- once the pointer has left there is nothing
  // else to draw them from.
  const [shown, setShown] = useState(pointed);
  if (pointed && pointed !== shown) setShown(pointed);
  const pointing = pointed ? true : undefined;

  // Painted mildest first; see where they are drawn.
  const stretches = day.timeline.toSorted((a, b) => severityRank(b.kind) - severityRank(a.kind));

  /*
    The stretch the pointer is nearest, by drawn extent, widened marks
    included. Over a stretch that is the stretch; in a gap, whichever side is
    closer. Asked of every pointer position rather than left to each stretch
    noticing the pointer arrive, since a fast pointer can cross a 4px mark
    between two positions without ever landing on it. Ties -- widened marks
    overlapping -- go to the one painted on top, which is the one seen.
  */
  const nearest = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left;
    const scale = box.width / length;
    let best = null;
    let bestDistance = Infinity;

    for (const stretch of stretches) {
      const left = (stretch.start - day.start) * scale;
      const right = Math.max(left + MIN_MARK_PX, (stretch.end - day.start) * scale);
      const distance = Math.max(left - x, x - right, 0);
      if (distance <= bestDistance) {
        best = stretch;
        bestDistance = distance;
      }
    }
    return best;
  };

  // Only a change of stretch is reported, so moving within one does not
  // rebuild the highlight on every pointer event.
  const pointedAt = useRef(null);
  const point = (event) => {
    const stretch = nearest(event);
    if (!stretch || stretch === pointedAt.current) return;
    pointedAt.current = stretch;
    onPoint(stretchHighlight(stretch, day));
  };

  const axis = AXIS_HOURS.map((hour) => {
    const seconds = atLocalHour(day.date, hour);
    return { hour, seconds, position: at(seconds) };
  });

  /*
    The whole timeline -- track and axis -- does the pointing (see `nearest`),
    which gives a strip this shallow a target twice its height. Pressing or
    moving lights the nearest stretch, clicking leads to its rows, and only
    leaving clears it, so moving along swaps one stretch for the next.
  */
  return (
    <div
      aria-hidden="true"
      className="select-none"
      onPointerDown={point}
      onPointerMove={point}
      onPointerLeave={() => {
        pointedAt.current = null;
        onPoint(null);
      }}
      onClick={(event) => {
        const stretch = nearest(event);
        if (stretch) onSelect(stretch.keys);
      }}
    >
      {/* Tinted from the divider colour, so the empty track reads against the
          card and against the shade OutageDay lays over a hovered day. */}
      <div className="relative h-5 overflow-hidden rounded bg-line/50">
        {/* Muted rather than divider-coloured, which barely showed on a track
            tinted from the divider; faded to stay quieter than any outage. */}
        {axis.slice(1, -1).map((tick) => (
          <span
            key={tick.hour}
            className="timeline-mark inset-y-0 w-px bg-muted/40"
            style={tick.position}
          />
        ))}

        {today && (
          <span
            className="timeline-mark inset-y-0 bg-hatch"
            style={extent({ start: day.elapsedEnd, end: day.end })}
          />
        )}

        {/*
          Mildest first, so a more serious stretch is painted over a milder one
          where the minimum width makes them meet. A power cut and the internet
          outage it causes often end seconds apart, and a second of grey drawn
          last would hide a minute of minor downtime. They dim and brighten in
          step with the marks fading over them.
        */}
        {stretches.map((stretch) => (
          <span
            key={stretch.start}
            className={`${markShape(stretch)} ${outagePaint(stretch.kind).mark} transition-opacity ${
              dimmed ? "opacity-35" : ""
            }`}
            style={markExtent(stretch)}
          />
        ))}

        {rows.flatMap((row) =>
          marks(row.highlight, activeRow === row.key ? true : undefined, row.key),
        )}
        {shown && marks(shown, pointing, "pointed")}
      </div>

      {/* The axis is the container `axis-label` measures against. */}
      <div className="@container relative mt-1.5 h-4 text-[11px] text-muted tabular-nums">
        {rows.map((row) => (
          <HighlightTimes
            key={row.key}
            highlight={row.highlight}
            day={day}
            active={activeRow === row.key ? true : undefined}
            at={at}
          />
        ))}
        {shown && <HighlightTimes highlight={shown} day={day} active={pointing} at={at} />}

        {axis.map((tick) => (
          <span key={tick.hour} className="axis-label whitespace-nowrap" style={tick.position}>
            {formatHour(tick.seconds)}
          </span>
        ))}
      </div>
    </div>
  );
}
