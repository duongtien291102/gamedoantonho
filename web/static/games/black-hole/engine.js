export const ROWS = 6;
export const TOTAL_CELLS = 21;
export const MAX_NUMBER = 10;
export const TOTAL_MOVES = MAX_NUMBER * 2;

export const CELLS = [];
const coordToIndex = new Map();

for (let row = 0; row < ROWS; row++) {
  for (let col = 0; col <= row; col++) {
    const index = CELLS.length;
    CELLS.push({ index, row, col });
    coordToIndex.set(`${row},${col}`, index);
  }
}

export const ADJACENCY = CELLS.map(({ row, col }) => {
  const candidates = [
    [row, col - 1],
    [row, col + 1],
    [row - 1, col - 1],
    [row - 1, col],
    [row + 1, col],
    [row + 1, col + 1],
  ];
  const neighbors = [];
  for (const [nr, nc] of candidates) {
    const key = `${nr},${nc}`;
    if (coordToIndex.has(key)) {
      neighbors.push(coordToIndex.get(key));
    }
  }
  return neighbors;
});

export function getTurnInfo(moveCount, startingSeat = 1) {
  if (moveCount >= TOTAL_MOVES) {
    return { finished: true, player: null, value: null };
  }
  return {
    finished: false,
    player: ((moveCount + startingSeat - 1) % 2) + 1,
    value: Math.floor(moveCount / 2) + 1,
  };
}

export function createInitialState(startingSeat = 1) {
  return {
    board: Array(TOTAL_CELLS).fill(null),
    moveCount: 0,
    startingSeat,
    finished: false,
    blackHoleIndex: -1,
    lastMoveIndex: -1,
    result: null,
  };
}

export function getEmptyIndices(board) {
  const empty = [];
  for (let i = 0; i < board.length; i++) {
    if (board[i] === null) empty.push(i);
  }
  return empty;
}

export function evaluateBlackHole(board, blackHoleIndex) {
  const neighbors = ADJACENCY[blackHoleIndex] || [];
  const p1Cells = [];
  const p2Cells = [];
  let p1Sum = 0;
  let p2Sum = 0;

  for (const idx of neighbors) {
    const cell = board[idx];
    if (!cell) continue;
    const item = {
      index: idx,
      row: CELLS[idx].row,
      col: CELLS[idx].col,
      value: cell.value,
    };
    if (cell.player === 1) {
      p1Cells.push(item);
      p1Sum += cell.value;
    } else {
      p2Cells.push(item);
      p2Sum += cell.value;
    }
  }

  let winner = 0;
  if (p1Sum < p2Sum) winner = 1;
  else if (p2Sum < p1Sum) winner = 2;

  return {
    blackHoleIndex,
    adjacentIndices: [...neighbors],
    p1Cells,
    p2Cells,
    p1Sum,
    p2Sum,
    winner,
  };
}

export function applyMove(state, cellIndex) {
  if (state.finished) {
    throw new Error("Ván đấu đã kết thúc");
  }
  if (cellIndex < 0 || cellIndex >= TOTAL_CELLS || state.board[cellIndex] !== null) {
    throw new Error("Ô không hợp lệ hoặc đã có số");
  }

  const startingSeat = state.startingSeat ?? 1;
  const turn = getTurnInfo(state.moveCount, startingSeat);
  const nextBoard = state.board.slice();
  nextBoard[cellIndex] = { player: turn.player, value: turn.value };
  const nextMoveCount = state.moveCount + 1;

  if (nextMoveCount === TOTAL_MOVES) {
    const blackHoleIndex = nextBoard.findIndex((c) => c === null);
    const result = evaluateBlackHole(nextBoard, blackHoleIndex);
    return {
      board: nextBoard,
      moveCount: nextMoveCount,
      startingSeat,
      finished: true,
      blackHoleIndex,
      lastMoveIndex: cellIndex,
      result,
    };
  }

  return {
    board: nextBoard,
    moveCount: nextMoveCount,
    startingSeat,
    finished: false,
    blackHoleIndex: -1,
    lastMoveIndex: cellIndex,
    result: null,
  };
}
