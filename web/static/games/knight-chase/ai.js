import {
  PLAYER_2,
  applyMove,
  getLegalMoves,
  opponentOf,
} from "./engine.js";

const DIFFICULTY_DEPTH = {
  easy: 2,
  medium: 4,
  hard: 6,
};

const MAX_NODES = 25000;

function centerScore(r, c) {
  const dr = Math.abs(r - 3.5);
  const dc = Math.abs(c - 3.5);
  return 7 - (dr + dc);
}

function evaluateState(state, aiPlayer, plyFromRoot) {
  const oppPlayer = opponentOf(aiPlayer);

  if (state.winner === aiPlayer) {
    return 100000 - plyFromRoot * 10;
  }
  if (state.winner === oppPlayer) {
    return -100000 + plyFromRoot * 10;
  }

  const aiMoves = getLegalMoves(state, aiPlayer);
  const oppMoves = getLegalMoves(state, oppPlayer);

  // Mobility difference is the primary strategic factor in Knight Chase
  let score = (aiMoves.length - oppMoves.length) * 24;

  // Penalize low mobility heavily (danger of getting trapped)
  if (aiMoves.length === 1) score -= 35;
  if (oppMoves.length === 1) score += 35;

  // Immediate capture threat based on whose turn it is
  const aiCanCapture = aiMoves.some((m) => m.isCapture);
  const oppCanCapture = oppMoves.some((m) => m.isCapture);
  if (state.turn === aiPlayer && aiCanCapture) score += 5000;
  if (state.turn === oppPlayer && oppCanCapture) score -= 5000;

  // Center control encourages higher future branching
  const aiPos = state.knights[aiPlayer];
  const oppPos = state.knights[oppPlayer];
  score += (centerScore(aiPos.r, aiPos.c) - centerScore(oppPos.r, oppPos.c)) * 3;

  return score;
}

function orderMoves(state, moves) {
  // Captures first, then moves closer to center
  return moves.slice().sort((a, b) => {
    if (a.isCapture !== b.isCapture) return a.isCapture ? -1 : 1;
    return centerScore(b.r, b.c) - centerScore(a.r, a.c);
  });
}

export function chooseBestMove(state, aiPlayer = PLAYER_2, difficulty = "medium") {
  const legal = getLegalMoves(state, aiPlayer);
  if (legal.length === 0) return null;

  // Immediate winning capture
  const instantCapture = legal.find((m) => m.isCapture);
  if (instantCapture) return instantCapture;

  if (legal.length === 1) return legal[0];

  // Easy mode: slight randomness among top moves
  if (difficulty === "easy" && Math.random() < 0.3) {
    return legal[Math.floor(Math.random() * legal.length)];
  }

  const maxDepth = DIFFICULTY_DEPTH[difficulty] ?? 4;
  let nodesVisited = 0;

  function alphabeta(nodeState, depth, alpha, beta, maximizing, ply) {
    nodesVisited += 1;
    if (
      depth === 0 ||
      nodeState.winner !== null ||
      nodesVisited >= MAX_NODES
    ) {
      return evaluateState(nodeState, aiPlayer, ply);
    }

    const currentPlayer = nodeState.turn;
    const moves = orderMoves(nodeState, getLegalMoves(nodeState, currentPlayer));
    if (moves.length === 0) {
      return evaluateState(nodeState, aiPlayer, ply);
    }

    if (maximizing) {
      let best = -Infinity;
      for (const mv of moves) {
        const res = applyMove(nodeState, mv.r, mv.c);
        const val = alphabeta(
          res.state,
          depth - 1,
          alpha,
          beta,
          res.state.turn === aiPlayer,
          ply + 1
        );
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const mv of moves) {
        const res = applyMove(nodeState, mv.r, mv.c);
        const val = alphabeta(
          res.state,
          depth - 1,
          alpha,
          beta,
          res.state.turn === aiPlayer,
          ply + 1
        );
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (alpha >= beta) break;
      }
      return best;
    }
  }

  const ordered = orderMoves(state, legal);
  let bestMove = ordered[0];
  let bestScore = -Infinity;

  for (const mv of ordered) {
    const res = applyMove(state, mv.r, mv.c);
    if (res.state.winner === aiPlayer) {
      return mv;
    }
    const val = alphabeta(
      res.state,
      maxDepth - 1,
      -Infinity,
      Infinity,
      res.state.turn === aiPlayer,
      1
    );
    if (val > bestScore) {
      bestScore = val;
      bestMove = mv;
    }
  }

  return bestMove;
}
