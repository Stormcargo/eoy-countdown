// Calendar dates as 'YYYY-MM-DD' in the browser's local time zone.

const pad = (n: number) => String(n).padStart(2, '0');

export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const todayISO = () => toISO(new Date());

export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, n: number): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/** Whole days from a to b (b - a). */
export function diffDays(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** Inclusive list of dates. */
export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end && out.length < 1000; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 0 = Sunday … 6 = Saturday */
export const weekday = (iso: string) => parseISO(iso).getDay();
export const isWeekend = (iso: string) => [0, 6].includes(weekday(iso));

/** Advent door number (1–24) for a December date, otherwise null. */
export function adventDoor(iso: string): number | null {
  const [, m, d] = iso.split('-').map(Number);
  return m === 12 && d <= 24 ? d : null;
}

/** Monday on or before the date. */
export const startOfWeek = (iso: string) => addDays(iso, -((weekday(iso) + 6) % 7));

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(iso: string, opts: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(opts);
  let f = fmtCache.get(key);
  if (!f) fmtCache.set(key, (f = new Intl.DateTimeFormat('en-AU', opts)));
  return f.format(parseISO(iso));
}

/** "Thu 26 Nov" */
export const fmtShort = (iso: string) => fmt(iso, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
/** "Thursday 26 November" */
export const fmtLong = (iso: string) => fmt(iso, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
/** "Thu" */
export const fmtWeekday = (iso: string) => fmt(iso, { weekday: 'short' });
/** "26 Nov" */
export const fmtDayMonth = (iso: string) => fmt(iso, { day: 'numeric', month: 'short' });

export function fmtRange(start: string, end: string) {
  return start === end ? fmtShort(start) : `${fmtShort(start)} – ${fmtShort(end)}`;
}
