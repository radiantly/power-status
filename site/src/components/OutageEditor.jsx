import { useState } from "react";

/**
 * `excluded` holds three states, but only two of them mean anything for any one
 * row, so the form offers a checkbox rather than a three-way choice.
 *
 * Null defers to whether the monitor could see anything and is the right answer
 * for almost every row, so it is the unchecked state. Checking the box
 * overrules it in the only direction that says something new: a stretch the
 * monitor was blind for becomes a real outage, and an observed outage stops
 * counting against uptime. Which of those it is depends on the row, and so does
 * the wording.
 */
const overrideFor = (untracked) => !untracked;

const overrideLabel = (untracked) =>
  untracked ? "Mark as outage" : "Exclude outage from uptime calculation";

const CONTROL = "rounded border border-line bg-surface text-sm text-ink";
const BUTTON = "rounded px-3 py-1.5 text-xs font-medium transition disabled:opacity-50";

export default function OutageEditor({ outage, onSave, onClose }) {
  const [notes, setNotes] = useState(outage.notes ?? "");
  // Checked only when the stored value is the override this row's label
  // describes; a redundant value reads as unchecked and is normalised to null
  // on the next save.
  const [override, setOverride] = useState(outage.excluded === overrideFor(outage.untracked));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError(null);

    const trimmed = notes.trim();

    try {
      // Both fields are sent every time. The form was seeded from what is
      // stored, so a field left empty is an instruction to clear it rather than
      // an omission -- which is why the API distinguishes null from absent.
      await onSave(outage, {
        excluded: override ? overrideFor(outage.untracked) : null,
        notes: trimmed === "" ? null : trimmed,
      });
      onClose();
    } catch (cause) {
      setError(cause);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-2 grid gap-3 rounded-md bg-canvas p-3">
      {/* The placeholder names the field, so the label is for screen readers
          only rather than a heading over a single obvious input. */}
      <input
        type="text"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        aria-label="Note"
        placeholder="Add a note…"
        className={`${CONTROL} p-2`}
      />

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={override}
            onChange={(event) => setOverride(event.target.checked)}
            className="size-4 accent-ink"
          />
          {overrideLabel(outage.untracked)}
        </label>

        <div className="flex flex-1 items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className={`${BUTTON} border border-line text-muted hover:text-ink`}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className={`${BUTTON} bg-ink text-canvas enabled:hover:opacity-90`}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      {error && <p className="text-xs text-major">{error.message}</p>}
    </form>
  );
}
