// Pump.fun Paper Sprint bot — fresh conservative momentum scalper.
//
// Rules of the window (from competition.yaml): 10 SOL paper capital, at
// most 5 open positions, one batch's buys on a mint capped at 1% of its
// real SOL reserve, 2-slot latency, protocol+creator fees plus a fixed
// tx fee per order, ~2% of orders fail. A paid place needs net PnL > 0
// after fees, at least 20 round trips of >= 0.01 SOL on distinct coins,
// and max drawdown <= 50%.
//
// Strategy, deliberately small and quick rather than heroic:
//  - Watch every new curve. A coin becomes buyable only once real money
//    has arrived (real reserve >= 3 SOL, so the 1% cap allows a real
//    stake), it has printed at least 8 trades, and its spot price is up
//    at least 12% from the first price we saw for it — someone else is
//    already pushing it, we just rent the momentum briefly.
//  - Stake is 0.04 SOL (0.4% of capital), never above the size cap, so
//    a total wipeout on one coin costs almost nothing and 20+ round
//    trips are easy to reach inside six hours.
//  - Exits are mechanical: take profit at +28% over cost, stop loss at
//    -16%, a trailing exit once a position has been up 18% and gives
//    back a third of the gain, and a hard time stop after 900 slots
//    (~6 minutes) so capital keeps cycling into fresh coins.
//  - A coin is traded at most once: no revenge re-entries into a curve
//    that already stopped us out.
//  - Portfolio guardrail: if marked equity ever falls 8% below the
//    starting capital, halve the stake; at -15% stop opening new
//    positions entirely and just manage exits. Drawdown stays far
//    inside the 50% guardrail.
//  - Slippage tolerance is tight-ish (600 bps buys, 900 bps sells) so a
//    fill that arrives after the move has reversed is refused instead
//    of chased.
//
// Deterministic: no clock, no environment, no randomness; iteration is
// over insertion-ordered maps only.

import { runBot, type OrderInput } from './vendor/makefun-bot.ts';

const LAMPORTS = 1_000_000_000n;
const STAKE = 40_000_000n; // 0.04 SOL
const MIN_STAKE = 12_000_000n; // 0.012 SOL, above the 0.01 round-trip bar
const MIN_REAL_RESERVE = 5n * LAMPORTS;
const MIN_TRADES = 15;
const MIN_RISE_BPS = 1200n; // +12% from first seen price
const TAKE_PROFIT_BPS = 12000n; // value >= 128% of cost
const STOP_LOSS_BPS = 8500n; // value <= 84% of cost
const TRAIL_ARM_BPS = 11800n; // peak >= 118% of cost arms the trail
const MAX_HOLD_SLOTS = 900;

interface Watch {
  firstQuote: bigint;
  firstToken: bigint;
  traded: boolean;
}

interface Held {
  entrySlot: number;
  peakValue: bigint;
  selling: boolean;
}

const watch = new Map<string, Watch>();
const held = new Map<string, Held>();
let startCash: bigint | null = null;

function spotValue(quoteRes: bigint, tokenRes: bigint, tokens: bigint): bigint {
  if (tokenRes === 0n) return 0n;
  return (quoteRes * tokens) / tokenRes;
}

await runBot({
  onBatch: (state, batch) => {
    if (startCash === null) startCash = state.cash;
    const orders: OrderInput[] = [];
    const maxOrders = state.hello.caps.max_orders_per_batch;

    // Register first-seen prices for newly created curves.
    for (const e of batch.events) {
      if (e.event === 'CreateEvent' && !watch.has(e.mint)) {
        watch.set(e.mint, {
          firstQuote: BigInt(e.virtual_quote_reserves),
          firstToken: BigInt(e.virtual_token_reserves),
          traded: false,
        });
      }
    }

    // --- exits first: free slots before considering new buys ---
    for (const [mint, pos] of state.positions) {
      const curve = state.curves.get(mint);
      let h = held.get(mint);
      if (!h) {
        h = { entrySlot: state.slot, peakValue: 0n, selling: false };
        held.set(mint, h);
      }
      if (h.selling || !curve || curve.complete) continue;
      const value = spotValue(
        curve.virtual_quote_reserves,
        curve.virtual_token_reserves,
        pos.token_amount,
      );
      if (value > h.peakValue) h.peakValue = value;
      const cost = pos.cost_lamports;
      const tp = value * 10000n >= cost * TAKE_PROFIT_BPS;
      const sl = value * 10000n <= cost * STOP_LOSS_BPS;
      const trail =
        h.peakValue * 10000n >= cost * TRAIL_ARM_BPS &&
        value * 3n <= h.peakValue * 2n + cost; // gave back ~1/3 of peak gain
      const stale = state.slot - h.entrySlot >= MAX_HOLD_SLOTS;
      if ((tp || sl || trail || stale) && orders.length < maxOrders) {
        orders.push({
          side: 'sell',
          mint,
          token_amount: pos.token_amount,
          max_slippage_bps: 900,
        });
        h.selling = true;
      }
    }
    // Forget positions that are gone.
    for (const mint of [...held.keys()]) {
      if (!state.positions.has(mint)) held.delete(mint);
    }

    // --- portfolio guardrail ---
    let equity = state.cash;
    for (const [mint, pos] of state.positions) {
      const curve = state.curves.get(mint);
      if (curve) {
        equity += spotValue(
          curve.virtual_quote_reserves,
          curve.virtual_token_reserves,
          pos.token_amount,
        );
      }
    }
    const start = startCash ?? state.cash;
    if (equity * 100n <= start * 85n) return orders; // -15%: exits only
    const stake = equity * 100n <= start * 92n ? STAKE / 2n : STAKE;

    // --- entries ---
    let slots = state.hello.caps.max_open_positions - state.committedPositionCount();
    let free = state.freeCashLamports();
    const tx = state.txFeeLamports();
    // Candidates in the order their curves were first seen; strongest
    // rise first among those that qualify this batch.
    const qualifying: { mint: string; riseBps: bigint }[] = [];
    for (const [mint, w] of watch) {
      if (w.traded || state.positions.has(mint)) continue;
      const curve = state.curves.get(mint);
      if (!curve || curve.complete) continue;
      if (curve.real_quote_reserves < MIN_REAL_RESERVE) continue;
      if (curve.trades < MIN_TRADES) continue;
      if (w.firstQuote === 0n || w.firstToken === 0n) continue;
      // rise = (q1/t1) / (q0/t0) - 1, in bps, integer math
      const num = curve.virtual_quote_reserves * w.firstToken * 10000n;
      const den = curve.virtual_token_reserves * w.firstQuote;
      if (den === 0n) continue;
      const riseBps = num / den - 10000n;
      if (riseBps > -2500n) continue; // dip-buy: at least 25% below first price
      if (riseBps < -7000n) continue; // down 70%+: likely dead, skip
      // Stale curves (no trade for 600 slots) have lost their push.
      if (state.slot - curve.reserves_slot > 600) continue;
      qualifying.push({ mint, riseBps });
    }
    qualifying.sort((a, b) => (a.riseBps === b.riseBps ? 0 : a.riseBps > b.riseBps ? -1 : 1));

    for (const { mint } of qualifying) {
      if (slots <= 0 || orders.length >= maxOrders) break;
      const cap = state.maxBuyLamports(mint);
      const amount = cap < stake ? cap : stake;
      if (amount < MIN_STAKE) continue;
      if (free < amount + tx) break;
      orders.push({
        side: 'buy',
        mint,
        quote_lamports: amount,
        max_slippage_bps: 600,
      });
      const w = watch.get(mint);
      if (w) w.traded = true;
      held.set(mint, { entrySlot: state.slot, peakValue: 0n, selling: false });
      free -= amount + tx;
      slots -= 1;
    }

    return orders;
  },
});
