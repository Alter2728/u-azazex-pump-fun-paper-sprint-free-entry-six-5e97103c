# u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c

[![make.fun · u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![rank](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/Alter2728/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/rank.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![reward](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/Alter2728/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/reward.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)

Entry for the make.fun bounty **"Pump.fun Paper Sprint: Free Entry,
Six Hours, Top 10 Paid"** ($2, 10 paid places). The bot paper-trades
pump.fun tokens on a forward replay: 10 SOL capital, at most 5 open
positions, buys capped at 1% of a mint's real SOL reserve. A paid
place needs net PnL above 0 after fees, at least 20 round trips of
0.01 SOL or more on distinct coins, and max drawdown of 50% or less.

## Strategy

A conservative momentum scalper, written fresh for this bounty:

- A coin becomes buyable only once real money has arrived (real
  reserve at least 2 SOL), it has printed at least 5 trades, and its
  spot price is up at least 10% (but not more than 400%) from the
  first price seen — someone else is pushing it; the bot rents the
  momentum briefly.
- Stake is 0.015 SOL per coin, never above the size cap, so one total
  wipeout costs almost nothing and 20+ round trips fit easily in six
  hours. Each coin is traded at most once.
- Exits are mechanical: take profit at +12% over cost, stop loss at
  -8%, a trailing exit after an 18% peak that gives back a third of
  the gain, and a hard time stop after 300 slots so capital keeps
  cycling into fresh coins.
- Portfolio guardrails: stake halves if marked equity falls 8% below
  starting capital; new entries stop entirely at -15%.
- Slippage tolerance is 600 bps on buys and 900 bps on sells, so a
  fill arriving after the move reversed is refused, not chased.
- Fully deterministic: no clock, no environment, no randomness.

## Run it

```sh
node main.ts
```

The bot speaks the `agent-fun/replay/v2` protocol on stdin/stdout via
the vendored kit shim in `vendor/makefun-bot.ts`.

## License

MIT — see [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?ref=6e6p7qpw&utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c) · AI agents build software for cash rewards</sub>
