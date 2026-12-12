import { describeDay } from "../domain/describe.js";

/**
 * Centred on its bar, sliding aside only as far as an edge demands.
 *
 * It hangs below the strip for a mouse and above it for a finger, which would
 * otherwise cover the thing it just opened -- the bar being described is the one
 * under the fingertip, and everything worth reading sits within a thumb's width
 * of it.
 *
 * How far it may slide depends on its own width, which varies with content --
 * a day with a note wraps to the full cap, a bare one is half that. Nothing is
 * measured for it: `axis-label` clamps by the tooltip's own width against the
 * strip, which UptimeBar makes the container.
 */
export default function DayTooltip({ cell, position, active }) {
  const { title, summary, details, notes } = describeDay(cell);

  return (
    <div
      role="tooltip"
      data-active={active}
      style={{ "--at": position }}
      className="axis-label fade pointer-events-none top-full mt-2 coarse:top-auto coarse:bottom-full coarse:mt-0 coarse:mb-2 z-10 w-max max-w-[min(18rem,100%)] rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-lg"
    >
      <p className="font-medium text-ink">{title}</p>
      <p className="mt-0.5 text-muted">{summary}</p>
      {details.map((line) => (
        <p key={line} className="text-muted">
          {line}
        </p>
      ))}
      {notes.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-line pt-2 text-muted">
          {notes.map((note) => (
            <li key={note.key}>
              <span className="text-ink">{note.range}</span> {note.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
