import { useState } from 'preact/hooks';
import { useTracker } from '../store';
import { diffDays, fmtRange } from '../dates';
import type { TrackerEvent } from '../types';
import { Empty } from './ui';

type Draft = Omit<TrackerEvent, 'id'>;

export function Events() {
  const { state, today } = useTracker();
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const upcoming = state.events.filter((e) => e.endDate >= today);
  const past = state.events.filter((e) => e.endDate < today);

  return (
    <div class="panel-section">
      <div class="section-head">
        <h3>Events</h3>
        {!adding && (
          <button class="btn small" onClick={() => setAdding(true)}>
            + Add event
          </button>
        )}
      </div>
      {adding && (
        <EventForm
          initial={{ title: '', startDate: today, endDate: today, notes: '' }}
          onDone={() => setAdding(false)}
        />
      )}
      {upcoming.length === 0 && !adding && <Empty>No upcoming events.</Empty>}
      <ul class="event-list">
        {upcoming.map((e) =>
          editingId === e.id ? (
            <li key={e.id}>
              <EventForm initial={e} id={e.id} onDone={() => setEditingId(null)} />
            </li>
          ) : (
            <EventRow key={e.id} event={e} onEdit={() => setEditingId(e.id)} />
          ),
        )}
      </ul>
      {past.length > 0 && (
        <details>
          <summary class="muted small">Past ({past.length})</summary>
          <ul class="event-list">
            {past.map((e) => (
              <EventRow key={e.id} event={e} past onEdit={() => setEditingId(e.id)} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function EventRow({ event: e, past = false, onEdit }: { event: TrackerEvent; past?: boolean; onEdit: () => void }) {
  const { actions, today } = useTracker();
  const until = diffDays(today, e.startDate);
  const when = past ? '' : e.startDate <= today ? 'Now' : until === 1 ? 'Tomorrow' : `In ${until} days`;
  return (
    <li class={`event-row ${past ? 'is-past' : ''}`}>
      <div class="grow">
        <div class="strong">{e.title}</div>
        <div class="muted small">
          {fmtRange(e.startDate, e.endDate)}
          {when && ` · ${when}`}
        </div>
        {e.notes && <div class="small">{e.notes}</div>}
      </div>
      <button class="link small" onClick={onEdit}>
        Edit
      </button>
      <button class="link small danger" onClick={() => confirm(`Delete "${e.title}"?`) && actions.deleteEvent(e.id)}>
        Delete
      </button>
    </li>
  );
}

function EventForm({ initial, id, onDone }: { initial: Draft; id?: number; onDone: () => void }) {
  const { actions } = useTracker();
  const [d, setD] = useState<Draft>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof Draft) => (e: Event) => {
    const v = (e.target as HTMLInputElement).value;
    setD((p) => {
      const next = { ...p, [k]: v };
      if (k === 'startDate' && next.endDate < v) next.endDate = v;
      return next;
    });
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      if (id) await actions.updateEvent(id, d);
      else await actions.addEvent(d);
      onDone();
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="card event-form" onSubmit={submit}>
      <label>
        Title
        <input class="field" value={d.title} required maxLength={120} onInput={set('title')} autoFocus />
      </label>
      <div class="form-grid">
        <label>
          From
          <input type="date" value={d.startDate} required onChange={set('startDate')} />
        </label>
        <label>
          To
          <input type="date" value={d.endDate} min={d.startDate} required onChange={set('endDate')} />
        </label>
      </div>
      <label>
        Notes
        <textarea class="field notes" rows={2} value={d.notes} maxLength={2000} onInput={set('notes')} />
      </label>
      {err && <p class="error small">{err}</p>}
      <div class="row gap">
        <button class="btn" type="submit" disabled={busy || !d.title.trim()}>
          {id ? 'Save' : 'Add'}
        </button>
        <button class="btn ghost" type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
