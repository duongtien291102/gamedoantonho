import { createDoubleSixSet, shuffleArray } from "/shared/domino-ui.js";

export const TOTAL_TABLEAU_TILES = 21;

export function createFoundationHeaders() {
  return Array.from({ length: 7 }, (_, k) => ({ id: -100 - k, a: k, b: 0 }));
}

export function dealFreeCellState() {
  const all = createDoubleSixSet();
  const tableauPool = all
    .filter((t) => t.a !== 0 && t.b !== 0) // exclude [0|0]..[0|6]
    .map((t) => ({
      id: t.id,
      a: Math.max(t.a, t.b),
      b: Math.min(t.a, t.b),
    }));

  const shuffled = shuffleArray(tableauPool);
  // Column 0 starts empty; columns 1..3 get 3 tiles; columns 4..6 get 4 tiles (total 21)
  const colSizes = [0, 3, 3, 3, 4, 4, 4];
  const columns = [];
  let cursor = 0;
  for (let c = 0; c < 7; c++) {
    const size = colSizes[c];
    columns.push(shuffled.slice(cursor, cursor + size));
    cursor += size;
  }

  return {
    columns,
    initialColumns: columns.map((col) => col.map((t) => ({ ...t }))),
    foundations: [0, 0, 0, 0, 0, 0, 0], // highest b placed above [k|0]
    foundationStacks: Array.from({ length: 7 }, () => []),
    moves: 0,
    undoStack: [],
    won: false,
  };
}

export function restartSameDeal(state) {
  const columns = state.initialColumns.map((col) => col.map((t) => ({ ...t })));
  return {
    columns,
    initialColumns: state.initialColumns.map((col) => col.map((t) => ({ ...t }))),
    foundations: [0, 0, 0, 0, 0, 0, 0],
    foundationStacks: Array.from({ length: 7 }, () => []),
    moves: 0,
    undoStack: [],
    won: false,
  };
}

function cloneSnapshot(state) {
  return {
    columns: state.columns.map((col) => col.map((t) => ({ ...t }))),
    foundations: [...state.foundations],
    foundationStacks: state.foundationStacks.map((st) => st.map((t) => ({ ...t }))),
    moves: state.moves,
    won: state.won,
  };
}

export function getFoundationTotal(foundations) {
  return foundations.reduce((sum, v) => sum + v, 0);
}

/**
 * Returns the lowest startIndex in `col` such that col.slice(startIndex)
 * is a valid consecutive descending-by-b run.
 */
export function getMaxMovableStartIndex(col) {
  if (!col || col.length === 0) return -1;
  let start = col.length - 1;
  while (start > 0 && col[start].b === col[start - 1].b - 1) {
    start--;
  }
  return start;
}

export function isMovableRun(col, startIndex) {
  if (!col || startIndex < 0 || startIndex >= col.length) return false;
  return startIndex >= getMaxMovableStartIndex(col);
}

export function canMoveRunToColumn(run, targetCol) {
  if (!run || run.length === 0) return false;
  if (targetCol.length === 0) return true;
  const targetBottom = targetCol[targetCol.length - 1];
  return run[0].b === targetBottom.b - 1;
}

export function canSendTileToFoundation(tile, foundations) {
  if (!tile) return false;
  return tile.b === foundations[tile.a] + 1;
}

export function moveTableauRun(state, fromCol, startIndex, toCol) {
  if (state.won || fromCol === toCol) {
    return { state, error: "Nước đi không hợp lệ." };
  }
  const sourceCol = state.columns[fromCol];
  const targetCol = state.columns[toCol];
  if (!sourceCol || !targetCol) {
    return { state, error: "Cột không tồn tại." };
  }
  if (!isMovableRun(sourceCol, startIndex)) {
    return { state, error: "Chuỗi quân chọn không giảm liên tiếp theo số dưới." };
  }
  const moving = sourceCol.slice(startIndex);
  if (!canMoveRunToColumn(moving, targetCol)) {
    const need = targetCol.length > 0 ? targetCol[targetCol.length - 1].b - 1 : "bất kỳ";
    return { state, error: `Cột đích cần quân có số dưới là ${need}.` };
  }

  const snapshot = cloneSnapshot(state);
  const nextColumns = state.columns.map((col, idx) => {
    if (idx === fromCol) return col.slice(0, startIndex);
    if (idx === toCol) return [...col, ...moving];
    return [...col];
  });

  return {
    state: {
      ...state,
      columns: nextColumns,
      moves: state.moves + 1,
      undoStack: [...state.undoStack, snapshot],
    },
  };
}

export function moveTileToFoundation(state, fromCol) {
  if (state.won) return { state, error: "Bạn đã hoàn thành ván!" };
  const sourceCol = state.columns[fromCol];
  if (!sourceCol || sourceCol.length === 0) {
    return { state, error: "Cột này đang trống." };
  }
  const tile = sourceCol[sourceCol.length - 1];
  if (!canSendTileToFoundation(tile, state.foundations)) {
    return {
      state,
      error: `Quân [${tile.a}|${tile.b}] chưa thể về nền [${tile.a}|0] (đang cần [${tile.a}|${
        state.foundations[tile.a] + 1
      }]).`,
    };
  }

  const snapshot = cloneSnapshot(state);
  const nextColumns = state.columns.map((col, idx) =>
    idx === fromCol ? col.slice(0, -1) : [...col]
  );
  const nextFoundations = [...state.foundations];
  nextFoundations[tile.a] = tile.b;

  const nextStacks = state.foundationStacks.map((st, idx) =>
    idx === tile.a ? [...st, tile] : [...st]
  );

  const won = getFoundationTotal(nextFoundations) === TOTAL_TABLEAU_TILES;

  return {
    state: {
      ...state,
      columns: nextColumns,
      foundations: nextFoundations,
      foundationStacks: nextStacks,
      moves: state.moves + 1,
      undoStack: [...state.undoStack, snapshot],
      won,
    },
  };
}

export function autoCollectFoundations(state) {
  if (state.won) return { state, movedCount: 0 };

  const snapshot = cloneSnapshot(state);
  const columns = state.columns.map((col) => [...col]);
  const foundations = [...state.foundations];
  const foundationStacks = state.foundationStacks.map((st) => [...st]);
  let movedCount = 0;

  let progress = true;
  while (progress) {
    progress = false;
    for (let c = 0; c < 7; c++) {
      const col = columns[c];
      if (col.length === 0) continue;
      const tile = col[col.length - 1];
      if (canSendTileToFoundation(tile, foundations)) {
        col.pop();
        foundations[tile.a] = tile.b;
        foundationStacks[tile.a].push(tile);
        movedCount++;
        progress = true;
      }
    }
  }

  if (movedCount === 0) {
    return { state, movedCount: 0 };
  }

  const won = getFoundationTotal(foundations) === TOTAL_TABLEAU_TILES;
  return {
    movedCount,
    state: {
      ...state,
      columns,
      foundations,
      foundationStacks,
      moves: state.moves + movedCount,
      undoStack: [...state.undoStack, snapshot],
      won,
    },
  };
}

export function undoMove(state) {
  if (!state.undoStack || state.undoStack.length === 0) {
    return { state, error: "Không có nước đi để hoàn tác." };
  }
  const prev = state.undoStack[state.undoStack.length - 1];
  return {
    state: {
      ...state,
      columns: prev.columns,
      foundations: prev.foundations,
      foundationStacks: prev.foundationStacks,
      moves: prev.moves,
      won: prev.won,
      undoStack: state.undoStack.slice(0, -1),
    },
  };
}

export function getAllValidMoves(state) {
  const moves = [];
  if (state.won) return moves;

  // 1. Foundation moves
  for (let c = 0; c < 7; c++) {
    const col = state.columns[c];
    if (col.length === 0) continue;
    const tile = col[col.length - 1];
    if (canSendTileToFoundation(tile, state.foundations)) {
      moves.push({
        type: "foundation",
        fromCol: c,
        tile,
      });
    }
  }

  // 2. Tableau moves
  for (let fromCol = 0; fromCol < 7; fromCol++) {
    const col = state.columns[fromCol];
    if (col.length === 0) continue;
    const minStart = getMaxMovableStartIndex(col);
    for (let startIdx = minStart; startIdx < col.length; startIdx++) {
      const run = col.slice(startIdx);
      for (let toCol = 0; toCol < 7; toCol++) {
        if (fromCol === toCol) continue;
        // Skip pointless move of whole column into an empty column
        if (startIdx === 0 && state.columns[toCol].length === 0) continue;
        if (canMoveRunToColumn(run, state.columns[toCol])) {
          moves.push({
            type: "tableau",
            fromCol,
            startIndex: startIdx,
            toCol,
            tiles: run,
          });
        }
      }
    }
  }

  return moves;
}
