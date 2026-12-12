import { useRef, useState } from "react";

import { describeDayLabel } from "../domain/describe.js";
import { DayStatus } from "../domain/status.js";
import { dayAnchor } from "./dayAnchor.js";
import DayTooltip from "./DayTooltip.jsx";

const BAR_CLASS = {
  [DayStatus.Operational]: "bg-up",
  [DayStatus.Minor]: "bg-minor",
  [DayStatus.Major]: "bg-major",
  [DayStatus.Untracked]: "bg-untracked",
};

/**
 * The bar nearest a pointer, by horizontal position alone, or -1 when there are
 * none. In a gap, the closer of the two bars either side.
 *
 * Bars are evenly spaced, so the nearest is the pointer's offset from the
 * first bar's centre, divided by the step from one bar to the next. Both are
 * read off the rendered bars rather than restated from the stylesheet that
 * sizes them. By x alone, so a thumb that has slid off the strip still names
 * the bar it is above or below.
 */
function nearestBarIndex(strip, clientX) {
  const [first, second] = strip.children;
  if (!first) return -1;

  const firstBox = first.getBoundingClientRect();
  const step = second ? second.getBoundingClientRect().left - firstBox.left : 1;
  const index = Math.round((clientX - firstBox.left - firstBox.width / 2) / step);
  return Math.min(Math.max(index, 0), strip.children.length - 1);
}

/**
 * Renders exactly the cells it is given, at the width index.css has sized the
 * page to hold. Bars state a width rather than dividing one: an equal share of
 * an arbitrary container is a fraction the browser has to round, and rounding
 * lands neighbouring bars on different sixty-fourths of a pixel.
 *
 * Hover is held as the hovered day's start rather than its index, because the
 * window rolls forward -- at midnight, and on every poll that rebuilds the
 * cells. An index would go on naming a slot while the day occupying it changed
 * underneath, lighting one bar and describing another. A start that has fallen
 * out of the window resolves to no hover.
 *
 * Hover drives both the tooltip and the bar highlight. The highlight is
 * deliberately not a `hover:` utility: the gaps between bars belong to the
 * strip rather than to any button, so CSS :hover drops out while crossing one
 * and the lit bar would disagree with the tooltip still on screen. For the same
 * reason the strip tracks the pointer itself instead of each bar reporting that
 * it was entered: one reading of where the pointer is says what is lit, whether
 * it sits on a bar, in a gap, or off the strip entirely.
 *
 * The highlight is one veil laid over the hovered bar rather than a change to
 * the bar itself: card colour at 30% reads as the bar at 70%. The veil and the
 * tooltip are single elements that move, so they fade in as the pointer
 * arrives, follow it from bar to bar at once, and fade out as it leaves
 * (`fade`) -- showing the last day hovered while they do. The veil sits over the
 * bars but outside the strip, so it lets the pointer through to the strip.
 *
 * A day the outage log has for this monitor (`logged`) is a link to it there;
 * any other is a plain button that leads nowhere. The strip holds the pointer
 * while it is pressed, so a click lands on the strip rather than the bar, and
 * the strip follows the link itself, to the day it has lit -- the same day
 * focus lights, so Enter on a focused bar arrives at the same place. A mouse
 * follows it at once. A finger's first tap on a bar only lights it, since the
 * tooltip it opens is what the tap was for; tapping the lit bar again follows.
 *
 * A finger reads as a hover too, so a tap and a drag along the strip are the
 * same gesture at different lengths. The strip captures the pointer as it goes
 * down and is sent the rest of the gesture wherever it strays, so a thumb that
 * slips off a strip this shallow -- easily done, and the bars are the height of
 * a thumbnail -- goes on naming bars rather than ending the drag. Capture is
 * also what makes that possible at all for touch: a finger is captured by
 * whatever it lands on regardless, so without claiming it here the bars either
 * side would never see it.
 *
 * `touch-action: pan-y` leaves that horizontal drag to us while a vertical
 * swipe still scrolls the page -- which cancels the pointer, and clears the
 * selection with it. Only a mouse leaving the strip clears it otherwise: a
 * finger lifting emits the same leave, and a tap that cleared itself on release
 * would never leave a tooltip on screen at all.
 */
export default function UptimeBar({ cells }) {
  const [hovered, setHovered] = useState(null);

  // The day the veil and tooltip show: the hovered one, or the last one while
  // they fade out.
  const [shown, setShown] = useState(hovered);
  if (hovered !== null && hovered !== shown) setShown(hovered);
  const shownIndex = cells.findIndex((cell) => cell.start === shown);
  const active = hovered !== null ? true : undefined;

  const track = (event) => {
    const index = nearestBarIndex(event.currentTarget, event.clientX);
    if (index !== -1) setHovered(cells[index].start);
    return index;
  };

  // Whether the press now under way may follow a link: set as it goes down,
  // read as its click arrives. See the component's comment.
  const armed = useRef(false);

  return (
    // The container `axis-label` clamps the tooltip against.
    <div className="@container relative">
      <div
        className="flex touch-pan-y items-stretch select-none gap-[var(--bar-gap)]"
        onPointerDown={(event) => {
          // Read the press before claiming the gesture: a tap that never moves
          // has only this to light a bar with, and it should not depend on
          // whether the pointer could be captured.
          const lit = hovered;
          const index = track(event);
          armed.current =
            event.pointerType === "mouse" || (index !== -1 && cells[index].start === lit);
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onClick={(event) => {
          // The strip follows links itself; a bar's own would race it.
          event.preventDefault();
          const cell = cells.find((candidate) => candidate.start === hovered);
          // A click from the keyboard has no press before it (`detail` 0).
          if (!cell?.logged || (event.detail !== 0 && !armed.current)) return;
          window.location.hash = dayAnchor(cell.date);
        }}
        onPointerMove={track}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setHovered(null);
        }}
        onPointerCancel={() => setHovered(null)}
      >
        {cells.map((cell) => {
          const Bar = cell.logged ? "a" : "button";
          return (
            <Bar
              key={cell.start}
              {...(cell.logged ? { href: `#${dayAnchor(cell.date)}` } : { type: "button" })}
              aria-label={describeDayLabel(cell)}
              onFocus={() => setHovered(cell.start)}
              onBlur={() => setHovered(null)}
              className={`h-9 w-[var(--bar-w)] cursor-default rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                BAR_CLASS[cell.status]
              }`}
            />
          );
        })}
      </div>

      {shownIndex !== -1 && (
        <>
          <span
            aria-hidden="true"
            data-active={active}
            className="fade pointer-events-none absolute top-0 left-[calc(var(--i)*(var(--bar-w)+var(--bar-gap)))] h-9 w-[var(--bar-w)] rounded-xs bg-surface/30"
            style={{ "--i": shownIndex }}
          />
          <DayTooltip
            cell={cells[shownIndex]}
            position={(shownIndex + 0.5) / cells.length}
            active={active}
          />
        </>
      )}
    </div>
  );
}
