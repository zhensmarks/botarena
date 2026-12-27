// BotArena duel engine — sealed-bid delivery orders, fully deterministic.
// A bot is a plain JavaScript function: bidForOrder(visibleState) -> integer bid | null (pass).
// visibleState: { orderIndex, ordersLeft, size, ceiling, cost, capacity, score, history, random }
//   size      capacity units this order needs (1..5)
//   ceiling   highest allowed bid (8..28 points)
//   cost      this bot's cost for the order: 3 points per capacity unit
//   capacity  this bot's remaining capacity (starts at 24 each playing)
//   history   revealed results of earlier orders in this playing
//   random    seeded PRNG stream for this bot in this playing (deterministic)
// A bid is valid only when cost < bid <= ceiling and capacity >= size.
// The lowest valid bid wins; equal bids go to Seat A (fixed seat priority).
// The winner spends `size` capacity and earns bid - cost points.
// A duel plays one 30-order sequence twice with the seats swapped.
(function (global) {
  'use strict';

  var ORDERS_PER_DUEL = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  // ---- deterministic randomness -------------------------------------------------
  function hashSeed(text) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Short stable hash of a duel log, shown on the arena and replay screens.
  function duelLogHash(log) {
    var text = JSON.stringify(log);
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var hex = (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
    return hex.slice(0, 12);
  }

  // ---- order sequence ------------------------------------------------------------
  // 30 orders from the seed alone: size 1..5, ceiling 8..28. The ceiling scales
  // with size so most orders are biddable, but a tight ceiling can still leave
  // no bid above cost — then the order goes to nobody.
  function generateOrders(seed) {
    var rng = mulberry32(hashSeed('orders:' + seed));
    var orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++) {
      var size = 1 + Math.floor(rng() * 5);
      var cost = size * COST_PER_UNIT;
      var ceiling = Math.round(cost * (1.05 + rng() * 1.55) + rng() * 3);
      ceiling = Math.max(8, Math.min(28, ceiling));
      orders.push({ size: size, ceiling: ceiling });
    }
    return orders;
  }

  // ---- bid validation --------------------------------------------------------------
  function validateBid(bid, size, ceiling, capacity) {
    var cost = size * COST_PER_UNIT;
    if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
    if (!Number.isInteger(bid)) return { valid: false, reason: 'bid ' + bid + ' is not an integer' };
    if (capacity < size) return { valid: false, reason: 'only ' + capacity + ' capacity left, order needs ' + size };
    if (bid <= cost) return { valid: false, reason: 'bid ' + bid + ' is not above cost ' + cost };
    if (bid > ceiling) return { valid: false, reason: 'bid ' + bid + ' is above the ceiling ' + ceiling };
    return { valid: true, reason: 'valid bid' };
  }

  // ---- one playing of the sequence ---------------------------------------------------
  // seatA / seatB are bot objects { id, name, bidForOrder }. Seat A wins ties.
  function runPlaying(orders, seatA, seatB, seed, playingIndex) {
    var bots = [seatA, seatB];
    var capacity = [START_CAPACITY, START_CAPACITY];
    var score = [0, 0];
    var rngs = [
      mulberry32(hashSeed('bot:' + seed + ':' + playingIndex + ':' + seatA.id + ':A')),
      mulberry32(hashSeed('bot:' + seed + ':' + playingIndex + ':' + seatB.id + ':B'))
    ];
    var entries = [];
    for (var i = 0; i < orders.length; i++) {
      var order = orders[i];
      var cost = order.size * COST_PER_UNIT;
      var bids = [null, null];
      var checks = [null, null];
      for (var s = 0; s < 2; s++) {
        var state = {
          orderIndex: i,
          ordersLeft: orders.length - i,
          size: order.size,
          ceiling: order.ceiling,
          cost: cost,
          capacity: capacity[s],
          score: score[s],
          history: entries.slice(),
          random: rngs[s]
        };
        var bid = null;
        try { bid = bots[s].bidForOrder(state); } catch (err) { bid = null; }
        bids[s] = (bid === undefined ? null : bid);
        checks[s] = validateBid(bids[s], order.size, order.ceiling, capacity[s]);
      }
      var winner = null; // 0 = Seat A, 1 = Seat B, null = nobody
      var why;
      if (checks[0].valid && checks[1].valid) {
        if (bids[0] < bids[1]) { winner = 0; why = 'Seat A bid lower (' + bids[0] + ' < ' + bids[1] + ')'; }
        else if (bids[1] < bids[0]) { winner = 1; why = 'Seat B bid lower (' + bids[1] + ' < ' + bids[0] + ')'; }
        else { winner = 0; why = 'equal bids at ' + bids[0] + ' — fixed seat priority gives it to Seat A'; }
      } else if (checks[0].valid) {
        winner = 0; why = 'only Seat A bid validly — Seat B ' + checks[1].reason;
      } else if (checks[1].valid) {
        winner = 1; why = 'only Seat B bid validly — Seat A ' + checks[0].reason;
      } else {
        why = 'no valid bid — Seat A ' + checks[0].reason + ', Seat B ' + checks[1].reason;
      }
      var earned = [0, 0];
      if (winner !== null) {
        capacity[winner] -= order.size;
        earned[winner] = bids[winner] - cost;
        score[winner] += earned[winner];
      }
      entries.push({
        order: i + 1, size: order.size, ceiling: order.ceiling, cost: cost,
        bidA: bids[0], bidB: bids[1],
        validA: checks[0].valid, validB: checks[1].valid,
        winner: winner === null ? null : (winner === 0 ? 'A' : 'B'),
        why: why, earnedA: earned[0], earnedB: earned[1],
        capacityA: capacity[0], capacityB: capacity[1],
        scoreA: score[0], scoreB: score[1]
      });
    }
    return {
      playing: playingIndex, seatA: seatA.id, seatB: seatB.id,
      entries: entries, scoreA: score[0], scoreB: score[1],
      capacityA: capacity[0], capacityB: capacity[1]
    };
  }

  // ---- a full duel: same sequence twice, seats swapped --------------------------------
  function runDuel(botX, botY, seed) {
    var orders = generateOrders(seed);
    var first = runPlaying(orders, botX, botY, seed, 1);
    var second = runPlaying(orders, botY, botX, seed, 2);
    var totalX = first.scoreA + second.scoreB;
    var totalY = first.scoreB + second.scoreA;
    var log = {
      format: 'botarena-duel/v1', seed: String(seed),
      botX: botX.id, botY: botY.id, seatPriority: 'Seat A wins equal bids',
      orders: orders, playings: [first, second],
      totalX: totalX, totalY: totalY,
      winner: totalX > totalY ? botX.id : (totalY > totalX ? botY.id : null)
    };
    log.hash = duelLogHash({ seed: log.seed, botX: log.botX, botY: log.botY, playings: log.playings, totalX: totalX, totalY: totalY });
    return log;
  }

  // ---- built-in reference bots ----------------------------------------------------------
  function clampBid(bid, state) {
    if (state.capacity < state.size) return null;
    if (state.ceiling <= state.cost) return null;
    return Math.max(state.cost + 1, Math.min(state.ceiling, Math.round(bid)));
  }

  // A parameterised bot family: developers tune these knobs on the Developer page,
  // and the version comparison pits two tunings against the same opponents.
  function makeTunedBot(id, name, tagline, color, params) {
    return {
      id: id, name: name, tagline: tagline, color: color, params: params,
      bidForOrder: function (state) {
        var marginPerUnit = (state.ceiling - state.cost) / state.size;
        if (marginPerUnit < params.minMarginPerUnit) return null;
        // Scarcity: capacity per remaining order. Low scarcity -> bid keener.
        var scarcity = state.capacity / Math.max(1, state.ordersLeft);
        var keep = params.marginKeep - params.scarcityRelief * Math.max(0, 1.2 - scarcity);
        keep = Math.max(0.02, Math.min(0.95, keep));
        var bid = state.cost + (state.ceiling - state.cost) * keep;
        if (params.jitter) bid += (state.random() - 0.5) * params.jitter;
        return clampBid(bid, state);
      }
    };
  }

  var BOTS = [
    {
      id: 'sprint', name: 'Sprint', color: '#ffb02e',
      tagline: 'Bids keen and early on every order with decent margin.',
      bidForOrder: function (state) {
        if ((state.ceiling - state.cost) / state.size < 0.7) return null;
        return clampBid(state.cost + (state.ceiling - state.cost) * 0.55, state);
      }
    },
    {
      id: 'marge', name: 'Marge', color: '#ff5d8f',
      tagline: 'Bids just under the ceiling; only plays for real margin.',
      bidForOrder: function (state) {
        if (state.ceiling - state.cost < 5) return null;
        return clampBid(state.ceiling - 2, state);
      }
    },
    {
      id: 'taktik', name: 'Taktik', color: '#37d0a5',
      tagline: 'Guards capacity early, spends it late when rivals run dry.',
      bidForOrder: function (state) {
        var marginPerUnit = (state.ceiling - state.cost) / state.size;
        var late = state.ordersLeft <= 10;
        if (marginPerUnit < (late ? 0.2 : 0.9)) return null;
        var keep = late ? 0.3 : 0.62;
        // Capacity still full late in the playing: bid keener to use it up.
        if (state.capacity > state.ordersLeft * 1.5) keep -= 0.18;
        return clampBid(state.cost + (state.ceiling - state.cost) * keep, state);
      }
    },
    {
      id: 'zufall', name: 'Zufall-fix', color: '#8f7bff',
      tagline: 'Seeded pseudo-random bids — same seed, same bids, every time.',
      bidForOrder: function (state) {
        if (state.random() < 0.3) return null;
        return clampBid(state.cost + (state.ceiling - state.cost) * (0.35 + state.random() * 0.6), state);
      }
    },
    {
      id: 'sniper', name: 'Sniper', color: '#4cc3ff',
      tagline: 'Passes on thin orders, pounces when margin per unit is fat.',
      bidForOrder: function (state) {
        var marginPerUnit = (state.ceiling - state.cost) / state.size;
        if (marginPerUnit < 1.8) return null;
        return clampBid(state.cost + (state.ceiling - state.cost) * 0.45, state);
      }
    },
    makeTunedBot('ledger', 'Ledger', 'Steady accountant: keeps most of the margin, never chases.', '#e8e3d5',
      { minMarginPerUnit: 1.0, marginKeep: 0.62, scarcityRelief: 0.05, jitter: 0 })
  ];

  function botById(id) {
    for (var i = 0; i < BOTS.length; i++) if (BOTS[i].id === id) return BOTS[i];
    return null;
  }

  // ---- leaderboard: round-robin, every pair, both seat orders, fixed seed set ----------
  var LEAGUE_SEEDS = ['league-1', 'league-2', 'league-3', 'league-4', 'league-5'];
  function runLeaderboard(bots, seeds) {
    bots = bots || BOTS; seeds = seeds || LEAGUE_SEEDS;
    var table = {};
    bots.forEach(function (b) {
      table[b.id] = { id: b.id, name: b.name, color: b.color, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0 };
    });
    var duels = [];
    for (var i = 0; i < bots.length; i++) {
      for (var j = i + 1; j < bots.length; j++) {
        seeds.forEach(function (seed) {
          var log = runDuel(bots[i], bots[j], seed);
          duels.push(log);
          var x = table[bots[i].id], y = table[bots[j].id];
          x.played++; y.played++;
          x.scoreFor += log.totalX; y.scoreFor += log.totalY;
          if (log.winner === bots[i].id) { x.wins++; y.losses++; x.points += 3; }
          else if (log.winner === bots[j].id) { y.wins++; x.losses++; y.points += 3; }
          else { x.draws++; y.draws++; x.points += 1; y.points += 1; }
        });
      }
    }
    var rows = Object.keys(table).map(function (k) {
      var r = table[k];
      r.averageScore = r.played ? r.scoreFor / r.played : 0;
      return r;
    }).sort(function (a, b) {
      return b.points - a.points || b.averageScore - a.averageScore || a.name.localeCompare(b.name);
    });
    return { rows: rows, duels: duels, seeds: seeds };
  }

  // ---- version comparison ----------------------------------------------------------------
  // Version X and version Y face the same three opponents on the same seeds.
  // Returns per-opponent totals plus every order whose outcome changed.
  function compareBotVersions(versionX, versionY, opponents, seeds) {
    var changed = [];
    var perOpponent = opponents.map(function (opponent) {
      var totals = { opponent: opponent.id, opponentName: opponent.name, xFor: 0, xAgainst: 0, yFor: 0, yAgainst: 0, xWins: 0, yWins: 0, draws: 0 };
      seeds.forEach(function (seed) {
        var logX = runDuel(versionX, opponent, seed);
        var logY = runDuel(versionY, opponent, seed);
        totals.xFor += logX.totalX; totals.xAgainst += logX.totalY;
        totals.yFor += logY.totalX; totals.yAgainst += logY.totalY;
        if (logX.winner === versionX.id) totals.xWins++;
        if (logY.winner === versionY.id) totals.yWins++;
        for (var p = 0; p < 2; p++) {
          for (var e = 0; e < ORDERS_PER_DUEL; e++) {
            var a = logX.playings[p].entries[e];
            var b = logY.playings[p].entries[e];
            // The version bot sits in Seat A in playing 1, Seat B in playing 2.
            var aEarned = p === 0 ? a.earnedA : a.earnedB;
            var bEarned = p === 0 ? b.earnedA : b.earnedB;
            var aWon = a.winner === (p === 0 ? 'A' : 'B');
            var bWon = b.winner === (p === 0 ? 'A' : 'B');
            if (aWon !== bWon || aEarned !== bEarned) {
              changed.push({
                opponent: opponent.name, seed: seed, playing: p + 1, order: e + 1,
                size: a.size, ceiling: a.ceiling,
                xBid: p === 0 ? a.bidA : a.bidB, yBid: p === 0 ? b.bidA : b.bidB,
                xEarned: aEarned, yEarned: bEarned
              });
            }
          }
        }
      });
      return totals;
    });
    return { perOpponent: perOpponent, changedOrders: changed, seeds: seeds };
  }

  // ---- duel log export / import -------------------------------------------------------------
  function exportDuelLogJson(log) {
    return JSON.stringify(log, null, 2);
  }

  function importDuelLogJson(text) {
    var log = JSON.parse(text);
    if (!log || log.format !== 'botarena-duel/v1') throw new Error('Not a botarena-duel/v1 log.');
    if (!Array.isArray(log.playings) || log.playings.length !== 2) throw new Error('Log must hold exactly two playings.');
    log.playings.forEach(function (playing) {
      if (!Array.isArray(playing.entries) || playing.entries.length !== ORDERS_PER_DUEL) {
        throw new Error('Each playing must hold exactly 30 orders.');
      }
    });
    var recomputed = duelLogHash({ seed: log.seed, botX: log.botX, botY: log.botY, playings: log.playings, totalX: log.totalX, totalY: log.totalY });
    log.hashVerified = recomputed === log.hash;
    return log;
  }

  global.BotArenaEngine = {
    ORDERS_PER_DUEL: ORDERS_PER_DUEL,
    START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT,
    BOTS: BOTS,
    LEAGUE_SEEDS: LEAGUE_SEEDS,
    botById: botById,
    makeTunedBot: makeTunedBot,
    generateOrders: generateOrders,
    validateBid: validateBid,
    runPlaying: runPlaying,
    runDuel: runDuel,
    runLeaderboard: runLeaderboard,
    compareBotVersions: compareBotVersions,
    exportDuelLogJson: exportDuelLogJson,
    importDuelLogJson: importDuelLogJson,
    duelLogHash: duelLogHash
  };
})(typeof window !== 'undefined' ? window : globalThis);
