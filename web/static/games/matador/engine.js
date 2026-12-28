import { createDoubleSixSet, shuffleArray } from "/shared/domino-ui.js";

export function isMatador(tile) {
  return (tile.a === 0 && tile.b === 0) || tile.a + tile.b === 7;
}

export function pipTotal(hand) {
  return hand.reduce((sum, t) => sum + t.a + t.b, 0);
}

export function createInitialState(mode = "bot", numPlayers = 2, firstPlayer = 0) {
  const n = Math.max(2, Math.min(4, Number(numPlayers) || 2));
  const startIdx = Math.max(0, Math.min(n - 1, Number(firstPlayer) || 0));
  const deck = shuffleArray(createDoubleSixSet());

  const hands = [];
  let cursor = 0;
  for (let i = 0; i < n; i++) {
    hands.push(deck.slice(cursor, cursor + 5));
    cursor += 5;
  }
  const boneyard = deck.slice(cursor);

  return {
    mode,
    numPlayers: n,
    hands,
    boneyard,
    line: [],
    leftEnd: null,
    rightEnd: null,
    currentPlayer: startIdx,
    drawnCountThisTurn: 0,
    drawnTileId: null,
    consecutivePasses: 0,
    winner: null,
    turnCount: 0,
    moveHistory: [],
  };
}

/**
 * Compute all valid placement options for a single tile on the current board.
 * Each option: { side: "center" | "left" | "right", oriented: { a, b }, outerVal: number, viaMatador: boolean }
 */
export function getTilePlacementOptions(state, tile) {
  if (state.winner !== null) return [];

  if (state.line.length === 0) {
    return [
      {
        side: "center",
        oriented: { a: tile.a, b: tile.b },
        outerVal: tile.b,
        viaMatador: isMatador(tile),
      },
    ];
  }

  const options = [];
  const matador = isMatador(tile);

  // Left end
  if (matador) {
    options.push({
      side: "left",
      oriented: { a: tile.a, b: tile.b },
      outerVal: tile.a,
      viaMatador: true,
    });
    if (tile.b !== tile.a) {
      options.push({
        side: "left",
        oriented: { a: tile.b, b: tile.a },
        outerVal: tile.b,
        viaMatador: true,
      });
    }
  } else if (state.leftEnd !== null && state.leftEnd >= 1 && state.leftEnd <= 6) {
    const need = 7 - state.leftEnd;
    if (tile.a === need) {
      options.push({
        side: "left",
        oriented: { a: tile.b, b: tile.a },
        outerVal: tile.b,
        viaMatador: false,
      });
    } else if (tile.b === need) {
      options.push({
        side: "left",
        oriented: { a: tile.a, b: tile.b },
        outerVal: tile.a,
        viaMatador: false,
      });
    }
  }

  // Right end
  if (matador) {
    options.push({
      side: "right",
      oriented: { a: tile.a, b: tile.b },
      outerVal: tile.b,
      viaMatador: true,
    });
    if (tile.b !== tile.a) {
      options.push({
        side: "right",
        oriented: { a: tile.b, b: tile.a },
        outerVal: tile.a,
        viaMatador: true,
      });
    }
  } else if (state.rightEnd !== null && state.rightEnd >= 1 && state.rightEnd <= 6) {
    const need = 7 - state.rightEnd;
    if (tile.a === need) {
      options.push({
        side: "right",
        oriented: { a: tile.a, b: tile.b },
        outerVal: tile.b,
        viaMatador: false,
      });
    } else if (tile.b === need) {
      options.push({
        side: "right",
        oriented: { a: tile.b, b: tile.a },
        outerVal: tile.a,
        viaMatador: false,
      });
    }
  }

  return options;
}

export function getLegalMoves(state, playerIndex = state.currentPlayer) {
  if (state.winner !== null) return [];
  const hand = state.hands[playerIndex] || [];
  const moves = [];
  for (const tile of hand) {
    const opts = getTilePlacementOptions(state, tile);
    for (const opt of opts) {
      moves.push({ tile, ...opt });
    }
  }
  return moves;
}

export function canDraw(state) {
  if (state.winner !== null) return false;
  if (state.boneyard.length === 0) return false;
  return getLegalMoves(state, state.currentPlayer).length === 0;
}

export function canPass(state) {
  if (state.winner !== null) return false;
  if (state.boneyard.length > 0) return false;
  return getLegalMoves(state, state.currentPlayer).length === 0;
}

function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

function pushHistory(state, entry) {
  state.moveHistory.unshift(entry);
  if (state.moveHistory.length > 60) {
    state.moveHistory.length = 60;
  }
}

export function applyPlayTile(state, tileId, side, outerVal) {
  if (state.winner !== null) return state;
  const p = state.currentPlayer;
  const hand = state.hands[p];
  const idx = hand.findIndex((t) => t.id === tileId);
  if (idx === -1) return state;

  const tile = hand[idx];
  const options = getTilePlacementOptions(state, tile);
  const chosen = options.find(
    (opt) => opt.side === side && (outerVal === undefined || opt.outerVal === outerVal)
  );
  if (!chosen) return state;

  const next = cloneState(state);
  next.hands[p].splice(idx, 1);

  const placed = {
    id: tile.id,
    a: chosen.oriented.a,
    b: chosen.oriented.b,
    isDouble: tile.a === tile.b,
    isMatador: isMatador(tile),
  };

  if (chosen.side === "left") {
    next.line.unshift(placed);
  } else {
    next.line.push(placed);
  }

  next.leftEnd = next.line[0].a;
  next.rightEnd = next.line[next.line.length - 1].b;
  next.consecutivePasses = 0;
  next.drawnCountThisTurn = 0;
  next.drawnTileId = null;
  next.turnCount += 1;

  pushHistory(next, {
    turn: next.turnCount,
    player: p,
    type: "play",
    tile: { a: placed.a, b: placed.b },
    side: chosen.side,
    outerVal: chosen.outerVal,
    viaMatador: chosen.viaMatador,
  });

  if (next.hands[p].length === 0) {
    next.winner = {
      winners: [p],
      reason: "empty",
      scores: next.hands.map((h) => pipTotal(h)),
    };
    return next;
  }

  next.currentPlayer = (p + 1) % next.numPlayers;
  return next;
}

export function applyDrawTile(state) {
  if (!canDraw(state)) return state;
  const next = cloneState(state);
  const p = next.currentPlayer;
  const drawn = next.boneyard.shift();
  next.hands[p].push(drawn);
  next.drawnCountThisTurn += 1;
  next.drawnTileId = drawn.id;

  pushHistory(next, {
    turn: next.turnCount + 1,
    player: p,
    type: "draw",
    remainingBoneyard: next.boneyard.length,
  });

  return next;
}

export function applyPassTurn(state) {
  if (!canPass(state)) return state;
  const next = cloneState(state);
  const p = next.currentPlayer;
  next.drawnCountThisTurn = 0;
  next.drawnTileId = null;
  next.turnCount += 1;
  next.consecutivePasses += 1;

  pushHistory(next, {
    turn: next.turnCount,
    player: p,
    type: "pass",
  });

  if (next.consecutivePasses >= next.numPlayers) {
    const scores = next.hands.map((h) => pipTotal(h));
    const minScore = Math.min(...scores);
    const winners = [];
    scores.forEach((s, i) => {
      if (s === minScore) winners.push(i);
    });
    next.winner = {
      winners,
      reason: "blocked",
      scores,
    };
    return next;
  }

  next.currentPlayer = (p + 1) % next.numPlayers;
  return next;
}
