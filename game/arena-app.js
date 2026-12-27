// BotArena UI — arena, replay, leaderboard, version comparison, developer page.
// Every screen is driven by the real engine in duel-engine.js; nothing is hard-coded.
(function () {
  'use strict';
  var E = window.BotArenaEngine;
  var $ = function (id) { return document.getElementById(id); };
  var FACES = { sprint: '🏎️', marge: '💎', taktik: '🧠', zufall: '🎲', sniper: '🎯', ledger: '🧾', tuned: '🛠️' };

  var customBot = null; // tuned on the Developer page
  function allBots() { return customBot ? E.BOTS.concat([customBot]) : E.BOTS.slice(); }
  function findBot(id) {
    var bots = allBots();
    for (var i = 0; i < bots.length; i++) if (bots[i].id === id) return bots[i];
    return E.BOTS[0];
  }
  function botName(id) { var b = findBot(id); return b ? b.name : id; }
  function botColor(id) { var b = findBot(id); return b ? b.color : '#93a0bb'; }
  function botFace(id) { return FACES[id] || '🤖'; }
  function botTagline(id) { var b = findBot(id); return b ? b.tagline : ''; }

  function fillBotSelect(select, selectedId) {
    select.innerHTML = '';
    allBots().forEach(function (bot) {
      var opt = document.createElement('option');
      opt.value = bot.id; opt.textContent = botFace(bot.id) + ' ' + bot.name;
      if (bot.id === selectedId) opt.selected = true;
      select.appendChild(opt);
    });
  }

  // ---- shared duel stage rendering (arena + replay) --------------------------------
  function renderBotCard(el, botId, seatLabel, entry, side) {
    var bid = side === 'A' ? entry.bidA : entry.bidB;
    var valid = side === 'A' ? entry.validA : entry.validB;
    var earned = side === 'A' ? entry.earnedA : entry.earnedB;
    var capacity = side === 'A' ? entry.capacityA : entry.capacityB;
    var score = side === 'A' ? entry.scoreA : entry.scoreB;
    var won = entry.winner === side;
    el.className = 'bot-card' + (won ? ' winner' : (entry.winner ? ' loser' : ''));
    el.style.borderTop = '5px solid ' + botColor(botId);
    el.innerHTML =
      '<div class="bot-face">' + botFace(botId) + '</div>' +
      '<div class="bot-name" style="color:' + botColor(botId) + '">' + botName(botId) + '</div>' +
      '<div class="bot-seat">' + seatLabel + '</div>' +
      '<div class="bot-tagline">' + botTagline(botId) + '</div>' +
      '<div class="bot-bid' + (valid ? '' : ' invalid') + '">' +
        (bid === null ? 'PASS' : bid) + ' <small>' + (bid === null ? 'no bid' : (valid ? 'points bid' : 'invalid bid')) + '</small></div>' +
      '<div class="bot-earned">' + (won ? '🏆 wins the order · +' + earned + ' pts' : '&nbsp;') + '</div>' +
      '<div class="meter"><div class="meter-label"><span>Capacity left</span><span>' + capacity + ' / 24</span></div>' +
      '<div class="meter-bar"><div class="meter-fill" style="width:' + (capacity / 24 * 100) + '%;background:' + botColor(botId) + '"></div></div></div>' +
      '<div class="bot-score">' + score + ' <small>pts this playing</small></div>';
  }

  function renderOrderCard(el, log, playingIndex, entry) {
    var other = log.playings[1 - playingIndex];
    el.innerHTML =
      '<div class="order-kicker">Playing ' + (playingIndex + 1) + ' of 2 · seats ' +
        (playingIndex === 0 ? 'as drawn' : 'swapped') + '</div>' +
      '<div class="order-title">Order ' + entry.order + ' / 30 📦</div>' +
      '<div class="order-facts">' +
        '<div class="fact"><span>Needs</span><b>' + entry.size + '</b> capacity</div>' +
        '<div class="fact"><span>Ceiling</span><b>' + entry.ceiling + '</b> pts</div>' +
        '<div class="fact"><span>Cost</span><b>' + entry.cost + '</b> pts</div>' +
      '</div>' +
      '<div class="order-why"><span class="why-label">Why:</span> ' + entry.why + '.</div>' +
      '<div class="duel-total">Duel total so far — <b>' + botName(log.botX) + ' ' +
        (playingIndex === 0 ? entry.scoreA : other.scoreA + entry.scoreB) + '</b> : <b>' +
        (playingIndex === 0 ? entry.scoreB : other.scoreB + entry.scoreA) + ' ' + botName(log.botY) + '</b>' +
        (playingIndex === 1 ? ' · final ' + log.totalX + ' : ' + log.totalY : '') + '</div>';
  }

  function renderTimeline(el, log, cursor, onJump) {
    el.innerHTML = '';
    log.playings.forEach(function (playing, p) {
      var row = document.createElement('div');
      row.className = 'timeline-row';
      var label = document.createElement('span');
      label.className = 'timeline-label';
      label.textContent = 'Playing ' + (p + 1) + ' · ' + botName(playing.seatA) + ' in A';
      row.appendChild(label);
      playing.entries.forEach(function (entry, i) {
        var tick = document.createElement('span');
        var flat = p * 30 + i;
        tick.className = 'tick' + (entry.winner === 'A' ? ' won-a' : entry.winner === 'B' ? ' won-b' : '') +
          (flat === cursor ? ' current' : '');
        tick.textContent = entry.order;
        tick.title = 'Order ' + entry.order + ': ' + entry.why;
        tick.addEventListener('click', function () { onJump(flat); });
        row.appendChild(tick);
      });
      el.appendChild(row);
    });
  }

  // A transport walks the flat 60-order cursor (playing 1 then playing 2).
  function makeStage(ids) {
    var stage = { log: null, cursor: 0, timer: null };
    stage.render = function () {
      if (!stage.log) return;
      var p = stage.cursor < 30 ? 0 : 1;
      var entry = stage.log.playings[p].entries[stage.cursor % 30];
      var playing = stage.log.playings[p];
      renderBotCard($(ids.cardA), playing.seatA, 'Seat A · wins ties', entry, 'A');
      renderBotCard($(ids.cardB), playing.seatB, 'Seat B', entry, 'B');
      renderOrderCard($(ids.orderCard), stage.log, p, entry);
      renderTimeline($(ids.timeline), stage.log, stage.cursor, function (flat) {
        stage.pause(); stage.cursor = flat; stage.render();
      });
      $(ids.label).textContent = 'Order ' + (stage.cursor + 1) + ' of 60 · playing ' + (p + 1) +
        ' · ' + botName(stage.log.botX) + ' vs ' + botName(stage.log.botY);
      if (ids.seedHash) {
        $(ids.seedHash).textContent = 'seed “' + stage.log.seed + '” · log #' + stage.log.hash;
      }
    };
    stage.setLog = function (log, cursor) {
      stage.pause(); stage.log = log; stage.cursor = cursor || 0; stage.render();
    };
    stage.step = function (delta) {
      stage.cursor = Math.max(0, Math.min(59, stage.cursor + delta));
      stage.render();
    };
    stage.pause = function () {
      if (stage.timer) { clearInterval(stage.timer); stage.timer = null; $(ids.play).textContent = '▶ Play'; }
    };
    stage.togglePlay = function () {
      if (stage.timer) { stage.pause(); return; }
      if (stage.cursor >= 59) stage.cursor = 0;
      $(ids.play).textContent = '⏸ Pause';
      stage.timer = setInterval(function () {
        if (stage.cursor >= 59) { stage.pause(); return; }
        stage.step(1);
      }, 650);
    };
    $(ids.play).addEventListener('click', stage.togglePlay);
    $(ids.back).addEventListener('click', function () { stage.pause(); stage.step(-1); });
    $(ids.step).addEventListener('click', function () { stage.pause(); stage.step(1); });
    return stage;
  }

  var arena = makeStage({
    cardA: 'card-a', cardB: 'card-b', orderCard: 'order-card', timeline: 'timeline',
    label: 'transport-label', seedHash: 'arena-seed-hash',
    play: 'btn-play', back: 'btn-back', step: 'btn-step'
  });
  var replay = makeStage({
    cardA: 'replay-card-a', cardB: 'replay-card-b', orderCard: 'replay-order-card',
    timeline: 'replay-timeline', label: 'replay-transport-label', seedHash: null,
    play: 'btn-replay-play', back: 'btn-replay-back', step: 'btn-replay-step'
  });

  function showReplay(log, cursor) {
    replay.setLog(log, cursor);
    $('replay-seed').textContent = log.seed;
    $('replay-hash').textContent = '#' + log.hash;
    $('replay-verdict').innerHTML =
      (log.winner ? '🏆 ' + botName(log.winner) + ' wins ' + Math.max(log.totalX, log.totalY) + ' : ' + Math.min(log.totalX, log.totalY)
                  : 'Draw ' + log.totalX + ' : ' + log.totalY) +
      '<small>' + botName(log.botX) + ' vs ' + botName(log.botY) + ' · same seed always rebuilds this exact log</small>';
  }

  // ---- screens ---------------------------------------------------------------------
  function showScreen(name) {
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.remove('active'); });
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('active', t.dataset.screen === name); });
    $('screen-' + name).classList.add('active');
  }
  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.addEventListener('click', function () { showScreen(tab.dataset.screen); });
  });

  function refreshSelects() {
    fillBotSelect($('sel-bot-x'), $('sel-bot-x').value || 'taktik');
    fillBotSelect($('sel-bot-y'), $('sel-bot-y').value || 'ledger');
    fillBotSelect($('sel-replay-x'), $('sel-replay-x').value || 'taktik');
    fillBotSelect($('sel-replay-y'), $('sel-replay-y').value || 'ledger');
    fillBotSelect($('sel-ver-x'), $('sel-ver-x').value || 'taktik');
    fillBotSelect($('sel-ver-y'), $('sel-ver-y').value || 'ledger');
  }

  function runArenaDuel(cursor) {
    var log = E.runDuel(findBot($('sel-bot-x').value), findBot($('sel-bot-y').value), $('inp-seed').value.trim() || 'arena-42');
    arena.setLog(log, cursor || 0);
    return log;
  }
  $('btn-new-duel').addEventListener('click', function () { runArenaDuel(0); });
  $('btn-open-replay').addEventListener('click', function () {
    var log = E.runDuel(findBot($('sel-replay-x').value), findBot($('sel-replay-y').value), $('inp-replay-seed').value.trim() || 'arena-42');
    showReplay(log, 0);
  });

  // ---- leaderboard -------------------------------------------------------------------
  function runLeague() {
    var league = E.runLeaderboard(allBots(), E.LEAGUE_SEEDS);
    $('board-note').textContent = 'Every pair, both seat orders, seeds ' + E.LEAGUE_SEEDS.join(', ') +
      ' · ' + league.duels.length + ' duels · 3 pts a win, 1 a draw';
    var html = '<tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>Avg score</th><th>League pts</th></tr>';
    league.rows.forEach(function (row, i) {
      html += '<tr><td class="rank">' + (i + 1) + '</td>' +
        '<td class="bot-cell"><span class="bot-dot" style="background:' + row.color + '"></span>' +
        botFace(row.id) + ' ' + row.name + '</td>' +
        '<td>' + row.played + '</td><td>' + row.wins + '</td><td>' + row.draws + '</td><td>' + row.losses + '</td>' +
        '<td>' + row.averageScore.toFixed(1) + '</td><td class="points">' + row.points + '</td></tr>';
    });
    $('board-table').innerHTML = html;
    return league;
  }
  $('btn-run-league').addEventListener('click', runLeague);

  // ---- version comparison ---------------------------------------------------------------
  function runCompare() {
    var versionX = findBot($('sel-ver-x').value);
    var versionY = findBot($('sel-ver-y').value);
    var opponents = E.BOTS.filter(function (b) { return b.id !== versionX.id && b.id !== versionY.id; }).slice(0, 3);
    var seeds = $('inp-compare-seeds').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    if (!seeds.length) seeds = ['cmp-1'];
    var result = E.compareBotVersions(versionX, versionY, opponents, seeds);
    var html = '<tr><th>Opponent</th><th>' + versionX.name + ' (X)</th><th>' + versionY.name + ' (Y)</th><th>Δ score</th><th>Duels won X : Y</th></tr>';
    var totalDelta = 0;
    result.perOpponent.forEach(function (row) {
      var delta = row.yFor - row.xFor; totalDelta += delta;
      html += '<tr><td class="bot-cell">' + botFace(row.opponent) + ' ' + row.opponentName + '</td>' +
        '<td>' + row.xFor + ' : ' + row.xAgainst + '</td><td>' + row.yFor + ' : ' + row.yAgainst + '</td>' +
        '<td class="' + (delta > 0 ? 'delta-pos' : delta < 0 ? 'delta-neg' : '') + '">' + (delta > 0 ? '+' : '') + delta + '</td>' +
        '<td>' + row.xWins + ' : ' + row.yWins + '</td></tr>';
    });
    html += '<tr><td class="bot-cell">Total over ' + seeds.length + ' seeds</td><td></td><td></td>' +
      '<td class="' + (totalDelta > 0 ? 'delta-pos' : totalDelta < 0 ? 'delta-neg' : '') + '">' +
      (totalDelta > 0 ? '+' : '') + totalDelta + '</td><td></td></tr>';
    $('compare-table').innerHTML = html;
    $('changed-title').textContent = 'Orders where the result changed (' + result.changedOrders.length + ')';
    var rows = '<tr><th>Vs</th><th>Seed</th><th>Play</th><th>Order</th><th>Size/Ceil</th><th>X bid → earned</th><th>Y bid → earned</th></tr>';
    result.changedOrders.slice(0, 60).forEach(function (c) {
      rows += '<tr><td>' + c.opponent + '</td><td>' + c.seed + '</td><td>' + c.playing + '</td><td>' + c.order + '</td>' +
        '<td>' + c.size + ' / ' + c.ceiling + '</td>' +
        '<td>' + (c.xBid === null ? 'pass' : c.xBid) + ' → ' + c.xEarned + '</td>' +
        '<td>' + (c.yBid === null ? 'pass' : c.yBid) + ' → ' + c.yEarned + '</td></tr>';
    });
    $('changed-table').innerHTML = rows;
    return result;
  }
  $('btn-run-compare').addEventListener('click', runCompare);

  // ---- developer page ---------------------------------------------------------------------
  function tunedParams() {
    return {
      marginKeep: Number($('tune-keep').value) / 100,
      minMarginPerUnit: Number($('tune-min').value) / 10,
      scarcityRelief: Number($('tune-scarce').value) / 100,
      jitter: 0
    };
  }
  function refreshTuneOutputs() {
    $('tune-keep-out').textContent = $('tune-keep').value + '%';
    $('tune-min-out').textContent = (Number($('tune-min').value) / 10).toFixed(1);
    $('tune-scarce-out').textContent = $('tune-scarce').value + '%';
  }
  ['tune-keep', 'tune-min', 'tune-scarce'].forEach(function (id) {
    $(id).addEventListener('input', refreshTuneOutputs);
  });
  $('btn-tune-arena').addEventListener('click', function () {
    customBot = E.makeTunedBot('tuned', 'Tuned', 'Your Developer-page tuning, live in the arena.', '#37d0a5', tunedParams());
    refreshSelects();
    $('sel-bot-x').value = 'tuned';
    showScreen('arena');
    runArenaDuel(0);
  });
  $('btn-export-log').addEventListener('click', function () {
    var log = arena.log || runArenaDuel(0);
    $('log-json').value = E.exportDuelLogJson(log);
    $('log-status').textContent = 'Exported duel #' + log.hash + ' (' + botName(log.botX) + ' vs ' + botName(log.botY) + ', seed “' + log.seed + '”).';
  });
  $('btn-import-log').addEventListener('click', function () {
    try {
      var log = E.importDuelLogJson($('log-json').value);
      $('log-status').textContent = 'Imported #' + log.hash + (log.hashVerified ? ' · hash verified ✓' : ' · hash does NOT match the log ⚠');
      showReplay(log, 0);
      showScreen('replay');
    } catch (err) {
      $('log-status').textContent = 'Import failed: ' + err.message;
    }
  });

  // ---- boot + screenshot staging -------------------------------------------------------------
  refreshSelects();
  refreshTuneOutputs();
  var params = new URLSearchParams(location.search);
  var shot = params.get('shot');
  if (shot === 'replay') {
    showScreen('replay');
    showReplay(E.runDuel(findBot('taktik'), findBot('ledger'), 'arena-42'), 43);
    runArenaDuel(7);
  } else if (shot === 'board') {
    showScreen('board'); runLeague(); runArenaDuel(7);
  } else if (shot === 'compare') {
    showScreen('compare'); runCompare(); runArenaDuel(7);
  } else {
    runArenaDuel(shot === 'arena' ? 7 : 0);
    showReplay(E.runDuel(findBot('taktik'), findBot('ledger'), 'arena-42'), 0);
    runLeague(); runCompare();
  }

  // Headless self-test: ?test=1 runs the engine checks and prints a verdict.
  if (params.get('test') === '1') {
    var lines = [], failures = 0;
    function check(name, ok) { lines.push((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failures++; }
    var a = E.runDuel(E.botById('taktik'), E.botById('sprint'), 'arena-42');
    var b = E.runDuel(E.botById('taktik'), E.botById('sprint'), 'arena-42');
    check('same seed, same log and hash', JSON.stringify(a) === JSON.stringify(b) && a.hash === b.hash);
    check('30 orders per playing, two playings', a.playings.length === 2 && a.playings.every(function (p) { return p.entries.length === 30; }));
    check('seats swapped in playing 2', a.playings[0].seatA === a.playings[1].seatB && a.playings[0].seatB === a.playings[1].seatA);
    check('order sizes 1-5, ceilings 8-28', a.orders.every(function (o) { return o.size >= 1 && o.size <= 5 && o.ceiling >= 8 && o.ceiling <= 28; }));
    check('bid validation: at cost invalid', !E.validateBid(9, 3, 20, 24).valid);
    check('bid validation: above ceiling invalid', !E.validateBid(21, 3, 20, 24).valid);
    check('bid validation: no capacity invalid', !E.validateBid(10, 3, 20, 2).valid);
    check('bid validation: cost+1 valid', E.validateBid(10, 3, 20, 24).valid);
    var league = E.runLeaderboard();
    check('leaderboard covers all bots', league.rows.length === E.BOTS.length);
    check('league points = 3W + D', league.rows.every(function (r) { return r.points === 3 * r.wins + r.draws; }));
    var cmp = E.compareBotVersions(E.botById('taktik'), E.botById('ledger'), E.BOTS.slice(0, 3), ['cmp-1']);
    check('comparison returns 3 opponents', cmp.perOpponent.length === 3);
    var roundTrip = E.importDuelLogJson(E.exportDuelLogJson(a));
    check('log export/import round-trip, hash verified', roundTrip.hash === a.hash && roundTrip.hashVerified);
    document.title = failures === 0 ? 'BOTARENA TEST PASS' : 'BOTARENA TEST FAIL';
    var pre = document.createElement('pre');
    pre.id = 'test-output';
    pre.textContent = lines.join('\n') + '\n' + (failures === 0 ? 'BOTARENA TEST PASS' : 'BOTARENA TEST FAIL ' + failures);
    document.body.appendChild(pre);
  }
})();
