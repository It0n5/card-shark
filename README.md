# card-shark

**Card Shark** is poker and blackjack against computer opponents, in one HTML file. Four poker variants, three blackjack modes, a card-counting trainer, and a set of illustrated characters to play against. Opponents use a built-in strategy, or a local [Ollama](https://ollama.com) model if you connect one.

![A hand of Texas Hold'em on the flop against five opponents](docs/screenshot.jpg)

## Games

| Game | Details |
|---|---|
| **Texas Hold'em** | Six-handed, no-limit, blinds that rise every ten hands |
| **Omaha** | Four hole cards; a hand must use exactly two of them |
| **5-Card Draw** | One draw of up to three cards |
| **7-Card Stud** | Ante, two cards down, four up, one down; the best hand showing acts first |
| **Blackjack, Classic** | One hand against the dealer |
| **Blackjack, Multi-Hand** | Three hands at once |
| **Blackjack, Tournament** | You and three opponents start with the same chips; most chips after 15 hands wins a prize |

Poker follows table-stakes rules: side pots when a player is all-in for less, split pots on ties, and uncalled bets returned.

Blackjack uses six decks. The dealer stands on soft 17, blackjack pays 3 to 2, you can double after a split and split up to three times, and surrender and insurance are offered.

![Seven-card stud: each opponent shows their face-up cards](docs/stud.jpg)

## Also in the box

- **Count trainer.** Turn on **Count** in the menu to see the Hi-Lo running count, true count and an estimated edge while you play blackjack, with a note when the count calls for a play that differs from basic strategy.
- **University.** Ten short lessons on poker and blackjack strategy.
- **Customising.** Five table themes, card styles, chip sets, and an interface size control.
- **Progress.** Bankroll, statistics and settings are saved in the browser. Export them to a file and import them on another computer from **Save**.

## Run it

Download `index.html` and open it in a browser. To host it, turn on GitHub Pages for this repository (Settings → Pages → deploy from the `main` branch).

Use a desktop browser with a window at least about 1200 pixels wide. The page loads three display fonts from Google Fonts and falls back to system fonts when offline; everything else, including the artwork, is inside the file.

### Controls

Every control works with the mouse, and with Tab and Enter. During a poker hand, `F` folds, `C` checks or calls, `R` bets or raises the amount on the slider, and `A` goes all-in.

## Opponents driven by a local model (optional)

1. Install Ollama and pull a model, for example `ollama pull llama3.1:8b`.
2. In the game, open **AI Setup**, enter the endpoint and model, press **Test Connection**, tick **Let this model play the opponents**, and save.

A page opened straight from disk is not on Ollama's default list of allowed origins. The simplest fix is to serve the folder locally and open it from there:

```
python3 -m http.server 8000
# then open http://localhost:8000
```

Alternatively, set `OLLAMA_ORIGINS` to allow the page's origin. If the model cannot be reached, or answers with a move that is not legal, the built-in strategy plays instead, so a game never stalls.

## Tests

The rules are tested without a browser. The tests load the game code out of `index.html` and run it in Node:

```
npm test
```

They need Node 18 or later and no packages. They cover:

- the hand evaluator, compared against a second, independent implementation on thousands of random hands
- several thousand complete hands of each poker variant under random play, checking after every hand that no chips were created or lost
- specific situations: blinds and betting order, side pots, split pots with an odd chip, uncalled bets, and illegal answers from a model
- blackjack payouts for every outcome, with the result of each hand worked out a second time from the cards
- a long run of basic strategy, which should lose roughly half a percent of the money bet

## Play money only

Card Shark uses play chips. It has no real-money features and is not a gambling product.

## License

[MIT](LICENSE)
