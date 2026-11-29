import { useState } from 'preact/hooks';
import { useTracker } from '../store';
import type { Habit } from '../types';
import { Empty } from './ui';

export function Habits() {
  const { state, index, actions } = useTracker();
  const [name, setName] = useState('');
  const archived = state.habits.filter((h) => h.archived);
  const statsById = new Map(index.stats.habitStats.map((s) => [s.habit.id, s]));

  const add = (e: Event) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    actions.addHabit(n);
    setName('');
  };

  return (
    <div class="panel-section">
      <h3>Daily habits</h3>
      <form class="row gap" onSubmit={add}>
        <input
          class="field grow"
          value={name}
          placeholder="e.g. Gym, 10k steps, no alcohol"
          maxLength={80}
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
          aria-label="New habit"
        />
        <button class="btn" type="submit" disabled={!name.trim()}>
          Add
        </button>
      </form>
      {index.activeHabits.length === 0 ? (
        <Empty>Add the habits you want to tick off each day.</Empty>
      ) : (
        <ul class="habit-list">
          {index.activeHabits.map((h, i) => {
            const s = statsById.get(h.id);
            return (
              <HabitRow
                key={h.id}
                habit={h}
                detail={s ? `${s.done}/${s.possible} days${s.streak > 1 ? ` · ${s.streak}-day streak` : ''}` : ''}
                pct={s && s.possible ? s.done / s.possible : 0}
                onUp={i > 0 ? () => swap(h, index.activeHabits[i - 1]) : undefined}
              />
            );
          })}
        </ul>
      )}
      {archived.length > 0 && (
        <details>
          <summary class="muted small">Archived ({archived.length})</summary>
          <ul class="habit-list">
            {archived.map((h) => (
              <li key={h.id} class="habit-row">
                <span class="grow muted">{h.name}</span>
                <button class="link small" onClick={() => actions.updateHabit(h.id, { archived: false })}>
                  Restore
                </button>
                <button
                  class="link small danger"
                  onClick={() => confirm(`Delete "${h.name}" and all its ticks?`) && actions.deleteHabit(h.id)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );

  function swap(a: Habit, b: Habit) {
    actions.updateHabit(a.id, { sort: b.sort });
    actions.updateHabit(b.id, { sort: a.sort === b.sort ? a.sort + 1 : a.sort });
  }
}

function HabitRow({ habit, detail, pct, onUp }: { habit: Habit; detail: string; pct: number; onUp?: () => void }) {
  const { actions } = useTracker();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(habit.name);

  if (editing) {
    return (
      <li class="habit-row">
        <form
          class="row gap grow"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) actions.updateHabit(habit.id, { name: name.trim() });
            setEditing(false);
          }}
        >
          <input class="field grow" value={name} maxLength={80} onInput={(e) => setName((e.target as HTMLInputElement).value)} autoFocus />
          <button class="btn small" type="submit">
            Save
          </button>
          <button class="link small" type="button" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      </li>
    );
  }
  return (
    <li class="habit-row">
      <div class="grow">
        <div>{habit.name}</div>
        <div class="muted small">{detail}</div>
        <div class="meter thin">
          <span style={{ width: `${Math.round(pct * 100)}%` }} />
        </div>
      </div>
      {onUp && (
        <button class="icon-btn small" onClick={onUp} aria-label={`Move ${habit.name} up`} title="Move up">
          ↑
        </button>
      )}
      <button
        class="link small"
        onClick={() => {
          setName(habit.name);
          setEditing(true);
        }}
      >
        Rename
      </button>
      <button class="link small" onClick={() => actions.updateHabit(habit.id, { archived: true })} title="Hide without losing history">
        Archive
      </button>
    </li>
  );
}
