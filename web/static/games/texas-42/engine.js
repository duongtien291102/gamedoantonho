import { createDoubleSixSet, shuffleArray } from "/shared/domino-ui.js";

export const TEAM_A = 0; // P1 (0) & P3 (2)
export const TEAM_B = 1; // P2 (1) & P4 (3)

export function getTeam(playerIndex) {
  return playerIndex % 2;
}

export function getTilePoints(tile) {
  const sum = tile.a + tile.b;
  if (sum === 5) return 5;
  if (sum === 10) return 10;
  return 0;
}

export function isTrumpTile(tile, trump) {
  if (trump === null || trump === undefined) return false;
  return tile.a === trump || tile.b === trump;
}

export function getLeadSuit(tile, trump) {
  if (isTrumpTile(tile, trump)) return trump;
  return Math.max(tile.a, tile.b);
}

/**
 * Any tile containing trump belongs ONLY to the trump suit.
 * Non-trump tiles belong to both of their pip suits.
 */
export function tileFollowsSuit(tile, suit, trump) {
  if (suit === null || suit === undefined) return true;
  if (suit === trump) {
    return isTrumpTile(tile, trump);
  }
  if (isTrumpTile(tile, trump)) {
    return false;
  }
  return tile.a === suit || tile.b === suit;
}

export function getLegalPlays(hand, leadSuit, trump) {
  if (leadSuit === null || leadSuit === undefined) {
    return [...hand];
  }
  const matching = hand.filter((t) => tileFollowsSuit(t, leadSuit, trump));
  return matching.length > 0 ? matching : [...hand];
}

export function getTileRankInSuit(tile, suit) {
  if (tile.a === suit && tile.b === suit) return 7;
  return tile.a === suit ? tile.b : tile.a;
}

export function determineTrickWinner(trick, leadSuit, trump) {
  if (!trick || trick.length === 0) return null;
  const trumpPlays = trick.filter((p) => isTrumpTile(p.tile, trump));
  const winningSuit = trumpPlays.length > 0 ? trump : leadSuit;
  const candidates =
    trumpPlays.length > 0
      ? trumpPlays
      : trick.filter((p) => tileFollowsSuit(p.tile, leadSuit, trump));

  let best = candidates[0];
  let bestRank = getTileRankInSuit(best.tile, winningSuit);
  for (let i = 1; i < candidates.length; i++) {
    const r = getTileRankInSuit(candidates[i].tile, winningSuit);
    if (r > bestRank) {
      best = candidates[i];
      bestRank = r;
    }
  }
  return best.player;
}

export function sortHand(hand, trump = null) {
  return [...hand].sort((t1, t2) => {
    const tr1 = isTrumpTile(t1, trump) ? 1 : 0;
    const tr2 = isTrumpTile(t2, trump) ? 1 : 0;
    if (tr1 !== tr2) return tr2 - tr1;
    if (tr1 === 1) {
      return getTileRankInSuit(t2, trump) - getTileRankInSuit(t1, trump);
    }
    const max1 = Math.max(t1.a, t1.b);
    const max2 = Math.max(t2.a, t2.b);
    if (max1 !== max2) return max2 - max1;
    return Math.min(t2.a, t2.b) - Math.min(t1.a, t1.b);
  });
}

export function dealHands() {
  const deck = shuffleArray(createDoubleSixSet());
  return [
    sortHand(deck.slice(0, 7)),
    sortHand(deck.slice(7, 14)),
    sortHand(deck.slice(14, 21)),
    sortHand(deck.slice(21, 28)),
  ];
}

export function createMatchState(mode = "bot") {
  return startNewHand({
    mode,
    handNumber: 0,
    dealer: 3, // P1 (0) starts bidding first on hand 1
    teamMarks: [0, 0],
  });
}

export function startNewHand(prevState, forcedMode = null) {
  const mode = forcedMode || prevState.mode || "bot";
  const handNumber = (prevState.handNumber || 0) + 1;
  const dealer = handNumber === 1 ? 3 : ((prevState.dealer ?? 3) + 1) % 4;
  const firstBidder = (dealer + 1) % 4;
  const hands = dealHands();

  return {
    mode,
    handNumber,
    dealer,
    teamMarks: [...(prevState.teamMarks || [0, 0])],
    phase: "bidding", // "bidding" | "trump" | "playing" | "hand_over"
    hands,
    currentPlayer: firstBidder,
    bids: [null, null, null, null], // { type: "bid"|"pass", amount?: number }
    bidsCompleted: 0,
    highestBid: 0,
    bidWinner: null,
    trump: null,
    trickNumber: 0,
    leadSuit: null,
    currentTrick: [], // [{ player, tile }]
    completedTricks: [],
    lastTrick: null,
    teamPoints: [0, 0],
    trickWins: [0, 0],
    bidSuccess: null,
    handWinnerTeam: null,
    logs: [
      `Ván ${handNumber}: Chia mỗi người 7 quân. Người chia bài: P${dealer + 1}. Bắt đầu đấu giá (30–42).`,
    ],
  };
}

export function placeBid(state, player, action) {
  if (state.phase !== "bidding" || state.currentPlayer !== player) {
    return { state, error: "Chưa đến lượt đấu giá." };
  }

  const nextBids = [...state.bids];
  let highestBid = state.highestBid;
  let bidWinner = state.bidWinner;
  const nextLogs = [...state.logs];

  if (action.type === "pass") {
    nextBids[player] = { type: "pass" };
    nextLogs.unshift(`P${player + 1} bỏ lượt (Pass).`);
  } else if (action.type === "bid") {
    const amount = Number(action.amount);
    const minBid = highestBid === 0 ? 30 : highestBid + 1;
    if (!Number.isInteger(amount) || amount < minBid || amount > 42) {
      return { state, error: `Mức đấu giá hợp lệ từ ${minBid} đến 42.` };
    }
    nextBids[player] = { type: "bid", amount };
    highestBid = amount;
    bidWinner = player;
    nextLogs.unshift(`P${player + 1} đấu giá ${amount} điểm.`);
  } else {
    return { state, error: "Hành động đấu giá không hợp lệ." };
  }

  const bidsCompleted = state.bidsCompleted + 1;

  if (bidsCompleted >= 4) {
    if (highestBid === 0) {
      highestBid = 30;
      bidWinner = state.dealer;
      nextBids[state.dealer] = { type: "bid", amount: 30, forced: true };
      nextLogs.unshift(
        `Cả 4 người đều Pass — P${state.dealer + 1} (người chia) nhận thầu 30 điểm.`
      );
    } else {
      nextLogs.unshift(
        `P${bidWinner + 1} (Đội ${getTeam(bidWinner) === 0 ? "A" : "B"}) thắng đấu giá với ${highestBid} điểm!`
      );
    }
    return {
      state: {
        ...state,
        bids: nextBids,
        bidsCompleted,
        highestBid,
        bidWinner,
        phase: "trump",
        currentPlayer: bidWinner,
        logs: nextLogs.slice(0, 40),
      },
    };
  }

  return {
    state: {
      ...state,
      bids: nextBids,
      bidsCompleted,
      highestBid,
      bidWinner,
      currentPlayer: (player + 1) % 4,
      logs: nextLogs.slice(0, 40),
    },
  };
}

export function selectTrump(state, player, trumpSuit) {
  if (state.phase !== "trump" || state.bidWinner !== player) {
    return { state, error: "Không phải lượt chọn chất chủ." };
  }
  const trump = Number(trumpSuit);
  if (!Number.isInteger(trump) || trump < 0 || trump > 6) {
    return { state, error: "Chất chủ phải từ 0 đến 6." };
  }

  const sortedHands = state.hands.map((h) => sortHand(h, trump));
  const nextLogs = [
    `P${player + 1} chọn chất chủ là [${trump}]! Bắt đầu lượt 1/7.`,
    ...state.logs,
  ].slice(0, 40);

  return {
    state: {
      ...state,
      trump,
      hands: sortedHands,
      phase: "playing",
      currentPlayer: player,
      trickNumber: 1,
      leadSuit: null,
      currentTrick: [],
      logs: nextLogs,
    },
  };
}

export function playTile(state, player, tileId) {
  if (state.phase !== "playing" || state.currentPlayer !== player) {
    return { state, error: "Chưa đến lượt đánh." };
  }

  const hand = state.hands[player];
  const tile = hand.find((t) => t.id === tileId);
  if (!tile) {
    return { state, error: "Quân bài không có trên tay." };
  }

  const legal = getLegalPlays(hand, state.leadSuit, state.trump);
  if (!legal.some((t) => t.id === tileId)) {
    return { state, error: `Bạn phải đánh quân theo chất [${state.leadSuit}].` };
  }

  const nextHands = state.hands.map((h, idx) =>
    idx === player ? h.filter((t) => t.id !== tileId) : h
  );

  const leadSuit =
    state.currentTrick.length === 0 ? getLeadSuit(tile, state.trump) : state.leadSuit;
  const nextTrick = [...state.currentTrick, { player, tile }];
  const nextLogs = [
    `P${player + 1} đánh [${tile.a}|${tile.b}]${
      state.currentTrick.length === 0 ? ` (mở chất ${leadSuit})` : ""
    }.`,
    ...state.logs,
  ];

  if (nextTrick.length < 4) {
    return {
      state: {
        ...state,
        hands: nextHands,
        leadSuit,
        currentTrick: nextTrick,
        currentPlayer: (player + 1) % 4,
        logs: nextLogs.slice(0, 40),
      },
    };
  }

  // Trick complete
  const trickWinner = determineTrickWinner(nextTrick, leadSuit, state.trump);
  const winnerTeam = getTeam(trickWinner);
  const countPoints = nextTrick.reduce((acc, p) => acc + getTilePoints(p.tile), 0);
  const trickPoints = 1 + countPoints;

  const teamPoints = [...state.teamPoints];
  teamPoints[winnerTeam] += trickPoints;

  const trickWins = [...state.trickWins];
  trickWins[winnerTeam] += 1;

  const trickSummary = {
    trickNumber: state.trickNumber,
    leadSuit,
    plays: nextTrick,
    winner: trickWinner,
    winnerTeam,
    points: trickPoints,
  };

  nextLogs.unshift(
    `Lượt ${state.trickNumber}: P${trickWinner + 1} (Đội ${
      winnerTeam === 0 ? "A" : "B"
    }) ăn +${trickPoints} điểm.`
  );

  const completedTricks = [...state.completedTricks, trickSummary];

  if (completedTricks.length >= 7) {
    const biddingTeam = getTeam(state.bidWinner);
    const bidSuccess = teamPoints[biddingTeam] >= state.highestBid;
    const handWinnerTeam = bidSuccess ? biddingTeam : 1 - biddingTeam;
    const teamMarks = [...state.teamMarks];
    teamMarks[handWinnerTeam] += 1;

    nextLogs.unshift(
      bidSuccess
        ? `Kết thúc ván: Đội ${biddingTeam === 0 ? "A" : "B"} đạt ${
            teamPoints[biddingTeam]
          }/${state.highestBid}đ — HOÀN THÀNH THẦU!`
        : `Kết thúc ván: Đội ${biddingTeam === 0 ? "A" : "B"} chỉ đạt ${
            teamPoints[biddingTeam]
          }/${state.highestBid}đ — THUA THẦU! Đội ${
            handWinnerTeam === 0 ? "A" : "B"
          } thắng ván.`
    );

    return {
      state: {
        ...state,
        hands: nextHands,
        leadSuit: null,
        currentTrick: [],
        completedTricks,
        lastTrick: trickSummary,
        teamPoints,
        trickWins,
        teamMarks,
        phase: "hand_over",
        currentPlayer: trickWinner,
        bidSuccess,
        handWinnerTeam,
        logs: nextLogs.slice(0, 40),
      },
    };
  }

  return {
    state: {
      ...state,
      hands: nextHands,
      leadSuit: null,
      currentTrick: [],
      completedTricks,
      lastTrick: trickSummary,
      teamPoints,
      trickWins,
      trickNumber: state.trickNumber + 1,
      currentPlayer: trickWinner,
      logs: nextLogs.slice(0, 40),
    },
  };
}
