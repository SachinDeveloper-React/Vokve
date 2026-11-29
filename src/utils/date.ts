/**
 * Local calendar dates as `YYYY-MM-DD` strings.
 *
 * Strings rather than `Date` objects because a calendar day is what a streak
 * is counted in, and a `Date` carries a time and a zone that make "the same
 * day" a comparison with three ways to go wrong. Every helper here works in
 * the device's local zone: a workout finished at 23:50 belongs to the day the
 * user saw on their clock, not to UTC's.
 */
export type IsoDate = string;

const pad = (value: number) => String(value).padStart(2, '0');

export function toIsoDate(date: Date): IsoDate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}`;
}

export function todayIso(): IsoDate {
  return toIsoDate(new Date());
}

/** Local midnight of the given day, for arithmetic. */
export function fromIsoDate(iso: IsoDate): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** `days` may be negative. Crosses month and year ends correctly. */
export function addDays(iso: IsoDate, days: number): IsoDate {
  const date = fromIsoDate(iso);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  const ms = fromIsoDate(to).getTime() - fromIsoDate(from).getTime();
  return Math.round(ms / 86_400_000);
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** "26 May 2025" — the long form for a single date. */
export function formatLongDate(iso: IsoDate): string {
  const date = fromIsoDate(iso);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/**
 * "26 May 2025", or "26 May" once the year is left off — the short-month
 * form, for a label that has to share a narrow row.
 */
export function formatShortDate(iso: IsoDate, withYear = true): string {
  const date = fromIsoDate(iso);
  const day = `${date.getDate()} ${MONTHS[date.getMonth()].slice(0, 3)}`;
  return withYear ? `${day} ${date.getFullYear()}` : day;
}

/** "May 2025" — a calendar's heading. */
export function formatMonthYear(year: number, month: number): string {
  return `${MONTHS[month]} ${year}`;
}

/**
 * "10 – 24 May 2025", or "28 Apr – 4 May 2025" once the range crosses a
 * month, or the full form of both ends across a year.
 */
export function formatDateRange(from: IsoDate, to: IsoDate): string {
  const a = fromIsoDate(from);
  const b = fromIsoDate(to);
  const sameYear = a.getFullYear() === b.getFullYear();
  const sameMonth = sameYear && a.getMonth() === b.getMonth();

  if (sameMonth) {
    return `${a.getDate()} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
  }
  if (sameYear) {
    return `${a.getDate()} ${MONTHS[a.getMonth()].slice(0, 3)} – ${b.getDate()} ${
      MONTHS[b.getMonth()].slice(0, 3)
    } ${b.getFullYear()}`;
  }
  return `${formatLongDate(from)} – ${formatLongDate(to)}`;
}

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Mon" for a day. */
export function formatWeekdayShort(iso: IsoDate): string {
  return WEEKDAYS_SHORT[fromIsoDate(iso).getDay()];
}

/** "Jan" for a day's month. */
export function formatMonthShort(iso: IsoDate): string {
  return MONTHS[fromIsoDate(iso).getMonth()].slice(0, 3);
}

/** The Monday of the week a day falls in — weeks run Monday to Sunday. */
export function mondayOf(iso: IsoDate): IsoDate {
  return addDays(iso, -((fromIsoDate(iso).getDay() + 6) % 7));
}

/** The first and last day of the month a day falls in. */
export function monthBounds(iso: IsoDate): { first: IsoDate; last: IsoDate } {
  const date = fromIsoDate(iso);
  const first = toIsoDate(new Date(date.getFullYear(), date.getMonth(), 1));
  const last = toIsoDate(new Date(date.getFullYear(), date.getMonth() + 1, 0));
  return { first, last };
}

/** "Mon 20" — a weekday with its day of the month, for a dated axis. */
export function formatWeekdayDay(iso: IsoDate): string {
  const date = fromIsoDate(iso);
  return `${WEEKDAYS_SHORT[date.getDay()]} ${date.getDate()}`;
}

/** "Wed 22 Oct" — a day named in a sentence whose year is already clear. */
export function formatWeekdayDate(iso: IsoDate): string {
  const date = fromIsoDate(iso);
  return `${WEEKDAYS_SHORT[date.getDay()]} ${date.getDate()} ${MONTHS[
    date.getMonth()
  ].slice(0, 3)}`;
}

/**
 * "1–7" — the days of the month a bucket covers, for a narrow axis cell.
 *
 * Day numbers rather than a date range: this labels one bar among five on a
 * 375pt screen, and the month it belongs to is in the chart's own caption.
 */
export function formatDayNumberRange(from: IsoDate, to: IsoDate): string {
  const first = fromIsoDate(from).getDate();
  const last = fromIsoDate(to).getDate();
  return first === last ? String(first) : `${first}–${last}`;
}
