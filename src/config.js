export const W = 1024;
export const H = 800;
export const FONT = '"Trebuchet MS", "Segoe UI", Verdana, "DejaVu Sans", Arial, sans-serif';

// 6 x 5 asteroid field
export const GRID = { cols: 6, rows: 5, cw: 150, ch: 108, x0: 62, y0: 142 };

// No lives: the player can never lose the game. Mistakes and enemy bumps only nudge the difficulty.

/* ------------------------------------------------------------------------------------------
 * DIFFICULTY TIERS  (edit these to retune the game)
 *
 * The game keeps a skill RATING (a decimal). tier = floor(rating): 0.0-0.99 = Starter,
 * 1.0-1.99 = Explorer, and so on. Each tier says what the asteroid tiles can contain:
 *
 *   name / grade   label shown to the player and "grade" of the content (2 or 3)
 *   ops            tile types that can appear (repeat an entry to make it more likely):
 *                  'num' plain number, 'add', 'sub', 'mul', 'div'
 *   addMax         biggest number used in addition/subtraction (20, then 100)
 *   maxNum         biggest plain number tile
 *   mulSet         if set, the "table" side of a multiplication is one of these (2s, 5s, 10s ...)
 *   maxFactor      otherwise the table side is 2..maxFactor
 *   mulB           the other factor is 2..mulB   (products and dividends never go over 100)
 *   multOf         numbers the "multiples / skip counting" mission can use
 *   sumT / diffT   targets for "SUMS that EQUAL" / "DIFFERENCES that EQUAL" missions
 *   equalsT        targets for "facts that EQUAL" missions  (auto-filtered to ones with 2+ facts)
 *   factorT        targets for "FACTORS of" missions
 *   compareN       numbers for "MORE / GREATER / LESS than" missions
 *   compareOps / parityOps   tile types for those missions
 *   rules          which mission types this tier may pick from
 * ---------------------------------------------------------------------------------------- */
export const TIERS = [
  {
    name: 'Starter', grade: 2,
    ops: ['add', 'add', 'sub', 'num'], addMax: 20, maxNum: 20,
    mulSet: [2, 5, 10], maxFactor: 5, mulB: 3, multOf: [2, 5, 10],
    sumT: [8, 10, 12, 14, 15, 16, 18, 20], diffT: [3, 4, 5, 6, 7, 8, 9, 10],
    equalsT: [10], factorT: [], compareN: [8, 10, 12, 15],
    compareOps: ['num', 'add', 'sub'], parityOps: ['num', 'add', 'sub'],
    rules: ['multiples', 'sums', 'differences', 'parity', 'compare'],
  },
  {
    name: 'Explorer', grade: 2,
    ops: ['add', 'sub', 'num', 'mul'], addMax: 100, maxNum: 50,
    mulSet: [2, 5, 10], maxFactor: 10, mulB: 6, multOf: [2, 5, 10],
    sumT: [20, 30, 40, 50, 60, 70, 80, 90, 100], diffT: [10, 15, 20, 25, 30, 40, 50],
    equalsT: [10, 20, 30], factorT: [], compareN: [20, 30, 40, 50],
    compareOps: ['add', 'sub', 'num', 'mul'], parityOps: ['num', 'add', 'sub', 'mul'],
    rules: ['multiples', 'sums', 'differences', 'parity', 'compare', 'equals'],
  },
  {
    name: 'Climber', grade: 3,
    ops: ['num', 'mul', 'mul', 'div'], addMax: 100, maxNum: 60,
    mulSet: null, maxFactor: 6, mulB: 6, multOf: [2, 3, 4, 5, 10],
    sumT: [], diffT: [], equalsT: [12, 18, 20, 24, 30], factorT: [12, 18, 20, 24],
    compareN: [20, 24, 30], compareOps: ['mul', 'mul', 'num'], parityOps: ['mul'],
    rules: ['multiples', 'equals', 'parity', 'compare', 'quotient'],
  },
  {
    name: 'Ranger', grade: 3,
    ops: ['num', 'mul', 'mul', 'div'], addMax: 100, maxNum: 80,
    mulSet: null, maxFactor: 8, mulB: 8, multOf: [3, 4, 6, 7],
    sumT: [], diffT: [], equalsT: [16, 18, 20, 24, 28, 30, 32, 36, 40, 42, 48], factorT: [12, 18, 20, 24],
    compareN: [24, 30, 36, 40], compareOps: ['mul', 'mul', 'num'], parityOps: ['mul'],
    rules: ['multiples', 'equals', 'parity', 'compare', 'quotient', 'factors'],
  },
  {
    name: 'Captain', grade: 3,
    ops: ['num', 'mul', 'div'], addMax: 100, maxNum: 90,
    mulSet: null, maxFactor: 10, mulB: 10, multOf: [3, 4, 6, 7, 8, 9],
    sumT: [], diffT: [], equalsT: [24, 30, 36, 40, 42, 48, 54, 56, 63, 72], factorT: [24, 30, 36, 40, 48],
    compareN: [36, 40, 45, 54], compareOps: ['mul', 'mul', 'num'], parityOps: ['mul'],
    rules: ['multiples', 'equals', 'parity', 'compare', 'quotient', 'factors'],
  },
  {
    name: 'Legend', grade: 3, // stretch tier: tables past 10, bigger products, everything mixed
    ops: ['num', 'mul', 'mul', 'div', 'div'], addMax: 100, maxNum: 100,
    mulSet: null, maxFactor: 12, mulB: 10, multOf: [6, 7, 8, 9, 12],
    sumT: [], diffT: [], equalsT: [36, 42, 48, 54, 56, 63, 64, 72, 81, 96], factorT: [36, 48, 60, 72, 84],
    compareN: [48, 54, 64, 72], compareOps: ['mul', 'mul', 'num'], parityOps: ['mul'],
    rules: ['multiples', 'equals', 'parity', 'compare', 'quotient', 'factors'],
  },
];

/* ADAPTIVE RULES: how the rating moves. Rating is kept between 0 and (number of tiers). */
export const ADAPT = {
  missDip: 0.3,        // rating dips right away after every wrong munch or enemy bump
  clean: 0.9,          // level with no wrong munches and no enemy hits
  fastBonus: 0.3,      // extra for a clean level finished quickly...
  fastRatio: 0.5,      // ...faster than this share of the "par" time
  good: 0.45,          // accuracy >= goodAcc and at most 1 mistake or bump
  goodAcc: 0.85,
  okay: 0.3,           // accuracy >= okAcc and at most 2 mistakes or bumps (about the 80% sweet spot)
  okAcc: 0.7,
  struggle: -0.2,      // anything worse: a little extra step down
  restartDrop: 1.0,    // the next game starts this much below where the last one ended
  maxJump: 1.5,        // difficulty never jumps more than this between two levels
  warmupCaps: [1.0, 1.99], // level 1 and 2 never go past these (keeps the start gentle)
  slowBase: 7000,      // a correct munch slower than slowBase + slowPerStep*steps counts as "slow"
  slowPerStep: 900,
  masterAfter: 2,      // correct munches in a row needed to "beat" a missed fact
  weakPerBoard: 4,     // practice facts mixed into each board (out of 30 tiles)
};

/* ENEMIES: rating thresholds at which another drone / glober joins, and their speed. */
export const ENEMY = {
  patrolAt: [2.2, 3.6, 5.0],   // 1 drone to start, +1 at each of these
  chaseAt: [2.5, 4.0, 5.2],    // globers (chasers) join at these
  patrolMsBase: 2000, chaseMsBase: 2300, perRating: 260, patrolMin: 700, chaseMin: 800,
  easePerMiss: 0.15,           // each wrong munch or bump in a level makes enemies 15% slower...
  removeAtMisses: 2,           // ...and after this many, one enemy flies away
};
