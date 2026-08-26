import assert from "node:assert/strict";
import { test } from "node:test";
import {
  exposure,
  humanise,
  isOpen,
  isStale,
  isTradingDay,
  lastClose,
  nextOpen,
  priceAge,
  timeUntilOpen,
  NYSE,
  type SessionSpec,
} from "./index.ts";

// 2026-08-14 is a Friday; 16 August is the Sunday after it.
const FRI_MIDDAY = new Date("2026-08-14T16:00:00Z"); // 12:00 ET, open
const FRI_AFTER = new Date("2026-08-14T20:30:00Z"); // 16:30 ET, shut
const SUN_NIGHT = new Date("2026-08-16T22:14:00Z");
const MON_OPEN = new Date("2026-08-17T13:30:00Z"); // 09:30 ET

test("the exchange is open during its own session, not yours", () => {
  assert.equal(isOpen(FRI_MIDDAY), true);
  assert.equal(isOpen(FRI_AFTER), false);
  assert.equal(isOpen(SUN_NIGHT), false);
  assert.equal(isOpen(MON_OPEN), true);
});

test("daylight saving is handled without a timezone database", () => {
  // January: 16:00 EST is 21:00Z, so 20:30Z is still open.
  const winterAfternoon = new Date("2026-01-14T20:30:00Z");
  assert.equal(isOpen(winterAfternoon), true);
  // The same wall-clock moment in August is EDT, and the market has shut.
  assert.equal(isOpen(FRI_AFTER), false);
});

test("the last close is the last price anybody actually set", () => {
  // Friday 16:00 ET = 20:00Z in August.
  assert.equal(lastClose(SUN_NIGHT).toISOString(), "2026-08-14T20:00:00.000Z");
});

test("the next open is when the price can be corrected", () => {
  assert.equal(nextOpen(SUN_NIGHT).toISOString(), "2026-08-17T13:30:00.000Z");
  // While open, there is nothing to wait for.
  assert.equal(timeUntilOpen(FRI_MIDDAY), 0);
});

test("a holiday extends the gap rather than being ignored", () => {
  const withHoliday: SessionSpec = { ...NYSE, holidays: ["2026-08-17"] };
  assert.equal(isTradingDay("2026-08-17", withHoliday), false);
  assert.equal(nextOpen(SUN_NIGHT, withHoliday).toISOString(), "2026-08-18T13:30:00.000Z");
});

test("an early close shortens the session", () => {
  const withEarlyClose: SessionSpec = { ...NYSE, earlyCloses: { "2026-08-14": "13:00" } };
  // 17:00Z is 13:00 ET — open normally, shut on a half day.
  const oneEastern = new Date("2026-08-14T17:30:00Z");
  assert.equal(isOpen(oneEastern), true);
  assert.equal(isOpen(oneEastern, withEarlyClose), false);
});

test("the weekend gap is measured in hours, not assumed", () => {
  const hours = priceAge(SUN_NIGHT) / 3_600_000;
  assert.ok(hours > 50 && hours < 51, `expected ~50h, got ${hours}`);
});

test("exposure reports the drift and never decides what to do", () => {
  const e = exposure(SUN_NIGHT, { tokenPrice: "151.30", closePrice: "174.02" });
  assert.equal(e.marketClosed, true);
  assert.equal(e.unattended, true);
  assert.equal(e.drift, "-13.06%");
  assert.equal(humanise(e.untilOpen), "15h 16m");
  // There is no field here that says "sell" — by design.
  assert.equal("action" in e, false);
});

test("drift is null when there is nothing to compare", () => {
  assert.equal(exposure(SUN_NIGHT).drift, null);
  assert.equal(exposure(SUN_NIGHT, { tokenPrice: "151.30", closePrice: "0" }).drift, null);
});

test("a rising token shows a positive drift", () => {
  const e = exposure(SUN_NIGHT, { tokenPrice: "180.00", closePrice: "174.02" });
  assert.equal(e.drift, "+3.44%");
});

test("staleness is stricter while the market is open", () => {
  const openNow = FRI_MIDDAY;
  const anHourOld = new Date(openNow.getTime() - 60 * 60_000);
  // An hour of silence mid-session is a fault.
  assert.equal(isStale(openNow, anHourOld), true);
  // The same hour on a Sunday is not: the reference price genuinely is not moving.
  const sundayHourOld = new Date(SUN_NIGHT.getTime() - 60 * 60_000);
  assert.equal(isStale(SUN_NIGHT, sundayHourOld), false);
});

test("staleness tolerances are tunable", () => {
  const openNow = FRI_MIDDAY;
  const tenMinutes = new Date(openNow.getTime() - 10 * 60_000);
  assert.equal(isStale(openNow, tenMinutes), false);
  assert.equal(isStale(openNow, tenMinutes, { openTolerance: 5 * 60_000 }), true);
});

test("durations read the way an alert should", () => {
  assert.equal(humanise(0), "now");
  assert.equal(humanise(-5), "now");
  assert.equal(humanise(45 * 60_000), "45m");
  assert.equal(humanise(2 * 3_600_000), "2h");
  assert.equal(humanise(2 * 3_600_000 + 30 * 60_000), "2h 30m");
});

test("an empty calendar fails loudly instead of looping forever", () => {
  const never: SessionSpec = { ...NYSE, tradingDays: [] };
  assert.throws(() => lastClose(SUN_NIGHT, never), /no trading day/);
  assert.throws(() => nextOpen(SUN_NIGHT, never), /no trading day/);
});
