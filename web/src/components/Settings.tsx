import { useEffect, useState } from 'preact/hooks';
import { useTracker } from '../store';
import { addDays, dateRange, fmtShort } from '../dates';
import type { SettingKey, SettingSource } from '../types';

const SOURCE_LABEL: Record<SettingSource, string> = {
  saved: 'set here',
  env: 'from env',
  default: 'default',
};

const ENV_NAME: Record<SettingKey, string> = {
  startDate: 'TRACK_START',
  endDate: 'TRACK_END',
  holidayName: 'HOLIDAY_NAME',
};

/** Tracking range + holiday name. Each value falls back to env vars, then built-in defaults. */
export function Settings() {
  const { state, actions } = useTracker();
  const s = state.settings;
  const [draft, setDraft] = useState({ startDate: s.startDate, endDate: s.endDate, holidayName: s.holidayName });
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setDraft({ startDate: s.startDate, endDate: s.endDate, holidayName: s.holidayName });
  }, [s.startDate, s.endDate, s.holidayName]);

  const dirty = draft.startDate !== s.startDate || draft.endDate !== s.endDate || draft.holidayName !== s.holidayName;
  const days = draft.startDate && draft.endDate ? dateRange(draft.startDate, draft.endDate).length : 0;

  const save = async (e: Event) => {
    e.preventDefault();
    setErr('');
    const patch: Partial<Record<SettingKey, string>> = {};
    (Object.keys(draft) as SettingKey[]).forEach((k) => {
      if (draft[k] !== s[k]) patch[k] = draft[k].trim();
    });
    try {
      await actions.updateSettings(patch);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (ex) {
      setErr((ex as Error).message);
    }
  };

  const field = (k: SettingKey, label: string, input: preact.JSX.Element) => (
    <label>
      <span class="row gap">
        {label}
        <span class={`pill tiny src-${s.sources[k]}`}>{SOURCE_LABEL[s.sources[k]]}</span>
        {s.sources[k] === 'saved' && (
          <button
            type="button"
            class="link small push-right"
            title={`Revert to ${s.defaults[k]} (${ENV_NAME[k]} or built-in default)`}
            onClick={() => actions.resetSetting(k)}
          >
            Reset
          </button>
        )}
      </span>
      {input}
    </label>
  );

  return (
    <form class="panel-section" onSubmit={save}>
      <h3>Tracking dates</h3>
      {field(
        'startDate',
        'First day',
        <input type="date" value={draft.startDate} required onChange={(e) => setDraft({ ...draft, startDate: (e.target as HTMLInputElement).value })} />,
      )}
      {field(
        'endDate',
        'Last day before holiday',
        <input
          type="date"
          value={draft.endDate}
          min={draft.startDate}
          required
          onChange={(e) => setDraft({ ...draft, endDate: (e.target as HTMLInputElement).value })}
        />,
      )}
      {field(
        'holidayName',
        'Holiday name',
        <input class="field" value={draft.holidayName} required maxLength={60} onInput={(e) => setDraft({ ...draft, holidayName: (e.target as HTMLInputElement).value })} />,
      )}
      <p class="muted small">
        {days > 0 ? `${days} days tracked: ${fmtShort(draft.startDate)} → ${fmtShort(draft.endDate)}.` : 'Pick a valid range.'}{' '}
        Meals and ticks outside the range are kept, just hidden.
      </p>
      {draft.endDate && (
        <p class="muted small">
          Advent calendar: door 24 is on the last day, so door 1 is {fmtShort(addDays(draft.endDate, -23))}.
        </p>
      )}
      {err && <p class="error small">{err}</p>}
      <div class="row gap">
        <button class="btn" type="submit" disabled={!dirty || days === 0}>
          Save dates
        </button>
        {saved && <span class="muted small">Saved ✓</span>}
      </div>
    </form>
  );
}
