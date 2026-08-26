# @accuren/market-hours

```bash
npm i @accuren/market-hours
```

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
database. `NYSE` is provided; supply your own `SessionSpec` with holidays and
early closes for anything else.

MIT.

---

Part of [Accuren](https://accuren.xyz), which keeps the tax record for self-custodied tokenized stocks. The archive is the product; the maths is not, so the maths is public.
