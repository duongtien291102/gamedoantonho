// Pure game engine + Voronoi map generator for 03. Bridges — Bắc Cầu

export const MAP_WIDTH = 920;
export const MAP_HEIGHT = 580;

function polygonAreaAndCentroid(poly) {
  let area2 = 0;
  let cx = 0;
  let cy = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % n];
    const cross = x0 * y1 - x1 * y0;
    area2 += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (Math.abs(area2) < 1e-6) {
    const sx = poly.reduce((s, p) => s + p[0], 0) / n;
    const sy = poly.reduce((s, p) => s + p[1], 0) / n;
    return { area: 0, cx: sx, cy: sy };
  }
  return {
    area: Math.abs(area2) / 2,
    cx: cx / (3 * area2),
    cy: cy / (3 * area2),
  };
}

// Clip a polygon (each vertex is {x, y}) against half-plane: (p - M) . N <= 0
// Tracks edge owners so we know exact Voronoi adjacency.
function clipPolygonHalfPlane(edges, mx, my, nx, ny, ownerId) {
  if (edges.length === 0) return [];
  const inside = (v) => (v.x - mx) * nx + (v.y - my) * ny <= 1e-7;
  const intersect = (a, b) => {
    const da = (a.x - mx) * nx + (a.y - my) * ny;
    const db = (b.x - mx) * nx + (b.y - my) * ny;
    const t = da / (da - db);
    return {
      x: a.x + t * (b.x - a.x),
      y: a.y + t * (b.y - a.y),
    };
  };

  const outEdges = [];
  let enterPt = null;
  let enterIdx = -1;
  let exitPt = null;

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const inA = inside(e.a);
    const inB = inside(e.b);

    if (inA && inB) {
      outEdges.push(e);
    } else if (inA && !inB) {
      const p = intersect(e.a, e.b);
      outEdges.push({ a: e.a, b: p, owner: e.owner });
      exitPt = p;
    } else if (!inA && inB) {
      const p = intersect(e.a, e.b);
      enterPt = p;
      enterIdx = outEdges.length;
      outEdges.push({ a: p, b: e.b, owner: e.owner });
    }
  }

  if (exitPt && enterPt) {
    const len = Math.hypot(enterPt.x - exitPt.x, enterPt.y - exitPt.y);
    if (len > 1e-4) {
      const newEdge = { a: exitPt, b: enterPt, owner: ownerId };
      if (enterIdx > 0) {
        outEdges.splice(enterIdx, 0, newEdge);
      } else {
        outEdges.push(newEdge);
      }
    }
  }

  return outEdges;
}

function buildVoronoiCells(sites, width, height, pad = 16) {
  const baseRect = [
    { a: { x: pad, y: pad }, b: { x: width - pad, y: pad }, owner: -1 },
    { a: { x: width - pad, y: pad }, b: { x: width - pad, y: height - pad }, owner: -1 },
    { a: { x: width - pad, y: height - pad }, b: { x: pad, y: height - pad }, owner: -1 },
    { a: { x: pad, y: height - pad }, b: { x: pad, y: pad }, owner: -1 },
  ];

  return sites.map((si, i) => {
    let edges = baseRect.map((e) => ({ a: { ...e.a }, b: { ...e.b }, owner: e.owner }));
    for (let j = 0; j < sites.length; j++) {
      if (i === j) continue;
      const sj = sites[j];
      const mx = (si.x + sj.x) / 2;
      const my = (si.y + sj.y) / 2;
      const nx = sj.x - si.x;
      const ny = sj.y - si.y;
      edges = clipPolygonHalfPlane(edges, mx, my, nx, ny, j);
      if (edges.length === 0) break;
    }

    const polygon = edges.map((e) => [e.a.x, e.a.y]);
    const { area, cx, cy } = polygonAreaAndCentroid(polygon);
    const neighborSet = new Set();
    for (const e of edges) {
      if (e.owner >= 0) {
        const edgeLen = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
        if (edgeLen >= 10) {
          neighborSet.add(e.owner);
        }
      }
    }

    return {
      id: i,
      polygon,
      cx,
      cy,
      area,
      neighbors: Array.from(neighborSet),
    };
  });
}

export function generateMap(regionCount = 44, width = MAP_WIDTH, height = MAP_HEIGHT) {
  const count = Math.max(40, Math.min(48, regionCount));
  const pad = 28;
  const cols = 8;
  const rows = Math.ceil(count / cols);
  const cellW = (width - pad * 2) / cols;
  const cellH = (height - pad * 2) / rows;

  // Create jittered grid points, then sample/trim to exact count
  const candidates = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const jx = (Math.random() - 0.5) * cellW * 0.65;
      const jy = (Math.random() - 0.5) * cellH * 0.65;
      candidates.push({
        x: pad + (c + 0.5) * cellW + jx,
        y: pad + (r + 0.5) * cellH + jy,
      });
    }
  }

  // Shuffle and take `count` sites
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  let sites = candidates.slice(0, count);

  // 3 iterations of Lloyd's relaxation for natural, balanced irregular polygons
  for (let iter = 0; iter < 3; iter++) {
    const cells = buildVoronoiCells(sites, width, height, 14);
    sites = cells.map((cell, idx) => ({
      x: Number.isFinite(cell.cx) ? cell.cx : sites[idx].x,
      y: Number.isFinite(cell.cy) ? cell.cy : sites[idx].y,
    }));
  }

  const finalCells = buildVoronoiCells(sites, width, height, 14);

  // Ensure symmetry of neighbor lists
  for (const cell of finalCells) {
    for (const nb of cell.neighbors) {
      if (!finalCells[nb].neighbors.includes(cell.id)) {
        finalCells[nb].neighbors.push(cell.id);
      }
    }
  }

  return finalCells.map((cell) => ({
    id: cell.id,
    polygon: cell.polygon,
    cx: Math.round(cell.cx * 10) / 10,
    cy: Math.round(cell.cy * 10) / 10,
    neighbors: cell.neighbors.sort((a, b) => a - b),
    owner: 0, // 0 = unused, 1 = P1 locked, 2 = P2/Bot locked
  }));
}

export function createGameState({
  mode = "bot",
  difficulty = "hard",
  regionCount = 40 + Math.floor(Math.random() * 9), // 40..48
} = {}) {
  return {
    mode, // "bot" | "pvp"
    difficulty, // "easy" | "hard"
    regions: generateMap(regionCount),
    currentPlayer: 1, // 1 or 2
    selected: [], // [], [a], or [a, b]
    bridges: [], // { player, path: [a, b, c], turn }
    scores: { 1: 0, 2: 0 },
    gameOver: false,
    winner: 0,
  };
}

export function getValidEnds(regions, startId, midId) {
  const valid = new Set();
  if (regions[startId].owner !== 0 || regions[midId].owner !== 0) return valid;
  if (!regions[startId].neighbors.includes(midId)) return valid;
  for (const c of regions[midId].neighbors) {
    if (c !== startId && regions[c].owner === 0) {
      valid.add(c);
    }
  }
  return valid;
}

export function getValidMiddles(regions, startId) {
  const valid = new Set();
  if (regions[startId].owner !== 0) return valid;
  for (const b of regions[startId].neighbors) {
    if (regions[b].owner !== 0) continue;
    for (const c of regions[b].neighbors) {
      if (c !== startId && regions[c].owner === 0) {
        valid.add(b);
        break;
      }
    }
  }
  return valid;
}

export function getValidStarts(regions) {
  const valid = new Set();
  for (const r of regions) {
    if (r.owner !== 0) continue;
    if (getValidMiddles(regions, r.id).size > 0) {
      valid.add(r.id);
    }
  }
  return valid;
}

export function getAllValidBridges(regions, deduplicate = true) {
  const moves = [];
  const seen = new Set();
  for (const rA of regions) {
    if (rA.owner !== 0) continue;
    const a = rA.id;
    for (const b of rA.neighbors) {
      if (regions[b].owner !== 0) continue;
      for (const c of regions[b].neighbors) {
        if (c === a || regions[c].owner !== 0) continue;
        if (deduplicate) {
          const key = [a, b, c].sort((x, y) => x - y).join("-");
          if (seen.has(key)) continue;
          seen.add(key);
        }
        moves.push([a, b, c]);
      }
    }
  }
  return moves;
}

export function applyBridge(state, a, b, c) {
  if (state.gameOver) return false;
  const { regions } = state;
  if (a === b || b === c || a === c) return false;
  if (regions[a].owner !== 0 || regions[b].owner !== 0 || regions[c].owner !== 0) return false;
  if (!regions[a].neighbors.includes(b) || !regions[b].neighbors.includes(c)) return false;

  const player = state.currentPlayer;
  regions[a].owner = player;
  regions[b].owner = player;
  regions[c].owner = player;

  state.bridges.push({
    player,
    path: [a, b, c],
    turn: state.bridges.length + 1,
  });
  state.scores[player] += 1;
  state.selected = [];

  const nextMoves = getAllValidBridges(regions, true);
  if (nextMoves.length === 0) {
    state.gameOver = true;
    state.winner = player;
  } else {
    state.currentPlayer = player === 1 ? 2 : 1;
  }

  return true;
}
