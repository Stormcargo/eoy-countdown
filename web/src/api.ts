import type { AdventDoor, Check, Exclusion, Habit, Meal, Scope, SettingKey, Settings, Slot, State, TrackerEvent } from './types';

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      message = (await res.json()).error ?? message;
    } catch {
      /* not JSON */
    }
    throw new Error(message);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

type EventInput = Omit<TrackerEvent, 'id'>;

export const api = {
  state: () => call<State>('GET', '/api/state'),
  updateSettings: (patch: Partial<Record<SettingKey, string>>) => call<Settings>('PUT', '/api/settings', patch),
  resetSetting: (key: SettingKey | 'all') => call<Settings>('DELETE', `/api/settings/${key}`),
  saveMeal: (date: string, slot: Slot, patch: Partial<Pick<Meal, 'plan' | 'notes'>>) =>
    call<Meal>('PUT', `/api/meals/${date}/${slot}`, patch),
  setExcluded: (dates: string[], scope: Scope, excluded: boolean) =>
    call<Exclusion[]>('PUT', '/api/exclusions', { dates, scope, excluded }),
  addHabit: (name: string) => call<Habit>('POST', '/api/habits', { name }),
  updateHabit: (id: number, patch: Partial<Pick<Habit, 'name' | 'archived' | 'sort'>>) =>
    call<Habit>('PATCH', `/api/habits/${id}`, patch),
  deleteHabit: (id: number) => call<void>('DELETE', `/api/habits/${id}`),
  setCheck: (habitId: number, date: string, done: boolean) =>
    call<Check>('PUT', `/api/habits/${habitId}/checks/${date}`, { done }),
  saveAdvent: (date: string, patch: Partial<Pick<AdventDoor, 'opened' | 'note'>>) =>
    call<AdventDoor>('PUT', `/api/advent/${date}`, patch),
  addEvent: (e: EventInput) => call<TrackerEvent>('POST', '/api/events', e),
  updateEvent: (id: number, patch: Partial<EventInput>) => call<TrackerEvent>('PATCH', `/api/events/${id}`, patch),
  deleteEvent: (id: number) => call<void>('DELETE', `/api/events/${id}`),
};
