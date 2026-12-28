import {
  EMPTY_HAND_BONUS,
  TARGET_SCORE,
  buildPlacedTile,
  computeBergenScore,
  getAllLegalMoves,
  getBoardEnds,
} from "./engine.js";

/**
 * Choose the strongest Bergen move for the current bot player.
 */
export function chooseBotMove(state) {
  const player = state.currentPlayer;
  const moves = getAllLegalMoves(state, player);
  if (moves.length === 0) return null;

  const myHand = state.hands[player] || [];
  const myScore = state.scores[player] || 0;

  let bestMove = moves[0];
  let bestWeight = -Infinity;

  for (const move of moves) {
    const placed = buildPlacedTile(state.board, move.tile, move.side, player);
    const nextBoard =
      move.side === "left" ? [placed, ...state.board] : [...state.board, placed];

    const { points } = computeBergenScore(nextBoard);
    const remainingHand = myHand.filter((_, idx) => idx !== move.tileIndex);
    const emptyBonus = remainingHand.length === 0 ? EMPTY_HAND_BONUS : 0;
    const totalPoints = points + emptyBonus;

    // Immediate match win
    if (myScore + totalPoints >= TARGET_SCORE) {
      return move;
    }

    let weight = 0;

    // 1. Direct points (+3 / +2 / +2 empty-hand bonus)
    weight += totalPoints * 24;

    // 2. Remaining hand flexibility on the new ends
    const ends = getBoardEnds(nextBoard);
    let followUpMatches = 0;
    let doublesMatchingEnds = 0;
    for (const t of remainingHand) {
      if (
        t.a === ends.leftPip ||
        t.b === ends.leftPip ||
        t.a === ends.rightPip ||
        t.b === ends.rightPip
      ) {
        followUpMatches += 1;
        if (t.a === t.b) doublesMatchingEnds += 1;
      }
    }
    weight += followUpMatches * 4;
    weight += doublesMatchingEnds * 3.5;

    // 3. Keeping a double at one end increases +3 threat only if we can match the other end
    if (ends.leftIsDouble || ends.rightIsDouble) {
      const hasMatchForDoubleEnd = remainingHand.some(
        (t) =>
          (ends.leftIsDouble && (t.a === ends.leftPip || t.b === ends.leftPip)) ||
          (ends.rightIsDouble && (t.a === ends.rightPip || t.b === ends.rightPip))
      );
      weight += hasMatchForDoubleEnd ? 3 : -2.5;
    }

    // 4. Slightly prefer playing doubles when they score or when hand is getting smaller
    if (move.tile.a === move.tile.b && points === 0) {
      weight -= 1.5;
    }

    weight += Math.random() * 0.15;

    if (weight > bestWeight) {
      bestWeight = weight;
      bestMove = move;
    }
  }

  return bestMove;
}
