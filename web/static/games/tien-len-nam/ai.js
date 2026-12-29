import { compareCombos, findAllValidCombos } from "./rules.js";

export function chooseBotMove(player, state) {
  const candidates = findAllValidCombos(
    player.hand,
    state.currentCombo,
    state.firstPlayOfGame
  );
  if (candidates.length === 0) return null;

  const isLead = !state.currentCombo;
  if (state.aiDifficulty === "easy") {
    if (!isLead && Math.random() < 0.25) return null;
    if (isLead) return candidates[Math.floor(Math.random() * Math.min(3, candidates.length))];
    return candidates[0];
  }

  const best = candidates[0];
  if (isLead) {
    if (player.hand.length > 3 && best.combo.rankVal === 15) {
      const nonTwo = candidates.find((c) => c.combo.rankVal < 15);
      if (nonTwo) return nonTwo;
    }
    return best;
  }

  const cmp = compareCombos(best.combo, state.currentCombo);
  const opponentMinCards = Math.min(
    ...state.players
      .filter((p) => p.id !== player.id && !p.finished)
      .map((p) => p.hand.length)
  );

  if (state.aiDifficulty === "hard") {
    if (best.combo.rankVal === 15 && opponentMinCards > 4 && player.hand.length > 4 && !cmp.isChop) {
      return Math.random() < 0.45 ? null : best;
    }
    if (cmp.isChop) {
      return best;
    }
  }

  if (state.aiDifficulty === "medium" && best.combo.rankVal === 15 && player.hand.length > 6 && !cmp.isChop) {
    return Math.random() < 0.3 ? null : best;
  }

  return best;
}
