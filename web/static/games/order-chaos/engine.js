export const BOARD_SIZE = 6;
export const TOTAL_CELLS = BOARD_SIZE * BOARD_SIZE;

export const ROLES = {
  ORDER: "order",
  CHAOS: "chaos",
};

export const SYMBOLS = {
  X: "X",
  O: "O",
};

/**
 * Precompute all 32 winning 5-in-a-row lines on a 6x6 board.
 * Each entry is an array of 5 cell indices (0..35).
 */
export const WIN_LINES = (() => {
  const lines = [];
  const idx = (r, c) => r * BOARD_SIZE + c;

  // Horizontal (6 rows x 2 windows)
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c <= BOARD_SIZE - 5; c++) {
      lines.push([idx(r, c), idx(r, c + 1), idx(r, c + 2), idx(r, c + 3), idx(r, c + 4)]);
    }
  }

  // Vertical (6 cols x 2 windows)
  for (let c = 0; c < BOARD_SIZE; c++) {
    for (let r = 0; r <= BOARD_SIZE - 5; r++) {
      lines.push([idx(r, c), idx(r + 1, c), idx(r + 2, c), idx(r + 3, c), idx(r + 4, c)]);
    }
  }

  // Main diagonals (\)
  for (let r = 0; r <= BOARD_SIZE - 5; r++) {
    for (let c = 0; c <= BOARD_SIZE - 5; c++) {
      lines.push([
        idx(r, c),
        idx(r + 1, c + 1),
        idx(r + 2, c + 2),
        idx(r + 3, c + 3),
        idx(r + 4, c + 4),
      ]);
    }
  }

  // Anti-diagonals (/)
  for (let r = 0; r <= BOARD_SIZE - 5; r++) {
    for (let c = 4; c < BOARD_SIZE; c++) {
      lines.push([
        idx(r, c),
        idx(r + 1, c - 1),
        idx(r + 2, c - 2),
        idx(r + 3, c - 3),
        idx(r + 4, c - 4),
      ]);
    }
  }

  return lines;
})();

/**
 * Create a fresh Order and Chaos game state.
 */
export function createInitialState() {
  return {
    board: Array(TOTAL_CELLS).fill(null),
    turn: ROLES.ORDER, // P1 (Order) always goes first
    moveCount: 0,
    lastMove: null, // { index, symbol, by }
    winner: null, // null | 'order' | 'chaos'
    winSymbol: null, // 'X' | 'O' | null
    winningCells: [], // unique cell indices forming 5-in-a-row
    winningLines: [], // array of 5-cell arrays
    history: [], // list of { moveNo, by, index, symbol }
  };
}

/**
 * Check if any 5-in-a-row exists on the board.
 * Returns { symbol, winningLines, winningCells } or null.
 */
export function findFiveInARow(board) {
  const matchedLines = [];
  const cellSet = new Set();
  let matchedSymbol = null;

  for (const line of WIN_LINES) {
    const first = board[line[0]];
    if (!first) continue;
    if (
      board[line[1]] === first &&
      board[line[2]] === first &&
      board[line[3]] === first &&
      board[line[4]] === first
    ) {
      matchedSymbol = first;
      matchedLines.push(line);
      for (const cellIdx of line) {
        cellSet.add(cellIdx);
      }
    }
  }

  if (matchedLines.length === 0) return null;

  return {
    symbol: matchedSymbol,
    winningLines: matchedLines,
    winningCells: Array.from(cellSet),
  };
}

/**
 * Apply a move to a cloned state and return the next state.
 * Throws if the move is invalid.
 */
export function applyMove(state, index, symbol) {
  if (state.winner) {
    throw new Error("Ván đấu đã kết thúc.");
  }
  if (index < 0 || index >= TOTAL_CELLS || state.board[index] !== null) {
    throw new Error("Ô này không hợp lệ hoặc đã có quân.");
  }
  if (symbol !== SYMBOLS.X && symbol !== SYMBOLS.O) {
    throw new Error("Quân cờ phải là X hoặc O.");
  }

  const nextBoard = state.board.slice();
  nextBoard[index] = symbol;
  const nextMoveCount = state.moveCount + 1;

  const fiveResult = findFiveInARow(nextBoard);
  let winner = null;
  let winSymbol = null;
  let winningCells = [];
  let winningLines = [];

  if (fiveResult) {
    winner = ROLES.ORDER;
    winSymbol = fiveResult.symbol;
    winningCells = fiveResult.winningCells;
    winningLines = fiveResult.winningLines;
  } else if (nextMoveCount >= TOTAL_CELLS) {
    winner = ROLES.CHAOS;
  }

  const moveRecord = {
    moveNo: nextMoveCount,
    by: state.turn,
    index,
    symbol,
  };

  return {
    board: nextBoard,
    turn: winner ? state.turn : state.turn === ROLES.ORDER ? ROLES.CHAOS : ROLES.ORDER,
    moveCount: nextMoveCount,
    lastMove: moveRecord,
    winner,
    winSymbol,
    winningCells,
    winningLines,
    history: [...state.history, moveRecord],
  };
}

/**
 * Format 0..35 index into human-readable coordinate like "C4" (col A-F, row 1-6).
 */
export function formatCoord(index) {
  const r = Math.floor(index / BOARD_SIZE);
  const c = index % BOARD_SIZE;
  const colChar = String.fromCharCode(65 + c);
  return `${colChar}${r + 1}`;
}
