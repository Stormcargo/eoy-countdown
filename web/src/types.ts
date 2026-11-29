export type Slot = 'lunch' | 'dinner';
export type Scope = 'day' | Slot;
export type SettingKey = 'startDate' | 'endDate' | 'holidayName';
export type SettingSource = 'saved' | 'env' | 'default';

export interface Settings {
  startDate: string;
  endDate: string;
  holidayName: string;
  sources: Record<SettingKey, SettingSource>;
  defaults: Record<SettingKey, string>;
}

export interface Meal {
  date: string;
  slot: Slot;
  plan: string;
  notes: string;
}

export interface Exclusion {
  date: string;
  scope: Scope;
}

export interface Habit {
  id: number;
  name: string;
  sort: number;
  archived: boolean;
}

export interface Check {
  habitId: number;
  date: string;
}

export interface TrackerEvent {
  id: number;
  title: string;
  startDate: string;
  endDate: string;
  notes: string;
}

export interface AdventDoor {
  /** 1–24; door 24 falls on the last tracked day (settings.endDate). */
  door: number;
  opened: boolean;
  note: string;
}

export interface State {
  settings: Settings;
  meals: Meal[];
  exclusions: Exclusion[];
  habits: Habit[];
  checks: Check[];
  events: TrackerEvent[];
  advent: AdventDoor[];
}

export const SLOTS: Slot[] = ['lunch', 'dinner'];
export const SLOT_LABEL: Record<Slot, string> = { lunch: 'Lunch', dinner: 'Dinner' };
