const { load } = require('./harness'); const assert = require('assert');
const { run, ctx } = load(process.argv[2] || require('path').join(__dirname, '..', 'index.html'));
let seed = 987; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const BlackjackGame = run('BlackjackGame'), SaveSystem = run('SaveSystem'), BlackjackBot = run('BlackjackBot'), RULES = run('BJ_RULES'), TOURN = run('BJ_TOURNAMENT');
const value = cards => { let t = 0, a = 0; for (const c of cards) { if (c.rank === 'A') { a++; t += 11; } else t += Math.min(10, c.value); } while (t > 21 && a) { t -= 10; a--; } return t; };

function makeUI(policy, opts = {}) {
  return { _exitRequested: false, renderBJTable() {}, async showBJGameOver() {},
    async getBJBet(game, spots) { const max = Math.floor(Math.min(game.chips / spots, RULES.maxBet) / 10) * 10; if (max < RULES.minBet) return null; if (opts.hands && game.handNum > opts.hands) return null; return Math.min(max, opts.bet || 10 + 10 * Math.floor(rnd() * 20)); },
    async askInsurance(game, cost) { assert(cost > 0 && cost <= game.chips); return opts.insure ? rnd() < 0.5 : false; },
    async getBJAction(hand, canDouble, canSplit, canSurrender, game) {
      if (canDouble || canSplit) assert(game.chips >= hand.bet, 'offered a double or split the player cannot pay for');
      return policy(hand, canDouble, canSplit, canSurrender, game); } };
}
const randomPolicy = (h, d, s, r) => { const o = ['hit', 'stand']; if (d) o.push('double'); if (s) o.push('split', 'split'); if (r) o.push('surrender'); return o[Math.floor(rnd() * o.length)]; };
const basic = new BlackjackBot('victor');
const basicPolicy = (h, d, s, r, game) => basic.decide(h.cards, game.dealerHand[0], d, s, r, null);

async function session(mode, policy, opts) {
  const save = SaveSystem.getDefault(); save.bankroll = opts.bankroll || 5000;
  const game = new BlackjackGame(mode, save); const ui = makeUI(policy, opts);
  let hands = 0, wagered = 0, net = 0, naturals = 0, splits = 0, doubles = 0, insured = 0;
  const orig = game.playHand.bind(game);
  game.playHand = async u => {
    const before = game.chips, seatsBefore = game.seats.map(s => s.chips);
    const r = await orig(u);
    if (!game.playerHands.length) return r;
    hands++;
    // work the result out again from the cards alone
    const dealer = value(game.dealerHand), dealerBJ = game.dealerHand.length === 2 && dealer === 21;
    const expect = h => { const t = value(h.cards), nat = !h.fromSplit && h.cards.length === 2 && t === 21;
      if (h.surrendered) return -h.bet / 2; if (t > 21) return -h.bet; if (dealerBJ) return nat ? 0 : -h.bet; if (nat) return h.bet * 1.5; if (dealer > 21 || t > dealer) return h.bet; return t < dealer ? -h.bet : 0; };
    let want = 0;
    for (const h of game.playerHands) { const e = expect(h); assert.strictEqual(h.result, e, 'hand result'); want += e; wagered += h.bet; if (!h.fromSplit && h.cards.length === 2 && value(h.cards) === 21) naturals++; if (h.doubled) doubles++; }
    if (game.playerHands.some(h => h.fromSplit)) splits++;
    if (game.insurance) { insured++; want += dealerBJ ? game.insurance * 2 : -game.insurance; assert.strictEqual(game.dealerHand[0].rank, 'A'); }
    assert.strictEqual(game.chips - before, want, `chips moved by ${game.chips - before}, expected ${want}`);
    assert(game.chips >= 0, 'chips went negative');
    assert(game.playerHands.length <= RULES.maxSplits + game.config.spots, 'too many split hands');
    game.seats.forEach((s, i) => { if (s.hand) assert.strictEqual(s.chips - seatsBefore[i], expect(s.hand), 'opponent settled wrongly'); assert(s.chips >= 0); });
    if (dealer < 17 && game.dealerHand.length > 2) assert.fail('dealer stopped below 17');
    net += want;
    return r;
  };
  await game.run(ui);
  return { mode, hands, wagered, net, naturals, splits, doubles, insured, game, save };
}

(async () => {
  // 1. money is conserved under random play, in every mode
  for (const mode of ['classic', 'multihand']) {
    let hands = 0, splits = 0, doubles = 0, insured = 0;
    for (let i = 0; i < 60; i++) { const r = await session(mode, randomPolicy, { insure: true, hands: 150 }); hands += r.hands; splits += r.splits; doubles += r.doubles; insured += r.insured; }
    console.log(mode.padEnd(10), 'hands', hands, 'with a split', splits, 'doubled', doubles, 'insured', insured);
    assert(splits > 20 && doubles > 100 && insured > 20);
  }
  // 2. a win actually pays: bet 100, win → +100; natural → +150; loss → -100 (checked hand by hand above); spot checks here
  const save = SaveSystem.getDefault(); const g = new BlackjackGame('classic', save);
  const card = (rank, suit = 'spades') => run('createDeck')().find(c => c.rank === rank && c.suit === suit);
  const settle = (player, dealer, bet, flags = {}) => { save.bankroll = 1000 - bet; g.playerHands = [Object.assign(g._newHand(bet), { cards: player.map(r => card(r)) }, flags)]; g.dealerHand = dealer.map(r => card(r, 'hearts')); g.insurance = 0; g._settleBets(dealer.length === 2 && value(g.dealerHand) === 21); return save.bankroll - 1000; };
  assert.strictEqual(settle(['K', '9'], ['K', '8'], 100), 100);
  assert.strictEqual(settle(['K', '7'], ['K', '8'], 100), -100);
  assert.strictEqual(settle(['K', '8'], ['K', '8'], 100), 0);
  assert.strictEqual(settle(['A', 'K'], ['K', '8'], 100), 150);
  assert.strictEqual(settle(['A', 'K'], ['A', 'K'], 100), 0);
  assert.strictEqual(settle(['A', 'K'], ['K', '8'], 100, { fromSplit: true }), 100, '21 after a split pays even money');
  assert.strictEqual(settle(['K', '6'], ['K', '8'], 100, { surrendered: true }), -50);
  assert.strictEqual(settle(['K', '6', '9'], ['K', '6', '9'], 100), -100, 'a bust loses even when the dealer busts');
  // 3. basic strategy over many hands lands near the known house edge (about half a percent)
  let wagered = 0, net = 0, hands = 0;
  for (let i = 0; i < 400; i++) { const r = await session('classic', basicPolicy, { bet: 10, hands: 500, bankroll: 100000 }); wagered += r.wagered; net += r.net; hands += r.hands; }
  const edge = net / wagered * 100;
  console.log('basic strategy:', hands, 'hands, return', edge.toFixed(2) + '% of money bet');
  assert(edge > -1.6 && edge < 0.6, 'return is outside the plausible range: ' + edge);
  // 4. tournament: fixed length, bankroll untouched unless first place
  let wins = 0, played = 0;
  for (let i = 0; i < 300; i++) {
    const r = await session('tournament', basicPolicy, { bet: 100 + 100 * (i % 5), bankroll: 777 });
    const t = r.game.standings; assert(t, 'tournament finished with standings'); played++;
    assert(r.game.handNum <= TOURN.hands); assert.strictEqual(t.rows.length, 4);
    assert.strictEqual(r.save.bankroll, 777 + (t.won ? TOURN.prize : 0));
    assert.strictEqual(t.won, t.place === 1 && t.rows[0].chips > t.rows[1].chips);
    if (t.won) wins++;
  }
  console.log('tournaments:', played, 'won', wins);
  assert(wins > 20 && wins < 220, 'a tournament should be winnable but not a gift');
  console.log('blackjack ok');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
