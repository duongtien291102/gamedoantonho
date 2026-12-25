import {
  DIRS,
  PLAYER_1,
  PLAYER_2,
  getAllLegalMoves,
  getPlayerStats,
  inBounds,
} from "./engine.js";

function countEmptyNeighbors(board, r, c, ignoreR, ignoreC) {
  let empty = 0;
  for (const [dr, dc] of DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    if (nr === ignoreR && nc === ignoreC) continue;
    if (board[nr][nc] === null) empty++;
  }
  return empty;
}

function blockingScore(board, r, c, oppPlayer, oppMax) {
  let score = 0;
  for (const [dr, dc] of DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    const neighbor = board[nr][nc];
    if (neighbor && neighbor.owner === oppPlayer) {
      if (neighbor.value === oppMax) {
        score += 18;
      } else if (neighbor.value >= oppMax - 1) {
        score += 9;
      } else {
        score += 3;
      }
    }
  }
  return score;
}

export function chooseBestMove(board, aiPlayer = PLAYER_2) {
  const moves = getAllLegalMoves(board, aiPlayer);
  if (moves.length === 0) return null;

  const oppPlayer = aiPlayer === PLAYER_1 ? PLAYER_2 : PLAYER_1;
  const myMax = getPlayerStats(board, aiPlayer).max;
  const oppMax = getPlayerStats(board, oppPlayer).max;

  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (const move of moves) {
    let score = 0;

    // 1. Extending personal max is the primary win condition
    if (move.newValue > myMax) {
      score += 55 + (move.newValue - oppMax) * 6;
    } else {
      score += move.newValue * 3;
    }

    // 2. Keep future expansion room around the newly placed number
    const futureSpace = countEmptyNeighbors(board, move.to.r, move.to.c, -1, -1);
    score += futureSpace * 7;
    if (futureSpace === 0 && move.newValue > myMax) {
      // Dead-end is slightly penalized unless it's still a high gain
      score -= 10;
    }

    // 3. Block opponent's high-value chains
    score += blockingScore(board, move.to.r, move.to.c, oppPlayer, oppMax);

    // 4. Mild center control preference
    const centerDist = Math.abs(move.to.r - 2.5) + Math.abs(move.to.c - 2.5);
    score += (5 - centerDist) * 1.5;

    // 5. Small jitter for variety among equal moves
    score += Math.random() * 1.5;

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return {
    from: { r: bestMove.from.r, c: bestMove.from.c },
    to: { r: bestMove.to.r, c: bestMove.to.c },
  };
}
