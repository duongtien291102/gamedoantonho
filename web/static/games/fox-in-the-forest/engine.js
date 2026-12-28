import { createDeck, RANK_LABELS, shuffleCards, SUITS } from "/shared/card-ui.js";

export const FOREST_SUITS = ["heart", "diamond", "club"];
export const FOREST_RANKS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const SUIT_ORDER = { heart: 0, diamond: 1, club: 2 };

export const ODD_POWER_LABELS = {
  1: "1·Thiên nga",
  3: "3·Cáo",
  5: "5·Tiều phu",
  7: "7·Kho báu",
  9: "9·Phù thủy",
  11: "11·Vương",
};

export function cardName(card) {
  if (!card) return "?";
  const label = card.label || RANK_LABELS[card.rank] || String(card.rank);
  const sym = SUITS[card.suit]?.symbol || "";
  return `${label}${sym}`;
}

export function sortHand(hand) {
  return [...hand].sort((a, b) => {
    if (SUIT_ORDER[a.suit] !== SUIT_ORDER[b.suit]) {
      return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    }
    return a.rank - b.rank;
  });
}

export function getTrickScoreInfo(tricks) {
  if (tricks <= 3) return { pts: 6, label: "Khiêm nhường (6đ)" };
  if (tricks === 4) return { pts: 1, label: "4 lượt (1đ)" };
  if (tricks === 5) return { pts: 2, label: "5 lượt (2đ)" };
  if (tricks === 6) return { pts: 3, label: "6 lượt (3đ)" };
  if (tricks <= 9) return { pts: 6, label: "Chiến thắng (6đ)" };
  return { pts: 0, label: "Tham lam! (0đ)" };
}

function dealRoundData() {
  const deck = shuffleCards(createDeck({ suits: FOREST_SUITS, ranks: FOREST_RANKS }));
  const p1Hand = sortHand(deck.splice(0, 13));
  const p2Hand = sortHand(deck.splice(0, 13));
  const decree = deck.shift();
  return { p1Hand, p2Hand, decree, deck };
}

export function createInitialState(mode = "bot", firstPlayer = 1) {
  const first = firstPlayer === 2 ? 2 : 1;
  const { p1Hand, p2Hand, decree, deck } = dealRoundData();
  return {
    mode,
    roundNumber: 1,
    startingLeader: first,
    scores: { 1: 0, 2: 0 },
    hands: { 1: p1Hand, 2: p2Hand },
    decree,
    deck,
    trickNumber: 1,
    tricksWon: { 1: 0, 2: 0 },
    roundTreasure: { 1: 0, 2: 0 },
    trick: {
      leader: first,
      leadCard: null,
      followCard: null,
    },
    currentPlayer: first,
    pending: null, // null | { type: "fox_swap" | "woodcutter_discard", player, afterPhase: "await_follow" | "resolve_trick" }
    lastTrick: null,
    roundResult: null,
    winner: null,
    winReason: "",
    logs: [{ round: 1, player: 0, text: `Ván 1 bắt đầu! Chất chủ là ${cardName(decree)}.` }],
  };
}

function addLog(state, player, text) {
  state.logs.unshift({ round: state.roundNumber, player, text });
  if (state.logs.length > 40) state.logs.length = 40;
}

export function getPlayableCardIds(state, player) {
  if (state.winner !== null || state.roundResult !== null) return [];
  const hand = state.hands[player];

  if (state.pending) {
    if (state.pending.player !== player) return [];
    return hand.map((c) => c.id);
  }

  if (state.currentPlayer !== player) return [];

  // Leader can play anything
  if (state.trick.leadCard === null) {
    return hand.map((c) => c.id);
  }

  // Follower must follow suit
  const lead = state.trick.leadCard;
  const sameSuit = hand.filter((c) => c.suit === lead.suit);
  if (sameSuit.length === 0) {
    return hand.map((c) => c.id);
  }

  // 11 Monarch: follower must play 1 or highest of lead suit
  if (lead.rank === 11) {
    const maxRank = Math.max(...sameSuit.map((c) => c.rank));
    return sameSuit
      .filter((c) => c.rank === 1 || c.rank === maxRank)
      .map((c) => c.id);
  }

  return sameSuit.map((c) => c.id);
}

export function determineTrickWinner(lead, follow, leader, trumpSuit) {
  const follower = leader === 1 ? 2 : 1;
  const nines = (lead.rank === 9 ? 1 : 0) + (follow.rank === 9 ? 1 : 0);
  const leadSuit = lead.rank === 9 && nines === 1 ? trumpSuit : lead.suit;
  const followSuit = follow.rank === 9 && nines === 1 ? trumpSuit : follow.suit;

  if (leadSuit === followSuit) {
    return lead.rank >= follow.rank ? leader : follower;
  }
  if (followSuit === trumpSuit) return follower;
  if (leadSuit === trumpSuit) return leader;
  return leader;
}

function finalizeTrickOrFollow(next, afterPhase) {
  if (afterPhase === "await_follow") {
    next.currentPlayer = next.trick.leader === 1 ? 2 : 1;
    return next;
  }

  // Resolve completed trick
  const { leader, leadCard, followCard } = next.trick;
  const follower = leader === 1 ? 2 : 1;
  const trumpSuit = next.decree.suit;
  const trickWinner = determineTrickWinner(leadCard, followCard, leader, trumpSuit);
  const trickLoser = trickWinner === 1 ? 2 : 1;

  const treasureCount = (leadCard.rank === 7 ? 1 : 0) + (followCard.rank === 7 ? 1 : 0);
  next.roundTreasure[trickWinner] += treasureCount;
  next.tricksWon[trickWinner] += 1;

  const loserCard = trickWinner === leader ? followCard : leadCard;
  const swanTriggered = loserCard.rank === 1;
  const nextLeader = swanTriggered ? trickLoser : trickWinner;

  next.lastTrick = {
    trickNumber: next.trickNumber,
    leader,
    lead: leadCard,
    follow: followCard,
    trickWinner,
    nextLeader,
    treasureCount,
    swanTriggered,
  };

  const treasureNote = treasureCount > 0 ? ` (+${treasureCount} Kho báu)` : "";
  const swanNote = swanTriggered ? ` · Thiên nga (1) giữ lượt dẫn cho P${nextLeader}` : "";
  addLog(
    next,
    trickWinner,
    `ăn lượt ${next.trickNumber}: ${cardName(leadCard)} vs ${cardName(followCard)}${treasureNote}${swanNote}.`
  );

  // Check end of 13-trick round
  if (next.hands[1].length === 0 && next.hands[2].length === 0) {
    scoreRound(next);
    return next;
  }

  next.trickNumber += 1;
  next.trick = {
    leader: nextLeader,
    leadCard: null,
    followCard: null,
  };
  next.currentPlayer = nextLeader;
  return next;
}

function scoreRound(next) {
  const t1 = next.tricksWon[1];
  const t2 = next.tricksWon[2];
  const info1 = getTrickScoreInfo(t1);
  const info2 = getTrickScoreInfo(t2);
  const tr1 = next.roundTreasure[1];
  const tr2 = next.roundTreasure[2];
  const p1Total = info1.pts + tr1;
  const p2Total = info2.pts + tr2;

  next.scores[1] += p1Total;
  next.scores[2] += p2Total;

  next.roundResult = {
    roundNumber: next.roundNumber,
    t1,
    t2,
    info1,
    info2,
    tr1,
    tr2,
    p1Total,
    p2Total,
  };

  addLog(next, 0, `Hết ván ${next.roundNumber}: P1 +${p1Total}đ (${t1} lượt), P2 +${p2Total}đ (${t2} lượt).`);

  if (next.scores[1] >= 21 || next.scores[2] >= 21) {
    if (next.scores[1] > next.scores[2]) {
      next.winner = 1;
      next.winReason = `Đạt ${next.scores[1]} điểm (vượt mốc 21)!`;
    } else if (next.scores[2] > next.scores[1]) {
      next.winner = 2;
      next.winReason = `Đạt ${next.scores[2]} điểm (vượt mốc 21)!`;
    }
    // If tied >= 21, play another round to break the tie
  }
}

export function playCard(state, player, cardId) {
  if (state.winner !== null || state.roundResult !== null || state.pending !== null) return state;
  if (state.currentPlayer !== player) return state;
  const legalIds = getPlayableCardIds(state, player);
  if (!legalIds.includes(cardId)) return state;

  const next = JSON.parse(JSON.stringify(state));
  const hand = next.hands[player];
  const idx = hand.findIndex((c) => c.id === cardId);
  const card = hand.splice(idx, 1)[0];

  const isLead = next.trick.leadCard === null;
  if (isLead) {
    next.trick.leadCard = card;
  } else {
    next.trick.followCard = card;
  }

  const afterPhase = isLead ? "await_follow" : "resolve_trick";
  addLog(next, player, `${isLead ? "dẫn" : "đáp"} lá ${cardName(card)}.`);

  // 3 Fox: optional swap Decree with hand card
  if (card.rank === 3 && next.hands[player].length > 0) {
    next.pending = { type: "fox_swap", player, afterPhase };
    return next;
  }

  // 5 Woodcutter: draw 1 and discard 1 to bottom of deck
  if (card.rank === 5 && next.deck.length > 0) {
    const drawn = next.deck.shift();
    next.hands[player] = sortHand([...next.hands[player], drawn]);
    next.pending = { type: "woodcutter_discard", player, afterPhase };
    addLog(next, player, "Tiều phu (5): rút 1 lá, chuẩn bị úp 1 lá xuống đáy bộ bài.");
    return next;
  }

  return finalizeTrickOrFollow(next, afterPhase);
}

export function resolveFoxSwap(state, player, swapCardId) {
  if (!state.pending || state.pending.type !== "fox_swap" || state.pending.player !== player) return state;
  const next = JSON.parse(JSON.stringify(state));
  const { afterPhase } = next.pending;
  next.pending = null;

  if (swapCardId !== null && swapCardId !== undefined) {
    const hand = next.hands[player];
    const idx = hand.findIndex((c) => c.id === swapCardId);
    if (idx !== -1) {
      const oldDecree = next.decree;
      const chosen = hand.splice(idx, 1)[0];
      next.decree = chosen;
      next.hands[player] = sortHand([...hand, oldDecree]);
      addLog(next, player, `Cáo (3): đổi Sắc lệnh thành ${cardName(chosen)}.`);
    }
  } else {
    addLog(next, player, "Cáo (3): giữ nguyên Sắc lệnh.");
  }

  return finalizeTrickOrFollow(next, afterPhase);
}

export function resolveWoodcutterDiscard(state, player, discardCardId) {
  if (!state.pending || state.pending.type !== "woodcutter_discard" || state.pending.player !== player) return state;
  const next = JSON.parse(JSON.stringify(state));
  const { afterPhase } = next.pending;

  const hand = next.hands[player];
  const idx = hand.findIndex((c) => c.id === discardCardId);
  if (idx === -1) return state;

  const discarded = hand.splice(idx, 1)[0];
  next.deck.push(discarded);
  next.pending = null;

  return finalizeTrickOrFollow(next, afterPhase);
}

export function startNextRound(state) {
  if (state.winner !== null || !state.roundResult) return state;
  const next = JSON.parse(JSON.stringify(state));
  const { p1Hand, p2Hand, decree, deck } = dealRoundData();
  const nextStarter = next.startingLeader === 1 ? 2 : 1;

  next.roundNumber += 1;
  next.startingLeader = nextStarter;
  next.hands = { 1: p1Hand, 2: p2Hand };
  next.decree = decree;
  next.deck = deck;
  next.trickNumber = 1;
  next.tricksWon = { 1: 0, 2: 0 };
  next.roundTreasure = { 1: 0, 2: 0 };
  next.trick = { leader: nextStarter, leadCard: null, followCard: null };
  next.currentPlayer = nextStarter;
  next.pending = null;
  next.lastTrick = null;
  next.roundResult = null;
  addLog(next, 0, `Ván ${next.roundNumber} bắt đầu! Chất chủ là ${cardName(decree)}.`);
  return next;
}
