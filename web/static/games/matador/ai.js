import {
  canDraw,
  canPass,
  getLegalMoves,
  isMatador,
} from "./engine.js";

/**
 * Choose next action for Bot in Matador.
 * Returns { type: "play", tileId, side, outerVal } | { type: "draw" } | { type: "pass" } | null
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

  const matadorCount = hand.filter((t) => isMatador(t)).length;

  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (const move of moves) {
    const { tile, side, outerVal, viaMatador } = move;
    const pips = tile.a + tile.b;
    let score = pips * 2.0;

    if (hand.length === 1) {
      score += 10000;
    }

    if (state.line.length === 0) {
      // Opening move: prefer high-pip non-Matador so Matadors stay as trump
      if (viaMatador) score -= 30;
    } else {
      // Save Matadors unless we have spares, need to break 0, or dump high pips
      if (viaMatador) {
        score += matadorCount >= 2 ? 4 : -22;
      }
      // Leaving an end at 0 forces next players to spend a Matador or draw
      if (outerVal === 0) {
        score += 24;
      } else {
        // Bonus if bot also holds a follow-up matching 7 - outerVal
        const followNeed = 7 - outerVal;
        const hasFollowUp = hand.some(
          (other) =>
            other.id !== tile.id &&
            (isMatador(other) || other.a === followNeed || other.b === followNeed)
        );
        if (hasFollowUp) score += 12;
      }
      // Slightly prefer placing on the side with fewer options
      if (side === "left" && state.leftEnd === 0) score += 10;
      if (side === "right" && state.rightEnd === 0) score += 10;
    }

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return {
    type: "play",
    tileId: bestMove.tile.id,
    side: bestMove.side,
    outerVal: bestMove.outerVal,
  };
}
