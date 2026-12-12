import { FiEdit2 } from "react-icons/fi";

import { describeRowDuration, describeRowSpan } from "../domain/describe.js";
import { formatIso } from "../domain/format.js";
import { rowHighlight } from "../domain/status.js";
import OutageEditor from "./OutageEditor.jsx";
import { OUTAGE_LABEL, outagePaint } from "./outagePalette.js";
import Pill from "./Pill.jsx";

/**
 * The column at the right-hand end of both a day's header and its rows: the
 * header's chevron sits in it, and a row's edit control. One width for both,
 * so a row's pill lines up under the header's pills. A row keeps the column
 * while it has no control to put there, for the same reason -- wherever the
 * header's pills are beside the chevron to line up with.
 *
 * Its contents sit at its right edge, so the chevron -- narrower than the
 * column -- ends where the header's padding does rather than short of it.
 */
export const TRAILING_SLOT = "flex w-6 flex-none justify-end";

/**
 * One row of a day in the outage log: when and for how long on the first line,
 * what on the second, the note under that, and the pill to the right.
 *
 * `highlighted` is the day's timeline pointing at this row; `onHover` is the
 * row pointing back, with the row's highlight -- see rowHighlight. `ref` reaches
 * the row's element, so the day can bring it into view when its stretch of the
 * timeline is clicked.
 *
 * `onSave` makes the row editable: a click anywhere on it opens the annotation
 * form beneath it, and closes it again. The form itself is outside what is
 * clicked, so working in it never closes it. Which row is open is the log's to
 * decide, so `editing` comes in and `onEditingChange` goes out. Safe to edit the
 * first member alone: the form only ever opens while `onSave` is set, and that
 * is the same flag that leaves every row a run of one.
 */
export default function OutageRow({
  ref,
  row,
  day,
  highlighted,
  onHover,
  onSave,
  editing,
  onEditingChange,
}) {
  const paint = outagePaint(row.kind);
  const span = describeRowSpan(row, day);
  const duration = describeRowDuration(row, day);

  return (
    <li
      ref={ref}
      onPointerEnter={() => onHover(rowHighlight(row))}
      onPointerLeave={() => onHover(null)}
      // An attribute rather than a class, so the list can read it too: see the
      // corners OutageDay squares off between neighbouring lit rows.
      data-highlighted={highlighted || undefined}
      className="group -mx-2 rounded-md px-2 py-2.5 transition-colors data-highlighted:bg-canvas"
    >
      {/*
        The whole row is the target, for a pointer. The pencil is the same
        action made reachable: a real button, so the row can be found and
        opened by keyboard and named to a screen reader. It has no handler of
        its own -- its click, keyboard-made or not, bubbles to this one, which
        is what keeps one press from toggling twice.
      */}
      <div
        className="flex items-center gap-x-3"
        onClick={onSave ? () => onEditingChange(!editing) : undefined}
      >
        {/* Spans the row's full height, so it reads as a marker beside the
            whole outage rather than a bullet on its first line. */}
        <span className={`w-1 flex-none self-stretch rounded-full ${paint.mark}`} />

        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted tabular-nums">
            <time dateTime={formatIso(row.start)}>{span}</time>
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
            {/* Held together, so a narrow row moves the duration to the next
                line whole rather than breaking it between figure and word. A
                qualifier the figure can do without is dropped where the row is
                narrow enough to need it. */}
            <span className="whitespace-nowrap">
              {duration.figure}
              {duration.qualifier && (
                <span className={duration.essential ? "" : "max-sm:hidden"}>
                  {" "}
                  {duration.qualifier}
                </span>
              )}
            </span>
          </p>
          <p className="text-sm font-semibold text-ink">{row.label}</p>
          {row.notes && <p className="mt-0.5 text-xs text-muted">{row.notes}</p>}
        </div>

        {/* A row merged from outages sharing a note says how many it stands
            for, since its label names the worst of them and nothing else on
            the row would. A row of one is the plain kind. */}
        <Pill className={`tabular-nums ${paint.pill}`}>
          {row.items.length > 1 && `${row.items.length} · `}
          {OUTAGE_LABEL[row.kind]}
        </Pill>

        {/*
          The slot holds its space whether or not the pencil shows, so nothing
          shifts (see TRAILING_SLOT) -- except below `sm`, where the header's
          pills sit on their own line and there is nothing to line up under.
          The pencil fades in on row hover, and shows on keyboard focus, while
          editing, and always where there is no hover.
        */}
        <div className={`${TRAILING_SLOT} ${onSave ? "" : "max-sm:hidden"}`}>
          {onSave && (
            <button
              type="button"
              aria-expanded={editing}
              aria-label={`Edit the ${row.label} outage, ${span}`}
              className={`rounded p-[5px] transition focus-visible:opacity-100 ${
                editing
                  ? "bg-untracked-soft text-ink opacity-100"
                  : "text-muted opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
              }`}
            >
              <FiEdit2 className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {editing && (
        <OutageEditor
          outage={row.items[0]}
          onSave={onSave}
          onClose={() => onEditingChange(false)}
        />
      )}
    </li>
  );
}
