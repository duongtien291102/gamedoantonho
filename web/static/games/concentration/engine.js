import { createDoubleSixSet, shuffleArray } from "/shared/domino-ui.js";

export const TARGET_SUM = 12;

export function tilePips(tile) {
  return tile.a + tile.b;
}

/**
 * Create initial state for Concentration (Domino Trí Nhớ).
 * 28 tiles arranged face-down in a 4x7 grid.
 * @param {"bot"|"pvp"} mode
 * @param {number} playerCount 2..4
 */
export function createInitialState(mode = "bot", playerCount = 2, firstPlayerIndex = 0) {
  const count = mode === "bot" ? 2 : Math.max(2, Math.min(4, Number(playerCount) || 2));
  const startIdx = Math.max(0, Math.min(count - 1, Number(firstPlayerIndex) || 0));
  const shuffled = shuffleArray(createDoubleSixSet());

  const board = shuffled.map((tile, index) => ({
    index,
    tile,
    collected: false,
    collectedBy: null,
  }));

  const players = [];
  for (let i = 0; i < count; i++) {
    players.push({
      id: i + 1,
      isBot: mode === "bot" && i > 0,
      collectedTiles: [],
    });
  }

  return {
    mode,
    playerCount: count,
    board,
    players,
    currentPlayerIndex: startIdx,
    revealedIndices: [], // 0, 1, or 2 slot indices currently face-up
    phase: "pick_first", // "pick_first" | "pick_second" | "resolving" | "finished"
    lastPairMatch: null, // true | false | null
    turnCount: 0,
    winnerIds: [],
    lastEvent: null,
    moveHistory: [],
  };
}

export function getRemainingCount(state) {
  return state.board.filter((slot) => !slot.collected).length;
}

/**
 * Flip a face-down tile on the 4x7 grid.
 */
export function flipBoardTile(state, slotIndex) {
  if (state.phase !== "pick_first" && state.phase !== "pick_second") return state;
  const slot = state.board[slotIndex];
  if (!slot || slot.collected) return state;
  if (state.revealedIndices.includes(slotIndex)) return state;

  const nextRevealed = [...state.revealedIndices, slotIndex];

  if (nextRevealed.length === 1) {
    return {
      ...state,
      revealedIndices: nextRevealed,
      phase: "pick_second",
      lastPairMatch: null,
    };
  }

  if (nextRevealed.length === 2) {
    const t1 = state.board[nextRevealed[0]].tile;
    const t2 = state.board[nextRevealed[1]].tile;
    const isMatch = tilePips(t1) + tilePips(t2) === TARGET_SUM;

    return {
      ...state,
      revealedIndices: nextRevealed,
      phase: "resolving",
      lastPairMatch: isMatch,
    };
  }

  return state;
}

/**
 * Resolve the 2 currently revealed tiles:
 * - If sum === 12: collect both tiles (+2) and active player CONTINUES their turn!
 * - If sum !== 12: flip both back face-down and pass turn to next player.
 */
export function resolveRevealedPair(state) {
  if (state.phase !== "resolving" || state.revealedIndices.length !== 2) return state;

  const [idx1, idx2] = state.revealedIndices;
  const slot1 = state.board[idx1];
  const slot2 = state.board[idx2];
  if (!slot1 || !slot2) return state;

  const sum = tilePips(slot1.tile) + tilePips(slot2.tile);
  const isMatch = sum === TARGET_SUM;

  const players = state.players.map((p) => ({
    ...p,
    collectedTiles: p.collectedTiles.map((t) => ({ ...t })),
  }));
  const active = players[state.currentPlayerIndex];
  const nextTurn = state.turnCount + 1;

  if (isMatch) {
    const board = state.board.map((s, idx) =>
      idx === idx1 || idx === idx2
        ? { ...s, collected: true, collectedBy: active.id }
        : s
    );

    active.collectedTiles.push({ ...slot1.tile }, { ...slot2.tile });

    const moveEntry = {
      turn: nextTurn,
      playerId: active.id,
      isBot: active.isBot,
      matched: true,
      sum,
      tiles: [{ ...slot1.tile }, { ...slot2.tile }],
      indices: [idx1, idx2],
      text: `lật [${slot1.tile.a}|${slot1.tile.b}] + [${slot2.tile.a}|${slot2.tile.b}] = 12 (Thu thập +2, đi tiếp!)`,
    };
    const history = [moveEntry, ...state.moveHistory];

    const remaining = board.filter((s) => !s.collected).length;
    if (remaining === 0) {
      const maxCount = Math.max(...players.map((p) => p.collectedTiles.length));
      const winnerIds = players
        .filter((p) => p.collectedTiles.length === maxCount)
        .map((p) => p.id);

      return {
        ...state,
        board,
        players,
        revealedIndices: [],
        phase: "finished",
        lastPairMatch: null,
        turnCount: nextTurn,
        winnerIds,
        lastEvent: moveEntry,
        moveHistory: history,
      };
    }

    // Match -> keep currentPlayerIndex!
    return {
      ...state,
      board,
      players,
      revealedIndices: [],
      phase: "pick_first",
      lastPairMatch: null,
      turnCount: nextTurn,
      lastEvent: moveEntry,
      moveHistory: history,
    };
  }

  // Mismatch -> flip back face-down and pass turn
  const moveEntry = {
    turn: nextTurn,
    playerId: active.id,
    isBot: active.isBot,
    matched: false,
    sum,
    tiles: [{ ...slot1.tile }, { ...slot2.tile }],
    indices: [idx1, idx2],
    text: `lật [${slot1.tile.a}|${slot1.tile.b}] + [${slot2.tile.a}|${slot2.tile.b}] = ${sum} ≠ 12`,
  };
  const history = [moveEntry, ...state.moveHistory];

  const nextPlayerIndex = (state.currentPlayerIndex + 1) % players.length;

  return {
    ...state,
    players,
    currentPlayerIndex: nextPlayerIndex,
    revealedIndices: [],
    phase: "pick_first",
    lastPairMatch: null,
    turnCount: nextTurn,
    lastEvent: moveEntry,
    moveHistory: history,
  };
}
