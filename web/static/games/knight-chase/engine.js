export const BOARD_SIZE = 8;
export const CELL_OPEN = 0;
export const CELL_LOCKED = 1;

export const PLAYER_1 = 1;
export const PLAYER_2 = 2;

export const KNIGHT_DELTAS = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

export function inBounds(r, c) {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

export function toSquareName(r, c) {
  if (!inBounds(r, c)) return "--";
  return `${FILES[c]}${BOARD_SIZE - r}`;
}

export function opponentOf(player) {
  return player === PLAYER_1 ? PLAYER_2 : PLAYER_1;
}

export function createInitialState(startingPlayer = PLAYER_1) {
  const board = Array.from({ length: BOARD_SIZE }, () =>
    Array(BOARD_SIZE).fill(CELL_OPEN)
  );

  return {
    board,
    knights: {
      [PLAYER_1]: { r: 7, c: 0 }, // a1 (bottom-left)
      [PLAYER_2]: { r: 0, c: 7 }, // h8 (top-right)
    },
    turn: startingPlayer,
    winner: null,
    winReason: null, // "capture" | "trapped"
    lockedCount: 0,
    moves: [],
  };
}

export function cloneState(state) {
  return {
    board: state.board.map((row) => row.slice()),
    knights: {
      [PLAYER_1]: { ...state.knights[PLAYER_1] },
      [PLAYER_2]: { ...state.knights[PLAYER_2] },
    },
    turn: state.turn,
    winner: state.winner,
    winReason: state.winReason,
    lockedCount: state.lockedCount,
    moves: state.moves.slice(),
  };
}

export function getLegalMoves(state, player = state.turn) {
  if (state.winner !== null) return [];
  const pos = state.knights[player];
  const opp = state.knights[opponentOf(player)];
  const moves = [];

  for (const [dr, dc] of KNIGHT_DELTAS) {
    const nr = pos.r + dr;
    const nc = pos.c + dc;
    if (!inBounds(nr, nc)) continue;
    if (state.board[nr][nc] === CELL_LOCKED) continue;
    moves.push({
      r: nr,
      c: nc,
      isCapture: nr === opp.r && nc === opp.c,
    });
  }

  return moves;
}

export function isLegalMove(state, toR, toC, player = state.turn) {
  return getLegalMoves(state, player).some((m) => m.r === toR && m.c === toC);
}

export function applyMove(state, toR, toC) {
  if (state.winner !== null) {
    return { valid: false, state };
  }

  const player = state.turn;
  const opp = opponentOf(player);
  const legal = getLegalMoves(state, player);
  const target = legal.find((m) => m.r === toR && m.c === toC);
  if (!target) {
    return { valid: false, state };
  }

  const next = cloneState(state);
  const from = next.knights[player];

  // Leaving a cell permanently marks it with X
  next.board[from.r][from.c] = CELL_LOCKED;
  next.lockedCount += 1;

  // Move knight
  next.knights[player] = { r: toR, c: toC };

  const moveRecord = {
    ply: next.moves.length + 1,
    player,
    from: { r: from.r, c: from.c },
    to: { r: toR, c: toC },
    notation: `${toSquareName(from.r, from.c)} → ${toSquareName(toR, toC)}`,
    isCapture: target.isCapture,
  };
  next.moves.push(moveRecord);

  // Win condition 1: landed on opponent's knight
  if (target.isCapture) {
    next.winner = player;
    next.winReason = "capture";
    return { valid: true, state: next, move: moveRecord };
  }

  // Switch turn and check Win condition 2: opponent has no legal moves
  next.turn = opp;
  if (getLegalMoves(next, opp).length === 0) {
    next.winner = player;
    next.winReason = "trapped";
  }

  return { valid: true, state: next, move: moveRecord };
}
