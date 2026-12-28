export const GRID_SIZE = 6;
export const MAX_ROUNDS = 7;

export const CELL_EMPTY = 0;
export const CELL_FLOWER = 1;
export const CELL_SEED = 2;

export const PHASE_DANDELION = "dandelion";
export const PHASE_WIND = "wind";
export const PHASE_OVER = "over";

export const WINNER_DANDELION = "dandelion";
export const WINNER_WIND = "wind";

export const DIRECTIONS = [
  { id: "N", label: "Bắc", short: "B", dr: -1, dc: 0, angle: 0 },
  { id: "NE", label: "Đông Bắc", short: "ĐB", dr: -1, dc: 1, angle: 45 },
  { id: "E", label: "Đông", short: "Đ", dr: 0, dc: 1, angle: 90 },
  { id: "SE", label: "Đông Nam", short: "ĐN", dr: 1, dc: 1, angle: 135 },
  { id: "S", label: "Nam", short: "N", dr: 1, dc: 0, angle: 180 },
  { id: "SW", label: "Tây Nam", short: "TN", dr: 1, dc: -1, angle: 225 },
  { id: "W", label: "Tây", short: "T", dr: 0, dc: -1, angle: 270 },
  { id: "NW", label: "Tây Bắc", short: "TB", dr: -1, dc: -1, angle: 315 },
];

export const DIRECTION_MAP = Object.fromEntries(
  DIRECTIONS.map((d) => [d.id, d])
);

export function createInitialState(dandelionSeat = 1) {
  const grid = Array.from({ length: GRID_SIZE }, () =>
    Array(GRID_SIZE).fill(CELL_EMPTY)
  );
  return {
    grid,
    round: 1,
    phase: PHASE_DANDELION,
    dandelionSeat,
    usedDirections: [],
    winner: null,
    history: [],
    lastPlanted: null,
    lastWindDir: null,
    lastSeeds: [],
  };
}

export function cloneState(state) {
  return {
    ...state,
    grid: state.grid.map((row) => [...row]),
    usedDirections: [...state.usedDirections],
    history: state.history.map((h) => ({ ...h })),
    lastPlanted: state.lastPlanted ? { ...state.lastPlanted } : null,
    lastSeeds: state.lastSeeds.map((s) => ({ ...s })),
  };
}

export function inBounds(r, c) {
  return r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE;
}

export function formatCoord(r, c) {
  return `${String.fromCharCode(65 + c)}${r + 1}`;
}

export function countCells(grid) {
  let empty = 0;
  let flowers = 0;
  let seeds = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const v = grid[r][c];
      if (v === CELL_EMPTY) empty++;
      else if (v === CELL_FLOWER) flowers++;
      else if (v === CELL_SEED) seeds++;
    }
  }
  return {
    empty,
    flowers,
    seeds,
    covered: flowers + seeds,
    total: GRID_SIZE * GRID_SIZE,
  };
}

export function getEmptyCells(grid) {
  const cells = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c] === CELL_EMPTY) {
        cells.push({ r, c });
      }
    }
  }
  return cells;
}

export function getUnusedDirections(usedDirections) {
  const used = new Set(usedDirections);
  return DIRECTIONS.filter((d) => !used.has(d.id)).map((d) => d.id);
}

/**
 * Computes all empty cells that will receive a seed if Wind blows in dirId.
 * Returns array of { r, c, dist } where dist is the shortest ray distance from a flower.
 */
export function previewWindSpread(grid, dirId) {
  const dir = DIRECTION_MAP[dirId];
  if (!dir) return [];

  const minDistMap = new Map();
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c] !== CELL_FLOWER) continue;
      let step = 1;
      let nr = r + dir.dr;
      let nc = c + dir.dc;
      while (inBounds(nr, nc)) {
        if (grid[nr][nc] === CELL_EMPTY) {
          const key = `${nr},${nc}`;
          const prev = minDistMap.get(key);
          if (prev === undefined || step < prev) {
            minDistMap.set(key, step);
          }
        }
        nr += dir.dr;
        nc += dir.dc;
        step++;
      }
    }
  }

  const result = [];
  for (const [key, dist] of minDistMap.entries()) {
    const [r, c] = key.split(",").map(Number);
    result.push({ r, c, dist });
  }
  result.sort((a, b) => a.dist - b.dist || a.r - b.r || a.c - b.c);
  return result;
}

/**
 * Step 1: Dandelion plants 1 flower on an empty cell (r, c).
 */
export function plantFlower(state, r, c) {
  if (state.phase !== PHASE_DANDELION || state.winner) {
    throw new Error("Không phải lượt trồng hoa của Bồ Công Anh.");
  }
  if (!inBounds(r, c) || state.grid[r][c] !== CELL_EMPTY) {
    throw new Error("Chỉ có thể trồng hoa vào ô trống.");
  }

  const next = cloneState(state);
  next.grid[r][c] = CELL_FLOWER;
  next.lastPlanted = { r, c };
  next.lastSeeds = [];
  next.lastWindDir = null;

  const stats = countCells(next.grid);
  if (stats.empty === 0) {
    next.winner = WINNER_DANDELION;
    next.phase = PHASE_OVER;
    next.history.push({
      round: next.round,
      flower: { r, c, coord: formatCoord(r, c) },
      windDir: null,
      seedsAdded: 0,
      coveredAfter: stats.covered,
    });
    return { nextState: next, planted: { r, c }, winner: next.winner };
  }

  next.phase = PHASE_WIND;
  return { nextState: next, planted: { r, c }, winner: null };
}

/**
 * Step 2: Wind chooses 1 unused direction; seeds spread from all flowers along that ray.
 */
export function blowWind(state, dirId) {
  if (state.phase !== PHASE_WIND || state.winner) {
    throw new Error("Không phải lượt chọn hướng Gió.");
  }
  if (!DIRECTION_MAP[dirId]) {
    throw new Error("Hướng gió không hợp lệ.");
  }
  if (state.usedDirections.includes(dirId)) {
    throw new Error("Hướng gió này đã được sử dụng.");
  }

  const next = cloneState(state);
  const newSeeds = previewWindSpread(next.grid, dirId);
  for (const s of newSeeds) {
    next.grid[s.r][s.c] = CELL_SEED;
  }

  next.usedDirections.push(dirId);
  next.lastWindDir = dirId;
  next.lastSeeds = newSeeds;

  const stats = countCells(next.grid);
  next.history.push({
    round: next.round,
    flower: next.lastPlanted
      ? { ...next.lastPlanted, coord: formatCoord(next.lastPlanted.r, next.lastPlanted.c) }
      : null,
    windDir: dirId,
    seedsAdded: newSeeds.length,
    coveredAfter: stats.covered,
  });

  if (stats.empty === 0) {
    next.winner = WINNER_DANDELION;
    next.phase = PHASE_OVER;
    return { nextState: next, newSeeds, winner: WINNER_DANDELION };
  }

  if (next.round >= MAX_ROUNDS) {
    next.winner = WINNER_WIND;
    next.phase = PHASE_OVER;
    return { nextState: next, newSeeds, winner: WINNER_WIND };
  }

  next.round += 1;
  next.phase = PHASE_DANDELION;
  return { nextState: next, newSeeds, winner: null };
}
