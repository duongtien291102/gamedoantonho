export const VERTEX_COUNT = 6;
export const PLAYER_1 = 1;
export const PLAYER_2 = 2;
export const EMPTY = 0;

/** @type {ReadonlyArray<readonly [number, number]>} */
export const ALL_EDGES = (() => {
  const list = [];
  for (let u = 0; u < VERTEX_COUNT; u++) {
    for (let v = u + 1; v < VERTEX_COUNT; v++) {
      list.push([u, v]);
    }
  }
  return Object.freeze(list);
})();

export const EDGE_COUNT = ALL_EDGES.length; // 15

const EDGE_LOOKUP = Array.from({ length: VERTEX_COUNT }, () => Array(VERTEX_COUNT).fill(-1));
ALL_EDGES.forEach(([u, v], idx) => {
  EDGE_LOOKUP[u][v] = idx;
  EDGE_LOOKUP[v][u] = idx;
});

/**
 * Returns the canonical edge index (0..14) for vertices u and v, or -1 if invalid.
 */
export function getEdgeIndex(u, v) {
  if (u < 0 || u >= VERTEX_COUNT || v < 0 || v >= VERTEX_COUNT || u === v) {
    return -1;
  }
  return EDGE_LOOKUP[u][v];
}

/**
 * All 20 possible triangles on 6 vertices.
 * @type {ReadonlyArray<{ vertices: readonly [number, number, number], edges: readonly [number, number, number] }>}
 */
export const ALL_TRIANGLES = (() => {
  const list = [];
  for (let a = 0; a < VERTEX_COUNT; a++) {
    for (let b = a + 1; b < VERTEX_COUNT; b++) {
      for (let c = b + 1; c < VERTEX_COUNT; c++) {
        list.push(
          Object.freeze({
            vertices: Object.freeze([a, b, c]),
            edges: Object.freeze([
              EDGE_LOOKUP[a][b],
              EDGE_LOOKUP[a][c],
              EDGE_LOOKUP[b][c],
            ]),
          })
        );
      }
    }
  }
  return Object.freeze(list);
})();

/**
 * Precomputed list of triangles containing each edge index (4 triangles per edge).
 */
export const TRIANGLES_BY_EDGE = (() => {
  const map = Array.from({ length: EDGE_COUNT }, () => []);
  for (const tri of ALL_TRIANGLES) {
    for (const edgeIdx of tri.edges) {
      map[edgeIdx].push(tri);
    }
  }
  return Object.freeze(map.map((arr) => Object.freeze(arr)));
})();

/**
 * Checks if playing `edgeIndex` for `player` immediately completes a monochromatic triangle.
 * Assumes `edges[edgeIndex]` is currently EMPTY.
 */
export function findTriangleFormedByMove(edges, edgeIndex, player) {
  const triangles = TRIANGLES_BY_EDGE[edgeIndex];
  for (let i = 0; i < triangles.length; i++) {
    const tri = triangles[i];
    const [e0, e1, e2] = tri.edges;
    const match0 = e0 === edgeIndex || edges[e0] === player;
    const match1 = e1 === edgeIndex || edges[e1] === player;
    const match2 = e2 === edgeIndex || edges[e2] === player;
    if (match0 && match1 && match2) {
      return tri;
    }
  }
  return null;
}

export function wouldLose(edges, edgeIndex, player) {
  return findTriangleFormedByMove(edges, edgeIndex, player) !== null;
}

export function getAvailableEdges(edges) {
  const available = [];
  for (let i = 0; i < EDGE_COUNT; i++) {
    if (edges[i] === EMPTY) available.push(i);
  }
  return available;
}

export function getSafeMoves(edges, player) {
  const safe = [];
  for (let i = 0; i < EDGE_COUNT; i++) {
    if (edges[i] === EMPTY && !wouldLose(edges, i, player)) {
      safe.push(i);
    }
  }
  return safe;
}

export class SimEngine {
  constructor() {
    this.reset();
  }

  reset() {
    this.edges = new Array(EDGE_COUNT).fill(EMPTY);
    this.currentPlayer = PLAYER_1;
    this.moveHistory = [];
    this.isGameOver = false;
    this.winner = null;
    this.loser = null;
    this.losingTriangle = null;
  }

  makeMove(u, v) {
    const edgeIndex = getEdgeIndex(u, v);
    return this.makeMoveByEdge(edgeIndex);
  }

  makeMoveByEdge(edgeIndex) {
    if (this.isGameOver) {
      return { ok: false, reason: "Trận đấu đã kết thúc." };
    }
    if (edgeIndex < 0 || edgeIndex >= EDGE_COUNT) {
      return { ok: false, reason: "Đoạn nối không hợp lệ." };
    }
    if (this.edges[edgeIndex] !== EMPTY) {
      return { ok: false, reason: "Đoạn này đã được nối rồi." };
    }

    const player = this.currentPlayer;
    const [u, v] = ALL_EDGES[edgeIndex];
    this.edges[edgeIndex] = player;
    this.moveHistory.push({ player, u, v, edgeIndex });

    const tri = findTriangleFormedByMove(this.edges, edgeIndex, player);
    if (tri) {
      this.isGameOver = true;
      this.loser = player;
      this.winner = player === PLAYER_1 ? PLAYER_2 : PLAYER_1;
      this.losingTriangle = tri;
    } else {
      this.currentPlayer = player === PLAYER_1 ? PLAYER_2 : PLAYER_1;
    }

    return {
      ok: true,
      player,
      u,
      v,
      edgeIndex,
      isGameOver: this.isGameOver,
      winner: this.winner,
      loser: this.loser,
      losingTriangle: this.losingTriangle,
    };
  }
}
