import { BOARD_SIZE, ROLES, SYMBOLS, TOTAL_CELLS, WIN_LINES, findFiveInARow } from "./engine.js";

// Precompute how many winning lines pass through each cell (center cells are stronger)
const CELL_CENTRALITY = (() => {
  const counts = Array(TOTAL_CELLS).fill(0);
  for (const line of WIN_LINES) {
    for (const idx of line) {
      counts[idx]++;
    }
  }
  return counts;
})();

function getEmptyCells(board) {
  const res = [];
  for (let i = 0; i < TOTAL_CELLS; i++) {
    if (board[i] === null) res.push(i);
  }
  return res;
}

/**
 * Evaluate board from ORDER's perspective (positive = good for Order, negative = good for Chaos).
 */
function evaluateBoard(board, turn) {
  if (findFiveInARow(board)) {
    return 100000;
  }

  let emptyCount = 0;
  for (let i = 0; i < TOTAL_CELLS; i++) {
    if (board[i] === null) emptyCount++;
  }
  if (emptyCount === 0) {
    return -100000;
  }

  let orderScore = 0;
  let deadLines = 0;
  const fourThreats = new Set();

  for (const line of WIN_LINES) {
    let xCount = 0;
    let oCount = 0;
    let lastEmpty = -1;

    for (const idx of line) {
      const val = board[idx];
      if (val === SYMBOLS.X) xCount++;
      else if (val === SYMBOLS.O) oCount++;
      else lastEmpty = idx;
    }

    if (xCount > 0 && oCount > 0) {
      deadLines++;
      continue;
    }

    const count = xCount + oCount;
    if (count === 0) {
      orderScore += 2;
    } else if (count === 1) {
      orderScore += 14;
    } else if (count === 2) {
      orderScore += 85;
    } else if (count === 3) {
      orderScore += 520;
    } else if (count === 4) {
      orderScore += 4500;
      if (lastEmpty !== -1) {
        fourThreats.add(`${lastEmpty}:${xCount === 4 ? "X" : "O"}`);
      }
    }
  }

  // If it's Order's turn and any 4-in-a-row threat exists, Order wins immediately
  if (turn === ROLES.ORDER && fourThreats.size > 0) {
    return 95000;
  }

  // If it's Chaos's turn and there are 2+ distinct cells with 4-in-a-row threats, Chaos can't block both
  if (turn === ROLES.CHAOS && fourThreats.size >= 2) {
    const distinctCells = new Set(Array.from(fourThreats).map((t) => t.split(":")[0]));
    if (distinctCells.size >= 2) {
      return 85000;
    }
  }

  // Dead lines strongly favor Chaos
  return orderScore - deadLines * 65;
}

/**
 * Generate and rank candidate moves (cell, symbol) for the given role.
 */
function getCandidateMoves(board, role, limit = 16) {
  const emptyCells = getEmptyCells(board);
  const candidates = [];

  for (const idx of emptyCells) {
    for (const sym of [SYMBOLS.X, SYMBOLS.O]) {
      board[idx] = sym;
      const immediateWin = findFiveInARow(board) !== null;

      // Score move greedily for ordering
      let quickScore;
      if (immediateWin) {
        quickScore = role === ROLES.ORDER ? 1000000 : -1000000;
      } else {
        const nextTurn = role === ROLES.ORDER ? ROLES.CHAOS : ROLES.ORDER;
        quickScore = evaluateBoard(board, nextTurn) + CELL_CENTRALITY[idx] * (role === ROLES.ORDER ? 2 : -1);
      }

      board[idx] = null;
      candidates.push({ index: idx, symbol: sym, quickScore, immediateWin });
    }
  }

  if (role === ROLES.ORDER) {
    candidates.sort((a, b) => b.quickScore - a.quickScore);
  } else {
    candidates.sort((a, b) => a.quickScore - b.quickScore);
  }

  return candidates.slice(0, limit);
}

/**
 * Alpha-beta search from Order's perspective (maximizing for Order, minimizing for Chaos).
 */
function alphabeta(board, depth, alpha, beta, turn) {
  if (findFiveInARow(board)) {
    return 100000 + depth * 100;
  }

  const emptyCells = getEmptyCells(board);
  if (emptyCells.length === 0) {
    return -100000 - depth * 100;
  }

  if (depth === 0) {
    return evaluateBoard(board, turn);
  }

  const branchLimit = emptyCells.length <= 10 ? emptyCells.length * 2 : 12;
  const moves = getCandidateMoves(board, turn, branchLimit);

  if (turn === ROLES.ORDER) {
    let best = -Infinity;
    for (const m of moves) {
      board[m.index] = m.symbol;
      const score = alphabeta(board, depth - 1, alpha, beta, ROLES.CHAOS);
      board[m.index] = null;
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      board[m.index] = m.symbol;
      const score = alphabeta(board, depth - 1, alpha, beta, ROLES.ORDER);
      board[m.index] = null;
      if (score < best) best = score;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }
}

/**
 * Choose the best move { index, symbol } for `botRole` given current state.
 */
export function chooseBestMove(state, botRole) {
  const board = state.board.slice();
  const emptyCells = getEmptyCells(board);
  if (emptyCells.length === 0) return null;

  // Opening move for Order: pick one of the 4 center cells with X or O
  if (state.moveCount === 0 && botRole === ROLES.ORDER) {
    const centers = [14, 15, 20, 21]; // (2,2), (2,3), (3,2), (3,3)
    const index = centers[Math.floor(Math.random() * centers.length)];
    const symbol = Math.random() < 0.5 ? SYMBOLS.X : SYMBOLS.O;
    return { index, symbol };
  }

  // 1. Check immediate 5-in-a-row for Order (if Bot is Order, play it!)
  if (botRole === ROLES.ORDER) {
    for (const idx of emptyCells) {
      for (const sym of [SYMBOLS.X, SYMBOLS.O]) {
        board[idx] = sym;
        const win = findFiveInARow(board) !== null;
        board[idx] = null;
        if (win) return { index: idx, symbol: sym };
      }
    }
  }

  // 2. If Bot is Chaos, check if Order has any immediate 1-move win and block it!
  if (botRole === ROLES.CHAOS) {
    const urgentBlocks = [];
    for (const idx of emptyCells) {
      board[idx] = SYMBOLS.X;
      const xWins = findFiveInARow(board) !== null;
      board[idx] = SYMBOLS.O;
      const oWins = findFiveInARow(board) !== null;
      board[idx] = null;

      if (xWins && !oWins) {
        urgentBlocks.push({ index: idx, symbol: SYMBOLS.O });
      } else if (oWins && !xWins) {
        urgentBlocks.push({ index: idx, symbol: SYMBOLS.X });
      }
    }
    if (urgentBlocks.length === 1) {
      return urgentBlocks[0];
    }
  }

  // 3. Alpha-beta search
  const depth = emptyCells.length <= 10 ? 3 : 2;
  const candidateLimit = emptyCells.length <= 12 ? emptyCells.length * 2 : 16;
  const candidates = getCandidateMoves(board, botRole, candidateLimit);

  let bestMoves = [];
  let bestScore = botRole === ROLES.ORDER ? -Infinity : Infinity;
  const nextTurn = botRole === ROLES.ORDER ? ROLES.CHAOS : ROLES.ORDER;

  for (const m of candidates) {
    if (botRole === ROLES.CHAOS && m.immediateWin) {
      continue; // Never hand Order an immediate win unless literally forced
    }
    board[m.index] = m.symbol;
    const score = alphabeta(board, depth - 1, -Infinity, Infinity, nextTurn);
    board[m.index] = null;

    if (botRole === ROLES.ORDER) {
      if (score > bestScore) {
        bestScore = score;
        bestMoves = [m];
      } else if (score === bestScore) {
        bestMoves.push(m);
      }
    } else {
      if (score < bestScore) {
        bestScore = score;
        bestMoves = [m];
      } else if (score === bestScore) {
        bestMoves.push(m);
      }
    }
  }

  if (bestMoves.length === 0) {
    const fallback = candidates[0];
    return { index: fallback.index, symbol: fallback.symbol };
  }

  const chosen = bestMoves[Math.floor(Math.random() * bestMoves.length)];
  return { index: chosen.index, symbol: chosen.symbol };
}
