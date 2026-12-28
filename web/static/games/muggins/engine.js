import { createDoubleSixSet, shuffleArray } from "/shared/domino-ui.js";

export const TARGET_SCORE = 100;
export const HAND_SIZE = 5;

function dealRoundData(playerCount) {
  const deck = shuffleArray(createDoubleSixSet());
  const hands = [];
  let cursor = 0;
  for (let p = 0; p < playerCount; p++) {
    hands.push(deck.slice(cursor, cursor + HAND_SIZE));
    cursor += HAND_SIZE;
  }
  const boneyard = deck.slice(cursor);
  return { hands, boneyard };
}

export function createInitialState(mode = "bot", playerCount = 2, firstPlayer = 0) {
  const count = Math.min(4, Math.max(2, Number(playerCount) || 2));
  const startIdx = Math.max(0, Math.min(count - 1, Number(firstPlayer) || 0));
  const { hands, boneyard } = dealRoundData(count);
  return {
    mode,
    playerCount: count,
    round: 1,
    starter: startIdx,
    currentPlayer: startIdx,
    board: [],
    hands,
    boneyard,
    scores: Array(count).fill(0),
    consecutivePasses: 0,
    phase: "playing", // "playing" | "round_over" | "match_over"
    roundWinner: null,
    roundEndReason: null,
    matchWinner: null,
    lastScoreEvent: null,
    turnCount: 0,
    moveHistory: [],
  };
}

export function getBoardEnds(board) {
  if (!board || board.length === 0) {
    return { leftPip: null, rightPip: null, leftIsDouble: false, rightIsDouble: false };
  }
  const first = board[0];
  const last = board[board.length - 1];
  return {
    leftPip: first.leftPip,
    rightPip: last.rightPip,
    leftIsDouble: Boolean(first.isDouble),
    rightIsDouble: Boolean(last.isDouble),
  };
}

/**
 * Muggins scoring:
 * - Single tile [a|b]: sum = a + b.
 * - >= 2 tiles: sum outermost ends; if an outermost tile is a double [x|x], count 2*x.
 * - Score exact total if total > 0 && total % 5 === 0.
 */
export function computeMugginsScore(board) {
  if (!board || board.length === 0) {
    return { leftVal: 0, rightVal: 0, total: 0, points: 0 };
  }
  if (board.length === 1) {
    const t = board[0];
    const total = t.leftPip + t.rightPip;
    const points = total > 0 && total % 5 === 0 ? total : 0;
    return { leftVal: t.leftPip, rightVal: t.rightPip, total, points };
  }
  const first = board[0];
  const last = board[board.length - 1];
  const leftVal = first.isDouble ? first.leftPip * 2 : first.leftPip;
  const rightVal = last.isDouble ? last.rightPip * 2 : last.rightPip;
  const total = leftVal + rightVal;
  const points = total > 0 && total % 5 === 0 ? total : 0;
  return { leftVal, rightVal, total, points };
}

export function getLegalSidesForTile(board, tile) {
  if (!tile) return [];
  if (!board || board.length === 0) return ["first"];
  const { leftPip, rightPip } = getBoardEnds(board);
  const sides = [];
  if (tile.a === leftPip || tile.b === leftPip) sides.push("left");
  if (tile.a === rightPip || tile.b === rightPip) sides.push("right");
  return sides;
}

export function getAllLegalMoves(state, playerIndex = state.currentPlayer) {
  const hand = state.hands[playerIndex] || [];
  const moves = [];
  hand.forEach((tile, tileIndex) => {
    const sides = getLegalSidesForTile(state.board, tile);
    sides.forEach((side) => {
      moves.push({ tileIndex, tile, side });
    });
  });
  return moves;
}

export function hasAnyLegalMove(state, playerIndex = state.currentPlayer) {
  const hand = state.hands[playerIndex] || [];
  return hand.some((tile) => getLegalSidesForTile(state.board, tile).length > 0);
}

export function buildPlacedTile(board, tile, side, playerIndex) {
  const isDouble = tile.a === tile.b;
  if (board.length === 0 || side === "first") {
    return {
      id: tile.id,
      a: tile.a,
      b: tile.b,
      leftPip: tile.a,
      rightPip: tile.b,
      isDouble,
      playedBy: playerIndex,
    };
  }

  const { leftPip: boardLeft, rightPip: boardRight } = getBoardEnds(board);
  if (side === "left") {
    const flip = tile.b !== boardLeft;
    return {
      id: tile.id,
      a: tile.a,
      b: tile.b,
      leftPip: flip ? tile.b : tile.a,
      rightPip: flip ? tile.a : tile.b,
      isDouble,
      playedBy: playerIndex,
    };
  }

  // side === "right"
  const flip = tile.a !== boardRight;
  return {
    id: tile.id,
    a: tile.a,
    b: tile.b,
    leftPip: flip ? tile.b : tile.a,
    rightPip: flip ? tile.a : tile.b,
    isDouble,
    playedBy: playerIndex,
  };
}

export function applyPlayMove(state, tileIndex, side) {
  if (state.phase !== "playing") return state;
  const player = state.currentPlayer;
  const hand = state.hands[player];
  const tile = hand?.[tileIndex];
  if (!tile) return state;

  const legalSides = getLegalSidesForTile(state.board, tile);
  const resolvedSide = state.board.length === 0 ? "first" : side;
  if (!legalSides.includes(resolvedSide)) return state;

  const placed = buildPlacedTile(state.board, tile, resolvedSide, player);
  const nextBoard =
    resolvedSide === "left"
      ? [placed, ...state.board]
      : [...state.board, placed];

  const nextHands = state.hands.map((h, idx) =>
    idx === player ? h.filter((_, i) => i !== tileIndex) : h
  );

  const scoreInfo = computeMugginsScore(nextBoard);
  const nextScores = [...state.scores];
  nextScores[player] += scoreInfo.points;

  const nextTurn = state.turnCount + 1;
  const ends = getBoardEnds(nextBoard);
  const historyEntry = {
    turn: nextTurn,
    round: state.round,
    player,
    type: "play",
    tileText: `[${tile.a}|${tile.b}]`,
    side: resolvedSide,
    totalEnds: scoreInfo.total,
    points: scoreInfo.points,
    boardEnds: `${ends.leftPip}..${ends.rightPip}`,
  };

  let phase = "playing";
  let roundWinner = null;
  let roundEndReason = null;
  let matchWinner = null;
  let currentPlayer = (player + 1) % state.playerCount;

  if (nextScores[player] >= TARGET_SCORE) {
    phase = "match_over";
    matchWinner = player;
    if (nextHands[player].length === 0) {
      roundWinner = player;
      roundEndReason = "empty";
    }
  } else if (nextHands[player].length === 0) {
    phase = "round_over";
    roundWinner = player;
    roundEndReason = "empty";
  }

  return {
    ...state,
    currentPlayer,
    board: nextBoard,
    hands: nextHands,
    scores: nextScores,
    consecutivePasses: 0,
    phase,
    roundWinner,
    roundEndReason,
    matchWinner,
    lastScoreEvent:
      scoreInfo.points > 0
        ? { player, points: scoreInfo.points, total: scoreInfo.total, round: state.round }
        : null,
    turnCount: nextTurn,
    moveHistory: [historyEntry, ...state.moveHistory].slice(0, 60),
  };
}

export function applyDrawTile(state) {
  if (state.phase !== "playing") return state;
  const player = state.currentPlayer;
  if (hasAnyLegalMove(state, player) || state.boneyard.length === 0) {
    return state;
  }

  const drawn = state.boneyard[0];
  const nextBoneyard = state.boneyard.slice(1);
  const nextHands = state.hands.map((h, idx) =>
    idx === player ? [...h, drawn] : h
  );

  const nextTurn = state.turnCount + 1;
  const historyEntry = {
    turn: nextTurn,
    round: state.round,
    player,
    type: "draw",
    points: 0,
    boneyardLeft: nextBoneyard.length,
  };

  return {
    ...state,
    hands: nextHands,
    boneyard: nextBoneyard,
    consecutivePasses: 0,
    lastScoreEvent: null,
    turnCount: nextTurn,
    moveHistory: [historyEntry, ...state.moveHistory].slice(0, 60),
  };
}

export function applyPassTurn(state) {
  if (state.phase !== "playing") return state;
  const player = state.currentPlayer;
  if (hasAnyLegalMove(state, player) || state.boneyard.length > 0) {
    return state;
  }

  const nextPasses = state.consecutivePasses + 1;
  const isBlocked = nextPasses >= state.playerCount;
  const nextTurn = state.turnCount + 1;

  const historyEntry = {
    turn: nextTurn,
    round: state.round,
    player,
    type: "pass",
    points: 0,
  };

  return {
    ...state,
    currentPlayer: isBlocked ? player : (player + 1) % state.playerCount,
    consecutivePasses: nextPasses,
    phase: isBlocked ? "round_over" : "playing",
    roundWinner: null,
    roundEndReason: isBlocked ? "blocked" : null,
    lastScoreEvent: null,
    turnCount: nextTurn,
    moveHistory: [historyEntry, ...state.moveHistory].slice(0, 60),
  };
}

export function startNextRound(state) {
  if (state.phase !== "round_over") return state;
  const { hands, boneyard } = dealRoundData(state.playerCount);
  const nextStarter =
    state.roundWinner !== null
      ? state.roundWinner
      : (state.starter + 1) % state.playerCount;

  return {
    ...state,
    round: state.round + 1,
    starter: nextStarter,
    currentPlayer: nextStarter,
    board: [],
    hands,
    boneyard,
    consecutivePasses: 0,
    phase: "playing",
    roundWinner: null,
    roundEndReason: null,
    lastScoreEvent: null,
  };
}
