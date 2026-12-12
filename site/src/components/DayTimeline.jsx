import { useLayoutEffect, useRef, useState } from "react";

import { describeSpanEnd, describeSpanStart } from "../domain/describe.js";
import { formatHour } from "../domain/format.js";
import { severityRank, stretchHighlight } from "../domain/status.js";
import { atLocalHour } from "../domain/time.js";
import { outagePaint } from "./outagePalette.js";

/** Where the axis is marked and labelled. The last is the next midnight. */
const AXIS_HOURS = [0, 6, 12, 18, 24];

/** Clear space kept between a highlight's start and end times. */
const LABEL_CLEARANCE_PX = 6;

/**
 * A highlight fades in and cuts out. Its marks and times are created as the
 * pointer arrives, so `starting:` gives them an opacity to fade in from, and
 * the stretches dim alongside them. Leaving, everything changes in the same
 * frame: the marks go at once, and stretches still easing back from dim would
 * flash through a dark wash before their tone. So the stretches only carry a
 * transition while a highlight does.
 */
const FADE_IN = "transition-opacity starting:opacity-0";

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
 * One day as a strip, with every logged monitor's outages drawn into it.
 *
 * Positions are fractions of the day's real length, handed to the stylesheet
 * (`timeline-mark`, `axis-label`) to place; the axis hours are placed by the
 * calendar, so a daylight-saving day draws its outages, and its "6 AM", where
 * they happened. Today stops at the present: the rest is hatched, since an
 * empty stretch would claim an evening without outages that has not happened.
 *
 * `highlight` is whatever is pointed at, here or in the rows beneath (see
 * rowHighlight and stretchHighlight). While there is one the strip dims, and
 * the highlight is drawn over it at its exact extent with its times on the
 * axis.
 *
 * Hidden from assistive technology: every stretch is also a row beneath, which
 * says the same in words.
 */
export default function DayTimeline({ day, highlight, onHover, onSelect }) {
  const length = day.end - day.start;
  const today = day.elapsedEnd < day.end;

  // A moment's place along the day, and a span's, as fractions for the
  // stylesheet.
  const at = (seconds) => ({ "--at": (seconds - day.start) / length });
  const extent = (span) => ({ ...at(span.start), "--span": (span.end - span.start) / length });

  // Shared by the stretches and the highlight drawn over them, so the two are
  // the same shape where they coincide. An end at midnight or at the present
  // is squared off: the outage carries on past it.
  const markShape = (span) =>
    `timeline-mark inset-y-0 min-w-1 rounded-[3px] ${span.start <= day.start ? "rounded-l-none" : ""} ${
      span.end >= day.elapsedEnd ? "rounded-r-none" : ""
    }`;

  const reach = highlight && reachOf(highlight);

  // Whether the end time fits beside the start. The stylesheet places every
  // label but cannot tell when two meet, so their boxes are read after layout
  // and before paint. The end gives way: the start says which outage this is,
  // and the lit row already says how long it ran. It stays laid out while
  // hidden, so there is always a box to read.
  const startLabel = useRef(null);
  const endLabel = useRef(null);
  const [endFits, setEndFits] = useState(false);
  useLayoutEffect(() => {
    if (!highlight) return;
    const start = startLabel.current.getBoundingClientRect();
    const end = endLabel.current.getBoundingClientRect();
    setEndFits(end.left >= start.right + LABEL_CLEARANCE_PX);
  }, [highlight]);

  const axis = AXIS_HOURS.map((hour) => {
    const seconds = atLocalHour(day.date, hour);
    return { hour, seconds, position: at(seconds) };
  });

  return (
    <div aria-hidden="true" className="select-none">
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
          last would hide a minute of minor downtime.
        */}
        {day.timeline
          .toSorted((a, b) => severityRank(b.kind) - severityRank(a.kind))
          .map((stretch) => (
            <span
              key={stretch.start}
              onPointerEnter={() => onHover(stretchHighlight(stretch, day))}
              onPointerLeave={() => onHover(null)}
              onClick={() => onSelect(stretch.keys)}
              className={`${markShape(stretch)} ${outagePaint(stretch.kind).mark} ${
                highlight ? "opacity-35 transition-opacity" : ""
              }`}
              style={extent(stretch)}
            />
          ))}

        {/*
          The highlight, in ink, which stands apart from every tone in both
          schemes. A fill, since an outline on a 4px mark leaves nothing inside
          it to see. It lets the pointer through, or covering the stretch
          beneath would end the hover that drew it.
        */}
        {highlight?.spans.map((span) => (
          <span
            key={span.key}
            className={`${markShape(span)} ${FADE_IN} pointer-events-none z-10 bg-ink`}
            style={extent(span)}
          />
        ))}
      </div>

      {/*
        The axis is the container `axis-label` measures against. While there is
        a highlight, its start and, where there is room, its end are named in
        ink over the hours, on a backdrop (`text-backdrop`) that covers an hour
        beneath them and lets it fade back in either side.
      */}
      <div className="@container relative mt-1.5 h-4 text-[11px] text-muted tabular-nums">
        {highlight && (
          <>
            <span
              ref={startLabel}
              className={`axis-label text-backdrop z-10 font-medium whitespace-nowrap text-ink ${FADE_IN}`}
              style={at(reach.start)}
            >
              {describeSpanStart(highlight, day)}
            </span>
            <span
              ref={endLabel}
              className={`axis-label text-backdrop z-10 font-medium whitespace-nowrap text-ink ${FADE_IN} ${
                endFits ? "" : "invisible"
              }`}
              style={at(reach.end)}
            >
              {describeSpanEnd(highlight, day)}
            </span>
          </>
        )}

        {axis.map((tick) => (
          <span key={tick.hour} className="axis-label whitespace-nowrap" style={tick.position}>
            {formatHour(tick.seconds)}
          </span>
        ))}
      </div>
    </div>
  );
}
