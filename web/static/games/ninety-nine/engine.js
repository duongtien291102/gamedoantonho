import { SUITS, createDeck, shuffleCards } from "/shared/card-ui.js";

export const TOTAL_ROUNDS = 3;
export const TRUMP_BY_ROUND = ["diamond", "spade", "heart"];

export const SUIT_BID_VALUE = {
  diamond: 0,
  spade: 1,
  heart: 2,
  club: 3,
};

const SUIT_ORDER = { diamond: 0, spade: 1, heart: 2, club: 3 };

export function sortHand(cards) {
  return [...cards].sort((a, b) => {
    if (a.suit !== b.suit) return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    return a.rank - b.rank;
  });
}

export function createNinetyNineState(mode = "bot") {
  const players = [1, 2, 3].map((id) => ({
    id,
    name: mode === "bot" ? (id === 1 ? "Bạn" : `Bot ${id - 1}`) : `Người chơi ${id}`,
    isBot: mode === "bot" && id > 1,
    totalScore: 0,
  }));

  const state = {
    mode,
    round: 1,
    trump: TRUMP_BY_ROUND[0],
    players,
    hands: [[], [], []],
    bidCards: [null, null, null],
    bidTargets: [null, null, null],
    tricksWon: [0, 0, 0],
    phase: "bid", // "bid" | "play" | "round_over" | "match_over"
    currentPlayerId: 1,
    trickNumber: 1,
    currentTrick: [], // [{ playerId, card }]
    leadSuit: null,
    lastTrick: null, // { plays: [{ playerId, card }], winnerId }
    roundSummary: null,
    logs: [],
  };
  dealRound(state);
  return state;
}

export function dealRound(state) {
  const deck = createDeck({
    suits: ["diamond", "spade", "heart", "club"],
    ranks: [6, 7, 8, 9, 10, 11, 12, 13, 14],
  }).map((c) => (c.rank === 14 ? { ...c, label: "A" } : c));

  const shuffled = shuffleCards(deck);
  state.trump = TRUMP_BY_ROUND[(state.round - 1) % TRUMP_BY_ROUND.length];
  state.hands = [
    sortHand(shuffled.slice(0, 12)),
    sortHand(shuffled.slice(12, 24)),
    sortHand(shuffled.slice(24, 36)),
  ];
  state.bidCards = [null, null, null];
  state.bidTargets = [null, null, null];
  state.tricksWon = [0, 0, 0];
  state.phase = "bid";
  state.trickNumber = 1;
  state.currentTrick = [];
  state.leadSuit = null;
  state.lastTrick = null;
  state.roundSummary = null;
  state.currentPlayerId = ((state.round - 1) % 3) + 1;

  const tInfo = SUITS[state.trump];
  state.logs.unshift({
    round: state.round,
    text: `Bắt đầu Ván ${state.round}/3 — Chất Chủ: ${tInfo.symbol} ${tInfo.name}. Chọn 3 lá để đặt cược số lượt ăn.`,
  });
}

export function computeBidTarget(cards) {
  return cards.reduce((sum, c) => sum + (SUIT_BID_VALUE[c.suit] ?? 0), 0);
}

export function submitBid(state, playerId, cardIds) {
  if (state.phase !== "bid") return false;
  const idx = playerId - 1;
  if (state.bidCards[idx] !== null) return false;
  if (!cardIds || cardIds.length !== 3) return false;

  const idSet = new Set(cardIds);
  const picked = state.hands[idx].filter((c) => idSet.has(c.id));
  if (picked.length !== 3) return false;

  state.hands[idx] = state.hands[idx].filter((c) => !idSet.has(c.id));
  state.bidCards[idx] = picked;
  state.bidTargets[idx] = computeBidTarget(picked);

  state.logs.unshift({
    round: state.round,
    text: `${state.players[idx].name} đã chốt 3 lá cược bí mật.`,
  });

  if (state.bidCards.every((b) => b !== null)) {
    state.phase = "play";
    state.currentPlayerId = ((state.round - 1) % 3) + 1;
    state.logs.unshift({
      round: state.round,
      text: `Cả 3 người đã chốt cược! ${state.players[state.currentPlayerId - 1].name} đi đầu Lượt 1.`,
    });
  } else if (state.mode === "pvp") {
    const nextIdx = state.bidCards.findIndex((b) => b === null);
    if (nextIdx !== -1) state.currentPlayerId = nextIdx + 1;
  }

  return true;
}

export function getPlayableCardIds(state, playerId) {
  if (state.phase !== "play" || state.currentPlayerId !== playerId) return new Set();
  const hand = state.hands[playerId - 1];
  if (!state.leadSuit) {
    return new Set(hand.map((c) => c.id));
  }
  const matching = hand.filter((c) => c.suit === state.leadSuit);
  if (matching.length > 0) {
    return new Set(matching.map((c) => c.id));
  }
  return new Set(hand.map((c) => c.id));
}

export function playTrickCard(state, playerId, cardId) {
  if (state.phase !== "play" || state.currentPlayerId !== playerId) return false;
  const playable = getPlayableCardIds(state, playerId);
  if (!playable.has(cardId)) return false;

  const idx = playerId - 1;
  const card = state.hands[idx].find((c) => c.id === cardId);
  if (!card) return false;

  state.hands[idx] = state.hands[idx].filter((c) => c.id !== cardId);
  if (state.currentTrick.length === 0) {
    state.leadSuit = card.suit;
  }
  state.currentTrick.push({ playerId, card });

  if (state.currentTrick.length < 3) {
    state.currentPlayerId = (playerId % 3) + 1;
    return true;
  }

  // Resolve 3-card trick
  const winnerId = determineTrickWinner(state.currentTrick, state.leadSuit, state.trump);
  state.tricksWon[winnerId - 1] += 1;
  state.lastTrick = {
    trickNumber: state.trickNumber,
    plays: [...state.currentTrick],
    winnerId,
  };

  state.logs.unshift({
    round: state.round,
    text: `Lượt ${state.trickNumber}/9: ${state.players[winnerId - 1].name} ăn lượt!`,
  });

  state.currentTrick = [];
  state.leadSuit = null;

  if (state.trickNumber >= 9) {
    finishRound(state);
  } else {
    state.trickNumber += 1;
    state.currentPlayerId = winnerId;
  }
  return true;
}

function determineTrickWinner(plays, leadSuit, trumpSuit) {
  let best = plays[0];
  for (let i = 1; i < plays.length; i++) {
    const cur = plays[i];
    const bestIsTrump = best.card.suit === trumpSuit;
    const curIsTrump = cur.card.suit === trumpSuit;

    if (curIsTrump && !bestIsTrump) {
      best = cur;
    } else if (curIsTrump && bestIsTrump) {
      if (cur.card.rank > best.card.rank) best = cur;
    } else if (!curIsTrump && !bestIsTrump) {
      if (cur.card.suit === leadSuit && best.card.suit === leadSuit) {
        if (cur.card.rank > best.card.rank) best = cur;
      } else if (cur.card.suit === leadSuit && best.card.suit !== leadSuit) {
        best = cur;
      }
    }
  }
  return best.playerId;
}

function finishRound(state) {
  const exactHits = [];
  for (let i = 0; i < 3; i++) {
    if (state.tricksWon[i] === state.bidTargets[i]) {
      exactHits.push(i);
    }
  }

  const bonusEach =
    exactHits.length === 1 ? 30 : exactHits.length === 2 ? 20 : exactHits.length === 3 ? 10 : 0;

  const breakdown = state.players.map((p, i) => {
    const tricks = state.tricksWon[i];
    const bid = state.bidTargets[i];
    const hit = tricks === bid;
    const bonus = hit ? bonusEach : 0;
    const earned = tricks + bonus;
    p.totalScore += earned;
    return {
      playerId: p.id,
      name: p.name,
      bid,
      bidCards: state.bidCards[i],
      tricks,
      hit,
      bonus,
      earned,
      totalScore: p.totalScore,
    };
  });

  state.roundSummary = {
    round: state.round,
    exactCount: exactHits.length,
    bonusEach,
    breakdown,
  };

  state.logs.unshift({
    round: state.round,
    text: `🏁 Hết Ván ${state.round}: ${exactHits.length} người đoán trúng (thưởng +${bonusEach}đ).`,
  });

  if (state.round >= TOTAL_ROUNDS) {
    state.phase = "match_over";
  } else {
    state.phase = "round_over";
  }
}

export function startNextRound(state) {
  if (state.round >= TOTAL_ROUNDS) return;
  state.round += 1;
  dealRound(state);
}
