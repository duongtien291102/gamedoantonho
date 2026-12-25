import {
  WIN_LINES,
  applyMoveInPlace,
  checkLine,
  cloneState,
  getLegalMoves,
} from "./engine.js";

const POS_WEIGHTS = [3, 2, 3, 2, 5, 2, 3, 2, 3];
const META_POS_WEIGHTS = [4, 2, 4, 2, 7, 2, 4, 2, 4];

function evaluateMiniBoard(cells, player, opp) {
  let score = 0;
  for (let i = 0; i < 9; i++) {
    if (cells[i] === player) score += POS_WEIGHTS[i];
    else if (cells[i] === opp) score -= POS_WEIGHTS[i];
  }
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    let pCount = 0;
    let oCount = 0;
    if (cells[a] === player) pCount++;
    else if (cells[a] === opp) oCount++;
    if (cells[b] === player) pCount++;
    else if (cells[b] === opp) oCount++;
    if (cells[c] === player) pCount++;
    else if (cells[c] === opp) oCount++;

    if (pCount === 2 && oCount === 0) score += 28;
    else if (oCount === 2 && pCount === 0) score -= 28;
  }
  return score;
}

function evaluateState(state, aiPlayer) {
  const opp = aiPlayer === "X" ? "O" : "X";
  if (state.winner === aiPlayer) return 100000;
  if (state.winner === opp) return -100000;
  if (state.winner === "D") return 0;

  let score = 0;

  // Meta-board positional control
  for (let b = 0; b < 9; b++) {
    if (state.meta[b] === aiPlayer) {
      score += 180 + META_POS_WEIGHTS[b] * 12;
    } else if (state.meta[b] === opp) {
      score -= 180 + META_POS_WEIGHTS[b] * 12;
    } else if (state.meta[b] === null) {
      score += evaluateMiniBoard(state.boards[b], aiPlayer, opp);
    }
  }

  // Meta-board lines
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    const line = [state.meta[a], state.meta[b], state.meta[c]];
    let pCount = 0;
    let oCount = 0;
    let dCount = 0;
    for (let k = 0; k < 3; k++) {
      if (line[k] === aiPlayer) pCount++;
      else if (line[k] === opp) oCount++;
      else if (line[k] === "D") dCount++;
    }
    if (dCount > 0) continue;
    if (pCount === 2 && oCount === 0) score += 750;
    else if (oCount === 2 && pCount === 0) score -= 750;
    else if (pCount === 1 && oCount === 0) score += 90;
    else if (oCount === 1 && pCount === 0) score -= 90;
  }

  // Free-move advantage/disadvantage
  if (state.activeBoard === -1) {
    score += state.currentPlayer === aiPlayer ? 65 : -65;
  }

  return score;
}

function scoreMoveOrder(state, move) {
  const player = state.currentPlayer;
  const opp = player === "X" ? "O" : "X";
  let s = POS_WEIGHTS[move.cell] * 2 + META_POS_WEIGHTS[move.board];

  // Check if move wins the mini-board
  const boardCells = state.boards[move.board].slice();
  boardCells[move.cell] = player;
  if (checkLine(boardCells)) s += 500;

  // Check if move blocks opponent in this mini-board
  boardCells[move.cell] = opp;
  if (checkLine(boardCells)) s += 300;

  // Avoid sending opponent to an already-decided board (grants free move)
  const targetAlreadyDecided =
    state.meta[move.cell] !== null ||
    (move.board === move.cell && checkLine(boardCells));
  if (targetAlreadyDecided) s -= 120;

  return s;
}

function orderMoves(state, moves) {
  if (moves.length <= 1) return moves;
  return moves
    .map((m) => ({ move: m, key: scoreMoveOrder(state, m) }))
    .sort((a, b) => b.key - a.key)
    .map((x) => x.move);
}

function alphabeta(state, depth, alpha, beta, maximizing, aiPlayer, deadline) {
  if (state.winner !== null || depth === 0 || performance.now() > deadline) {
    const val = evaluateState(state, aiPlayer);
    if (state.winner === aiPlayer) return val + depth * 10;
    if (state.winner !== null && state.winner !== "D") return val - depth * 10;
    return val;
  }

  const moves = orderMoves(state, getLegalMoves(state));
  if (moves.length === 0) return evaluateState(state, aiPlayer);

  if (maximizing) {
    let best = -Infinity;
    for (let i = 0; i < moves.length; i++) {
      const child = cloneState(state);
      applyMoveInPlace(child, moves[i].board, moves[i].cell);
      const val = alphabeta(child, depth - 1, alpha, beta, false, aiPlayer, deadline);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < moves.length; i++) {
      const child = cloneState(state);
      applyMoveInPlace(child, moves[i].board, moves[i].cell);
      const val = alphabeta(child, depth - 1, alpha, beta, true, aiPlayer, deadline);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export function chooseBotMove(state, aiPlayer = "O") {
  const moves = orderMoves(state, getLegalMoves(state));
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  // Opening heuristic: if completely empty board, play center of center (4, 4)
  if (state.moveCount === 0) {
    return { board: 4, cell: 4 };
  }

  const maxDepth = moves.length > 18 ? 3 : 5;
  const deadline = performance.now() + 180;
  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (let depth = 2; depth <= maxDepth; depth++) {
    if (performance.now() > deadline) break;
    let iterBestMove = moves[0];
    let iterBestScore = -Infinity;
    let completed = true;

    for (let i = 0; i < moves.length; i++) {
      if (performance.now() > deadline && i > 0) {
        completed = false;
        break;
      }
      const child = cloneState(state);
      applyMoveInPlace(child, moves[i].board, moves[i].cell);
      const score = alphabeta(
        child,
        depth - 1,
        -Infinity,
        Infinity,
        false,
        aiPlayer,
        deadline
      );
      if (score > iterBestScore) {
        iterBestScore = score;
        iterBestMove = moves[i];
      }
    }

    if (completed || depth === 2) {
      bestMove = iterBestMove;
      bestScore = iterBestScore;
    }
    if (bestScore >= 90000) break;
  }

  return bestMove;
}
