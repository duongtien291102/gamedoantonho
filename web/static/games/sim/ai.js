import {
  ALL_TRIANGLES,
  EDGE_COUNT,
  EMPTY,
  PLAYER_1,
  PLAYER_2,
  getAvailableEdges,
  getSafeMoves,
  wouldLose,
} from "./engine.js";

const WIN_SCORE = 10000;

function otherPlayer(player) {
  return player === PLAYER_1 ? PLAYER_2 : PLAYER_1;
}

/**
 * Encodes the 15-edge board into a 30-bit integer key for transposition lookup.
 */
function encodeBoard(edges) {
  let p1Mask = 0;
  let p2Mask = 0;
  for (let i = 0; i < EDGE_COUNT; i++) {
    if (edges[i] === PLAYER_1) p1Mask |= 1 << i;
    else if (edges[i] === PLAYER_2) p2Mask |= 1 << i;
  }
  return (p1Mask << 15) | p2Mask;
}

/**
 * Heuristic evaluation from `maximizingPlayer`'s perspective when depth limit is reached.
 */
function evaluateHeuristic(edges, maximizingPlayer, turnPlayer) {
  const opponent = otherPlayer(maximizingPlayer);
  const mySafe = getSafeMoves(edges, maximizingPlayer).length;
  const oppSafe = getSafeMoves(edges, opponent).length;

  // Immediate forced-loss check for the player about to move.
  const turnSafe = turnPlayer === maximizingPlayer ? mySafe : oppSafe;
  if (turnSafe === 0) {
    return turnPlayer === maximizingPlayer ? -WIN_SCORE + 50 : WIN_SCORE - 50;
  }

  let myTwoEdges = 0;
  let oppTwoEdges = 0;
  let myOneEdge = 0;
  let oppOneEdge = 0;

  for (let i = 0; i < ALL_TRIANGLES.length; i++) {
    const [e0, e1, e2] = ALL_TRIANGLES[i].edges;
    const c0 = edges[e0];
    const c1 = edges[e1];
    const c2 = edges[e2];

    let myCount = 0;
    let oppCount = 0;
    if (c0 === maximizingPlayer) myCount++;
    else if (c0 === opponent) oppCount++;
    if (c1 === maximizingPlayer) myCount++;
    else if (c1 === opponent) oppCount++;
    if (c2 === maximizingPlayer) myCount++;
    else if (c2 === opponent) oppCount++;

    // Only unblocked triangles (no enemy edges) constrain future moves
    if (oppCount === 0) {
      if (myCount === 2) myTwoEdges++;
      else if (myCount === 1) myOneEdge++;
    } else if (myCount === 0) {
      if (oppCount === 2) oppTwoEdges++;
      else if (oppCount === 1) oppOneEdge++;
    }
  }

  return (
    (mySafe - oppSafe) * 28 +
    (oppTwoEdges - myTwoEdges) * 14 +
    (oppOneEdge - myOneEdge) * 3
  );
}

/**
 * Orders candidate moves: safe moves first, preferring moves that keep more options
 * for the current player and fewer for the opponent.
 */
function orderMoves(edges, player) {
  const safe = [];
  const losing = [];
  const opp = otherPlayer(player);

  for (let i = 0; i < EDGE_COUNT; i++) {
    if (edges[i] !== EMPTY) continue;
    if (wouldLose(edges, i, player)) {
      losing.push(i);
    } else {
      // Quick score: how many of my triangles does this move touch vs opponent's
      edges[i] = player;
      const oppSafeAfter = getSafeMoves(edges, opp).length;
      const mySafeAfter = getSafeMoves(edges, player).length;
      edges[i] = EMPTY;
      safe.push({ edge: i, score: mySafeAfter * 2 - oppSafeAfter * 3 });
    }
  }

  safe.sort((a, b) => b.score - a.score);
  return {
    safe: safe.map((x) => x.edge),
    losing,
  };
}

function alphabeta(edges, depth, alpha, beta, turnPlayer, maximizingPlayer, tt) {
  const opp = otherPlayer(turnPlayer);
  const { safe, losing } = orderMoves(edges, turnPlayer);

  // If no safe moves exist, the current turn player is forced to lose next move.
  if (safe.length === 0) {
    const score = turnPlayer === maximizingPlayer ? -WIN_SCORE - depth : WIN_SCORE + depth;
    return score;
  }

  if (depth === 0) {
    return evaluateHeuristic(edges, maximizingPlayer, turnPlayer);
  }

  const key = encodeBoard(edges) * 2 + (turnPlayer === maximizingPlayer ? 1 : 0);
  const cached = tt.get(key);
  if (cached && cached.depth >= depth) {
    if (cached.flag === 0) return cached.value;
    if (cached.flag === -1 && cached.value >= beta) return cached.value;
    if (cached.flag === 1 && cached.value <= alpha) return cached.value;
  }

  const isMax = turnPlayer === maximizingPlayer;
  let bestVal = isMax ? -Infinity : Infinity;
  const origAlpha = alpha;
  const origBeta = beta;

  for (let i = 0; i < safe.length; i++) {
    const edgeIdx = safe[i];
    edges[edgeIdx] = turnPlayer;
    const val = alphabeta(edges, depth - 1, alpha, beta, opp, maximizingPlayer, tt);
    edges[edgeIdx] = EMPTY;

    if (isMax) {
      if (val > bestVal) bestVal = val;
      if (bestVal > alpha) alpha = bestVal;
    } else {
      if (val < bestVal) bestVal = val;
      if (bestVal < beta) beta = bestVal;
    }

    if (alpha >= beta) break;
  }

  let flag = 0;
  if (bestVal <= origAlpha) flag = 1;
  else if (bestVal >= origBeta) flag = -1;

  if (tt.size < 120000) {
    tt.set(key, { depth, value: bestVal, flag });
  }

  return bestVal;
}

/**
 * Chooses the best edge index for `aiPlayer`.
 * @param {number[]} edges
 * @param {number} aiPlayer
 * @param {"normal" | "hard"} difficulty
 * @returns {number} edgeIndex (0..14)
 */
export function chooseBestMove(edges, aiPlayer, difficulty = "hard") {
  const board = edges.slice();
  const available = getAvailableEdges(board);
  if (available.length === 0) return -1;

  const { safe, losing } = orderMoves(board, aiPlayer);

  // Forced loss: no safe moves left, pick any available move.
  if (safe.length === 0) {
    return losing[Math.floor(Math.random() * losing.length)];
  }

  // Only one safe move: play it immediately.
  if (safe.length === 1) {
    return safe[0];
  }

  // Normal difficulty: 2-ply lookahead with slight randomness among top moves.
  const remaining = available.length;
  const maxDepth =
    difficulty === "normal"
      ? 2
      : remaining <= 10
        ? remaining
        : 6;

  const tt = new Map();
  const opp = otherPlayer(aiPlayer);
  let bestScore = -Infinity;
  let bestMoves = [];

  for (let i = 0; i < safe.length; i++) {
    const edgeIdx = safe[i];
    board[edgeIdx] = aiPlayer;
    const score = alphabeta(board, maxDepth - 1, -Infinity, Infinity, opp, aiPlayer, tt);
    board[edgeIdx] = EMPTY;

    if (score > bestScore) {
      bestScore = score;
      bestMoves = [edgeIdx];
    } else if (score === bestScore) {
      bestMoves.push(edgeIdx);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}
