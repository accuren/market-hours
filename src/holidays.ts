/**
 * US market holidays, computed rather than hard-coded.
 *
 * The default `NYSE` spec ships with an empty holiday list, which makes it
 * quietly wrong on about ten days a year: `lastClose` on Christmas morning
 * would return a close that never happened. This computes the real calendar
 * for any year, including the observance rules that trip people up.
 */

const DAY = 86_400_000;
const iso = (d: Date): string => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number): Date => new Date(Date.UTC(y, m - 1, d));

/** The nth given weekday of a month. `nth = -1` means the last one. */
function nthWeekday(year: number, month: number, weekday: number, nth: number): Date {
  if (nth < 0) {
    const last = new Date(Date.UTC(year, month, 0));
    const back = (last.getUTCDay() - weekday + 7) % 7;
    return new Date(last.getTime() - back * DAY);
  }
  const first = utc(year, month, 1);
  const forward = (weekday - first.getUTCDay() + 7) % 7;
  return new Date(first.getTime() + (forward + (nth - 1) * 7) * DAY);
}

/**
 * Easter Sunday, Gregorian — the anonymous algorithm. Needed because Good
 * Friday is the one market holiday that moves with the lunar calendar.
 */
function easter(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(year, month, day);
}

/**
 * Shift a fixed-date holiday to the day the exchange actually closes.
 *
 * Saturday moves back to Friday, Sunday forward to Monday — except New Year's
 * Day, which the NYSE does not observe on the preceding 31 December, because
 * that falls in the previous year.
 */
function observed(date: Date, isNewYear = false): Date | null {
  const weekday = date.getUTCDay();
  if (weekday === 6) return isNewYear ? null : new Date(date.getTime() - DAY);
  if (weekday === 0) return new Date(date.getTime() + DAY);
  return date;
}

export type Holiday = { date: string; name: string };

/** Every day the NYSE is closed in `year`, in date order. */
export function usMarketHolidays(year: number): Holiday[] {
  const good = new Date(easter(year).getTime() - 2 * DAY);

  const fixed: [Date | null, string][] = [
    [observed(utc(year, 1, 1), true), "New Year's Day"],
    [nthWeekday(year, 1, 1, 3), "Martin Luther King Jr. Day"],
    [nthWeekday(year, 2, 1, 3), "Washington's Birthday"],
    [good, "Good Friday"],
    [nthWeekday(year, 5, 1, -1), "Memorial Day"],
    [observed(utc(year, 6, 19)), "Juneteenth"],
    [observed(utc(year, 7, 4)), "Independence Day"],
    [nthWeekday(year, 9, 1, 1), "Labor Day"],
    [nthWeekday(year, 11, 4, 4), "Thanksgiving"],
    [observed(utc(year, 12, 25)), "Christmas Day"],
  ];

  return fixed
    .filter((entry): entry is [Date, string] => entry[0] !== null)
    .map(([date, name]) => ({ date: iso(date), name }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Half days: the market closes at 13:00 New York.
 *
 * Each only applies when it lands on a trading day — 3 July on a Sunday is not
 * an early close, it is a weekend.
 */
export function usMarketEarlyCloses(year: number): Record<string, string> {
  const out: Record<string, string> = {};
  const weekday = (d: Date) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
  const closed = new Set(usMarketHolidays(year).map((h) => h.date));

  // When 4 July falls on a Saturday the observed holiday is the 3rd, and the
  // market is shut all day rather than closing early.
  const julyThird = utc(year, 7, 3);
  if (weekday(julyThird) && !closed.has(iso(julyThird))) out[iso(julyThird)] = "13:00";

  // The day after Thanksgiving is always a Friday.
  const blackFriday = new Date(nthWeekday(year, 11, 4, 4).getTime() + DAY);
  out[iso(blackFriday)] = "13:00";

  const christmasEve = utc(year, 12, 24);
  if (weekday(christmasEve) && !closed.has(iso(christmasEve))) out[iso(christmasEve)] = "13:00";

  return out;
}
