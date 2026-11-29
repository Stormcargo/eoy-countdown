import { useTracker } from '../store';
import { addDays, dateRange, fmtDayMonth, parseISO, startOfWeek } from '../dates';
import { SLOTS, SLOT_LABEL } from '../types';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Desktop month-style grid covering the tracked range. */
export function Calendar({ selected, onSelect }: { selected: string; onSelect: (d: string) => void }) {
  const { state, index, today } = useTracker();
  const { startDate, endDate, holidayName } = state.settings;
  const cells = dateRange(startOfWeek(startDate), addDays(startOfWeek(endDate), 6));

  return (
    <div class="calendar" role="grid" aria-label="Tracking calendar">
      {WEEKDAYS.map((w) => (
        <div class="cal-head" role="columnheader" key={w}>
          {w}
        </div>
      ))}
      {cells.map((d) => {
        if (!index.inRange(d)) {
          return (
            <div class="cal-cell outside" key={d} aria-hidden="true">
              <span class="cal-date">{parseISO(d).getDate()}</span>
            </div>
          );
        }
        const dayExcluded = index.isDayExcluded(d);
        const door = index.doorOn(d);
        const doorEntry = door === null ? undefined : index.advent(door);
        const doorOpen = !!doorEntry?.opened;
        const events = index.eventsOn(d);
        const cls = ['cal-cell', d === today && 'is-today', d === selected && 'is-selected', dayExcluded && 'excluded', d < today && 'is-past']
          .filter(Boolean)
          .join(' ');
        return (
          <button class={cls} key={d} role="gridcell" aria-selected={d === selected} onClick={() => onSelect(d)}>
            <span class="cal-top">
              <span class="cal-date">{d === startDate || parseISO(d).getDate() === 1 ? fmtDayMonth(d) : parseISO(d).getDate()}</span>
              {door !== null && (
                <span
                  class={`door-badge ${doorOpen ? 'open' : d < today ? 'missed' : ''}`}
                  role="img"
                  aria-label={`Advent door ${door} ${doorOpen ? 'opened' : 'not opened'}`}
                  title={`Advent door ${door}: ${doorOpen ? 'opened' + (doorEntry?.note ? ` (${doorEntry.note})` : '') : d < today ? 'not opened yet' : 'still to come'}`}
                >
                  {door}
                </span>
              )}
              <span class="grow" />
              {d === endDate && (
                <span class="pill holiday-pill tiny" title={`${holidayName} starts after this day`}>
                  Last day
                </span>
              )}
            </span>
            {events.map((e) => (
              <span class="cal-event" key={e.id} title={e.title}>
                {e.title}
              </span>
            ))}
            {dayExcluded ? (
              <span class="muted small">Excluded</span>
            ) : (
              <>
                {SLOTS.map((s) => {
                  const ex = index.isExcluded(d, s);
                  const plan = index.meal(d, s)?.plan;
                  return (
                    <span class={`cal-meal ${ex ? 'ex' : plan ? '' : 'todo'}`} key={s} title={`${SLOT_LABEL[s]}: ${ex ? 'excluded' : plan || 'not planned'}`}>
                      <b>{SLOT_LABEL[s][0]}</b> {ex ? 'excluded' : plan || '—'}
                    </span>
                  );
                })}
                {index.activeHabits.length > 0 && (
                  <span class="cal-dots" aria-label="Habits">
                    {index.activeHabits.map((h) => (
                      <span key={h.id} class={`dot ${index.isDone(h.id, d) ? 'on' : ''}`} title={h.name} />
                    ))}
                  </span>
                )}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
