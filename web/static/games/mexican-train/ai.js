import {
  canDraw,
  canPass,
  getLegalMoves,
  trainKeyForPlayer,
} from "./engine.js";

/**
 * Choose next action for Bot in Mexican Train.
 * Returns { type: "play", tileId, trainKey } | { type: "draw" } | { type: "pass" } | null
 */
export function chooseBotAction(state) {
  if (state.winner !== null) return null;
  const p = state.currentPlayer;
  const hand = state.hands[p] || [];
  const moves = getLegalMoves(state, p);

  if (moves.length === 0) {
    if (canDraw(state)) return { type: "draw" };
    if (canPass(state)) return { type: "pass" };
    return null;
  }

  const ownKey = trainKeyForPlayer(p);
  const ownTrainOpen = Boolean(state.trains[ownKey]?.isOpen);

  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (const move of moves) {
    const { tile, trainKey } = move;
    const pips = tile.a + tile.b;
    const isDouble = tile.a === tile.b;
    let score = pips * 2.2;

    if (hand.length === 1) {
      score += 10000;
    }

    if (trainKey === ownKey) {
      score += ownTrainOpen ? 55 : 18;
    } else if (trainKey === "mexican") {
      score += 14;
    } else {
      // Playing on an opponent's open train sheds tiles without advancing own needed end
      score += 20;
    }

    if (isDouble) {
      const hasCover = hand.some(
        (other) => other.id !== tile.id && (other.a === tile.a || other.b === tile.a)
      );
      score += hasCover ? 45 : -18;
    }

    // Prefer keeping tiles that match remaining open values
    const outer = tile.a === state.trains[trainKey].openEnd ? tile.b : tile.a;
    const followUpCount = hand.filter(
      (other) => other.id !== tile.id && (other.a === outer || other.b === outer)
    ).length;
    score += followUpCount * 6;

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return {
    type: "play",
    tileId: bestMove.tile.id,
    trainKey: bestMove.trainKey,
  };
}
