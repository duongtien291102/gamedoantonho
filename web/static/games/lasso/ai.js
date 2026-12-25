import { applyMove, getAllLegalMoves } from "./engine.js";

function evaluateState(state, botPlayer) {
  if (state.winner !== null) {
    return state.winner === botPlayer ? 10000 : -10000;
  }

  // Count remaining unused dots and active starts
  let unused = 0;
  let activeStarts = 0;
  for (const d of state.dots) {
    if (!d.lassoed && d.startCount === 0) unused++;
    if (!d.lassoed && d.startCount < 2) activeStarts++;
  }

  // Slight preference for odd/even remaining turns depending on who moves next
  const isBotTurn = state.currentPlayer === botPlayer;
  const parityBonus = (unused % 2 === 1 ? 1 : -1) * (isBotTurn ? 4 : -4);
  return parityBonus + (isBotTurn ? activeStarts * 0.2 : -activeStarts * 0.2);
}

function alphabeta(state, depth, alpha, beta, maximizing, botPlayer) {
  if (state.winner !== null || depth === 0) {
    return evaluateState(state, botPlayer);
  }

  const moves = getAllLegalMoves(state, 18);
  if (moves.length === 0) {
    return state.currentPlayer === botPlayer ? -10000 : 10000;
  }

  if (maximizing) {
    let value = -Infinity;
    for (const move of moves) {
      const next = applyMove(state, move);
      value = Math.max(value, alphabeta(next, depth - 1, alpha, beta, false, botPlayer));
      alpha = Math.max(alpha, value);
      if (alpha >= beta) break;
    }
    return value;
  } else {
    let value = Infinity;
    for (const move of moves) {
      const next = applyMove(state, move);
      value = Math.min(value, alphabeta(next, depth - 1, alpha, beta, true, botPlayer));
      beta = Math.min(beta, value);
      if (alpha >= beta) break;
    }
    return value;
  }
}

export function chooseBotMove(state, difficulty = "hard") {
  const allMoves = getAllLegalMoves(state);
  if (allMoves.length === 0) return null;

  if (difficulty === "easy") {
    // Pick randomly among top half of moves, with occasional immediate win check
    for (const m of allMoves) {
      const next = applyMove(state, m);
      if (next.winner === state.currentPlayer) return m;
    }
    return allMoves[Math.floor(Math.random() * allMoves.length)];
  }

  const botPlayer = state.currentPlayer;

  // Immediate win check
  for (const m of allMoves) {
    const next = applyMove(state, m);
    if (next.winner === botPlayer) return m;
  }

  // Sample candidates in early game for responsiveness; full search in late game
  const candidates =
    allMoves.length > 18
      ? [...allMoves].sort(() => Math.random() - 0.5).slice(0, 16)
      : allMoves;

  const depth = allMoves.length <= 8 ? 2 : 1;
  const deadline = Date.now() + 350;

  let bestMove = candidates[0];
  let bestScore = -Infinity;

  for (const move of candidates) {
    if (Date.now() > deadline) break;
    const next = applyMove(state, move);
    const score = alphabeta(next, depth, -Infinity, Infinity, false, botPlayer);
    // Add tiny jitter to break ties naturally
    const jitter = Math.random() * 0.15;
    if (score + jitter > bestScore) {
      bestScore = score + jitter;
      bestMove = move;
    }
  }

  return bestMove;
}
