# @accuren/market-hours

When the market that prices your collateral is shut.

Tokenized stocks trade 24/7. The exchange that sets the price they track is
open about 32.5 hours a week. If you borrowed against those tokens, the other
135.5 hours are spent being valued against a close that is getting older —
while a liquidation bot that does not keep market hours watches anyway.

```ts
import { exposure, humanise, isStale } from "@accuren/market-hours";

const e = exposure(new Date("2026-08-16T22:14:00Z"), {
  tokenPrice: "151.30",
  closePrice: "174.02",
});

e.marketClosed;          // true
e.drift;                 // "-13.06%"
humanise(e.untilOpen);   // "15h 16m"
humanise(e.sinceClose);  // "50h 14m"
```

## API

- `isOpen(at, spec?)`, `isTradingDay(date, spec?)`
- `lastClose(at, spec?)` — the last price anybody actually set.
- `nextOpen(at, spec?)`, `timeUntilOpen`, `priceAge`
- `exposure(at, { tokenPrice, closePrice })` — the shape of a weekend risk
  alert. It reports the gap; it has no field that says what to do about it.
- `isStale(at, feedUpdatedAt, opts?)` — deliberately asymmetric. During market
  hours a feed should update constantly, so an hour of silence is a fault.
  Outside them the reference price genuinely is not moving, so age alone is not
  — the risk is the drift, not the silence.

Sessions come from the exchange's own wall clock via `Intl`, with a binary
search over UTC, so daylight saving is correct without shipping a timezone
database. `NYSE` is provided as a bare session, which means it has **no holidays in it**
and is quietly wrong on about ten days a year. Use `nyseCalendar(2026, 2027)`
for anything that matters:

- `usMarketHolidays(year)` — the real calendar, computed. Good Friday follows
  Easter, fixed dates shift for weekends, and New Year's Day is the exception
  that is never observed in the old year.
- `usMarketEarlyCloses(year)` — the 13:00 half days, and never a day that is
  already fully closed.
- `nyseCalendar(...years)` — a `SessionSpec` with both applied.

Supply your own `SessionSpec` for any other exchange.

## Contributing

Bugs in the arithmetic matter more here than features. If a figure comes out
wrong, open an issue with the inputs that produced it — a failing test is the
best possible bug report.

```bash
pnpm install
pnpm test        # node --test, no runner
pnpm typecheck
```

## Part of a set

Four small libraries that split the work of keeping a tax record for
self-custodied tokenized stocks. Each stands alone; use one or all four.

| Package | Does |
|---|---|
| [`@accuren/multiplier`](https://github.com/accuren/multiplier) | Exact decimals and the multiplier maths |
| [`@accuren/cost-basis`](https://github.com/accuren/cost-basis) | Lot engine, and whether the event was a sale at all |
| [`@accuren/fx`](https://github.com/accuren/fx) | Historical rates carrying source and date |
| **`@accuren/market-hours`** | Sessions, staleness, and weekend exposure — you are here |

> **Not on npm yet.** Clone it, or add it as a git dependency, until the
> first release. `cost-basis` and `fx` depend on `@accuren/multiplier`, so that
> one gets published first.

**Requirements:** Node 22.18+ (native type stripping). No build step, no
bundler, no runtime dependencies — the package exports its TypeScript source
and the tests run on `node --test`.

## Licence

MIT. Part of [Accuren](https://accuren.xyz), which keeps the tax record for
self-custodied tokenized stocks. The archive is the product; the maths is not,
so the maths is public.
