import { useEffect, useState } from 'preact/hooks';
import { useTracker, useTrackerRaw } from './store';
import { DayView } from './components/DayView';
import { PlanView } from './components/PlanView';
import { Calendar } from './components/Calendar';
import { Exclusions } from './components/Exclusions';
import { Habits } from './components/Habits';
import { Events } from './components/Events';
import { Settings } from './components/Settings';
import { Countdown, Stats } from './components/ui';

function useMedia(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** Per-device UI preference, tolerant of blocked storage. */
function usePref<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      return (localStorage.getItem(key) as T) || initial;
    } catch {
      return initial;
    }
  });
  const set = (nv: T) => {
    setV(nv);
    try {
      localStorage.setItem(key, nv);
    } catch {
      /* ignore */
    }
  };
  return [v, set];
}

export function App() {
  const { state, error, actions } = useTrackerRaw();
  if (!state) {
    return (
      <div class="loading">
        {error ? (
          <>
            <p>{error}</p>
            <button class="btn" onClick={actions.refresh}>
              Retry
            </button>
          </>
        ) : (
          <p class="muted">Loading…</p>
        )}
      </div>
    );
  }
  return <Loaded />;
}

function Loaded() {
  const { state, today, error, actions } = useTracker();
  const wide = useMedia('(min-width: 960px)');
  const { startDate, endDate } = state.settings;
  const clamp = (d: string) => (d < startDate ? startDate : d > endDate ? endDate : d);
  const [selected, setSelected] = useState(() => clamp(today));

  // Keep the selected day inside the range if the dates change.
  useEffect(() => setSelected((d) => clamp(d)), [startDate, endDate]);

  return (
    <>
      {error && (
        <div class="toast" role="alert">
          <span>{error}</span>
          <button class="link" onClick={actions.clearError} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}
      {wide ? <Desktop selected={selected} onSelect={setSelected} /> : <Phone selected={selected} onSelect={setSelected} />}
    </>
  );
}

type PhoneTab = 'today' | 'plan' | 'events' | 'manage';
const PHONE_TABS: { id: PhoneTab; label: string; icon: string }[] = [
  { id: 'today', label: 'Day', icon: '◉' },
  { id: 'plan', label: 'Plan', icon: '☰' },
  { id: 'events', label: 'Events', icon: '★' },
  { id: 'manage', label: 'Manage', icon: '⚙' },
];

function Phone({ selected, onSelect }: { selected: string; onSelect: (d: string) => void }) {
  const [tab, setTab] = usePref<PhoneTab>('eoy.phoneTab', 'today');
  return (
    <div class="phone">
      <header class="phone-head">
        <Countdown compact />
        <Stats />
      </header>
      <main class="phone-main">
        {tab === 'today' && <DayView date={selected} onDate={onSelect} swipe />}
        {tab === 'plan' && (
          <PlanView
            onOpenDay={(d) => {
              onSelect(d);
              setTab('today');
            }}
          />
        )}
        {tab === 'events' && <Events />}
        {tab === 'manage' && (
          <>
            <Habits />
            <Exclusions />
            <Settings />
          </>
        )}
      </main>
      <nav class="tabbar" aria-label="Sections">
        {PHONE_TABS.map((t) => (
          <button key={t.id} class={tab === t.id ? 'active' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <span aria-hidden="true">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

type PanelTab = 'day' | 'exclude' | 'habits' | 'events' | 'dates';
const PANEL_TABS: { id: PanelTab; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'exclude', label: 'Exclude' },
  { id: 'habits', label: 'Habits' },
  { id: 'events', label: 'Events' },
  { id: 'dates', label: 'Dates' },
];

function Desktop({ selected, onSelect }: { selected: string; onSelect: (d: string) => void }) {
  const [tab, setTab] = usePref<PanelTab>('eoy.panelTab', 'day');
  return (
    <div class="desk">
      <header class="topbar">
        <h1>EOY Countdown</h1>
        <Countdown />
        <Stats />
      </header>
      <main class="desk-main">
        <Calendar
          selected={selected}
          onSelect={(d) => {
            onSelect(d);
            if (tab !== 'exclude') setTab('day');
          }}
        />
        <p class="muted small legend">
          <b>L</b>/<b>D</b> lunch &amp; dinner plans · <span class="todo-swatch" /> not planned yet · dots are habits ticked · <span class="door-badge open" /> advent door opened, <span class="door-badge missed" /> missed
        </p>
      </main>
      <aside class="panel" aria-label="Panel">
        <div class="panel-tabs" role="tablist">
          {PANEL_TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} class={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <div class="panel-body">
          {tab === 'day' && <DayView date={selected} onDate={onSelect} />}
          {tab === 'exclude' && <Exclusions />}
          {tab === 'habits' && <Habits />}
          {tab === 'events' && <Events />}
          {tab === 'dates' && <Settings />}
        </div>
      </aside>
    </div>
  );
}
