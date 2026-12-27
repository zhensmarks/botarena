// BotArena engine tests — run: node tests/engine.test.cjs
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sandbox = { console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'game', 'duel-engine.js'), 'utf8'), sandbox);
const E = sandbox.BotArenaEngine;

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('ok -', name);
}

test('orders: 30 per duel, size 1-5, ceiling 8-28', () => {
  for (const seed of ['a', 'arena-42', 'league-3', 'xyz']) {
    const orders = E.generateOrders(seed);
    assert.strictEqual(orders.length, 30);
    for (const o of orders) {
      assert.ok(o.size >= 1 && o.size <= 5, 'size range');
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28, 'ceiling range');
    }
  }
});

test('determinism: same seed + bots = identical log and hash', () => {
  const a = E.runDuel(E.botById('taktik'), E.botById('zufall'), 'arena-42');
  const b = E.runDuel(E.botById('taktik'), E.botById('zufall'), 'arena-42');
  assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
  assert.strictEqual(a.hash, b.hash);
  assert.match(a.hash, /^[0-9a-f]{12}$/);
});

test('different seed gives a different order sequence', () => {
  assert.notStrictEqual(
    JSON.stringify(E.generateOrders('seed-1')),
    JSON.stringify(E.generateOrders('seed-2')));
});

test('seat swap: playing 2 mirrors playing 1 seats, same orders', () => {
  const log = E.runDuel(E.botById('sprint'), E.botById('marge'), 'swap-1');
  assert.strictEqual(log.playings[0].seatA, 'sprint');
  assert.strictEqual(log.playings[1].seatA, 'marge');
  assert.strictEqual(log.playings[0].seatB, log.playings[1].seatA);
  for (let i = 0; i < 30; i++) {
    assert.strictEqual(log.playings[0].entries[i].size, log.playings[1].entries[i].size);
    assert.strictEqual(log.playings[0].entries[i].ceiling, log.playings[1].entries[i].ceiling);
  }
});

test('bid validation rules', () => {
  assert.strictEqual(E.validateBid(9, 3, 20, 24).valid, false, 'bid at cost');
  assert.strictEqual(E.validateBid(8, 3, 20, 24).valid, false, 'bid below cost');
  assert.strictEqual(E.validateBid(21, 3, 20, 24).valid, false, 'above ceiling');
  assert.strictEqual(E.validateBid(10, 3, 20, 2).valid, false, 'not enough capacity');
  assert.strictEqual(E.validateBid(null, 3, 20, 24).valid, false, 'pass');
  assert.strictEqual(E.validateBid(10.5, 3, 20, 24).valid, false, 'non-integer');
  assert.strictEqual(E.validateBid(10, 3, 20, 24).valid, true, 'cost + 1');
  assert.strictEqual(E.validateBid(20, 3, 20, 24).valid, true, 'at ceiling');
});

test('equal bids go to Seat A (fixed seat priority)', () => {
  const twin = (id) => ({ id, name: id, bidForOrder: (s) => (s.capacity >= s.size && s.ceiling > s.cost ? s.cost + 2 : null) });
  const orders = [{ size: 2, ceiling: 20 }];
  const playing = E.runPlaying(orders, twin('one'), twin('two'), 'tie', 1);
  assert.strictEqual(playing.entries[0].winner, 'A');
  assert.match(playing.entries[0].why, /seat priority/);
});

test('no valid bid: order goes to nobody', () => {
  const passer = (id) => ({ id, name: id, bidForOrder: () => null });
  const playing = E.runPlaying([{ size: 5, ceiling: 8 }], passer('p1'), passer('p2'), 'none', 1);
  assert.strictEqual(playing.entries[0].winner, null);
  assert.strictEqual(playing.scoreA + playing.scoreB, 0);
});

test('winner spends capacity and earns bid - cost', () => {
  const log = E.runDuel(E.botById('sprint'), E.botById('ledger'), 'earn-1');
  for (const playing of log.playings) {
    let capA = 24, capB = 24, scoreA = 0, scoreB = 0;
    for (const e of playing.entries) {
      if (e.winner === 'A') { capA -= e.size; scoreA += e.bidA - e.cost; assert.strictEqual(e.earnedA, e.bidA - e.cost); }
      if (e.winner === 'B') { capB -= e.size; scoreB += e.bidB - e.cost; assert.strictEqual(e.earnedB, e.bidB - e.cost); }
      assert.strictEqual(e.capacityA, capA);
      assert.strictEqual(e.capacityB, capB);
      assert.strictEqual(e.scoreA, scoreA);
      assert.strictEqual(e.scoreB, scoreB);
      assert.ok(capA >= 0 && capB >= 0, 'capacity never negative');
    }
  }
  assert.strictEqual(log.totalX, log.playings[0].scoreA + log.playings[1].scoreB);
  assert.strictEqual(log.totalY, log.playings[0].scoreB + log.playings[1].scoreA);
});

test('all built-in bots only ever bid validly or pass', () => {
  for (const bot of E.BOTS) {
    for (const seed of E.LEAGUE_SEEDS) {
      const log = E.runDuel(bot, E.botById('taktik'), seed);
      for (const playing of log.playings) {
        for (const e of playing.entries) {
          const mine = playing.seatA === bot.id ? e.validA : e.validB;
          const bid = playing.seatA === bot.id ? e.bidA : e.bidB;
          assert.ok(bid === null || mine, bot.id + ' bid invalidly: ' + bid);
        }
      }
    }
  }
});

test('leaderboard: round-robin arithmetic', () => {
  const league = E.runLeaderboard();
  assert.strictEqual(league.rows.length, E.BOTS.length);
  const pairs = (E.BOTS.length * (E.BOTS.length - 1)) / 2;
  assert.strictEqual(league.duels.length, pairs * E.LEAGUE_SEEDS.length);
  for (const row of league.rows) {
    assert.strictEqual(row.played, (E.BOTS.length - 1) * E.LEAGUE_SEEDS.length);
    assert.strictEqual(row.wins + row.draws + row.losses, row.played);
    assert.strictEqual(row.points, 3 * row.wins + row.draws);
    assert.ok(Math.abs(row.averageScore - row.scoreFor / row.played) < 1e-9);
  }
  for (let i = 1; i < league.rows.length; i++) {
    assert.ok(league.rows[i - 1].points >= league.rows[i].points, 'sorted by points');
  }
});

test('version comparison: same opponents/seeds, changed orders listed', () => {
  const opponents = [E.botById('sprint'), E.botById('marge'), E.botById('zufall')];
  const result = E.compareBotVersions(E.botById('taktik'), E.botById('ledger'), opponents, ['cmp-1', 'cmp-2']);
  assert.strictEqual(result.perOpponent.length, 3);
  for (const row of result.perOpponent) {
    assert.ok(row.xFor >= 0 && row.yFor >= 0);
  }
  for (const c of result.changedOrders) {
    assert.ok(c.order >= 1 && c.order <= 30);
    assert.ok(c.xEarned !== c.yEarned || c.xBid !== c.yBid);
  }
  const identical = E.compareBotVersions(E.botById('taktik'), E.botById('taktik'), opponents, ['cmp-1']);
  assert.strictEqual(identical.changedOrders.length, 0, 'same version changes nothing');
});

test('export/import round-trip verifies hash; tampering is caught', () => {
  const log = E.runDuel(E.botById('sniper'), E.botById('marge'), 'json-1');
  const back = E.importDuelLogJson(E.exportDuelLogJson(log));
  assert.strictEqual(back.hash, log.hash);
  assert.strictEqual(back.hashVerified, true);
  const tampered = JSON.parse(E.exportDuelLogJson(log));
  tampered.playings[0].entries[0].bidA = 999;
  assert.strictEqual(E.importDuelLogJson(JSON.stringify(tampered)).hashVerified, false);
  assert.throws(() => E.importDuelLogJson('{"format":"nope"}'));
});

console.log('\n' + passed + ' tests passed');
