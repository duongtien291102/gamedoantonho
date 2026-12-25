export const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function createGameState() {
  return {
    boards: Array.from({ length: 9 }, () => Array(9).fill(null)),
    meta: Array(9).fill(null), // null | 'X' | 'O' | 'D'
    miniWinLines: Array(9).fill(null),
    metaWinLine: null,
    currentPlayer: "X",
    activeBoard: -1, // -1 = any open mini-board, 0..8 = forced mini-board
    winner: null, // null | 'X' | 'O' | 'D'
    lastMove: null, // { board, cell, player }
    moveCount: 0,
    history: [],
  };
}

export function cloneState(state) {
  return {
    boards: state.boards.map((b) => b.slice()),
    meta: state.meta.slice(),
    miniWinLines: state.miniWinLines.map((l) => (l ? l.slice() : null)),
    metaWinLine: state.metaWinLine ? state.metaWinLine.slice() : null,
    currentPlayer: state.currentPlayer,
    activeBoard: state.activeBoard,
    winner: state.winner,
    lastMove: state.lastMove ? { ...state.lastMove } : null,
    moveCount: state.moveCount,
    history: state.history.slice(),
  };
}

export function checkLine(cells) {
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    const v = cells[a];
    if (v && v !== "D" && v === cells[b] && v === cells[c]) {
      return { winner: v, line: [a, b, c] };
    }
  }
  return null;
}

export function isBoardFull(cells) {
  for (let i = 0; i < 9; i++) {
    if (cells[i] === null) return false;
  }
  return true;
}

export function getPlayableBoards(state) {
  if (state.winner !== null) return [];
  if (state.activeBoard !== -1 && state.meta[state.activeBoard] === null) {
    return [state.activeBoard];
  }
  const open = [];
  for (let b = 0; b < 9; b++) {
    if (state.meta[b] === null) open.push(b);
  }
  return open;
}

export function getLegalMoves(state) {
  if (state.winner !== null) return [];
  const boards = getPlayableBoards(state);
  const moves = [];
  for (let i = 0; i < boards.length; i++) {
    const b = boards[i];
    const cells = state.boards[b];
    for (let c = 0; c < 9; c++) {
      if (cells[c] === null) {
        moves.push({ board: b, cell: c });
      }
    }
  }
  return moves;
}

export function isLegalMove(state, board, cell) {
  if (state.winner !== null) return false;
  if (board < 0 || board > 8 || cell < 0 || cell > 8) return false;
  if (state.meta[board] !== null) return false;
  if (state.activeBoard !== -1 && state.activeBoard !== board) return false;
  return state.boards[board][cell] === null;
}

export function applyMoveInPlace(state, board, cell) {
  const player = state.currentPlayer;
  state.boards[board][cell] = player;
  state.moveCount += 1;
  state.lastMove = { board, cell, player };

  const miniWin = checkLine(state.boards[board]);
  if (miniWin) {
    state.meta[board] = player;
    state.miniWinLines[board] = miniWin.line;
  } else if (isBoardFull(state.boards[board])) {
    state.meta[board] = "D";
  }

  const metaWin = checkLine(state.meta);
  if (metaWin) {
    state.winner = player;
    state.metaWinLine = metaWin.line;
    state.activeBoard = -1;
  } else if (isBoardFull(state.meta)) {
    state.winner = "D";
    state.activeBoard = -1;
  } else {
    state.activeBoard = state.meta[cell] === null ? cell : -1;
    state.currentPlayer = player === "X" ? "O" : "X";
  }
  return state;
}

export function applyMove(state, board, cell) {
  if (!isLegalMove(state, board, cell)) return null;
  const next = cloneState(state);
  applyMoveInPlace(next, board, cell);
  next.history.push({ board, cell, player: state.currentPlayer });
  return next;
}
