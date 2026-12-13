import { useId, useRef, useState } from "react";
import { FiChevronDown } from "react-icons/fi";

import { describeLogDay } from "../domain/describe.js";
import { formatDuration } from "../domain/format.js";
import { OutageTone, outageTone, rowHighlight, toRows } from "../domain/status.js";
import { dayAnchor } from "./dayAnchor.js";
import DayTimeline from "./DayTimeline.jsx";
import OutageRow, { TRAILING_SLOT } from "./OutageRow.jsx";
import { OUTAGE_LABEL, outagePaint } from "./outagePalette.js";
import Pill from "./Pill.jsx";

/**
 * What a day's summary pill says after the monitor's name: for how long it was
 * down that day. How many times is left out -- two short drops and one long
 * one read the same to anyone living with them, and the rows say which.
 *
 * An open outage says so before anything else, since it is the one thing on
 * the page still happening. A monitor with nothing but grey stretches that day
 * is named by the grey kind it had, since a bare duration there would read as
 * downtime.
 */
function summaryText(summary) {
  const duration = formatDuration(summary.seconds);
  if (summary.ongoing) return `Ongoing · ${duration}`;
  if (outageTone(summary.kind) === OutageTone.Untracked) {
    return `${OUTAGE_LABEL[summary.kind]} · ${duration}`;
  }
  return duration;
}

/**
 * Text that has a short and a long form, as describeLogDay gives them: the
 * short one below `sm`, the long one from there up. Both are rendered and one
 * is hidden, since only the stylesheet knows the width; a hidden one is out of
 * the accessibility tree too, so a screen reader hears the day once. Where the
 * two are the same, it is written once; a null form shows nothing at its width.
 */
function Lengths({ text }) {
  if (text.short === text.long) return text.short;
  return (
    <>
      <span className="sm:hidden">{text.short}</span>
      <span className="max-sm:hidden">{text.long}</span>
    </>
  );
}

/**
 * Content that opens and closes by sliding (`reveal`). While closed it is
 * inert: nothing in it can be focused, pointed at or read out, though it is
 * still there to slide shut. `appear` slides it open as it first appears too.
 */
function Reveal({ open, appear, id, children }) {
  return (
    <div
      id={id}
      data-open={open || undefined}
      data-appear={appear || undefined}
      inert={!open}
      className="reveal"
    >
      {/* The part that shrinks, unpadded: padding would hold it open. */}
      <div>{children}</div>
    </div>
  );
}

/**
 * One day of the outage log: a header that summarises it, which opens onto the
 * day's timeline and its rows.
 *
 * Whether it is open, and which row is being edited, belong to the log: the
 * first has a default the log decides for every day, and only one row on the
 * whole page is edited at a time. What is pointed at is this day's alone, as
 * the strip and the rows only ever point at each other.
 *
 * Pointing is held with where it came from, since the two places move on
 * differently. Along the strip, one stretch replaces the next at once -- and
 * so do the rows it lights, which is what `swapping` is for: it is set only
 * while one stretch has just replaced another, and turns the rows' transition
 * off for that change. Arriving and leaving still fade. In the rows, each row
 * fades in and out on its own, here and in the strip (see DayTimeline).
 *
 * `onSave` is what makes the rows editable, and also decides whether
 * neighbouring outages sharing a note are drawn as the one event they
 * describe. Editing is the reason it is the same flag: an annotation belongs to
 * a single outage, so the form needs a row that names one, and a merged row is
 * precisely a row that has stopped doing that. Unlocking the log therefore
 * separates the merged rows into the records that are about to be written.
 */
export default function OutageDay({ day, open, onToggle, onSave, editingKey, onEditingChange }) {
  const [pointing, setPointing] = useState(null);
  const [swapping, setSwapping] = useState(false);
  const rowElements = useRef(new Map());
  const stuck = useRef(null);
  const panelId = useId();
  const { title, subtitle } = describeLogDay(day);
  const rows = toRows(day.entries, { collapse: !onSave });
  const rowHighlights = rows.map((row) => ({ key: row.key, highlight: rowHighlight(row) }));

  // A day's content is built the first time it opens and kept from then on, so
  // it can slide shut as well as open. A day never opened builds nothing. A day
  // open as it first renders -- by default, or by a link the page was loaded
  // with -- is shown open rather than sliding open as the page loads.
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  const [openAtFirst] = useState(open);

  // `next` is `{ from: "strip" | "row", highlight, row? }`, or null.
  const point = (next) => {
    setSwapping(next?.from === "strip" && pointing?.from === "strip");
    setPointing(next);
  };
  const lit = pointing?.highlight.keys ?? [];

  /*
    A stretch can stand for several outages; it leads to the earliest of their
    rows. "nearest" leaves the page alone if that row is already on screen, and
    otherwise scrolls it just into view -- smoothly, by index.css. A row above
    the window would land under the stuck header and timeline, so it is given
    their height as a scroll margin, read as it is clicked: the header's height
    changes as it wraps.
  */
  const revealRow = (keys) => {
    const row = rows.find((candidate) => candidate.items.some((item) => keys.includes(item.key)));
    const element = row && rowElements.current.get(row.key);
    if (!element) return;
    element.style.scrollMarginTop = `${stuck.current.offsetHeight}px`;
    element.scrollIntoView({ block: "nearest" });
  };

  /*
    The hover shade is the whole section's, since an open day is one thing, but
    it is keyed to the header alone, which is what a click toggles.

    An open day's header and timeline stick to the top of the page together
    while its rows scroll beneath them, until the day itself scrolls away --
    one block, since the header's height changes as it wraps and the timeline
    could not otherwise know where to stick. The block inherits the section's
    background, so it covers what passes under it in whichever shade the
    section is in, transition included.

    The timeline and the rows slide open and shut together (see Reveal).

    The header is two layouts over one grid, placed by area. Narrow: the day
    and the chevron share the first line and the pills wrap on a line below, so
    the chevron never ends up wherever the pills happen to stop. Wide: one line
    -- the day stacked on the left, then the pills, then the chevron.
  */
  return (
    <section
      id={dayAnchor(day.date)}
      className="bg-surface transition-colors has-[h3>button:hover]:bg-canvas"
    >
      <div ref={stuck} className={open ? "sticky top-0 z-20 bg-inherit" : undefined}>
        <h3>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-controls={panelId}
            className="grid min-h-16 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-[var(--card-pad)] py-3 text-left [grid-template-areas:'day_chevron'_'pills_pills'] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:[grid-template-areas:'day_pills_chevron']"
          >
            <span className="flex flex-wrap items-baseline gap-x-2 [grid-area:day] sm:flex-col sm:items-start">
              <span className="text-sm font-semibold text-ink">
                <Lengths text={title} />
              </span>
              <span className="text-xs text-muted">
                <Lengths text={subtitle} />
              </span>
            </span>

            <span className="flex flex-wrap gap-1.5 [grid-area:pills] sm:justify-end">
              {day.summary.map((summary) => (
                <Pill
                  key={summary.monitorId}
                  className={`gap-1.5 tabular-nums ${outagePaint(summary.kind).pill}`}
                >
                  <span className="font-semibold">{summary.label}</span>
                  {summaryText(summary)}
                </Pill>
              ))}
            </span>

            <span className={`[grid-area:chevron] ${TRAILING_SLOT}`}>
              <FiChevronDown
                aria-hidden="true"
                className={`size-4 text-muted transition-transform ${open ? "rotate-180" : ""}`}
              />
            </span>
          </button>
        </h3>

        {opened && (
          <Reveal open={open} appear={!openAtFirst}>
            <div className="px-[var(--card-pad)] pt-1 pb-3">
              <DayTimeline
                day={day}
                pointed={pointing?.from === "strip" ? pointing.highlight : null}
                rows={rowHighlights}
                activeRow={pointing?.from === "row" ? pointing.row : null}
                onPoint={(highlight) => point(highlight && { from: "strip", highlight })}
                onSelect={revealRow}
              />
            </div>
          </Reveal>
        )}
      </div>

      {opened && (
        <Reveal open={open} appear={!openAtFirst} id={panelId}>
          <div className="px-[var(--card-pad)] pb-4">
            {/*
            Rows lit together read as one block: where two lit rows meet, the
            corners between them are squared off, so the shading runs straight
            through. Only the corners that meet -- a run keeps its rounded top
            and bottom, and a lit row beside an unlit one keeps all four.

            A row points as the pointer enters it, and the list clears that as
            the pointer leaves it.
          */}
            <ul
              data-swapping={swapping || undefined}
              className="data-swapping:[&>li]:transition-none [&>[data-highlighted]:has(+[data-highlighted])]:rounded-b-none [&>[data-highlighted]+[data-highlighted]]:rounded-t-none"
              onPointerLeave={() => point(null)}
            >
              {rows.map((row) => (
                <OutageRow
                  key={row.key}
                  ref={(element) => {
                    rowElements.current.set(row.key, element);
                    return () => rowElements.current.delete(row.key);
                  }}
                  row={row}
                  day={day}
                  highlighted={row.items.some((item) => lit.includes(item.key))}
                  onHover={() => point({ from: "row", highlight: rowHighlight(row), row: row.key })}
                  onSave={onSave}
                  editing={editingKey === row.key}
                  onEditingChange={(editing) => onEditingChange(editing ? row.key : null)}
                />
              ))}
            </ul>
          </div>
        </Reveal>
      )}
    </section>
  );
}
