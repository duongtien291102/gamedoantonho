import {
  CELL_EMPTY,
  DIRECTION_MAP,
  blowWind,
  countCells,
  getEmptyCells,
  getUnusedDirections,
  inBounds,
  plantFlower,
  previewWindSpread,
} from "./engine.js";

/**
 * Count how many currently-empty cells a flower at (r, c) can reach
 * across all remaining unused wind directions.
 */
function scoreFlowerCell(grid, r, c, unusedDirs) {
  const reachable = new Set();
  let dirHits = 0;

  for (const dirId of unusedDirs) {
    const dir = DIRECTION_MAP[dirId];
    let hitInDir = false;
    let nr = r + dir.dr;
    let nc = c + dir.dc;
    while (inBounds(nr, nc)) {
      if (grid[nr][nc] === CELL_EMPTY) {
        reachable.add(`${nr},${nc}`);
        hitInDir = true;
      }
      nr += dir.dr;
      nc += dir.dc;
    }
    if (hitInDir) dirHits++;
  }

  // Slight central preference as tie-breaker
  const centerDist = Math.abs(r - 2.5) + Math.abs(c - 2.5);
  return reachable.size * 10 + dirHits * 2 - centerDist * 0.5;
}

/**
 * Choose a cell { r, c } for Dandelion bot.
 */
export function pickDandelionMove(state) {
  const empties = getEmptyCells(state.grid);
  if (empties.length === 0) return null;
  if (empties.length === 1) return empties[0];

  const unusedDirs = getUnusedDirections(state.usedDirections);
  let bestCell = empties[0];
  let bestScore = -Infinity;

  for (const cell of empties) {
    const { nextState, winner } = plantFlower(state, cell.r, cell.c);
    if (winner === "dandelion") return cell;

    let score = scoreFlowerCell(state.grid, cell.r, cell.c, unusedDirs);

    // Evaluate worst-case (minimax) Wind response on the next step
    let minWindCovered = Infinity;
    for (const dirId of unusedDirs) {
      const seeds = previewWindSpread(nextState.grid, dirId);
      const coveredAfter = countCells(nextState.grid).covered + seeds.length;
      if (coveredAfter < minWindCovered) {
        minWindCovered = coveredAfter;
      }
    }
    score += (minWindCovered === Infinity ? 0 : minWindCovered * 3);

    if (score > bestScore) {
      bestScore = score;
      bestCell = cell;
    }
  }

  return bestCell;
}

/**
 * Choose an unused direction ID for Wind bot.
 */
export function pickWindMove(state) {
  const unusedDirs = getUnusedDirections(state.usedDirections);
  if (unusedDirs.length === 0) return null;
  if (unusedDirs.length === 1) return unusedDirs[0];

  let bestDir = unusedDirs[0];
  let bestScore = Infinity; // Wind wants to MINIMIZE covered cells

  for (const dirId of unusedDirs) {
    const { nextState, winner } = blowWind(state, dirId);
    if (winner === "dandelion") {
      // Immediate loss for Wind — heavily penalize
      const lossScore = 10000;
      if (lossScore < bestScore) {
        bestScore = lossScore;
        bestDir = dirId;
      }
      continue;
    }

    const coveredNow = countCells(nextState.grid).covered;
    if (nextState.phase === "over" && winner === "wind") {
      return dirId;
    }

    // Estimate Dandelion's best next flower reach on remaining unused directions
    const nextEmpties = getEmptyCells(nextState.grid);
    const nextUnused = getUnusedDirections(nextState.usedDirections);
    let maxDandelionThreat = 0;
    for (const cell of nextEmpties) {
      const reach = scoreFlowerCell(nextState.grid, cell.r, cell.c, nextUnused);
      if (reach > maxDandelionThreat) {
        maxDandelionThreat = reach;
      }
    }

    const score = coveredNow * 10 + maxDandelionThreat * 0.35;
    if (score < bestScore) {
      bestScore = score;
      bestDir = dirId;
    }
  }

  return bestDir;
}
