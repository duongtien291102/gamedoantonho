import { TARGET_SUM, tilePips } from "./engine.js";

/**
 * Create a memory tracker for the smart Concentration Bot.
 * Tracks only tiles that were actually flipped face-up during the match.
 */
export function createBotMemory() {
  /** @type {Map<number, {id:number, a:number, b:number}>} */
  const seen = new Map();

  function observe(slotIndex, tile) {
    if (tile && Number.isInteger(slotIndex)) {
      seen.set(slotIndex, { ...tile });
    }
  }

  function pruneCollected(board) {
    for (const slot of board) {
      if (slot.collected) {
        seen.delete(slot.index);
      }
    }
  }

  function reset() {
    seen.clear();
  }

  /**
   * Pick the first tile of a Bot turn:
   * 1) If any two seen uncollected slots sum to 12, pick the first one of that known pair!
   * 2) Otherwise pick a random unseen uncollected slot to gather new information.
   * 3) Fallback to any uncollected slot.
   */
  function chooseFirstPick(state) {
    pruneCollected(state.board);
    const available = state.board.filter((s) => !s.collected);
    if (available.length === 0) return null;

    const seenEntries = Array.from(seen.entries());
    for (let i = 0; i < seenEntries.length; i++) {
      const [idxA, tileA] = seenEntries[i];
      if (state.board[idxA]?.collected) continue;
      const need = TARGET_SUM - tilePips(tileA);
      for (let j = i + 1; j < seenEntries.length; j++) {
        const [idxB, tileB] = seenEntries[j];
        if (state.board[idxB]?.collected) continue;
        if (tilePips(tileB) === need) {
          return idxA;
        }
      }
    }

    const unseen = available.filter((s) => !seen.has(s.index));
    if (unseen.length > 0) {
      return unseen[Math.floor(Math.random() * unseen.length)].index;
    }

    return available[Math.floor(Math.random() * available.length)].index;
  }

  /**
   * Pick the second tile of a Bot turn given the already flipped first slot:
   * 1) If any other seen uncollected slot complements the first tile to sum 12, pick it!
   * 2) Otherwise pick a random unseen uncollected slot (avoiding known non-matches).
   * 3) Fallback to any other uncollected slot.
   */
  function chooseSecondPick(state) {
    pruneCollected(state.board);
    const firstIdx = state.revealedIndices[0];
    if (firstIdx === undefined) return null;

    const firstTile = state.board[firstIdx]?.tile;
    if (!firstTile) return null;
    observe(firstIdx, firstTile);

    const need = TARGET_SUM - tilePips(firstTile);

    for (const [idx, tile] of seen.entries()) {
      if (idx === firstIdx) continue;
      if (state.board[idx]?.collected) continue;
      if (tilePips(tile) === need) {
        return idx;
      }
    }

    const available = state.board.filter((s) => !s.collected && s.index !== firstIdx);
    if (available.length === 0) return null;

    const unseen = available.filter((s) => !seen.has(s.index));
    if (unseen.length > 0) {
      return unseen[Math.floor(Math.random() * unseen.length)].index;
    }

    return available[Math.floor(Math.random() * available.length)].index;
  }

  return {
    observe,
    pruneCollected,
    reset,
    chooseFirstPick,
    chooseSecondPick,
    getSeenCount: () => seen.size,
  };
}
