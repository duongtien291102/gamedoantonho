import { findLegalPlays } from "./rules.js";

export function scoreComboForPlay(combo, handSize, isLeading) {
  let score = combo.rankVal * 10;
  if (combo.isTwo) score += 220;
  if (combo.type === "quad") score += 260;

  if (isLeading) {
    if (combo.type === "straight") score -= 75 + combo.length * 14;
    else if (combo.type === "triple") score -= 50;
    else if (combo.type === "pair") score -= 30;
    if (combo.length === handSize && !combo.isTwo) score -= 500;
  } else {
    score += combo.type === "quad" ? 180 : 0;
    if (combo.length === handSize && !combo.isTwo) score -= 500;
  }

  return score;
}

export function pickBestMove(hand, targetCombo, mustInclude3S, aiLevel, state) {
  const legal = findLegalPlays(hand, targetCombo, mustInclude3S);
  if (legal.length === 0) return null;

  const isLeading = !targetCombo;
  const scored = legal
    .map((combo) => ({ combo, score: scoreComboForPlay(combo, hand.length, isLeading) }))
    .sort((a, b) => a.score - b.score);

  if (aiLevel === "easy") {
    if (!isLeading && scored[0].combo.isTwo && Math.random() < 0.45) return null;
    if (!isLeading && hand.length > 4 && Math.random() < 0.22) return null;
    const pool = scored.slice(0, Math.min(3, scored.length));
    return pool[Math.floor(Math.random() * pool.length)].combo;
  }

  if (aiLevel === "medium") {
    if (!isLeading && scored[0].combo.isTwo && targetCombo.rankVal < 11 && hand.length > 3 && Math.random() < 0.35) {
      return null;
    }
    return scored[0].combo;
  }

  const minOppCards = state?.players
    ? Math.min(
        ...state.players.filter((p) => p.hand.length > 0 && p.id !== state.turn).map((p) => p.hand.length),
        13
      )
    : 13;
  if (!isLeading && scored[0].combo.isTwo && minOppCards > 3 && targetCombo.rankVal <= 10) {
    return null;
  }
  return scored[0].combo;
}
