import { getAllValidBridges } from "./engine.js";

function cloneOwners(regions) {
  return regions.map((r) => r.owner);
}

function restoreOwners(regions, owners) {
  for (let i = 0; i < regions.length; i++) {
    regions[i].owner = owners[i];
  }
}

// Fast heuristic evaluation from perspective of `player` after opponent is about to move.
function evaluateBoard(regions) {
  const n = regions.length;
  const visited = new Uint8Array(n);
  let playableComponents = 0;
  let oddSmallComponents = 0;
  let totalValid = 0;

  for (let i = 0; i < n; i++) {
    if (regions[i].owner !== 0 || visited[i]) continue;

    // BFS this unused connected component
    const queue = [i];
    visited[i] = 1;
    let size = 0;
    let compBridges = 0;

    for (let q = 0; q < queue.length; q++) {
      const u = queue[q];
      size++;
      for (const v of regions[u].neighbors) {
        if (regions[v].owner === 0) {
          if (!visited[v]) {
            visited[v] = 1;
            queue.push(v);
          }
          // Count paths of length 3 centered at u
        }
      }
      // Approximate local bridges centered at u
      const freeNbs = regions[u].neighbors.filter((v) => regions[v].owner === 0).length;
      if (freeNbs >= 2) {
        compBridges += (freeNbs * (freeNbs - 1)) / 2;
      }
    }

    if (compBridges > 0) {
      playableComponents++;
      totalValid += compBridges;
      if (size >= 3 && size <= 5) {
        oddSmallComponents++;
      }
    }
  }

  return { totalValid, playableComponents, oddSmallComponents };
}

export function chooseBotMove(state) {
  const regions = state.regions;
  const moves = getAllValidBridges(regions, true);
  if (moves.length === 0) return null;

  if (state.difficulty === "easy") {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const saved = cloneOwners(regions);

  // 1. Immediate winning move check
  for (const [a, b, c] of moves) {
    regions[a].owner = 2;
    regions[b].owner = 2;
    regions[c].owner = 2;
    const oppMoves = getAllValidBridges(regions, true);
    restoreOwners(regions, saved);
    if (oppMoves.length === 0) {
      return [a, b, c];
    }
  }

  // 2. Score all candidate moves with 1-ply + selective 2-ply lookahead
  const scored = [];
  for (const move of moves) {
    const [a, b, c] = move;
    regions[a].owner = 2;
    regions[b].owner = 2;
    regions[c].owner = 2;

    const oppMoves = getAllValidBridges(regions, true);
    const { totalValid, oddSmallComponents } = evaluateBoard(regions);

    // Lower opponent mobility is generally good, and creating isolated 3-5 node components
    // gives parity control. Also check if opponent has an immediate winning reply.
    let oppHasWin = false;
    const checkLimit = Math.min(oppMoves.length, 32);
    for (let i = 0; i < checkLimit; i++) {
      const [oa, ob, oc] = oppMoves[i];
      regions[oa].owner = 1;
      regions[ob].owner = 1;
      regions[oc].owner = 1;
      const botReplies = getAllValidBridges(regions, true);
      regions[oa].owner = 0;
      regions[ob].owner = 0;
      regions[oc].owner = 0;
      if (botReplies.length === 0) {
        oppHasWin = true;
        break;
      }
    }

    restoreOwners(regions, saved);

    let score = 0;
    if (oppHasWin) score -= 10000;
    score -= oppMoves.length * 4;
    score -= totalValid * 1.5;
    score += (oddSmallComponents % 2 === 0 ? 18 : -10);
    // Slight jitter for variety among equally good moves
    score += Math.random() * 2;

    scored.push({ move, score });
  }

  scored.sort((x, y) => y.score - x.score);
  return scored[0].move;
}
