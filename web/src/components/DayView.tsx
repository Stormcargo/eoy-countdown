import { useRef } from 'preact/hooks';
import { useTracker } from '../store';
import { addDays, diffDays, fmtLong, fmtShort } from '../dates';
import { SLOTS, SLOT_LABEL, type Slot } from '../types';
import { AutoField, EventChips, MealField, Empty } from './ui';

/** One day: meals, habits and events. Used for phone "Today" and the desktop "Day" tab. */
export function DayView({ date, onDate, swipe = false }: { date: string; onDate: (d: string) => void; swipe?: boolean }) {
  const { state, index, today } = useTracker();
  const { startDate, endDate } = state.settings;
  const touch = useRef<{ x: number; y: number } | null>(null);
  const dayExcluded = index.isDayExcluded(date);
  const canPrev = date > startDate;
  const canNext = date < endDate;

  const go = (n: number) => {
    const d = addDays(date, n);
    if (d >= startDate && d <= endDate) onDate(d);
  };

  const swipeHandlers = swipe
    ? {
        onTouchStart: (e: TouchEvent) => {
          const t = e.touches[0];
          touch.current = { x: t.clientX, y: t.clientY };
        },
        onTouchEnd: (e: TouchEvent) => {
          const start = touch.current;
          touch.current = null;
          if (!start) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
        },
      }
    : {};

  return (
    <div class="day" {...swipeHandlers}>
      <div class="day-nav">
        <button class="icon-btn" onClick={() => go(-1)} disabled={!canPrev} aria-label="Previous day">
          ‹
        </button>
        <div class="day-title">
          <h2>{fmtLong(date)}</h2>
          {date === today ? (
            <span class="pill today-pill">Today</span>
          ) : (
            index.inRange(today) && (
              <button class="link" onClick={() => onDate(today)}>
                Back to today
              </button>
            )
          )}
          {date === endDate && <span class="pill holiday-pill">Last day before {state.settings.holidayName.toLowerCase()}</span>}
        </div>
        <button class="icon-btn" onClick={() => go(1)} disabled={!canNext} aria-label="Next day">
          ›
        </button>
      </div>

      <EventChips date={date} />

      {dayExcluded && <DayExcludedBanner date={date} />}

      <AdventCard date={date} />

      <section class="card-list" aria-label="Meals">
        {SLOTS.map((slot) => (
          <MealCard key={`${date}|${slot}`} date={date} slot={slot} />
        ))}
      </section>

      <HabitTicks date={date} />
    </div>
  );
}

/** Advent card: 24 doors ending on the last tracked day. Before door 1 it shows a countdown. */
function AdventCard({ date }: { date: string }) {
  const { index, actions, today } = useTracker();
  const door = index.doorOn(date);
  const firstDoor = index.doorDate(1);
  if (door === null && date > firstDoor) return null;

  const { doorsTotal, doorsOpened } = index.stats;

  if (door === null) {
    const wait = diffDays(today, firstDoor);
    return (
      <section class="card advent" aria-label="Advent calendar">
        <div class="advent-row">
          <div class="grow">
            <h3>Advent calendar</h3>
            <div class="muted small">
              Door 1 opens {fmtShort(firstDoor)}
              {wait > 0 && ` · ${wait} day${wait === 1 ? '' : 's'} to go`}
            </div>
          </div>
        </div>
      </section>
    );
  }

  const entry = index.advent(door);
  const opened = !!entry?.opened;
  const early = diffDays(today, date); // > 0 for a future door
  return (
    <section class={`card advent ${opened ? 'is-open' : ''}`} aria-label="Advent calendar">
      <div class="advent-row">
        <button
          class={`advent-door ${opened ? 'open' : ''}`}
          aria-pressed={opened}
          aria-label={opened ? `Door ${door} opened. Tap to undo` : `Open door ${door}`}
          onClick={() => actions.saveAdvent(door, { opened: !opened })}
        >
          <span class="advent-num">{door}</span>
        </button>
        <div class="grow">
          <h3>Advent calendar · door {door}</h3>
          <div class="muted small">
            {opened
              ? 'Opened ✓ · tap the door to undo'
              : early > 0
                ? `Due in ${early} day${early === 1 ? '' : 's'} · tap to open early`
                : 'Tap the door to open it'}
          </div>
          {doorsTotal > 0 && (
            <div class="muted small">
              {doorsOpened}/{doorsTotal} doors opened
            </div>
          )}
        </div>
      </div>
      {opened && (
        <AutoField
          key={door}
          value={entry?.note ?? ''}
          onSave={(v) => actions.saveAdvent(door, { note: v })}
          placeholder="What was inside?"
          label={`Advent door ${door}: what was inside`}
        />
      )}
    </section>
  );
}

function DayExcludedBanner({ date }: { date: string }) {
  const { actions } = useTracker();
  return (
    <div class="banner">
      <span>This day is excluded from tracking.</span>
      <button class="btn small" onClick={() => actions.setExcluded([date], 'day', false)}>
        Include day
      </button>
    </div>
  );
}

function MealCard({ date, slot }: { date: string; slot: Slot }) {
  const { index, actions } = useTracker();
  const dayExcluded = index.isDayExcluded(date);
  const excluded = index.isExcluded(date, slot);
  const planned = !!index.meal(date, slot)?.plan;
  return (
    <div class={`card meal ${excluded ? 'excluded' : ''} ${!excluded && !planned ? 'unplanned' : ''}`}>
      <div class="card-head">
        <h3>{SLOT_LABEL[slot]}</h3>
        {!dayExcluded && (
          <button class="link small" onClick={() => actions.setExcluded([date], slot, !excluded)}>
            {excluded ? 'Include' : 'Exclude'}
          </button>
        )}
      </div>
      {excluded ? (
        <p class="muted small">Not tracking {SLOT_LABEL[slot].toLowerCase()} this day.</p>
      ) : (
        <MealField date={date} slot={slot} field="plan" placeholder={`What's for ${slot}?`} label={`${slot} plan`} />
      )}
    </div>
  );
}

export function HabitTicks({ date }: { date: string }) {
  const { index, actions, today } = useTracker();
  const habits = index.activeHabits;
  const disabled = index.isDayExcluded(date);
  return (
    <section class="card" aria-label="Habits">
      <div class="card-head">
        <h3>Habits</h3>
        {date > today && <span class="muted small">Future day</span>}
      </div>
      {habits.length === 0 ? (
        <Empty>No habits yet. Add some under Habits.</Empty>
      ) : (
        <ul class="ticks">
          {habits.map((h) => {
            const done = index.isDone(h.id, date);
            return (
              <li key={h.id}>
                <button
                  class={`tick ${done ? 'done' : ''}`}
                  aria-pressed={done}
                  disabled={disabled}
                  onClick={() => actions.setCheck(h.id, date, !done)}
                >
                  <span class="box" aria-hidden="true">
                    {done ? '✓' : ''}
                  </span>
                  <span>{h.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
