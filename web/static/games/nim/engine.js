/**
 * Pure Misère Nim game engine (4 rows: 1 - 3 - 5 - 7).
 */

export const INITIAL_ROW_COUNTS = [1, 3, 5, 7];

/**
 * Create a fresh Nim game state.
 * @param {"pvp" | "bot"} mode
 * @param {boolean} botFirst
 */
export function createInitialState(mode = "bot", botFirst = false, startingPlayer = null) {
  const rows = INITIAL_ROW_COUNTS.map((count) => Array(count).fill(true));
  const currentPlayer =
    startingPlayer === 1 || startingPlayer === 2
      ? startingPlayer
      : mode === "bot" && botFirst
        ? 2
        : 1;
  return {
    mode,
    botFirst,
    rows,
    currentPlayer, // 1 = Player 1 (or Human), 2 = Player 2 (or Bot)
    winner: null,
    loser: null,
    turnCount: 0,
    moveHistory: [],
  };
}

/**
 * Return array of remaining stick counts per row.
 */
export function getRemainingCounts(state) {
  return state.rows.map((row) => row.filter(Boolean).length);
}

/**
 * Return total remaining sticks across all rows.
 */
export function getTotalRemaining(state) {
  return state.rows.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
}

/**
 * Return indices of intact sticks in a given row.
 */
export function getIntactIndices(state, rowIndex) {
  if (rowIndex < 0 || rowIndex >= state.rows.length) return [];
  const indices = [];
  state.rows[rowIndex].forEach((intact, idx) => {
    if (intact) indices.push(idx);
  });
  return indices;
}

/**
 * Apply a move crossing out `stickIndices` from `rowIndex`.
 * Returns a new state object (immutable update).
 */
export function applyMove(state, rowIndex, stickIndices) {
  if (state.winner !== null) {
    throw new Error("Ván đấu đã kết thúc.");
  }
  if (rowIndex < 0 || rowIndex >= state.rows.length) {
    throw new Error("Hàng không hợp lệ.");
  }

  const uniqueIndices = [...new Set(stickIndices)];
  if (uniqueIndices.length === 0) {
    throw new Error("Phải chọn ít nhất 1 que để gạch.");
  }

  const targetRow = state.rows[rowIndex];
  for (const idx of uniqueIndices) {
    if (idx < 0 || idx >= targetRow.length || !targetRow[idx]) {
      throw new Error("Que đã bị gạch hoặc không hợp lệ.");
    }
  }

  const nextRows = state.rows.map((row, rIdx) => {
    if (rIdx !== rowIndex) return row.slice();
    return row.map((intact, sIdx) => (uniqueIndices.includes(sIdx) ? false : intact));
  });

  const nextTurnCount = state.turnCount + 1;
  const remainingAfter = nextRows.reduce(
    (sum, row) => sum + row.filter(Boolean).length,
    0
  );

  const actor = state.currentPlayer;
  let winner = null;
  let loser = null;
  let nextPlayer = actor === 1 ? 2 : 1;

  // Misère rule: crossing out the LAST stick loses!
  if (remainingAfter === 0) {
    loser = actor;
    winner = actor === 1 ? 2 : 1;
    nextPlayer = actor;
  }

  const moveRecord = {
    turn: nextTurnCount,
    player: actor,
    rowIndex,
    count: uniqueIndices.length,
    stickIndices: uniqueIndices,
    remainingAfter,
  };

  return {
    ...state,
    rows: nextRows,
    currentPlayer: nextPlayer,
    winner,
    loser,
    turnCount: nextTurnCount,
    moveHistory: [moveRecord, ...state.moveHistory],
  };
}
