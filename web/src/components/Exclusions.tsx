import { useState } from 'preact/hooks';
import { useTracker } from '../store';
import { fmtShort, isWeekend, weekday } from '../dates';
import type { Scope } from '../types';

type Which = 'all' | 'weekdays' | 'weekends' | 'sat' | 'sun' | 'range';

const WHICH_LABEL: Record<Which, string> = {
  all: 'Every day',
  weekdays: 'Weekdays',
  weekends: 'Weekends',
  sat: 'Saturdays',
  sun: 'Sundays',
  range: 'Date range…',
};
const SCOPE_LABEL: Record<Scope, string> = { day: 'Whole day', lunch: 'Lunch', dinner: 'Dinner' };

/** Panel for switching days or individual meals off. */
export function Exclusions() {
  const { state, index, actions } = useTracker();
  const [scope, setScope] = useState<Scope>('lunch');
  const [which, setWhich] = useState<Which>('weekends');
  const [from, setFrom] = useState(state.settings.startDate);
  const [to, setTo] = useState(state.settings.endDate);

  const matches = index.days.filter((d) => {
    switch (which) {
      case 'all':
        return true;
      case 'weekdays':
        return !isWeekend(d);
      case 'weekends':
        return isWeekend(d);
      case 'sat':
        return weekday(d) === 6;
      case 'sun':
        return weekday(d) === 0;
      case 'range':
        return d >= from && d <= to;
    }
  });

  // Only count slots whose state would actually change.
  const toExclude = matches.filter((d) => !index.isExcluded(d, scope));
  const toInclude = matches.filter((d) => index.isExplicit(d, scope));
  // Days where including this meal has no effect because the whole day is excluded.
  const blockedByDay = scope === 'day' ? [] : matches.filter((d) => index.isDayExcluded(d) && !index.isExplicit(d, scope));
  const noun = (n: number) =>
    scope === 'day' ? (n === 1 ? 'day' : 'days') : scope === 'lunch' ? (n === 1 ? 'lunch' : 'lunches') : n === 1 ? 'dinner' : 'dinners';

  const total = state.exclusions.length;

  return (
    <div class="panel-section">
      <h3>Bulk exclude</h3>
      <div class="form-grid">
        <label>
          What
          <select value={scope} onChange={(e) => setScope((e.target as HTMLSelectElement).value as Scope)}>
            {(Object.keys(SCOPE_LABEL) as Scope[]).map((s) => (
              <option value={s}>{SCOPE_LABEL[s]}</option>
            ))}
          </select>
        </label>
        <label>
          On
          <select value={which} onChange={(e) => setWhich((e.target as HTMLSelectElement).value as Which)}>
            {(Object.keys(WHICH_LABEL) as Which[]).map((w) => (
              <option value={w}>{WHICH_LABEL[w]}</option>
            ))}
          </select>
        </label>
        {which === 'range' && (
          <>
            <label>
              From
              <input type="date" value={from} min={state.settings.startDate} max={state.settings.endDate} onChange={(e) => setFrom((e.target as HTMLInputElement).value)} />
            </label>
            <label>
              To
              <input type="date" value={to} min={from} max={state.settings.endDate} onChange={(e) => setTo((e.target as HTMLInputElement).value)} />
            </label>
          </>
        )}
      </div>
      <p class="muted small match-preview">
        {matches.length === 0
          ? 'No tracked days match.'
          : `${matches.length} matching ${matches.length === 1 ? 'day' : 'days'}: ${matches.map(fmtShort).join(', ')}`}
        {blockedByDay.length > 0 &&
          ` (${blockedByDay.length} already excluded as whole ${blockedByDay.length === 1 ? 'day' : 'days'})`}
      </p>
      <div class="row gap">
        <button class="btn" disabled={!toExclude.length} onClick={() => actions.setExcluded(toExclude, scope, true)}>
          {toExclude.length ? `Exclude ${toExclude.length} ${noun(toExclude.length)}` : matches.length ? `Already excluded` : 'Exclude'}
        </button>
        <button class="btn ghost" disabled={!toInclude.length} onClick={() => actions.setExcluded(toInclude, scope, false)}>
          {toInclude.length ? `Include ${toInclude.length} ${noun(toInclude.length)}` : 'Nothing to include'}
        </button>
        {total > 0 && (
          <button
            class="link small push-right"
            onClick={() => {
              if (!confirm('Clear every exclusion?')) return;
              for (const s of ['day', 'lunch', 'dinner'] as Scope[]) {
                const dates = state.exclusions.filter((e) => e.scope === s).map((e) => e.date);
                if (dates.length) actions.setExcluded(dates, s, false);
              }
            }}
          >
            Clear all
          </button>
        )}
      </div>

      <h3>By day</h3>
      <p class="muted small">Tap to switch off. Excluded slots are left out of the meal and habit counts.</p>
      <ul class="excl-list">
        {index.days.map((d) => {
          const day = index.isExplicit(d, 'day');
          return (
            <li key={d} class={isWeekend(d) ? 'is-weekend' : ''}>
              <span class="excl-date">{fmtShort(d)}</span>
              <Toggle on={day} label="Day" title="Whole day" onClick={() => actions.setExcluded([d], 'day', !day)} />
              {(['lunch', 'dinner'] as const).map((s) => {
                const on = index.isExplicit(d, s);
                return (
                  <Toggle
                    key={s}
                    on={on || day}
                    implied={day && !on}
                    disabled={day}
                    label={s === 'lunch' ? 'L' : 'D'}
                    title={s === 'lunch' ? 'Lunch' : 'Dinner'}
                    onClick={() => actions.setExcluded([d], s, !on)}
                  />
                );
              })}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Toggle({
  on,
  implied = false,
  disabled = false,
  label,
  title,
  onClick,
}: {
  on: boolean;
  implied?: boolean;
  disabled?: boolean;
  label: string;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      class={`toggle ${on ? 'on' : ''} ${implied ? 'implied' : ''}`}
      aria-pressed={on}
      aria-label={`Exclude ${title}`}
      title={`${on ? 'Excluded' : 'Tracked'}: ${title}`}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );
}
