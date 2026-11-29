import { createContext, type ComponentChildren } from 'preact';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api } from './api';
import { addDays, dateRange, diffDays, todayISO } from './dates';
import type { AdventDoor, Habit, Meal, Scope, SettingKey, Slot, State, TrackerEvent } from './types';
import { SLOTS } from './types';

const key = (a: string | number, b: string) => `${a}|${b}`;

/** Fast lookups derived from the raw state. */
export function buildIndex(state: State, today: string) {
  const meals = new Map(state.meals.map((m) => [key(m.date, m.slot), m]));
  const excluded = new Set(state.exclusions.map((e) => key(e.date, e.scope)));
  const checks = new Set(state.checks.map((c) => key(c.habitId, c.date)));
  const advent = new Map(state.advent.map((a) => [a.door, a]));
  const { startDate, endDate } = state.settings;
  const days = dateRange(startDate, endDate);
  const activeHabits = state.habits.filter((h) => !h.archived);

  const isDayExcluded = (date: string) => excluded.has(key(date, 'day'));
  const isExcluded = (date: string, scope: Scope) =>
    isDayExcluded(date) || (scope !== 'day' && excluded.has(key(date, scope)));
  const isExplicit = (date: string, scope: Scope) => excluded.has(key(date, scope));
  const meal = (date: string, slot: Slot): Meal | undefined => meals.get(key(date, slot));
  const isDone = (habitId: number, date: string) => checks.has(key(habitId, date));
  const eventsOn = (date: string) => state.events.filter((e) => e.startDate <= date && e.endDate >= date);
  const inRange = (date: string) => date >= startDate && date <= endDate;

  // Advent: 24 doors ending on the last tracked day (door 24 = endDate).
  const DOORS = 24;
  const doorDate = (door: number) => addDays(endDate, door - DOORS);
  const doorOn = (date: string): number | null => {
    const n = DOORS - diffDays(date, endDate);
    return n >= 1 && n <= DOORS ? n : null;
  };

  // ---- stats ----
  let slots = 0;
  let planned = 0;
  let unplannedAhead = 0;
  for (const d of days) {
    for (const s of SLOTS) {
      if (isExcluded(d, s)) continue;
      slots++;
      if (meal(d, s)?.plan) planned++;
      else if (d >= today) unplannedAhead++;
    }
  }

  const elapsed = days.filter((d) => d <= today && !isDayExcluded(d));
  const habitStats = activeHabits.map((h) => {
    const done = elapsed.filter((d) => isDone(h.id, d)).length;
    // Streak: consecutive non-excluded days ending today (today only counts once ticked).
    let streak = 0;
    for (let i = elapsed.length - 1; i >= 0; i--) {
      const d = elapsed[i];
      if (isDone(h.id, d)) streak++;
      else if (d === today) continue;
      else break;
    }
    return { habit: h, done, possible: elapsed.length, streak };
  });
  // Advent doors that are due: on a tracked day up to today.
  // Doors on tracked days (normally all 24) and how many are open, including early ones.
  const doorDays = days.filter((d) => doorOn(d) !== null);
  const doorsOpened = doorDays.filter((d) => advent.get(doorOn(d)!)?.opened).length;

  const habitDone = habitStats.reduce((n, s) => n + s.done, 0);
  const habitPossible = habitStats.reduce((n, s) => n + s.possible, 0);

  return {
    days,
    activeHabits,
    isDayExcluded,
    isExcluded,
    isExplicit,
    meal,
    isDone,
    eventsOn,
    inRange,
    advent: (door: number): AdventDoor | undefined => advent.get(door),
    doorDate,
    doorOn,
    stats: { slots, planned, unplannedAhead, habitStats, habitDone, habitPossible, doorsTotal: doorDays.length, doorsOpened },
  };
}

export type Index = ReturnType<typeof buildIndex>;

function useTrackerState() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState(todayISO());
  const pending = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const s = await api.state();
      // Don't clobber optimistic updates while writes are still in flight.
      if (pending.current === 0) setState(s);
      setError(null);
    } catch (e) {
      setError(`Can't reach the server: ${(e as Error).message}`);
    }
  }, []);

  useEffect(() => {
    refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        setToday(todayISO());
        refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(() => {
      setToday(todayISO());
      if (document.visibilityState === 'visible') refresh();
    }, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, [refresh]);

  /** Apply an optimistic change, run the request, and resync on failure. */
  const mutate = useCallback(
    async <T,>(optimistic: ((s: State) => State) | null, request: () => Promise<T>, apply?: (s: State, r: T) => State) => {
      if (optimistic) setState((s) => (s ? optimistic(s) : s));
      pending.current++;
      try {
        const result = await request();
        if (apply) setState((s) => (s ? apply(s, result) : s));
        return result;
      } catch (e) {
        setError((e as Error).message);
        pending.current--;
        await refresh();
        pending.current++;
        throw e;
      } finally {
        pending.current--;
      }
    },
    [refresh],
  );

  const actions = useMemo(
    () => ({
      refresh,
      clearError: () => setError(null),

      saveMeal: (date: string, slot: Slot, patch: Partial<Pick<Meal, 'plan' | 'notes'>>) =>
        mutate(
          (s) => {
            const old = s.meals.find((m) => m.date === date && m.slot === slot);
            const next: Meal = { date, slot, plan: '', notes: '', ...old, ...patch };
            const rest = s.meals.filter((m) => m !== old);
            return { ...s, meals: next.plan.trim() || next.notes.trim() ? [...rest, next] : rest };
          },
          () => api.saveMeal(date, slot, patch),
        ).catch(() => {}),

      setExcluded: (dates: string[], scope: Scope, excluded: boolean) =>
        mutate(
          (s) => {
            const set = new Set(dates);
            const rest = s.exclusions.filter((e) => !(e.scope === scope && set.has(e.date)));
            return { ...s, exclusions: excluded ? [...rest, ...dates.map((date) => ({ date, scope }))] : rest };
          },
          () => api.setExcluded(dates, scope, excluded),
          (s, exclusions) => ({ ...s, exclusions }),
        ).catch(() => {}),

      setCheck: (habitId: number, date: string, done: boolean) =>
        mutate(
          (s) => {
            const rest = s.checks.filter((c) => !(c.habitId === habitId && c.date === date));
            return { ...s, checks: done ? [...rest, { habitId, date }] : rest };
          },
          () => api.setCheck(habitId, date, done),
        ).catch(() => {}),

      addHabit: (name: string) =>
        mutate(null, () => api.addHabit(name), (s, h) => ({ ...s, habits: [...s.habits, h] })).catch(() => {}),

      updateHabit: (id: number, patch: Partial<Pick<Habit, 'name' | 'archived' | 'sort'>>) =>
        mutate(
          (s) => ({ ...s, habits: s.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)) }),
          () => api.updateHabit(id, patch),
        ).catch(() => {}),

      deleteHabit: (id: number) =>
        mutate(
          (s) => ({ ...s, habits: s.habits.filter((h) => h.id !== id), checks: s.checks.filter((c) => c.habitId !== id) }),
          () => api.deleteHabit(id),
        ).catch(() => {}),

      saveAdvent: (door: number, patch: Partial<Pick<AdventDoor, 'opened' | 'note'>>) =>
        mutate(
          (s) => {
            const old = s.advent.find((a) => a.door === door);
            const next: AdventDoor = { door, opened: false, note: '', ...old, ...patch };
            const rest = s.advent.filter((a) => a !== old);
            return { ...s, advent: next.opened || next.note.trim() ? [...rest, next] : rest };
          },
          () => api.saveAdvent(door, patch),
        ).catch(() => {}),

      addEvent: (e: Omit<TrackerEvent, 'id'>) =>
        mutate(null, () => api.addEvent(e), (s, ev) => ({ ...s, events: [...s.events, ev] })),

      updateEvent: (id: number, patch: Partial<Omit<TrackerEvent, 'id'>>) =>
        mutate(null, () => api.updateEvent(id, patch), (s, ev) => ({
          ...s,
          events: s.events.map((x) => (x.id === id ? ev : x)),
        })),

      deleteEvent: (id: number) =>
        mutate((s) => ({ ...s, events: s.events.filter((e) => e.id !== id) }), () => api.deleteEvent(id)).catch(() => {}),

      updateSettings: (patch: Partial<Record<SettingKey, string>>) =>
        mutate(null, () => api.updateSettings(patch), (s, settings) => ({ ...s, settings })),

      resetSetting: (k: SettingKey | 'all') =>
        mutate(null, () => api.resetSetting(k), (s, settings) => ({ ...s, settings })).catch(() => {}),
    }),
    [mutate, refresh],
  );

  const index = useMemo(() => (state ? buildIndex(state, today) : null), [state, today]);

  return { state, index, today, error, actions };
}

type Tracker = ReturnType<typeof useTrackerState>;
export type Actions = Tracker['actions'];

const Ctx = createContext<Tracker | null>(null);

export function TrackerProvider({ children }: { children: ComponentChildren }) {
  const value = useTrackerState();
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Use inside components rendered after state has loaded. */
export function useTracker() {
  const t = useContext(Ctx);
  if (!t) throw new Error('useTracker outside TrackerProvider');
  return t as Tracker & { state: State; index: Index };
}

export function useTrackerRaw() {
  const t = useContext(Ctx);
  if (!t) throw new Error('useTrackerRaw outside TrackerProvider');
  return t;
}
