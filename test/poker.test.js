const { load } = require('./harness');
const file = process.argv[2] || require('path').join(__dirname, '..', 'index.html');
const { run, ctx } = load(file);
const assert = require('assert');
let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

// ---------- 1. hand evaluator against an independent implementation ----------
function refScore(cards) { // cards: [{value,suit}] exactly 5 -> comparable array
  const v = cards.map(c => c.value).sort((a, b) => b - a);
  const flush = cards.every(c => c.suit === cards[0].suit);
  const uniq = [...new Set(v)];
  let straightHigh = 0;
  if (uniq.length === 5) { if (v[0] - v[4] === 4) straightHigh = v[0]; else if (v.join() === '14,5,4,3,2') straightHigh = 5; }
  const cnt = {}; v.forEach(x => cnt[x] = (cnt[x] || 0) + 1);
  const groups = Object.entries(cnt).map(([x, n]) => [n, +x]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const shape = groups.map(g => g[0]).join('');
  const order = groups.map(g => g[1]);
  if (flush && straightHigh) return [8, straightHigh];
  if (shape === '41') return [7, ...order];
  if (shape === '32') return [6, ...order];
  if (flush) return [5, ...v];
  if (straightHigh) return [4, straightHigh];
  if (shape === '311') return [3, ...order];
  if (shape === '221') return [2, ...order];
  if (shape === '2111') return [1, ...order];
  return [0, ...v];
}
const cmpArr = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return Math.sign(d); } return 0; };
function combos(arr, k) { if (!k) return [[]]; if (arr.length < k) return []; const [f, ...r] = arr; return [...combos(r, k - 1).map(c => [f, ...c]), ...combos(r, k)]; }
const refBest = cards => combos(cards, 5).map(refScore).sort(cmpArr).pop();
const HE = run('HandEvaluator'), createDeck = run('createDeck');
const deal = n => { const d = createDeck(); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d.slice(0, n); };
let evalChecks = 0;
for (let t = 0; t < 6000; t++) {
  const size = t % 3 === 0 ? 5 : 7;
  const cards = deal(size * 2), a = cards.slice(0, size), b = cards.slice(size);
  const got = Math.sign(HE.compare(HE.evaluate(a), HE.evaluate(b)));
  const want = cmpArr(refBest(a), refBest(b));
  assert.strictEqual(got, want, `evaluator disagrees on ${a.map(c => c.id)} vs ${b.map(c => c.id)}`);
  const rankGot = Math.min(HE.evaluate(a).rank, 8); // royal flush is a straight flush in the reference
  assert.strictEqual(rankGot, refBest(a)[0], `rank wrong for ${a.map(c => c.id)}`);
  evalChecks++;
}
// forced rare hands, including ties
const C = (s) => s.split(' ').map(x => { const suit = { c: 'clubs', s: 'spades', h: 'hearts', d: 'diamonds' }[x.slice(-1)]; return createDeck().find(c => c.suit === suit && c.rank === x.slice(0, -1)); });
const rankOf = s => HE.evaluate(C(s)).rank;
assert.deepStrictEqual(['As Ks Qs Js 10s', '9h 8h 7h 6h 5h', '5c 4c 3c 2c Ac', '9c 9s 9h 9d 2c', '8c 8s 8h 2d 2c', 'Ac 9c 7c 4c 2c', 'Ac 2d 3h 4s 5c', '7c 7s 7h Kd 2c', '7c 7s Kh Kd 2c', '7c 7s 3h Kd 2c', 'Ac 9s 7h 4d 2c'].map(rankOf), [9, 8, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
assert.strictEqual(HE.compare(HE.evaluate(C('Ac 2d 3h 4s 5c')), HE.evaluate(C('2c 3d 4h 5s 6c'))) < 0, true, 'wheel loses to six-high straight');
assert.strictEqual(HE.compare(HE.evaluate(C('Ac Kd 7h 7s 2c')), HE.evaluate(C('Ah Ks 7d 7c 2d'))), 0, 'identical ranks tie');
assert.strictEqual(HE.compare(HE.evaluate(C('Kc Kd 7h 7s Ac')), HE.evaluate(C('Kh Ks 7d 7c Qd'))) > 0, true, 'kicker decides two pair');
// Omaha must use exactly two hole cards: four spades in hand and one on the board is not a flush
assert.strictEqual(HE.evaluateOmaha(C('As Ks Qs Js'), C('2s 7d 8h 3c 9d')).rank < 5, true);
assert.strictEqual(HE.evaluateOmaha(C('As Ks 2d 3d'), C('2s 7s 8s 3c 9d')).rank, 5);

// ---------- 2. whole games with random play: chips must be conserved ----------
function fakeUI(policy) {
  return { _exitRequested: false, renderPokerTable() {}, async showGameOver() {},
    async getPlayerAction(p, legal, toCall, game) {
      assert(legal.length > 0, 'no legal actions');
      assert(!(toCall > 0 && legal.includes('check')), 'check offered while facing a bet');
      assert(!(toCall === 0 && legal.includes('fold')), 'fold offered with nothing to call');
      if (legal.includes('raise')) assert(p.chips + p.bet > game.currentBet + game.minRaise);
      return policy(p, legal, toCall, game);
    },
    async getDrawSelection(p) { return p.hand.slice(0, Math.floor(rnd() * 4)); } };
}
const randomPolicy = (p, legal, toCall, game) => {
  const a = legal[Math.floor(rnd() * legal.length)];
  if (rnd() < 0.5 && legal.includes('call')) return { action: 'call' };
  if (rnd() < 0.5 && legal.includes('check')) return { action: 'check' };
  return { action: a, raiseTo: game.currentBet + game.minRaise + Math.floor(rnd() * 8) * 25 };
};
const stationPolicy = (p, legal) => ({ action: legal.includes('check') ? 'check' : legal.includes('call') ? 'call' : 'allin' });

async function simulate(variant, games, policy) {
  const PokerGame = run('PokerGame'), SaveSystem = run('SaveSystem');
  let hands = 0, showdowns = 0, splits = 0, sidePots = 0, preflopChecksFacingBlind = 0, maxPlayersAllIn = 0;
  for (let g = 0; g < games; g++) {
    const save = SaveSystem.getDefault(); save.bankroll = 2000 + Math.floor(rnd() * 8) * 500;
    const game = new PokerGame(variant, save);
    for (const p of game.players) if (p.type === 'ai') p.chips = 500 + Math.floor(rnd() * 12) * 500; // uneven stacks force side pots
    const ui = fakeUI(policy);
    const total = () => game.players.reduce((s, p) => s + p.chips, 0);
    const start = total();
    const origPlay = game.playHand.bind(game);
    const origPots = game._buildPots.bind(game);
    game._buildPots = () => { const pots = origPots(); assert.strictEqual(pots.reduce((s, x) => s + x.amount, 0), game.pot, 'pots do not add up to the pot'); if (pots.filter(x => x.eligible.length > 1).length > 1) sidePots++; return pots; };
    game.playHand = async (u) => {
      const before = total();
      await Promise.race([origPlay(u), new Promise((_, rej) => setTimeout(() => rej(new Error('hand did not finish: ' + variant)), 4000))]);
      hands++;
      assert.strictEqual(game.pot, 0, 'pot not paid out');
      assert.strictEqual(total(), before, `chips not conserved in ${variant}: ${before} -> ${total()}\n` + ctx.__log.join('\n'));
      for (const p of game.players) { assert(p.chips >= 0 && Number.isInteger(p.chips), 'bad chip count ' + p.chips); }
      if (ctx.__log.some(l => l.includes('Showdown'))) showdowns++;
      if (ctx.__log.some(l => l.startsWith('!! ') && l.includes(' · '))) splits++;
      if (variant === 'stud7') { for (const p of game.players) if (p.hand.length === 7) assert.strictEqual(p.up.size, 4, 'stud shows four cards'); }
      if (variant === 'holdem' || variant === 'omaha') { const i = ctx.__log.findIndex(l => l.includes('Flop')); const pre = i < 0 ? ctx.__log : ctx.__log.slice(0, i); const firstAct = pre.find(l => / (checks|calls|folds|raises|is ALL IN)/.test(l)); if (firstAct && / checks/.test(firstAct)) preflopChecksFacingBlind++; }
      if (hands % 25 === 0) u._exitRequested = hands > 0 && game.handNum >= 40;
    };
    await game.run(ui);
    assert.strictEqual(total(), start, 'chips changed over the session');
    assert.strictEqual(save.bankroll, game.players[0].chips, 'bankroll saved');
  }
  return { variant, hands, showdowns, splits, sidePots, preflopChecksFacingBlind };
}

// ---------- 3. specific situations ----------
async function scenarios() {
  const PokerGame = run('PokerGame'), SaveSystem = run('SaveSystem');
  // (a) side pots: a short all-in winner takes only the main pot
  const save = SaveSystem.getDefault(); const g = new PokerGame('holdem', save);
  g.players.length = 3; g.numPlayers = 3; g.dealerIdx = 0;
  const [A, B, Cc] = g.players;
  g.community = C('2c 7d 9h Jc 3s');
  A.hand = C('As Ah'); B.hand = C('Ks Kh'); Cc.hand = C('Qs Qh');
  A.chips = 0; A.totalBet = 100; A.allIn = true; B.chips = 400; B.totalBet = 600; Cc.chips = 900; Cc.totalBet = 600;
  for (const p of g.players) { p.folded = false; p.up = new Set(); }
  g.pot = 1300;
  await g._showdown({ renderPokerTable() {}, _exitRequested: false });
  assert.deepStrictEqual([A.chips, B.chips, Cc.chips], [300, 1400, 900], 'main pot to the aces, side pot to the kings');
  // (b) split pot with an odd chip
  const g2 = new PokerGame('holdem', SaveSystem.getDefault()); g2.players.length = 3; g2.numPlayers = 3; g2.dealerIdx = 2;
  const [X, Y, Z] = g2.players; g2.community = C('Ac Kd Qh Js 10c');
  X.hand = C('2c 3d'); Y.hand = C('4c 5d'); Z.hand = C('6c 7d');
  for (const p of g2.players) { p.folded = false; p.chips = 0; p.totalBet = 25; p.up = new Set(); } Z.folded = true; g2.pot = 75;
  await g2._showdown({ renderPokerTable() {}, _exitRequested: false });
  assert.deepStrictEqual([X.chips, Y.chips, Z.chips], [38, 37, 0], 'board plays: pot split, odd chip to the seat left of the dealer');
  // (c) uncalled bet comes back
  const g3 = new PokerGame('holdem', SaveSystem.getDefault()); g3.players.length = 2; g3.numPlayers = 2; g3.dealerIdx = 0;
  const [P, Q] = g3.players; g3.community = C('2c 7d 9h Jc 3s'); P.hand = C('As Ah'); Q.hand = C('Ks Kh');
  P.chips = 0; P.totalBet = 300; P.folded = false; Q.chips = 700; Q.totalBet = 1000; Q.folded = false; g3.pot = 1300;
  await g3._showdown({ renderPokerTable() {}, _exitRequested: false });
  assert.deepStrictEqual([P.chips, Q.chips], [600, 1400], 'short stack doubles up, the extra 700 goes back');
  // (d) before the flop the first player must call, raise or fold, and the big blind gets the last word
  const g4 = new PokerGame('holdem', SaveSystem.getDefault()); const seen = [];
  for (const p of g4.players) if (p.bot) p.bot.decide = (c) => { seen.push({ who: p.id, toCall: c.toCall, legal: c.legalActions.slice(), street: c.community.length }); return { action: c.toCall ? 'call' : 'check' }; };
  g4.dealerIdx = 2; // seats 3 and 4 post the blinds, seat 5 is first to act, the human (seat 0) follows
  let humanTurns = 0;
  const ui4 = { _exitRequested: false, renderPokerTable() {}, async getPlayerAction(p, legal, toCall) { humanTurns++; if (g4.community.length === 0) { assert.strictEqual(toCall, 50); assert(!legal.includes('check')); } return { action: legal.includes('check') ? 'check' : 'call' }; }, async showGameOver() {} };
  await g4.playHand(ui4);
  const pre = seen.filter(x => x.street === 0);
  assert.strictEqual(pre[0].who, 5); assert.strictEqual(pre[0].toCall, 50); assert(!pre[0].legal.includes('check'));
  const sb = pre.find(x => x.who === 3), bb = pre.find(x => x.who === 4);
  assert.strictEqual(sb.toCall, 25, 'small blind completes'); assert.strictEqual(bb.toCall, 0, 'big blind has the option'); assert(bb.legal.includes('raise'));
  assert.strictEqual(pre[pre.length - 1].who, 4, 'big blind acts last before the flop');
  assert.strictEqual(seen.filter(x => x.street === 3)[0].who, 3, 'small blind acts first after the flop');
  // (e) a raise reopens the betting for everyone else, exactly once
  const g5 = new PokerGame('holdem', SaveSystem.getDefault()); const acts = [];
  for (const p of g5.players) if (p.bot) p.bot.decide = (c) => { acts.push(p.id); return { action: c.toCall ? 'call' : 'check' }; };
  g5.dealerIdx = 2; let raised = false;
  await g5.playHand({ _exitRequested: false, renderPokerTable() {}, async showGameOver() {}, async getPlayerAction(p, legal, toCall) { acts.push(0); if (!raised && g5.community.length === 0) { raised = true; return { action: 'raise', raiseTo: 200 }; } return { action: legal.includes('check') ? 'check' : 'call' }; } });
  const firstStreet = acts.slice(0, acts.indexOf(3, 7) + 1);
  assert.deepStrictEqual(acts.slice(0, 7), [5, 0, 1, 2, 3, 4, 5], 'after the raise, action continues round to the player before the raiser');
  assert.strictEqual(g5.players.every(p => p.folded || p.totalBet >= 200), true);
  // (f) illegal bot answers are replaced by legal ones
  const g6 = new PokerGame('holdem', SaveSystem.getDefault()); const p6 = g6.players[1]; p6.chips = 30; g6.currentBet = 100; g6.minRaise = 100;
  assert.strictEqual(g6._executeAction(p6, { action: 'raise', amount: 500 }, 100, g6._getLegalActions(p6, 100)), 'allin'); assert.strictEqual(p6.chips, 0); assert.strictEqual(g6.currentBet, 100, 'short all-in does not raise the bet');
  const q6 = g6.players[2]; q6.chips = 1000;
  assert.strictEqual(g6._executeAction(q6, { action: 'check' }, 100, g6._getLegalActions(q6, 100)), 'fold');
  const r6 = g6.players[3]; r6.chips = 1000; r6.bet = 100;
  assert.strictEqual(g6._executeAction(r6, { action: 'fold' }, 0, g6._getLegalActions(r6, 0)), 'check');
  const s6 = g6.players[4]; s6.chips = 1000;
  assert.strictEqual(g6._executeAction(s6, { action: 'dance' }, 100, g6._getLegalActions(s6, 100)), 'fold');
  const t6 = g6.players[5]; t6.chips = 1000;
  assert.strictEqual(g6._executeAction(t6, { action: 'raise', amount: 1 }, 100, g6._getLegalActions(t6, 100)), 'raise'); assert.strictEqual(t6.bet, 200, 'a too-small raise becomes the minimum raise');
}

(async () => {
  await scenarios();
  const out = [];
  for (const v of ['holdem', 'omaha', 'draw5', 'stud7']) { out.push(await simulate(v, 40, randomPolicy)); out.push(await simulate(v, 15, stationPolicy)); }
  console.log('evaluator comparisons:', evalChecks);
  console.table(out);
  const total = out.reduce((s, o) => s + o.hands, 0);
  assert(out.every(o => o.hands > 20 && o.showdowns > 0), 'every variant reaches showdowns');
  assert(out.some(o => o.sidePots > 0), 'side pots were exercised');
  assert.strictEqual(out.reduce((s, o) => s + o.preflopChecksFacingBlind, 0), 0, 'nobody checks a blind before the flop');
  console.log('poker ok,', total, 'hands');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
