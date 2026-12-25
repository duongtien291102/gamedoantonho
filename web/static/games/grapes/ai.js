import { GRAPE_NODES, applyAction, getLegalMoves, isGrapeEmpty } from "./engine.js";

const MAX_DEPTH = 7;

/**
 * Count reachable empty grapes from a player's position via BFS (territory heuristic).
 */
function countReachable(state, startPos) {
  if (startPos === null) return 0;
  const visited = new Set([startPos]);
  const queue = [startPos];
  let head = 0;
  let count = 0;

  while (head < queue.length) {
    const curr = queue[head++];
    for (const nb of GRAPE_NODES[curr].neighbors) {
      if (!visited.has(nb) && isGrapeEmpty(state, nb)) {
        visited.add(nb);
        queue.push(nb);
        count++;
      }
    }
  }
  return count;
}

function evaluateState(state, botPlayer) {
  const humanPlayer = botPlayer === 1 ? 2 : 1;
  if (state.phase === "gameover") {
    return state.winner === botPlayer ? 100000 : -100000;
  }

  const botMoves = getLegalMoves(state, botPlayer).length;
  const humanMoves = getLegalMoves(state, humanPlayer).length;
  const botReach = countReachable(state, state.pos[botPlayer]);
  const humanReach = countReachable(state, state.pos[humanPlayer]);

  return (botReach - humanReach) * 10 + (botMoves - humanMoves) * 4;
}

function alphabeta(state, depth, alpha, beta, maximizing, botPlayer) {
  if (depth === 0 || state.phase === "gameover") {
    const score = evaluateState(state, botPlayer);
    // Prefer faster wins and slower losses
    if (state.phase === "gameover") {
      return state.winner === botPlayer ? score + depth * 100 : score - depth * 100;
    }
    return score;
  }

  const legal = getLegalMoves(state, state.turn);
  if (legal.length === 0) {
    return state.turn === botPlayer ? -100000 - depth * 100 : 100000 + depth * 100;
  }

  if (maximizing) {
    let best = -Infinity;
    for (const move of legal) {
      const next = applyAction(state, move);
      const val = alphabeta(next, depth - 1, alpha, beta, false, botPlayer);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const move of legal) {
      const next = applyAction(state, move);
      const val = alphabeta(next, depth - 1, alpha, beta, true, botPlayer);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }
}

/**
 * Choose the best action (setup placement or play move) for the Bot (Player 2).
 */
export function chooseBotMove(state, botPlayer = 2) {
  if (state.phase === "setup_p2") {
    const candidates = getLegalMoves(state, 2);
    // Prefer high-degree central nodes not equal to P1's node
    let bestId = candidates[0];
    let bestScore = -Infinity;
    const p1Node = GRAPE_NODES[state.pos[1]];

    for (const id of candidates) {
      const node = GRAPE_NODES[id];
      const deg = node.neighbors.length;
      const distToP1 = Math.hypot(node.x - p1Node.x, node.y - p1Node.y);
      // Slight preference for central nodes (deg 6) and moderate distance from P1
      const score = deg * 10 - Math.abs(distToP1 - 110) * 0.05;
      if (score > bestScore) {
        bestScore = score;
        bestId = id;
      }
    }
    return bestId;
  }

  if (state.phase === "play" && state.turn === botPlayer) {
    const legal = getLegalMoves(state, botPlayer);
    if (legal.length === 0) return null;
    if (legal.length === 1) return legal[0];

    // Order moves by immediate mobility for better alpha-beta pruning
    const scoredMoves = legal.map((move) => {
      const next = applyAction(state, move);
      const nextMob = getLegalMoves(next, botPlayer).length;
      return { move, next, nextMob };
    });
    scoredMoves.sort((a, b) => b.nextMob - a.nextMob);

    let bestMove = scoredMoves[0].move;
    let bestVal = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;

    for (const item of scoredMoves) {
      const val = alphabeta(
        item.next,
        MAX_DEPTH - 1,
        alpha,
        beta,
        false,
        botPlayer
      );
      if (val > bestVal) {
        bestVal = val;
        bestMove = item.move;
      }
      if (bestVal > alpha) alpha = bestVal;
    }
    return bestMove;
  }

  return null;
}
