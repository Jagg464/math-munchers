import { TIERS, ENEMY, ADAPT } from '../config.js';
import { RULES } from './rules.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const MAX_RATING = TIERS.length - 0.01;
export const clampRating = (r) => clamp(Number.isFinite(r) ? r : 0, 0, MAX_RATING);
export const tierIndex = (r) => Math.min(TIERS.length - 1, Math.max(0, Math.floor(r)));

/**
 * The difficulty actually used for a level. Levels 1 and 2 are capped (gentle start), and it can
 * never jump by more than ADAPT.maxJump compared to the previous level.
 */
export function effectiveRating(run) {
  let eff = Math.min(run.rating, ADAPT.warmupCaps[run.level - 1] ?? Infinity);
  if (run.level > 1) eff = Math.min(eff, (run.lastEff ?? 0) + ADAPT.maxJump);
  return clampRating(eff);
}

export function levelConfig(level, eff) {
  const ti = tierIndex(eff);
  const tier = TIERS[ti];
  const count = (list) => list.filter((t) => eff >= t).length;
  return {
    ...tier,
    level, eff, tierIndex: ti, tierName: tier.name,
    patrol: 1 + count(ENEMY.patrolAt),
    chase: count(ENEMY.chaseAt),
    patrolMs: Math.max(ENEMY.patrolMin, ENEMY.patrolMsBase - eff * ENEMY.perRating),
    chaseMs: Math.max(ENEMY.chaseMin, ENEMY.chaseMsBase - eff * ENEMY.perRating),
    chaseSmart: clamp(0.35 + eff * 0.1, 0.35, 0.9),
    parTime: 70 + Math.min(level, 10) * 3,
  };
}

/** Picks a mission from the tier's pool. weights[id] > 1 means "he misses these, show more". */
export function makeRule(cfg, { lastRule = null, weights = {}, weak = [] } = {}) {
  let ids = cfg.rules.filter((id) => RULES[id]);
  if (ids.length > 1 && lastRule) ids = ids.filter((id) => id !== lastRule);
  const total = ids.reduce((s, id) => s + (weights[id] ?? 1), 0);
  let r = Math.random() * total;
  let chosen = ids[ids.length - 1];
  for (const id of ids) {
    r -= weights[id] ?? 1;
    if (r <= 0) { chosen = id; break; }
  }
  return RULES[chosen](cfg, { weak });
}

/**
 * Rating change when a level is cleared. (Mistakes and bumps already nudged the rating down right away,
 * so this is mostly the "he's doing well, step it up" part.)
 */
export function ratingAfterLevel({ rating, eff, correct, wrong, hits, seconds, par }) {
  const lost = wrong + hits;
  const acc = correct / Math.max(1, correct + wrong);
  let delta;
  if (lost === 0) delta = ADAPT.clean + (seconds < par * ADAPT.fastRatio ? ADAPT.fastBonus : 0);
  else if (acc >= ADAPT.goodAcc && lost <= 1) delta = ADAPT.good;
  else if (acc >= ADAPT.okAcc && lost <= 2) delta = ADAPT.okay;
  else delta = ADAPT.struggle;
  if (delta > 0 && eff < rating - 0.5) delta *= 0.6; // warm-up levels were easier than his rating
  return { rating: clampRating(rating + delta), delta };
}
