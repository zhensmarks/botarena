# BotArena — replayable duels for autonomous bots

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/zhensmarks/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/zhensmarks/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

> Two bot strategies bid blind on 30 delivery orders, twice with the seats
> swapped — and every loss can be replayed order by order from its seed,
> with the reason each order was won or lost spelled out.

Entered in the make.fun bounty
[Build BotArena: a replayable duel arena for autonomous bots](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each needs **1–5 capacity units**
  and pays at most **8–28 points** (its price ceiling).
- Each bot starts each playing with **24 capacity units**. Cost is
  **3 points per capacity unit**.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, then submit one hidden integer bid, or pass.
- A bid is valid only if it is **above cost**, **not above the ceiling**, and
  the bot has enough capacity left. The **lowest valid bid wins**; equal bids
  go to **Seat A** (fixed seat priority, shown on screen). No valid bid, no winner.
- The winner spends the capacity and earns **bid − cost**.
- The same order sequence is played **twice with the seats swapped**; the
  higher total wins the duel, equal totals are a draw.
- **Deterministic:** the same seed and the same two bots always produce the
  exact same duel log, identified by a short hash shown in the arena and replay.

## Screens

1. **Arena** — pick Bot X, Bot Y and a seed; watch the duel order by order
   with both bids, the winner, capacity left and running score.
   Play / pause / step forward / step back, or click any order in the timeline.
2. **Replay** — reopen any finished duel from its seed and step through every
   order; each step explains why the order was won or lost. Seed and duel-log
   hash are set large at the top.
3. **Leaderboard** — round-robin of all built-in bots (every pair, both seat
   orders, five fixed seeds) with wins / draws / losses, league points
   (3 per win, 1 per draw) and average score.
4. **Compare versions** — run version X and version Y against the same three
   opponents on the same seeds; see the score difference and the list of
   orders where the result changed.
5. **Developer** — the bot interface, a tuning panel that sends your own
   parameterised bot into the arena, and JSON export / import of a full duel
   log (import verifies the log hash and opens it as a replay).

Built-in bots: **Sprint** (cost + 1, wins volume), **Marge** (just under the
ceiling, margin only), **Taktik** (adapts to capacity and orders left),
**Zufall-fix** (seeded pseudo-random), **Sniper** (only fat margin per unit),
**Ledger** (keeps most of the margin, never chases).

## How to open

No build step, no network. Either open `game/index.html` directly in desktop
Chrome, or serve the folder:

```sh
cd game && python3 -m http.server 8080   # then open http://localhost:8080
```

## The bot interface

A bot is a JavaScript function (or module) that receives the visible state
and returns one hidden integer bid, or `null` to pass:

```js
const myBot = {
  id: 'my-bot', name: 'My Bot', color: '#37d0a5',
  tagline: 'What this strategy does.',
  bidForOrder(state) {
    // state.size       capacity units needed (1–5)
    // state.ceiling    highest allowed bid (8–28)
    // state.cost       3 × size
    // state.capacity   my remaining capacity (starts at 24)
    // state.ordersLeft orders still to play in this playing
    // state.score      my points so far in this playing
    // state.history    revealed results of earlier orders
    // state.random     seeded PRNG stream (deterministic per seed)
    if (state.capacity < state.size) return null;
    return Math.round(state.cost + (state.ceiling - state.cost) * 0.4);
  }
};
```

### Adding a bot

Add your bot object to the `BOTS` array in `game/duel-engine.js`. It
immediately appears in the arena pickers, the round-robin leaderboard and the
version comparison. Keep it deterministic: use `state.random`, never
`Math.random`, so replays stay exact.

## Entry program

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to `/output` and writes `/output/dossier.json` with the vendored make.fun
library in `vendor/`. Locally: `MAKEFUN_OUTPUT_DIR=out node main.ts`.

## License

MIT — see [LICENSE](LICENSE).
