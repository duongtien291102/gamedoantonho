import { findAllCombos, getPlayableMoves } from "./rules.js";

export function shouldBotCallSam(hand, aiLevel) {
  const twos = hand.filter((c) => c.rank === 2).length;
  const aces = hand.filter((c) => c.rank === 1).length;
  const all = findAllCombos(hand);
  const hasQuad = all.some((m) => m.combo.type === "quad");
  const hasLongStraight = all.some((m) => m.combo.type === "straight" && m.combo.length >= 5);
  const power = twos * 2.5 + aces * 1.3 + (hasQuad ? 3 : 0) + (hasLongStraight ? 2 : 0);
  if (aiLevel === "easy") return power >= 10 && Math.random() < 0.08;
  if (aiLevel === "hard") return power >= 8.5 && Math.random() < 0.35;
  return power >= 9.5 && Math.random() < 0.2;
}

export function chooseBestMove(playerIdx, state, findNextActivePlayer) {
  const player = state.players[playerIdx];
  const hand = player.hand;
  const target = state.currentTrick ? state.currentTrick.combo : null;
  const moves = getPlayableMoves(hand, target);
  if (moves.length === 0) return null;

  const nextIdx = findNextActivePlayer(playerIdx);
  const nextHasOne = nextIdx !== playerIdx && state.players[nextIdx].hand.length === 1;

  if (state.aiLevel === "easy" && !player.isHuman) {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const winning = moves.find((m) => m.cards.length === hand.length);
  if (winning) return winning;

  if (!target) {
    moves.sort((a, b) => {
      const aHighPenalty = (a.combo.type === "quad" ? 50 : 0) + (a.combo.type === "single" && a.combo.rank === 2 ? 20 : 0);
      const bHighPenalty = (b.combo.type === "quad" ? 50 : 0) + (b.combo.type === "single" && b.combo.rank === 2 ? 20 : 0);
      if (aHighPenalty !== bHighPenalty) return aHighPenalty - bHighPenalty;

      if (nextHasOne && state.aiLevel !== "easy") {
        if (a.combo.type === "single" && b.combo.type !== "single") return 1;
        if (b.combo.type === "single" && a.combo.type !== "single") return -1;
        if (a.combo.type === "single" && b.combo.type === "single") return b.combo.value - a.combo.value;
      }

      if (b.cards.length !== a.cards.length) return b.cards.length - a.cards.length;
      return a.combo.value - b.combo.value;
    });
    return moves[0];
  }

  moves.sort((a, b) => {
    if (nextHasOne && target.type === "single" && state.aiLevel !== "easy") {
      if (a.combo.type === "quad" && b.combo.type !== "quad") return 1;
      if (b.combo.type === "quad" && a.combo.type !== "quad") return -1;
      return b.combo.value - a.combo.value;
    }
    const aSave = (a.combo.type === "quad" ? 30 : 0) + (a.combo.type === "single" && a.combo.rank === 2 && hand.length > 3 ? 12 : 0);
    const bSave = (b.combo.type === "quad" ? 30 : 0) + (b.combo.type === "single" && b.combo.rank === 2 && hand.length > 3 ? 12 : 0);
    if (aSave !== bSave) return aSave - bSave;
    return a.combo.value - b.combo.value;
  });

  if (!player.isHuman && state.aiLevel === "hard" && target.type === "single" && target.rank !== 2 && !nextHasOne) {
    const chosen = moves[0];
    if (chosen.combo.type === "single" && chosen.combo.rank === 2 && hand.length >= 6 && Math.random() < 0.35) {
      return null;
    }
  }

  return moves[0];
}
