import { createDoubleSixSet, shuffleArray } from "/shared/domino-ui.js";

export function pipTotal(hand) {
  return hand.reduce((sum, t) => sum + t.a + t.b, 0);
}

export function trainKeyForPlayer(playerIndex) {
  return `p${playerIndex}`;
}

export function createInitialState(mode = "bot", numPlayers = 2, firstPlayer = 0) {
  const n = Math.max(2, Math.min(4, Number(numPlayers) || 2));
  const startIdx = Math.max(0, Math.min(n - 1, Number(firstPlayer) || 0));
  const fullSet = createDoubleSixSet();
  const remaining = shuffleArray(fullSet.filter((t) => !(t.a === 6 && t.b === 6)));

  const handSize = n === 2 ? 7 : 5;
  const hands = [];
  let cursor = 0;
  for (let i = 0; i < n; i++) {
    hands.push(remaining.slice(cursor, cursor + handSize));
    cursor += handSize;
  }
  const boneyard = remaining.slice(cursor);

  const trains = {};
  for (let i = 0; i < n; i++) {
    trains[trainKeyForPlayer(i)] = {
      owner: i,
      tiles: [],
      openEnd: 6,
      isOpen: false,
    };
  }
  trains.mexican = {
    owner: "mexican",
    tiles: [],
    openEnd: 6,
    isOpen: true,
  };

  return {
    mode,
    numPlayers: n,
    hands,
    boneyard,
    trains,
    currentPlayer: startIdx,
    hasDrawn: false,
    drawnTileId: null,
    pendingDouble: null,
    extraDoublePlay: false,
    consecutivePasses: 0,
    winner: null,
    turnCount: 0,
    moveHistory: [],
  };
}

export function getLegalTrainKeys(state, playerIndex = state.currentPlayer) {
  if (state.winner !== null) return [];
  if (state.pendingDouble) {
    return [state.pendingDouble.trainKey];
  }
  const keys = [trainKeyForPlayer(playerIndex), "mexican"];
  for (let i = 0; i < state.numPlayers; i++) {
    if (i === playerIndex) continue;
    const key = trainKeyForPlayer(i);
    if (state.trains[key]?.isOpen) {
      keys.push(key);
    }
  }
  return keys;
}

export function canTilePlayOnTrain(tile, train) {
  return tile.a === train.openEnd || tile.b === train.openEnd;
}

export function getLegalMoves(state, playerIndex = state.currentPlayer) {
  if (state.winner !== null) return [];
  const hand = state.hands[playerIndex] || [];
  const trainKeys = getLegalTrainKeys(state, playerIndex);
  const moves = [];
  for (const trainKey of trainKeys) {
    const train = state.trains[trainKey];
    if (!train) continue;
    for (const tile of hand) {
      if (canTilePlayOnTrain(tile, train)) {
        moves.push({ tile, trainKey });
      }
    }
  }
  return moves;
}

export function canDraw(state) {
  if (state.winner !== null) return false;
  if (state.hasDrawn || state.boneyard.length === 0) return false;
  return getLegalMoves(state, state.currentPlayer).length === 0;
}

export function canPass(state) {
  if (state.winner !== null) return false;
  if (getLegalMoves(state, state.currentPlayer).length > 0) return false;
  return state.hasDrawn || state.boneyard.length === 0;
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

export function applyPlayTile(state, tileId, trainKey) {
  if (state.winner !== null) return state;
  const p = state.currentPlayer;
  const legalTrainKeys = getLegalTrainKeys(state, p);
  if (!legalTrainKeys.includes(trainKey)) return state;

  const next = cloneState(state);
  const hand = next.hands[p];
  const idx = hand.findIndex((t) => t.id === tileId);
  if (idx === -1) return state;

  const tile = hand[idx];
  const train = next.trains[trainKey];
  if (!train || !canTilePlayOnTrain(tile, train)) return state;

  hand.splice(idx, 1);

  const connectVal = train.openEnd;
  const outerVal = tile.a === connectVal ? tile.b : tile.a;
  train.tiles.push({
    id: tile.id,
    a: connectVal,
    b: outerVal,
    isDouble: tile.a === tile.b,
  });
  train.openEnd = outerVal;

  const closedOwnCoin = trainKey === trainKeyForPlayer(p) && train.isOpen;
  if (trainKey === trainKeyForPlayer(p)) {
    train.isOpen = false;
  }

  next.consecutivePasses = 0;
  next.hasDrawn = false;
  next.drawnTileId = null;
  next.turnCount += 1;

  const wasDouble = tile.a === tile.b;
  const satisfiedDouble = Boolean(next.pendingDouble && next.pendingDouble.trainKey === trainKey);

  pushHistory(next, {
    turn: next.turnCount,
    player: p,
    type: "play",
    tile: { a: tile.a, b: tile.b },
    trainKey,
    wasDouble,
    satisfiedDouble,
    closedOwnCoin,
  });

  if (hand.length === 0) {
    const scores = next.hands.map((h) => pipTotal(h));
    next.pendingDouble = null;
    next.extraDoublePlay = false;
    next.winner = {
      winners: [p],
      reason: "empty",
      scores,
    };
    return next;
  }

  if (wasDouble) {
    next.pendingDouble = {
      trainKey,
      value: tile.a,
      byPlayer: p,
    };
    next.extraDoublePlay = true;
    return next;
  }

  next.pendingDouble = null;
  next.extraDoublePlay = false;
  next.currentPlayer = (p + 1) % next.numPlayers;
  return next;
}

export function applyDrawTile(state) {
  if (!canDraw(state)) return state;
  const next = cloneState(state);
  const p = next.currentPlayer;
  const drawn = next.boneyard.shift();
  next.hands[p].push(drawn);
  next.hasDrawn = true;
  next.drawnTileId = drawn.id;
  next.consecutivePasses = 0;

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
  const ownKey = trainKeyForPlayer(p);
  next.trains[ownKey].isOpen = true;

  next.hasDrawn = false;
  next.drawnTileId = null;
  next.extraDoublePlay = false;
  next.turnCount += 1;

  if (next.boneyard.length === 0) {
    next.consecutivePasses += 1;
  } else {
    next.consecutivePasses = 0;
  }

  pushHistory(next, {
    turn: next.turnCount,
    player: p,
    type: "pass",
    openedOwnTrain: true,
    pendingDouble: Boolean(next.pendingDouble),
  });

  if (next.boneyard.length === 0 && next.consecutivePasses >= next.numPlayers) {
    const scores = next.hands.map((h) => pipTotal(h));
    const minScore = Math.min(...scores);
    const winners = [];
    scores.forEach((s, idx) => {
      if (s === minScore) winners.push(idx);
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
