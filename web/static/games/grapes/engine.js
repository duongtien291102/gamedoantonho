// Pure game state & graph engine for 09. Bunch of Grapes — Chùm Nho.

export const GRAPE_RADIUS = 27;
export const GRAPE_DIAMETER = GRAPE_RADIUS * 2;

const ROW_SPECS = [
  { r: 1, cols: [0, 1, 2, 3, 4] },       // 5 grapes (top shoulder)
  { r: 2, cols: [0, 1, 2, 3, 4, 5] },    // 6 grapes (widest)
  { r: 3, cols: [0, 1, 2, 3, 4] },       // 5 grapes
  { r: 4, cols: [1, 2, 3, 4] },          // 4 grapes
  { r: 5, cols: [1, 2, 3] },             // 3 grapes
  { r: 6, cols: [2, 3] },                // 2 grapes
  { r: 7, cols: [2] },                   // 1 grape (bottom tip)
];

function buildGraph() {
  const nodes = [];
  const rowStep = GRAPE_DIAMETER * (Math.sqrt(3) / 2);
  const originX = 230 - 2.5 * GRAPE_DIAMETER;
  const originY = 114;

  let id = 0;
  for (let i = 0; i < ROW_SPECS.length; i++) {
    const { r, cols } = ROW_SPECS[i];
    const xShift = r % 2 === 1 ? 0.5 : 0;
    for (const c of cols) {
      nodes.push({
        id,
        label: String(id + 1),
        row: r,
        col: c,
        x: originX + (c + xShift) * GRAPE_DIAMETER,
        y: originY + i * rowStep,
        neighbors: [],
      });
      id++;
    }
  }

  const maxDist = GRAPE_DIAMETER + 1.5;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const dist = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
      if (dist <= maxDist) {
        nodes[i].neighbors.push(j);
        nodes[j].neighbors.push(i);
      }
    }
  }

  return nodes;
}

export const GRAPE_NODES = buildGraph();

/**
 * Create a fresh game state.
 * Phases:
 * - "setup_p1": P1 picks starting grape
 * - "setup_p2": P2 picks a different starting grape
 * - "play": P2 moves first, then alternating P1/P2
 * - "gameover": winner is 1 or 2
 */
export function createInitialState(mode = "pvp") {
  return {
    mode, // "pvp" | "bot"
    phase: "setup_p1",
    turn: 1,
    pos: { 1: null, 2: null },
    shaded: new Set(),
    moves: { 1: 0, 2: 0 },
    winner: null,
    loser: null,
    history: [],
  };
}

export function isGrapeEmpty(state, nodeId) {
  return (
    !state.shaded.has(nodeId) &&
    state.pos[1] !== nodeId &&
    state.pos[2] !== nodeId
  );
}

export function getLegalMoves(state, player = state.turn) {
  if (state.phase === "setup_p1") {
    return GRAPE_NODES.map((n) => n.id);
  }
  if (state.phase === "setup_p2") {
    return GRAPE_NODES.filter((n) => n.id !== state.pos[1]).map((n) => n.id);
  }
  if (state.phase !== "play") return [];

  const currentPos = state.pos[player];
  if (currentPos === null) return [];
  return GRAPE_NODES[currentPos].neighbors.filter((nid) =>
    isGrapeEmpty(state, nid)
  );
}

export function cloneState(state) {
  return {
    mode: state.mode,
    phase: state.phase,
    turn: state.turn,
    pos: { 1: state.pos[1], 2: state.pos[2] },
    shaded: new Set(state.shaded),
    moves: { 1: state.moves[1], 2: state.moves[2] },
    winner: state.winner,
    loser: state.loser,
    history: state.history.slice(),
  };
}

/**
 * Apply a click/move on targetId. Returns a new state or null if illegal.
 */
export function applyAction(state, targetId) {
  if (state.phase === "gameover") return null;
  const next = cloneState(state);

  if (next.phase === "setup_p1") {
    next.pos[1] = targetId;
    next.history.push({ player: 1, type: "place", to: targetId });
    next.phase = "setup_p2";
    next.turn = 2;
    return next;
  }

  if (next.phase === "setup_p2") {
    if (targetId === next.pos[1]) return null;
    next.pos[2] = targetId;
    next.history.push({ player: 2, type: "place", to: targetId });
    next.phase = "play";
    // Rule: P2 moves first after setup!
    next.turn = 2;
    // Edge check: in case P2 has no legal moves (impossible on 26-node graph, but safe)
    if (getLegalMoves(next, 2).length === 0) {
      next.phase = "gameover";
      next.loser = 2;
      next.winner = 1;
    }
    return next;
  }

  if (next.phase === "play") {
    const legal = getLegalMoves(next, next.turn);
    if (!legal.includes(targetId)) return null;

    const p = next.turn;
    const fromId = next.pos[p];
    // Shade/fill the grape just left (permanently blocked for both players)
    next.shaded.add(fromId);
    next.pos[p] = targetId;
    next.moves[p] += 1;
    next.history.push({ player: p, type: "move", from: fromId, to: targetId });

    const other = p === 1 ? 2 : 1;
    next.turn = other;

    if (getLegalMoves(next, other).length === 0) {
      next.phase = "gameover";
      next.loser = other;
      next.winner = p;
    }
    return next;
  }

  return null;
}
