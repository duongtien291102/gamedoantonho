import {
  TARGET_SCORE,
  buildPlacedTile,
  computeMugginsScore,
  getAllLegalMoves,
  getBoardEnds,
} from "./engine.js";

/**
 * Choose the strongest Muggins move for the current bot player.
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

    const { points, total } = computeMugginsScore(nextBoard);
    const remainingHand = myHand.filter((_, idx) => idx !== move.tileIndex);

    // Immediate match win
    if (myScore + points >= TARGET_SCORE) {
      return move;
    }

    let weight = 0;

    // 1. Direct points scored (highest priority)
    weight += points * 14;

    // 2. Emptying hand ends round cleanly
    if (remainingHand.length === 0) {
      weight += 65;
    }

    // 3. Hand flexibility on the new ends
    const ends = getBoardEnds(nextBoard);
    let followUpMatches = 0;
    for (const t of remainingHand) {
      if (
        t.a === ends.leftPip ||
        t.b === ends.leftPip ||
        t.a === ends.rightPip ||
        t.b === ends.rightPip
      ) {
        followUpMatches += 1;
      }
    }
    weight += followUpMatches * 4.5;

    // 4. Prefer shedding heavy tiles & doubles when not sacrificing points
    const pipSum = move.tile.a + move.tile.b;
    weight += pipSum * 0.45;
    if (move.tile.a === move.tile.b) {
      weight += 2.5;
    }

    // 5. Avoid leaving doubles exposed unless it scored
    if (points === 0 && move.tile.a === move.tile.b) {
      weight -= 4;
    }

    // 6. Small nudge for multiples closeness vs opponent danger
    if (points === 0 && total % 5 !== 0) {
      weight += 0.2;
    }

    // Tiny deterministic-friendly tie-break jitter
    weight += Math.random() * 0.15;

    if (weight > bestWeight) {
      bestWeight = weight;
      bestMove = move;
    }
  }

  return bestMove;
}
