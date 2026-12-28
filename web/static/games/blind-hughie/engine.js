import { createDoubleSixSet, shuffleArray } from "/shared/domino-ui.js";

/**
 * Total pips on a domino tile.
 */
export function tilePips(tile) {
  return tile.a + tile.b;
}

/**
 * Total pips remaining in a player's hand.
 */
export function handPips(hand) {
  return hand.reduce((sum, t) => sum + t.a + t.b, 0);
}

/**
 * Create initial state for Blind Hughie.
 * @param {"bot"|"pvp"} mode
 * @param {number} playerCount 2..4
 */
export function createInitialState(mode = "bot", playerCount = 2, firstPlayerIndex = 0) {
  const count = Math.max(2, Math.min(4, Number(playerCount) || 2));
  const startIdx = Math.max(0, Math.min(count - 1, Number(firstPlayerIndex) || 0));
  const tilesPerPlayer = count === 2 ? 7 : 5;
  const deck = shuffleArray(createDoubleSixSet());

  const players = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const hand = deck.slice(cursor, cursor + tilesPerPlayer);
    cursor += tilesPerPlayer;
    players.push({
      id: i + 1,
      isBot: mode === "bot" && i > 0,
      hand, // index 0 = leftmost, hand.length - 1 = rightmost
      missesSincePlay: 0,
    });
  }

  return {
    mode,
    playerCount: count,
    players,
    line: [], // Array of oriented tiles { id, a, b } from left to right
    currentPlayerIndex: startIdx, // 0..count-1
    phase: "await_flip", // "await_flip" | "revealing" | "choose_end" | "finished"
    revealedTile: null,
    matchInfo: null, // { canLeft, canRight }
    turnCount: 0,
    consecutiveMisses: 0,
    winnerIds: [], // supports tie on blocked pip count
    winReason: null, // "empty_hand" | "lowest_pips"
    lastEvent: null,
    moveHistory: [],
  };
}

export function getLineEnds(state) {
  if (!state.line || state.line.length === 0) {
    return { left: null, right: null };
  }
  return {
    left: state.line[0].a,
    right: state.line[state.line.length - 1].b,
  };
}

export function getTileMatches(state, tile) {
  if (!tile) return { canLeft: false, canRight: false };
  if (state.line.length === 0) {
    return { canLeft: true, canRight: true };
  }
  const { left, right } = getLineEnds(state);
  const canLeft = tile.a === left || tile.b === left;
  const canRight = tile.a === right || tile.b === right;
  return { canLeft, canRight };
}

function orientForLeft(tile, leftEnd) {
  // New tile goes on the left: its right half (b) must touch leftEnd
  if (tile.b === leftEnd) return { id: tile.id, a: tile.a, b: tile.b };
  return { id: tile.id, a: tile.b, b: tile.a };
}

function orientForRight(tile, rightEnd) {
  // New tile goes on the right: its left half (a) must touch rightEnd
  if (tile.a === rightEnd) return { id: tile.id, a: tile.a, b: tile.b };
  return { id: tile.id, a: tile.b, b: tile.a };
}

function clonePlayers(players) {
  return players.map((p) => ({
    ...p,
    hand: p.hand.map((t) => ({ ...t })),
  }));
}

/**
 * Step 1: Flip the active player's rightmost tile.
 * Enters "revealing" phase (or "choose_end" if both ends match and line is non-empty).
 */
export function flipRightmostTile(state) {
  if (state.phase !== "await_flip" || state.winnerIds.length > 0) return state;

  const active = state.players[state.currentPlayerIndex];
  if (!active || active.hand.length === 0) return state;

  const rightmost = active.hand[active.hand.length - 1];
  const matchInfo = getTileMatches(state, rightmost);

  return {
    ...state,
    phase: "revealing",
    revealedTile: { ...rightmost },
    matchInfo,
  };
}

/**
 * Step 2: Transition from "revealing" either to "choose_end" (if both ends match on non-empty line)
 * or directly resolve the flip (center open, single-end match, or miss).
 */
export function advanceAfterReveal(state) {
  if (state.phase !== "revealing" || !state.revealedTile) return state;

  const { canLeft, canRight } = state.matchInfo || getTileMatches(state, state.revealedTile);

  if (state.line.length === 0) {
    return placeRevealedTile(state, "center");
  }
  if (canLeft && canRight) {
    return {
      ...state,
      phase: "choose_end",
    };
  }
  if (canLeft) {
    return placeRevealedTile(state, "left");
  }
  if (canRight) {
    return placeRevealedTile(state, "right");
  }
  return missRevealedTile(state);
}

/**
 * Step 3a: Place the revealed rightmost tile on "center", "left", or "right".
 */
export function placeRevealedTile(state, side) {
  if (!state.revealedTile) return state;
  if (state.phase !== "revealing" && state.phase !== "choose_end") return state;

  const players = clonePlayers(state.players);
  const pIdx = state.currentPlayerIndex;
  const active = players[pIdx];
  const tile = active.hand.pop(); // remove rightmost tile
  if (!tile) return state;

  let nextLine = state.line.map((t) => ({ ...t }));
  const { left, right } = getLineEnds(state);

  if (nextLine.length === 0 || side === "center") {
    nextLine = [{ id: tile.id, a: tile.a, b: tile.b }];
  } else if (side === "left") {
    nextLine.unshift(orientForLeft(tile, left));
  } else if (side === "right") {
    nextLine.push(orientForRight(tile, right));
  }

  // Reset miss counters since a valid play occurred
  for (const p of players) {
    p.missesSincePlay = 0;
  }

  const nextTurn = state.turnCount + 1;
  const actionLabel =
    side === "center"
      ? "mở bàn ở giữa"
      : side === "left"
        ? "nối đầu trái"
        : "nối đầu phải";

  const moveEntry = {
    turn: nextTurn,
    playerId: active.id,
    isBot: active.isBot,
    type: "play",
    side,
    tile: { id: tile.id, a: tile.a, b: tile.b },
    text: `đặt [${tile.a}|${tile.b}] (${actionLabel})`,
    remainingAfter: active.hand.length,
  };

  const history = [moveEntry, ...state.moveHistory];

  if (active.hand.length === 0) {
    return {
      ...state,
      players,
      line: nextLine,
      phase: "finished",
      revealedTile: null,
      matchInfo: null,
      turnCount: nextTurn,
      consecutiveMisses: 0,
      winnerIds: [active.id],
      winReason: "empty_hand",
      lastEvent: moveEntry,
      moveHistory: history,
    };
  }

  const nextPlayerIndex = (pIdx + 1) % players.length;
  return {
    ...state,
    players,
    line: nextLine,
    currentPlayerIndex: nextPlayerIndex,
    phase: "await_flip",
    revealedTile: null,
    matchInfo: null,
    turnCount: nextTurn,
    consecutiveMisses: 0,
    lastEvent: moveEntry,
    moveHistory: history,
  };
}

/**
 * Step 3b: Tile does not match either end -> flip back face-down and move to LEFTMOST position.
 * Check if all players are blocked (full cycle across every player's tiles with no valid play).
 */
export function missRevealedTile(state) {
  if (!state.revealedTile || state.phase !== "revealing") return state;

  const players = clonePlayers(state.players);
  const pIdx = state.currentPlayerIndex;
  const active = players[pIdx];
  const tile = active.hand.pop(); // take from rightmost
  if (!tile) return state;

  active.hand.unshift(tile); // move to LEFTMOST position
  active.missesSincePlay += 1;

  const nextTurn = state.turnCount + 1;
  const nextConsecutiveMisses = state.consecutiveMisses + 1;

  const moveEntry = {
    turn: nextTurn,
    playerId: active.id,
    isBot: active.isBot,
    type: "miss",
    side: null,
    tile: { id: tile.id, a: tile.a, b: tile.b },
    text: `lật [${tile.a}|${tile.b}] không khớp — đẩy về đầu trái`,
    remainingAfter: active.hand.length,
  };

  const history = [moveEntry, ...state.moveHistory];

  // Full cycle check: every player has rotated through all of their tiles with no valid play
  const allBlocked = players.every((p) => p.missesSincePlay >= p.hand.length);
  if (allBlocked) {
    const scores = players.map((p) => ({
      id: p.id,
      pips: handPips(p.hand),
      tiles: p.hand.length,
    }));
    const minPips = Math.min(...scores.map((s) => s.pips));
    const tiedPips = scores.filter((s) => s.pips === minPips);
    const minTiles = Math.min(...tiedPips.map((s) => s.tiles));
    const winnerIds = tiedPips.filter((s) => s.tiles === minTiles).map((s) => s.id);

    return {
      ...state,
      players,
      phase: "finished",
      revealedTile: null,
      matchInfo: null,
      turnCount: nextTurn,
      consecutiveMisses: nextConsecutiveMisses,
      winnerIds,
      winReason: "lowest_pips",
      lastEvent: moveEntry,
      moveHistory: history,
    };
  }

  const nextPlayerIndex = (pIdx + 1) % players.length;
  return {
    ...state,
    players,
    currentPlayerIndex: nextPlayerIndex,
    phase: "await_flip",
    revealedTile: null,
    matchInfo: null,
    turnCount: nextTurn,
    consecutiveMisses: nextConsecutiveMisses,
    lastEvent: moveEntry,
    moveHistory: history,
  };
}
