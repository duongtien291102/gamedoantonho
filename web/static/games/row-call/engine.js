export const BOARD_SIZE = 4;

export const PLAYERS = {
  P1: "X",
  P2: "O",
};

export const PHASES = {
  PICK_LINE: "A", // Active player picks a row (H1..H4) or col (C1..C4)
  PICK_CELL: "B", // Opponent picks an empty cell on that chosen line
  GAME_OVER: "OVER",
};

export const LINES = [
  { id: "H1", type: "row", index: 0, label: "Hàng H1" },
  { id: "H2", type: "row", index: 1, label: "Hàng H2" },
  { id: "H3", type: "row", index: 2, label: "Hàng H3" },
  { id: "H4", type: "row", index: 3, label: "Hàng H4" },
  { id: "C1", type: "col", index: 0, label: "Cột C1" },
  { id: "C2", type: "col", index: 1, label: "Cột C2" },
  { id: "C3", type: "col", index: 2, label: "Cột C3" },
  { id: "C4", type: "col", index: 3, label: "Cột C4" },
];

export function createInitialState() {
  return {
    board: Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null)),
    activePlayer: PLAYERS.P1, // X goes first
    phase: PHASES.PICK_LINE,
    selectedLine: null, // { id, type, index, label }
    winner: null, // "X" | "O" | "DRAW" | null
    winningCells: [], // [[r, c], ...]
    turnCount: 1,
    lastMove: null, // { r, c, symbol, lineId, chosenBy }
    history: [],
  };
}

export function cloneState(state) {
  return {
    ...state,
    board: state.board.map((row) => [...row]),
    selectedLine: state.selectedLine ? { ...state.selectedLine } : null,
    winningCells: state.winningCells.map((cell) => [...cell]),
    lastMove: state.lastMove ? { ...state.lastMove } : null,
    history: [...state.history],
  };
}

export function getOpponent(player) {
  return player === PLAYERS.P1 ? PLAYERS.P2 : PLAYERS.P1;
}

export function getLineById(lineId) {
  return LINES.find((l) => l.id === lineId) || null;
}

export function getLineCells(line) {
  const cells = [];
  for (let i = 0; i < BOARD_SIZE; i++) {
    if (line.type === "row") {
      cells.push([line.index, i]);
    } else {
      cells.push([i, line.index]);
    }
  }
  return cells;
}

export function getEmptyCellsOnLine(board, line) {
  return getLineCells(line).filter(([r, c]) => board[r][c] === null);
}

export function getAvailableLines(board) {
  return LINES.filter((line) => getEmptyCellsOnLine(board, line).length > 0);
}

export function isCellOnLine(r, c, line) {
  if (!line) return false;
  return line.type === "row" ? r === line.index : c === line.index;
}

/**
 * Checks for 3 in a row horizontally or vertically (NO diagonals).
 * Returns { winner: "X" | "O", cells: [[r,c], [r,c], [r,c]] } or null.
 */
export function checkWinner(board) {
  // Horizontal 3-in-a-row on 4x4: start col 0 or 1
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c <= BOARD_SIZE - 3; c++) {
      const sym = board[r][c];
      if (sym && sym === board[r][c + 1] && sym === board[r][c + 2]) {
        return {
          winner: sym,
          cells: [
            [r, c],
            [r, c + 1],
            [r, c + 2],
          ],
        };
      }
    }
  }

  // Vertical 3-in-a-row on 4x4: start row 0 or 1
  for (let c = 0; c < BOARD_SIZE; c++) {
    for (let r = 0; r <= BOARD_SIZE - 3; r++) {
      const sym = board[r][c];
      if (sym && sym === board[r + 1][c] && sym === board[r + 2][c]) {
        return {
          winner: sym,
          cells: [
            [r, c],
            [r + 1, c],
            [r + 2, c],
          ],
        };
      }
    }
  }

  return null;
}

export function isBoardFull(board) {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] === null) return false;
    }
  }
  return true;
}

/**
 * Phase A: Active player selects a row or column with >= 1 empty cell.
 */
export function pickLine(state, lineId) {
  if (state.phase !== PHASES.PICK_LINE) {
    throw new Error("Không phải pha chọn hàng/cột.");
  }
  const line = getLineById(lineId);
  if (!line) {
    throw new Error("Hàng/cột không hợp lệ.");
  }
  const empties = getEmptyCellsOnLine(state.board, line);
  if (empties.length === 0) {
    throw new Error(`${line.label} đã đầy, hãy chọn hàng/cột khác.`);
  }

  const next = cloneState(state);
  next.selectedLine = line;
  next.phase = PHASES.PICK_CELL;
  return next;
}

/**
 * Phase B: Opponent selects an empty cell on the chosen line to place activePlayer's symbol.
 * Then roles swap.
 */
export function pickCell(state, r, c) {
  if (state.phase !== PHASES.PICK_CELL || !state.selectedLine) {
    throw new Error("Không phải pha chọn ô.");
  }
  if (!isCellOnLine(r, c, state.selectedLine)) {
    throw new Error(`Ô phải nằm trên ${state.selectedLine.label}.`);
  }
  if (state.board[r][c] !== null) {
    throw new Error("Ô này đã có quân.");
  }

  const next = cloneState(state);
  const symbol = next.activePlayer;
  const opponent = getOpponent(symbol);

  next.board[r][c] = symbol;
  next.lastMove = {
    r,
    c,
    symbol,
    lineId: next.selectedLine.id,
    chosenBy: opponent,
  };
  next.history.unshift({
    turn: next.turnCount,
    active: symbol,
    chooser: opponent,
    lineId: next.selectedLine.id,
    coord: `H${r + 1}-C${c + 1}`,
  });

  const winResult = checkWinner(next.board);
  if (winResult) {
    next.winner = winResult.winner;
    next.winningCells = winResult.cells;
    next.phase = PHASES.GAME_OVER;
    next.selectedLine = null;
    return next;
  }

  if (isBoardFull(next.board)) {
    next.winner = "DRAW";
    next.winningCells = [];
    next.phase = PHASES.GAME_OVER;
    next.selectedLine = null;
    return next;
  }

  // Swap roles for next turn
  next.activePlayer = opponent;
  next.selectedLine = null;
  next.phase = PHASES.PICK_LINE;
  next.turnCount += 1;
  return next;
}
