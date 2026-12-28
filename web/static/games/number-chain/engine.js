export const GRID_SIZE = 6;
export const PLAYER_1 = 1;
export const PLAYER_2 = 2;

export const DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

export function inBounds(r, c) {
  return r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE;
}

export function cloneBoard(board) {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function createInitialBoard() {
  const board = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));
  // P1: 1 at (0,0), 2 at (1,1), 3 at (2,2)
  board[0][0] = { owner: PLAYER_1, value: 1 };
  board[1][1] = { owner: PLAYER_1, value: 2 };
  board[2][2] = { owner: PLAYER_1, value: 3 };
  // P2: 1 at (5,5), 2 at (4,4), 3 at (3,3)
  board[5][5] = { owner: PLAYER_2, value: 1 };
  board[4][4] = { owner: PLAYER_2, value: 2 };
  board[3][3] = { owner: PLAYER_2, value: 3 };
  return board;
}

export function createInitialState(startingPlayer = PLAYER_1) {
  return {
    board: createInitialBoard(),
    currentPlayer: startingPlayer,
    selectedSource: null,
    gameOver: false,
    winner: null, // 1, 2, or 0 (draw)
    passMessage: "",
    lastMove: null, // { from: {r,c}, to: {r,c}, player, value }
    moveCount: 0,
  };
}

export function getValidTargets(board, r, c) {
  if (!inBounds(r, c) || !board[r][c]) return [];
  const targets = [];
  for (const [dr, dc] of DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(nr, nc) && board[nr][nc] === null) {
      targets.push({ r: nr, c: nc });
    }
  }
  return targets;
}

export function getAllLegalMoves(board, player) {
  const moves = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = board[r][c];
      if (!cell || cell.owner !== player) continue;
      const targets = getValidTargets(board, r, c);
      for (const t of targets) {
        moves.push({
          from: { r, c, value: cell.value },
          to: t,
          newValue: cell.value + 1,
        });
      }
    }
  }
  return moves;
}

export function hasLegalMoves(board, player) {
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = board[r][c];
      if (cell && cell.owner === player && getValidTargets(board, r, c).length > 0) {
        return true;
      }
    }
  }
  return false;
}

export function isBoardFull(board) {
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (board[r][c] === null) return false;
    }
  }
  return true;
}

export function getPlayerStats(board, player) {
  let max = 0;
  let count = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = board[r][c];
      if (cell && cell.owner === player) {
        count++;
        if (cell.value > max) max = cell.value;
      }
    }
  }
  return { max, count };
}

export function determineWinner(board) {
  const p1Max = getPlayerStats(board, PLAYER_1).max;
  const p2Max = getPlayerStats(board, PLAYER_2).max;
  if (p1Max > p2Max) return PLAYER_1;
  if (p2Max > p1Max) return PLAYER_2;
  return 0;
}

export function applyMove(state, fromR, fromC, toR, toC) {
  if (state.gameOver) return null;
  if (!inBounds(fromR, fromC) || !inBounds(toR, toC)) return null;

  const src = state.board[fromR][fromC];
  if (!src || src.owner !== state.currentPlayer) return null;
  if (state.board[toR][toC] !== null) return null;

  const dr = Math.abs(toR - fromR);
  const dc = Math.abs(toC - fromC);
  if (dr > 1 || dc > 1 || (dr === 0 && dc === 0)) return null;

  const nextBoard = cloneBoard(state.board);
  const newValue = src.value + 1;
  nextBoard[toR][toC] = { owner: state.currentPlayer, value: newValue };

  const otherPlayer = state.currentPlayer === PLAYER_1 ? PLAYER_2 : PLAYER_1;
  const full = isBoardFull(nextBoard);
  const otherCanMove = !full && hasLegalMoves(nextBoard, otherPlayer);
  const currentCanMove = !full && hasLegalMoves(nextBoard, state.currentPlayer);

  let gameOver = false;
  let winner = null;
  let nextPlayer = otherPlayer;
  let passMessage = "";

  if (full || (!otherCanMove && !currentCanMove)) {
    gameOver = true;
    winner = determineWinner(nextBoard);
  } else if (!otherCanMove && currentCanMove) {
    nextPlayer = state.currentPlayer;
    passMessage = `Bên ${otherPlayer === PLAYER_1 ? "Người chơi 1" : "Người chơi 2 / Bot"} hết nước đi hợp lệ — Lượt tiếp tục!`;
  }

  return {
    board: nextBoard,
    currentPlayer: nextPlayer,
    selectedSource: null,
    gameOver,
    winner,
    passMessage,
    lastMove: {
      from: { r: fromR, c: fromC },
      to: { r: toR, c: toC },
      player: state.currentPlayer,
      value: newValue,
    },
    moveCount: state.moveCount + 1,
  };
}
