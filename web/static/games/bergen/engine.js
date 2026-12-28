import { createDoubleSixSet, shuffleArray } from "/shared/domino-ui.js";

export const TARGET_SCORE = 15;
export const HAND_SIZE = 5;
export const EMPTY_HAND_BONUS = 2;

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
 * Bergen scoring:
 * - If both outer ends have the SAME pip number: +2 points.
 * - If both outer ends have the SAME pip number AND at least one end tile is a double [x|x]: +3 points.
 */
export function computeBergenScore(board) {
  if (!board || board.length === 0) {
    return { leftPip: null, rightPip: null, matched: false, hasDouble: false, points: 0 };
  }
  const first = board[0];
  const last = board[board.length - 1];
  const leftPip = first.leftPip;
  const rightPip = last.rightPip;
  const matched = leftPip === rightPip;
  if (!matched) {
    return { leftPip, rightPip, matched: false, hasDouble: false, points: 0 };
  }
  const hasDouble = Boolean(first.isDouble || last.isDouble);
  return {
    leftPip,
    rightPip,
    matched: true,
    hasDouble,
    points: hasDouble ? 3 : 2,
  };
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

  const scoreInfo = computeBergenScore(nextBoard);
  const emptiedHand = nextHands[player].length === 0;
  const emptyBonus = emptiedHand ? EMPTY_HAND_BONUS : 0;
  const totalPointsGained = scoreInfo.points + emptyBonus;

  const nextScores = [...state.scores];
  nextScores[player] += totalPointsGained;

  const nextTurn = state.turnCount + 1;
  const ends = getBoardEnds(nextBoard);
  const historyEntry = {
    turn: nextTurn,
    round: state.round,
    player,
    type: "play",
    tileText: `[${tile.a}|${tile.b}]`,
    side: resolvedSide,
    playPoints: scoreInfo.points,
    emptyBonus,
    points: totalPointsGained,
    matchedPip: scoreInfo.matched ? scoreInfo.leftPip : null,
    hasDouble: scoreInfo.hasDouble,
    boardEnds: `${ends.leftPip}..${ends.rightPip}`,
  };

  let phase = "playing";
  let roundWinner = null;
  let roundEndReason = null;
  let matchWinner = null;
  const currentPlayer = (player + 1) % state.playerCount;

  if (nextScores[player] >= TARGET_SCORE) {
    phase = "match_over";
    matchWinner = player;
    if (emptiedHand) {
      roundWinner = player;
      roundEndReason = "empty";
    }
  } else if (emptiedHand) {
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
      totalPointsGained > 0
        ? {
            player,
            points: totalPointsGained,
            playPoints: scoreInfo.points,
            emptyBonus,
            matchedPip: scoreInfo.matched ? scoreInfo.leftPip : null,
            hasDouble: scoreInfo.hasDouble,
            round: state.round,
          }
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
