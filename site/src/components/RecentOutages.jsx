import { useState } from "react";

import { DAY_COUNT } from "../domain/config.js";
import OutageDay from "./OutageDay.jsx";

/** Days this recent start open: today and yesterday. */
const OPEN_BY_DEFAULT_AGE = 1;

/**
 * The outage log: one section per day that had an outage, newest first.
 *
 * Only the days someone has toggled are held, by start; every other day falls
 * back to the default, so at midnight the new today opens and yesterday's
 * default follows it, rather than the open set freezing at page load.
 *
 * One row on the page is edited at a time, so the open form is named here, by
 * its day and its row.
 */
export default function RecentOutages({ days, onSave }) {
  const [toggled, setToggled] = useState({});
  const [editing, setEditing] = useState(null);

  // Locking mid-edit closes the form with the session that opened it. Without
  // this the form stays up and fully interactive after `onSave` goes away, and
  // Save calls something that is no longer there.
  if (!onSave && editing !== null) setEditing(null);

  const isOpen = (day) => toggled[day.start] ?? day.age <= OPEN_BY_DEFAULT_AGE;

  const toggle = (day) => {
    const open = !isOpen(day);
    setToggled({ ...toggled, [day.start]: open });
    // A form folded away with its day would come back open, half-filled, the
    // next time the day is opened. Closing a day closes its form.
    if (!open && editing?.day === day.start) setEditing(null);
  };

  return (
    <section>
      <h2 className="mb-2 text-xs font-medium tracking-wider text-muted uppercase">
        Recent outages
      </h2>

      <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {days.length === 0 ? (
          <p className="p-[var(--card-pad)] text-sm text-muted">
            No outages in the last {DAY_COUNT} days.
          </p>
        ) : (
          days.map((day) => (
            <OutageDay
              key={day.start}
              day={day}
              open={isOpen(day)}
              onToggle={() => toggle(day)}
              onSave={onSave}
              editingKey={editing?.day === day.start ? editing.row : null}
              onEditingChange={(row) => setEditing(row === null ? null : { day: day.start, row })}
            />
          ))
        )}
      </div>
    </section>
  );
}
