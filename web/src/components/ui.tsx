import { useEffect, useRef, useState } from 'preact/hooks';
import { useTracker } from '../store';
import { diffDays, fmtRange, fmtShort } from '../dates';
import type { Slot } from '../types';

/** Auto-saving text field for a meal's plan or notes. Keyed by date+slot by the caller. */
export function MealField({
  date,
  slot,
  field,
  ...rest
}: {
  date: string;
  slot: Slot;
  field: 'plan' | 'notes';
  placeholder: string;
  multiline?: boolean;
  disabled?: boolean;
  label: string;
}) {
  const { index, actions } = useTracker();
  return (
    <AutoField
      value={index.meal(date, slot)?.[field] ?? ''}
      onSave={(v) => actions.saveMeal(date, slot, { [field]: v })}
      {...rest}
    />
  );
}

/**
 * Text field that saves after a pause in typing, on blur and on unmount.
 * Server updates are applied only while the field isn't focused.
 */
export function AutoField({
  value,
  onSave,
  placeholder,
  multiline = false,
  disabled = false,
  label,
  maxLength = 500,
}: {
  value: string;
  onSave: (v: string) => void;
  placeholder: string;
  multiline?: boolean;
  disabled?: boolean;
  label: string;
  maxLength?: number;
}) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ draft: value, saved: value, onSave });
  latest.current.onSave = onSave;

  useEffect(() => {
    latest.current.saved = value;
    if (!focused.current) {
      setDraft(value);
      latest.current.draft = value;
    }
  }, [value]);

  const commit = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const v = latest.current.draft.trim();
    if (v !== latest.current.saved) {
      latest.current.saved = v;
      latest.current.onSave(v);
    }
  };

  // Flush a pending save if the field unmounts (e.g. swiping to another day).
  useEffect(() => () => timer.current !== undefined && commit(), []);

  const props = {
    value: draft,
    placeholder,
    disabled,
    maxLength,
    'aria-label': label,
    class: multiline ? 'field notes' : 'field',
    onFocus: () => (focused.current = true),
    onBlur: () => {
      focused.current = false;
      commit();
    },
    onInput: (e: Event) => {
      const v = (e.target as HTMLInputElement).value;
      setDraft(v);
      latest.current.draft = v;
      clearTimeout(timer.current);
      timer.current = setTimeout(commit, 800);
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (!multiline && e.key === 'Enter') (e.target as HTMLElement).blur();
    },
  };
  return multiline ? <textarea rows={2} {...props} /> : <input type="text" enterKeyHint="done" {...props} />;
}

export function Countdown({ compact = false }: { compact?: boolean }) {
  const { state, today } = useTracker();
  const { startDate, endDate, holidayName } = state.settings;
  let big: string;
  let small: string;
  if (today < startDate) {
    const n = diffDays(today, startDate);
    big = `${n}`;
    small = `day${n === 1 ? '' : 's'} until tracking starts`;
  } else if (today > endDate) {
    big = '🎉';
    small = `Enjoy your ${holidayName.toLowerCase()}!`;
  } else {
    const n = diffDays(today, endDate) + 1;
    big = `${n}`;
    small = n === 1 ? `last day before ${holidayName.toLowerCase()}` : `days left until ${holidayName.toLowerCase()}`;
  }
  return (
    <div class={compact ? 'countdown compact' : 'countdown'}>
      <span class="countdown-num">{big}</span>
      <span class="countdown-label">
        {small}
        {!compact && <span class="muted"> · tracking ends {fmtShort(endDate)}</span>}
      </span>
    </div>
  );
}

export function Stats() {
  const { index } = useTracker();
  const { slots, planned, habitDone, habitPossible } = index.stats;
  const habitPct = habitPossible ? Math.round((habitDone / habitPossible) * 100) : null;
  return (
    <div class="stats">
      <Stat label="Meals planned" value={`${planned}/${slots}`} pct={slots ? planned / slots : 0} />
      <Stat
        label="Habits so far"
        value={habitPct === null ? '—' : `${habitPct}%`}
        pct={habitPossible ? habitDone / habitPossible : 0}
      />
    </div>
  );
}

function Stat({ label, value, pct }: { label: string; value: string; pct: number }) {
  return (
    <div class="stat">
      <div class="stat-value">{value}</div>
      <div class="stat-label">{label}</div>
      <div class="meter" role="presentation">
        <span style={{ width: `${Math.round(pct * 100)}%` }} />
      </div>
    </div>
  );
}

export function EventChips({ date }: { date: string }) {
  const { index } = useTracker();
  const events = index.eventsOn(date);
  if (!events.length) return null;
  return (
    <div class="chips">
      {events.map((e) => (
        <span class="chip event" key={e.id} title={e.notes || undefined}>
          {e.title}
          {e.startDate !== e.endDate && <span class="muted"> · {fmtRange(e.startDate, e.endDate)}</span>}
        </span>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: preact.ComponentChildren }) {
  return <p class="empty">{children}</p>;
}
