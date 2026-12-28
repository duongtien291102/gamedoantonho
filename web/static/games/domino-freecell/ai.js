import {
  canMoveRunToColumn,
  canSendTileToFoundation,
  getFoundationTotal,
  getMaxMovableStartIndex,
  TOTAL_TABLEAU_TILES,
} from "./engine.js";

function stateKey(columns, foundations) {
  return (
    foundations.join(",") +
    "|" +
    columns.map((c) => c.map((t) => `${t.a}.${t.b}`).join("-")).join("/")
  );
}

function heuristic(columns, foundations) {
  const fTotal = getFoundationTotal(foundations);
  let emptyCols = 0;
  let orderedPairs = 0;
  for (const col of columns) {
    if (col.length === 0) {
      emptyCols++;
      continue;
    }
    for (let i = 0; i < col.length - 1; i++) {
      if (col[i + 1].b === col[i].b - 1) orderedPairs++;
    }
  }
  return fTotal * 12 + emptyCols * 5 + orderedPairs * 2;
}

function generateCandidateMoves(columns, foundations) {
  const moves = [];

  // Foundation moves first
  for (let c = 0; c < 7; c++) {
    const col = columns[c];
    if (col.length === 0) continue;
    const tile = col[col.length - 1];
    if (canSendTileToFoundation(tile, foundations)) {
      moves.push({
        type: "foundation",
        fromCol: c,
        tile,
      });
    }
  }

  // Tableau moves (prefer moving largest movable run or splitting to expose foundation tile)
  let usedEmptyTarget = false;
  for (let fromCol = 0; fromCol < 7; fromCol++) {
    const col = columns[fromCol];
    if (col.length === 0) continue;
    const minStart = getMaxMovableStartIndex(col);

    for (let startIdx = minStart; startIdx < col.length; startIdx++) {
      const run = col.slice(startIdx);
      for (let toCol = 0; toCol < 7; toCol++) {
        if (fromCol === toCol) continue;
        const targetCol = columns[toCol];
        if (targetCol.length === 0) {
          if (startIdx === 0) continue; // pointless moving entire column to empty column
          if (usedEmptyTarget) continue; // symmetry break among empty columns
        }
        if (canMoveRunToColumn(run, targetCol)) {
          if (targetCol.length === 0) usedEmptyTarget = true;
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

function applySimMove(columns, foundations, move) {
  const nextCols = columns.map((c) => [...c]);
  const nextFounds = [...foundations];

  if (move.type === "foundation") {
    const tile = nextCols[move.fromCol].pop();
    nextFounds[tile.a] = tile.b;
  } else {
    const moving = nextCols[move.fromCol].slice(move.startIndex);
    nextCols[move.fromCol] = nextCols[move.fromCol].slice(0, move.startIndex);
    nextCols[move.toCol] = [...nextCols[move.toCol], ...moving];
  }
  return { columns: nextCols, foundations: nextFounds };
}

function describeHint(move, columns, foundations) {
  if (move.type === "foundation") {
    return `Đưa [${move.tile.a}|${move.tile.b}] ở Cột ${move.fromCol} lên nền [${move.tile.a}|0].`;
  }
  const head = move.tiles[0];
  const count = move.tiles.length;
  const targetCol = columns[move.toCol];
  const exposed =
    move.startIndex > 0 ? columns[move.fromCol][move.startIndex - 1] : null;
  const exposesFoundation =
    exposed && canSendTileToFoundation(exposed, foundations);

  const moveText =
    count > 1
      ? `Di chuyển chuỗi ${count} quân (từ [${head.a}|${head.b}]) ở Cột ${move.fromCol}`
      : `Di chuyển [${head.a}|${head.b}] ở Cột ${move.fromCol}`;

  const destText =
    targetCol.length === 0
      ? `sang Cột ${move.toCol} đang trống`
      : `xuống dưới [${targetCol[targetCol.length - 1].a}|${
          targetCol[targetCol.length - 1].b
        }] ở Cột ${move.toCol}`;

  const whyText = exposesFoundation
    ? ` để mở quân [${exposed.a}|${exposed.b}] thu về nền!`
    : targetCol.length === 0
    ? " để giải phóng quân bên dưới."
    : " để nối chuỗi giảm dần.";

  return `${moveText} ${destText}${whyText}`;
}

/**
 * Finds the best next move using a bounded greedy-best-first search
 * to look ahead for wins or foundation progress.
 */
export function findBestHint(state) {
  if (state.won) return null;

  const rootMoves = generateCandidateMoves(state.columns, state.foundations);
  if (rootMoves.length === 0) return null;

  // Immediate safe foundation check (b <= 2 or all smaller b already placed)
  const immediateFound = rootMoves.find((m) => m.type === "foundation");
  if (immediateFound) {
    return {
      ...immediateFound,
      reason: describeHint(immediateFound, state.columns, state.foundations),
    };
  }

  // Bounded Best-First Search (up to 700 expansions)
  const visited = new Set([stateKey(state.columns, state.foundations)]);
  const queue = [];

  for (const m of rootMoves) {
    const next = applySimMove(state.columns, state.foundations, m);
    const key = stateKey(next.columns, next.foundations);
    if (visited.has(key)) continue;
    visited.add(key);

    if (getFoundationTotal(next.foundations) === TOTAL_TABLEAU_TILES) {
      return {
        ...m,
        reason: describeHint(m, state.columns, state.foundations),
      };
    }

    queue.push({
      columns: next.columns,
      foundations: next.foundations,
      firstMove: m,
      score: heuristic(next.columns, next.foundations),
      depth: 1,
    });
  }

  let bestProgressNode = null;
  const startFoundTotal = getFoundationTotal(state.foundations);
  let expansions = 0;

  while (queue.length > 0 && expansions < 650) {
    queue.sort((a, b) => b.score - a.score || a.depth - b.depth);
    const node = queue.shift();
    expansions++;

    const fTotal = getFoundationTotal(node.foundations);
    if (fTotal === TOTAL_TABLEAU_TILES) {
      return {
        ...node.firstMove,
        reason: describeHint(node.firstMove, state.columns, state.foundations),
      };
    }

    if (
      fTotal > startFoundTotal &&
      (!bestProgressNode ||
        fTotal > getFoundationTotal(bestProgressNode.foundations) ||
        (fTotal === getFoundationTotal(bestProgressNode.foundations) &&
          node.depth < bestProgressNode.depth))
    ) {
      bestProgressNode = node;
    }

    if (node.depth >= 8) continue;

    const nextMoves = generateCandidateMoves(node.columns, node.foundations);
    for (const nm of nextMoves) {
      const next = applySimMove(node.columns, node.foundations, nm);
      const key = stateKey(next.columns, next.foundations);
      if (visited.has(key)) continue;
      visited.add(key);
      queue.push({
        columns: next.columns,
        foundations: next.foundations,
        firstMove: node.firstMove,
        score: heuristic(next.columns, next.foundations) - node.depth * 0.5,
        depth: node.depth + 1,
      });
    }
  }

  if (bestProgressNode) {
    return {
      ...bestProgressNode.firstMove,
      reason: describeHint(
        bestProgressNode.firstMove,
        state.columns,
        state.foundations
      ),
    };
  }

  // Fallback: score root moves directly
  let bestRoot = rootMoves[0];
  let bestScore = -Infinity;
  for (const m of rootMoves) {
    const next = applySimMove(state.columns, state.foundations, m);
    let s = heuristic(next.columns, next.foundations);
    if (m.type === "tableau" && state.columns[m.toCol].length > 0) s += 4;
    if (m.type === "tableau" && m.startIndex === getMaxMovableStartIndex(state.columns[m.fromCol])) {
      s += 2;
    }
    if (s > bestScore) {
      bestScore = s;
      bestRoot = m;
    }
  }

  return {
    ...bestRoot,
    reason: describeHint(bestRoot, state.columns, state.foundations),
  };
}
