import assert from "node:assert/strict";
import { test } from "node:test";
import { NYSE, isOpen, lastClose, nyseCalendar, usMarketEarlyCloses, usMarketHolidays } from "./index.ts";

const dates = (year: number) => usMarketHolidays(year).map((h) => h.date);

test("2026 matches the published NYSE calendar", () => {
  assert.deepEqual(dates(2026), [
    "2026-01-01", // New Year's Day, a Thursday
    "2026-01-19", // MLK, third Monday
    "2026-02-16", // Washington's Birthday, third Monday
    "2026-04-03", // Good Friday
    "2026-05-25", // Memorial Day, last Monday
    "2026-06-19", // Juneteenth, a Friday
    "2026-07-03", // Independence Day observed — the 4th is a Saturday
    "2026-09-07", // Labor Day
    "2026-11-26", // Thanksgiving, fourth Thursday
    "2026-12-25", // Christmas, a Friday
  ]);
});

test("Good Friday moves with Easter", () => {
  // Easter 2027 is 28 March, so Good Friday is the 26th.
  assert.ok(dates(2027).includes("2027-03-26"));
  // Easter 2024 was 31 March.
  assert.ok(dates(2024).includes("2024-03-29"));
});

test("a Saturday holiday is observed on the Friday before", () => {
  // 4 July 2026 is a Saturday, observed on Friday the 3rd.
  assert.ok(dates(2026).includes("2026-07-03"));
  assert.equal(dates(2026).includes("2026-07-06"), false);
});

test("a Sunday holiday is observed on the Monday after", () => {
  // Christmas 2027 falls on a Saturday; 2022's fell on a Sunday.
  assert.ok(dates(2022).includes("2022-12-26"));
});

test("New Year's Day is the exception: never observed in the old year", () => {
  // 1 January 2028 is a Saturday. The NYSE does not close on 31 December 2027.
  assert.equal(dates(2028).includes("2028-01-01"), false);
  assert.equal(dates(2027).includes("2027-12-31"), false);
});

test("half days are half days, not closures", () => {
  const early = usMarketEarlyCloses(2026);
  assert.equal(early["2026-11-27"], "13:00"); // day after Thanksgiving
  assert.equal(early["2026-12-24"], "13:00"); // Christmas Eve
});

test("a day that is fully closed is not also an early close", () => {
  // 3 July 2026 is the observed Independence Day: shut, not shortened.
  assert.equal(usMarketEarlyCloses(2026)["2026-07-03"], undefined);
  assert.ok(dates(2026).includes("2026-07-03"));
});

test("the calendar is the difference between right and quietly wrong", () => {
  const christmasMidday = new Date("2026-12-25T17:00:00Z"); // 12:00 ET, a Friday
  // The bare spec has no holidays, so it thinks the market is trading.
  assert.equal(isOpen(christmasMidday, NYSE), true);
  // With the real calendar it is shut, which is the whole point of this module.
  assert.equal(isOpen(christmasMidday, nyseCalendar(2026)), false);
});

test("lastClose skips the holiday instead of inventing a close", () => {
  const spec = nyseCalendar(2026);
  const christmasAfternoon = new Date("2026-12-25T20:00:00Z");
  // Christmas Eve was a half day, so the last real close is 13:00 ET = 18:00Z.
  assert.equal(lastClose(christmasAfternoon, spec).toISOString(), "2026-12-24T18:00:00.000Z");
});

test("an early close shortens the session on the day", () => {
  const spec = nyseCalendar(2026);
  const blackFridayAfternoon = new Date("2026-11-27T19:00:00Z"); // 14:00 ET
  assert.equal(isOpen(blackFridayAfternoon, spec), false);
  assert.equal(isOpen(new Date("2026-11-27T17:00:00Z"), spec), true); // 12:00 ET
});

test("nyseCalendar covers every year you name", () => {
  const spec = nyseCalendar(2026, 2027);
  assert.ok(spec.holidays.includes("2026-12-25"));
  assert.ok(spec.holidays.includes("2027-12-24")); // Christmas 2027 is a Saturday
});
