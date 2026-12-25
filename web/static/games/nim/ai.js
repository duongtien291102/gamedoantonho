/**
 * Optimal Misère Nim AI using Nim-sum (XOR) + endgame parity rule.
 */

/**
 * Compute optimal move { rowIndex, count } for the current remaining counts.
 * @param {number[]} counts
 * @returns {{ rowIndex: number, count: number } | null}
 */
export function chooseBotMove(counts) {
  const nonEmptyRows = counts
    .map((c, idx) => ({ idx, c }))
    .filter((item) => item.c > 0);

  if (nonEmptyRows.length === 0) return null;

  const bigRows = nonEmptyRows.filter((item) => item.c > 1);

  // Misère Endgame: at most one row has > 1 stick.
  // Goal: leave an ODD number of rows of size 1 (and 0 rows of size > 1).
  if (bigRows.length <= 1) {
    if (bigRows.length === 1) {
      const targetRow = bigRows[0];
      const onesCount = nonEmptyRows.filter((item) => item.c === 1).length;
      if (onesCount % 2 === 0) {
        // Leave targetRow with 1 stick -> total 1-rows becomes odd
        return { rowIndex: targetRow.idx, count: targetRow.c - 1 };
      }
      // Leave targetRow with 0 sticks -> total 1-rows stays odd
      return { rowIndex: targetRow.idx, count: targetRow.c };
    }

    // All remaining rows have 1 stick -> forced to take 1
    return { rowIndex: nonEmptyRows[0].idx, count: 1 };
  }

  // Standard Nim-sum phase (>= 2 rows have > 1 stick)
  const nimSum = counts.reduce((acc, c) => acc ^ c, 0);

  if (nimSum !== 0) {
    for (const item of nonEmptyRows) {
      const desired = item.c ^ nimSum;
      if (desired < item.c) {
        return { rowIndex: item.idx, count: item.c - desired };
      }
    }
  }

  // Losing position (nimSum === 0): take 1 stick from the largest row
  // to keep the game going and allow human mistakes.
  let maxRow = nonEmptyRows[0];
  for (const item of nonEmptyRows) {
    if (item.c > maxRow.c) maxRow = item;
  }
  return { rowIndex: maxRow.idx, count: 1 };
}
