import { getLineEnds } from "./engine.js";

/**
 * Count how many times each pip value (0..6) already appears on the public board line.
 * Each pip value appears on 7 distinct tiles in a Double-Six set (8 pip halves total if counting doubles twice,
 * or 7 tiles containing that pip). Counting tiles containing pip `v` already on the line helps the Bot
 * estimate how scarce that pip is in hidden hands!
 */
function countPlayedTilesWithPip(line, pipVal) {
  let count = 0;
  for (const t of line) {
    if (t.a === pipVal || t.b === pipVal) {
      count += 1;
    }
  }
  return count;
}

/**
 * When a bot's flipped tile matches BOTH ends, choose "left" or "right".
 * Strategy: prefer leaving open ends whose pip values are already heavily depleted on the board
 * (harder for opponents to match), and slightly favor matching the same value on both ends if scarce.
 */
export function chooseBotEnd(state) {
  const tile = state.revealedTile;
  if (!tile) return "left";

  const { left, right } = getLineEnds(state);
  if (left === null || right === null) return "center";

  // Simulate new open ends for playing left vs right
  const newLeftForLeftPlay = tile.b === left ? tile.a : tile.b;
  const newRightForRightPlay = tile.a === right ? tile.b : tile.a;

  const scoreLeftPlay =
    countPlayedTilesWithPip(state.line, newLeftForLeftPlay) * 2 +
    countPlayedTilesWithPip(state.line, right) +
    (newLeftForLeftPlay === right ? 0.5 : 0);

  const scoreRightPlay =
    countPlayedTilesWithPip(state.line, left) +
    countPlayedTilesWithPip(state.line, newRightForRightPlay) * 2 +
    (left === newRightForRightPlay ? 0.5 : 0);

  return scoreLeftPlay >= scoreRightPlay ? "left" : "right";
}
