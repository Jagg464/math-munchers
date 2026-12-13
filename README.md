# Math Munchers 2.0: Space Rangers

A bright, arcade-style math game for second and third graders. You fly a little rocket around a 6×5 field of
asteroids and munch the ones that match the **mission** at the top ("Munch SUMS that EQUAL 14",
"Munch MULTIPLES of 4", "Munch QUOTIENTS of 6" ...) while dodging Drones and Globers.
Short "Word Power" vocab cards and bonus word/spelling questions add a little reading between levels.

**It adapts to the player.** It starts with 2nd-grade math (add and subtract within 20, then 100, skip counting,
even/odd, tiny ×2 ×5 ×10 facts) and 2nd-grade words, then climbs to 3rd-grade multiplication and division within 100
and a stretch tier. If he struggles it eases off; if he is flying it steps up; and it keeps bringing back the facts and
words he missed. See "How the adaptive system works" below.

Built with **Phaser 3** (3.90) + **Vite** + plain JavaScript. All art and sound are generated in
code (Phaser Graphics textures + WebAudio), so there are no asset downloads.

## Run it

```bash
npm install
npm run dev        # dev server at http://localhost:5173 (also on your LAN IP, for a tablet)
```

Production build:

```bash
npm run build      # outputs static files to dist/
npm run preview    # serves dist/ at http://localhost:4173
npm run test:logic # quick no-browser tests of the math, difficulty and practice logic
```

`dist/` uses relative paths (`base: './'`), so you can drop it on any static host.
To play on a tablet, run `npm run dev` and open the "Network" URL Vite prints, on the same Wi-Fi.
Progress is saved per browser (localStorage), so use the same browser/device to keep the rank and practice spots.

## Controls

| Action | Keyboard | Touch / mouse |
| --- | --- | --- |
| Move | Arrow keys or W A S D | Tap a rock next to you, swipe on the field, or use the on-screen arrow pad |
| Munch | Space or Enter (a fresh press; holding the key does not repeat it) | The big **MUNCH!** button only (tap it) |
| Pause | P or Esc | PAUSE button |
| Finish and see your score | - | MENU button (asks "Finish and see your score?") |
| Sound on/off | M | SOUND button |
| Start a level | Space / Enter | Tap anywhere |
| Bonus question | 1, 2, 3 | Tap an answer |

## Gameplay

- **Mission**: the yellow banner says which asteroids to munch. "LEFT" shows how many are still out there.
- **Right munch**: sparkle burst, +100 points × your combo multiplier.
- **Combo**: right answers in a row raise the multiplier: x2 at 4 in a row, x3 at 7, up to x5.
- **Wrong munch**: the screen shakes and a friendly card shows the answer in big letters, for example
  "Oops! Here is the answer: **12 + 5 = 17**" plus a short reason ("12 + 5 = 17, not 10."). It stays about 3 seconds,
  or until you tap it (or press Space/Enter). Then that tile is replaced by a new rock, so the board stays playable.
  Nothing is lost except the combo. The miss is still saved for practice.
- **Munching is always deliberate.** Only the MUNCH! button, Space or Enter munches. Tapping rocks, tapping the rock you
  are on, swiping, sliding off the MUNCH! button, extra fingers and held keys never munch.
- **Enemies**: red **Drones** fly back and forth; green **Globers** chase (they only show up at higher ranks). Touching one is
  just a **bump**: the ship flickers and is knocked back one rock, the enemy zips away, and the combo resets. No score is lost.
- **No lives, no dying.** There is no game over. Play as long as you like, then press **MENU** and "YES, FINISH" to see the
  session summary (score, best, accuracy, practice spots). The best score is saved then.
- **Level clear**: munch every matching rock. You get a **time bonus** (faster = more) and +500 for a **perfect** level.
- **Between levels**: a Word Power card, and after every even level a bonus question
  ("Which word means ...?" or "Which spelling is right?", +250). Early on the words are 2nd-grade words
  (SUM, ADD, MORE, LESS, TOTAL, DIFFERENCE ...); later the 3rd-grade words (PRODUCT, FACTOR, QUOTIENT ...).

## How the adaptive system works

The game keeps a hidden **skill rating** (a decimal from 0 to 6). The whole number part is the **rank**:

| Rank | Grade | What shows up | Enemies (at the start of the rank) |
| --- | --- | --- | --- |
| 0 Starter | 2nd | add/subtract within 20, skip counting by 2/5/10, even/odd, more/less | 1 very slow drone |
| 1 Explorer | 2nd | add/subtract within 100, ×2 ×5 ×10 facts, skip counting, even/odd, compare | 1 slow drone |
| 2 Climber | 3rd | multiplication and division facts (tables to 6), multiples, "facts that equal", quotients | 1 drone, then a glober |
| 3 Ranger | 3rd | tables to 8, factors | 2 drones + 1 glober |
| 4 Captain | 3rd | tables to 10, all mission types | 3 drones + 2 globers |
| 5 Legend | stretch | bigger products up to 100 (×12 tables), everything mixed | 4 drones + 3 globers, fast |

How the rating moves:

- **Gentle start.** A brand-new player starts at rating 0 (Starter). Level 1 and level 2 never go above rank
  Explorer, so the first two levels are always 2nd-grade content, even for a returning player with a high rating.
- **A wrong munch or an enemy bump** lowers the rating by 0.3 **right away**, and enemies in that level step 15% slower for each one.
  After 2 of them one enemy flies away. A clean level (one that raises the rating the most) has no wrong munches and no bumps.
- **A cleared level** raises it: clean level +0.9 (+0.3 more if fast), accuracy of 85% or better with at most 1 mistake or bump +0.45,
  about 70-85% accuracy +0.3, anything rougher -0.2. That settles near the "edge of what he can do" (around 80% accuracy).
- **No big jumps.** The difficulty never rises by more than 1.5 between two levels.
- **Not punishing.** The rating is saved after every level and when a session is finished, and the next game starts **1.0 lower** than where the last one ended
  (never below Starter). So after a finished session, the next game warms up with easier levels and builds back up.
- Easier levels count for less: a clean level that was easier than his rating only raises it by 60% as much.

### Practice spots (light spaced repetition)

- Every **wrong munch** saves that fact (like `7×8`, `56÷7`, `13−6`; 7×8 and 8×7 count as the same fact).
  A correct but **slow** answer also counts as a small practice spot.
- Practice facts are mixed into new boards (up to 4 of 30 tiles, correct ones first so he gets chances to win) and
  the mission is sometimes picked to fit them (for example "facts that EQUAL 56"). The rest of each board is still fresh and known facts.
- A fact is **beaten** after 2 fast, correct munches in a row: the screen shows "★ You beat 7×8! ★", it is listed on the level-complete and game-over screens, and it leaves the practice list. A new miss brings it back.
- **Mission types** he misses a lot (say "quotients") are picked more often; types he gets right are picked normally.
- **Words**: a missed bonus word is asked again first at the next bonus round, until he gets it right twice.
- The start screen and game-over screen show a small **Practice spots** note.
- **PARENT: RESET** (bottom right of the start screen, with a confirm box) clears the rank and all practice data.
  The high score is kept.

### Where to tweak

Everything is in **`src/config.js`**, with comments:

- `TIERS` - the six ranks: which tile types appear, number limits, which missions each rank can use, number targets.
  Add, remove or reorder ranks here (the rank number is the position in the list).
- `ADAPT` - how fast the rating moves (`missDip`, `clean`, `fastBonus`, accuracy limits), how far the next game drops
  (`restartDrop`), the gentle-start caps (`warmupCaps`), what counts as a slow answer, how many correct munches beat a fact,
  and how many practice facts go on a board (`weakPerBoard`).
- `ENEMY` - at which rating drones and globers are added, their speed, and how much they ease after a mistake or bump.

Other places: mission types and tile generators in `src/logic/rules.js`, the vocabulary list (with a grade for each word) in
`src/logic/vocab.js`, and the saved-progress code in `src/logic/progress.js`.

## File structure

```
math-munchers/
├── index.html                 # page shell, full-screen canvas container
├── package.json               # scripts: dev / build / preview / test:logic
├── vite.config.js             # base './', LAN dev server, build settings
├── src/
│   ├── main.js                # Phaser game config (Scale.FIT, center) + scene list
│   ├── config.js              # canvas, grid, TIERS, ADAPT, ENEMY  (<- tune the game here)
│   ├── audio.js               # WebAudio sound effects (generated, no files)
│   ├── storage.js             # localStorage: high score, mute
│   ├── logic/
│   │   ├── rules.js           # tile generators, mission rules, explanations, board builder, replacement tiles
│   │   ├── levels.js          # effective difficulty, level config, mission choice, rating change
│   │   ├── progress.js        # saved rating, practice facts/rules/words, reset
│   │   └── vocab.js           # Word Power words (grade 2 and 3), misspellings, bonus questions
│   ├── ui/
│   │   ├── textures.js        # ship, asteroids, drone, glober, particles, stars (drawn in code)
│   │   ├── Starfield.js       # gradient sky, nebulas, 3-layer parallax stars
│   │   └── ui.js              # text, panel and button helpers
│   └── scenes/
│       ├── BootScene.js       # builds textures
│       ├── StartScene.js      # title, PLAY, HOW TO PLAY, high score, rank, practice spots, parent reset
│       ├── GameScene.js       # grid, ship, enemies, HUD, input, scoring, adaptive easing
│       ├── LevelCompleteScene.js  # stats, rank up, beaten facts, Word Power card, bonus question
│       └── GameOverScene.js   # session summary: score, best, practice spots, play again / menu
├── scripts/
│   ├── logic-test.mjs         # no-browser tests (npm run test:logic)
│   └── smoke-test.mjs         # headless Chromium test with Playwright (see below)
└── screenshots-test/          # screenshots from the automated headless test
```

## Testing notes

- `npm run test:logic` checks every rank and mission type over thousands of generated boards (values within 100,
  enough correct tiles, Starter is 2nd grade only), the rating rules, practice facts, words and reset.
- `scripts/smoke-test.mjs` drives the real game in headless Chromium: a new player's 2nd-grade level 1, a clean level raising
  difficulty, mistakes lowering it and slowing enemies, enemies flying away, bumps never ending the game, MENU finishing a session and saving the high score, practice facts and the
  "You beat" message, the practice note and parent reset, a tablet-portrait touch test, touch/swipe/held-key checks that nothing munches unless MUNCH!/Space/Enter is used,
  and the wrong-answer card and tile replacement. It needs Playwright installed
  separately (`npm i -D playwright && npx playwright install chromium`) and a running dev server (`URL=http://localhost:5173/`).
- Debug hooks: the Phaser game is `window.__mathMunchers`, the current level scene is `window.__mmGame`.
