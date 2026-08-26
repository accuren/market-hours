/**
 * @accuren/market-hours — when the market that prices your collateral is shut.
 *
 * Tokenized stocks trade 24/7. The exchange that sets the price they track is
 * open about 32.5 hours a week. If you borrowed against those tokens, the
 * other 135.5 hours are spent being valued against a close that is getting
 * older — while a liquidation bot that does not keep market hours watches the
 * position anyway.
 *
 * Zero dependencies, no network, no timezone library: sessions are computed
 * from the exchange's own local clock and the holiday list you supply.
 */

/** A trading session in exchange-local wall-clock terms. */
export type SessionSpec = {
  /** IANA zone the exchange keeps its clock in. */
  readonly timeZone: string;
  /** Local open, "HH:MM". */
  readonly open: string;
  /** Local close, "HH:MM". */
  readonly close: string;
  /** Days the exchange trades, 0 = Sunday. */
  readonly tradingDays: readonly number[];
  /** ISO dates the exchange is shut. */
  readonly holidays: readonly string[];
  /** ISO dates with an early close, mapped to a local "HH:MM". */
  readonly earlyCloses?: Readonly<Record<string, string>>;
};

export * from "./holidays.ts";

import { usMarketEarlyCloses, usMarketHolidays } from "./holidays.ts";

/**
 * NYSE and Nasdaq: 09:30–16:00 New York, Monday to Friday.
 *
 * The bare spec has no holidays in it, so it is wrong on about ten days a
 * year. Use `nyseCalendar()` for anything that matters.
 */
export const NYSE: SessionSpec = {
  timeZone: "America/New_York",
  open: "09:30",
  close: "16:00",
  tradingDays: [1, 2, 3, 4, 5],
  holidays: [],
};

/**
 * NYSE with the real calendar for the years you name.
 *
 * ```ts
 * const spec = nyseCalendar(2026, 2027);
 * isOpen(new Date("2026-12-25T15:00:00Z"), spec); // false
 * ```
 */
export function nyseCalendar(...years: number[]): SessionSpec {
  const span = years.length ? years : [new Date().getUTCFullYear()];
  return {
    ...NYSE,
    holidays: span.flatMap((y) => usMarketHolidays(y).map((h) => h.date)).sort(),
    earlyCloses: Object.assign({}, ...span.map(usMarketEarlyCloses)),
  };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

type LocalParts = { date: string; weekday: number; minutes: number };

/** Read an instant in the exchange's own clock. */
function localParts(at: Date, timeZone: string): LocalParts {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  });
  const parts = Object.fromEntries(fmt.formatToParts(at).map((p) => [p.type, p.value]));
  const weekdays: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const hour = parts.hour === "24" ? 0 : Number(parts.hour);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: weekdays[parts.weekday as string] ?? 0,
    minutes: hour * 60 + Number(parts.minute),
  };
}

const toMinutes = (hhmm: string): number => {
  const [h = "0", m = "0"] = hhmm.split(":");
  return Number(h) * 60 + Number(m);
};

/** Is the exchange open at this instant? */
export function isOpen(at: Date, spec: SessionSpec = NYSE): boolean {
  const { date, weekday, minutes } = localParts(at, spec.timeZone);
  if (!spec.tradingDays.includes(weekday)) return false;
  if (spec.holidays.includes(date)) return false;
  const close = spec.earlyCloses?.[date] ?? spec.close;
  return minutes >= toMinutes(spec.open) && minutes < toMinutes(close);
}

/** Is this ISO date one the exchange trades on? */
export function isTradingDay(isoDate: string, spec: SessionSpec = NYSE): boolean {
  const weekday = new Date(`${isoDate}T12:00:00Z`).getUTCDay();
  return spec.tradingDays.includes(weekday) && !spec.holidays.includes(isoDate);
}

const DAY_MS = 86_400_000;
const shiftDate = (isoDate: string, days: number): string =>
  new Date(Date.parse(`${isoDate}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * Find the instant of an exchange-local wall-clock time on a date.
 *
 * Binary search over UTC rather than offset arithmetic, so it stays correct
 * across daylight saving without shipping a timezone database.
 */
function instantAt(isoDate: string, hhmm: string, timeZone: string): Date {
  const target = toMinutes(hhmm);
  let lo = Date.parse(`${isoDate}T00:00:00Z`) - 24 * HOUR;
  let hi = lo + 72 * HOUR;

  for (let i = 0; i < 48; i++) {
    const mid = lo + Math.floor((hi - lo) / 2 / MINUTE) * MINUTE;
    const parts = localParts(new Date(mid), timeZone);
    const cmp =
      parts.date < isoDate ? -1 : parts.date > isoDate ? 1 : parts.minutes < target ? -1 : parts.minutes > target ? 1 : 0;
    if (cmp === 0) return new Date(mid);
    if (cmp < 0) lo = mid + MINUTE;
    else hi = mid - MINUTE;
    if (hi <= lo) break;
  }
  return new Date(lo);
}

/** The most recent close at or before `at` — the last price anybody actually set. */
export function lastClose(at: Date, spec: SessionSpec = NYSE): Date {
  let { date } = localParts(at, spec.timeZone);
  for (let i = 0; i < 30; i++) {
    if (isTradingDay(date, spec)) {
      const close = instantAt(date, spec.earlyCloses?.[date] ?? spec.close, spec.timeZone);
      if (close.getTime() <= at.getTime()) return close;
    }
    date = shiftDate(date, -1);
  }
  throw new RangeError("no trading day in the last 30 days — check the holiday list");
}

/** The next open at or after `at`. */
export function nextOpen(at: Date, spec: SessionSpec = NYSE): Date {
  let { date } = localParts(at, spec.timeZone);
  for (let i = 0; i < 30; i++) {
    if (isTradingDay(date, spec)) {
      const open = instantAt(date, spec.open, spec.timeZone);
      if (open.getTime() >= at.getTime()) return open;
    }
    date = shiftDate(date, 1);
  }
  throw new RangeError("no trading day in the next 30 days — check the holiday list");
}

/** How long until the market can correct a price, in milliseconds. */
export function timeUntilOpen(at: Date, spec: SessionSpec = NYSE): number {
  return isOpen(at, spec) ? 0 : nextOpen(at, spec).getTime() - at.getTime();
}

/** How stale the reference price is, in milliseconds. */
export function priceAge(at: Date, spec: SessionSpec = NYSE): number {
  return at.getTime() - lastClose(at, spec).getTime();
}

export type Exposure = {
  /** Is the exchange shut right now? */
  readonly marketClosed: boolean;
  /** ms until it reopens; 0 while open. */
  readonly untilOpen: number;
  /** ms since the last real close. */
  readonly sinceClose: number;
  /** Token price drift from the last real close, as a signed percentage string. */
  readonly drift: string | null;
  /** True when the position can be liquidated against a price nobody can correct. */
  readonly unattended: boolean;
};

/**
 * The shape of a weekend risk alert.
 *
 * `tokenPrice` and `closePrice` are strings because they are money; this
 * function only reports the gap and never decides what to do about it.
 */
export function exposure(
  at: Date,
  opts: { tokenPrice?: string; closePrice?: string; spec?: SessionSpec } = {},
): Exposure {
  const spec = opts.spec ?? NYSE;
  const closed = !isOpen(at, spec);

  let drift: string | null = null;
  if (opts.tokenPrice !== undefined && opts.closePrice !== undefined) {
    const token = Number(opts.tokenPrice);
    const close = Number(opts.closePrice);
    if (Number.isFinite(token) && Number.isFinite(close) && close !== 0) {
      const pct = ((token - close) / close) * 100;
      drift = `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
    }
  }

  return {
    marketClosed: closed,
    untilOpen: timeUntilOpen(at, spec),
    sinceClose: priceAge(at, spec),
    drift,
    unattended: closed,
  };
}

/**
 * Is a price feed stale?
 *
 * Deliberately asymmetric: during market hours a feed should update
 * constantly, so minutes of silence is a fault. Outside them the reference
 * price genuinely is not moving, so age alone is not a fault — the risk is
 * the drift, not the silence.
 */
export function isStale(
  at: Date,
  feedUpdatedAt: Date,
  opts: { openTolerance?: number; closedTolerance?: number; spec?: SessionSpec } = {},
): boolean {
  const spec = opts.spec ?? NYSE;
  const age = at.getTime() - feedUpdatedAt.getTime();
  const tolerance = isOpen(at, spec)
    ? (opts.openTolerance ?? 45 * MINUTE)
    : (opts.closedTolerance ?? 26 * HOUR);
  return age > tolerance;
}

/** Human-readable duration for an alert body. */
export function humanise(ms: number): string {
  if (ms <= 0) return "now";
  const hours = Math.floor(ms / HOUR);
  const minutes = Math.round((ms % HOUR) / MINUTE);
  if (hours === 0) return `${minutes}m`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}
