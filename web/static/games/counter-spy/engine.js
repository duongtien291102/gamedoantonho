import { RANK_LABELS, SUITS, createDeck, shuffleCards } from "/shared/card-ui.js";

const SUIT_ORDER = { heart: 0, diamond: 1, club: 2, spade: 3 };

export const COUNTER_SPY_SUIT_GROUPS = [
  { suit: "heart", ranks: [1, 2, 3, 4] },
  { suit: "diamond", ranks: [1, 2, 3, 4] },
  { suit: "club", ranks: [1, 2, 3, 4] },
  { suit: "spade", ranks: [5, 6, 7] },
];

export function cardKey(card) {
  return `${card.suit}:${card.rank}`;
}

export function cardDisplay(card) {
  const s = SUITS[card.suit] || SUITS.spade;
  const label = card.label || RANK_LABELS[card.rank] || String(card.rank);
  return `${label}${s.symbol}`;
}

export function createCounterSpyDeck() {
  const lowSuits = createDeck({
    suits: ["heart", "diamond", "club"],
    ranks: [1, 2, 3, 4],
  });
  const spadeHigh = createDeck({
    suits: ["spade"],
    ranks: [5, 6, 7],
  }).map((c, idx) => ({ ...c, id: lowSuits.length + idx }));
  return [...lowSuits, ...spadeHigh];
}

export const ALL_COUNTER_SPY_CARDS = createCounterSpyDeck();

export function sortCards(cards) {
  return [...cards].sort((a, b) => {
    const sa = SUIT_ORDER[a.suit] ?? 99;
    const sb = SUIT_ORDER[b.suit] ?? 99;
    if (sa !== sb) return sa - sb;
    return a.rank - b.rank;
  });
}

export function createInitialState(mode = "bot", botFirst = false, firstPlayer = null) {
  const deck = shuffleCards(createCounterSpyDeck());
  const spyCard = deck[0];
  const clueCards = sortCards([deck[1], deck[2]]);
  const p1Hand = sortCards(deck.slice(3, 9));
  const p2Hand = sortCards(deck.slice(9, 15));

  return {
    matchId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    mode,
    botFirst,
    spyCard,
    clueCards,
    hands: {
      1: p1Hand,
      2: p2Hand,
    },
    currentPlayer:
      firstPlayer === 1 || firstPlayer === 2
        ? firstPlayer
        : mode === "bot" && botFirst
        ? 2
        : 1,
    turnCount: 0,
    logs: [],
    winner: null,
    winReason: null, // "accuse_hit" | "accuse_miss"
    accusation: null,
  };
}

function analyzeSameSuitRuns(hand) {
  const bySuit = new Map();
  for (const c of hand) {
    if (!bySuit.has(c.suit)) bySuit.set(c.suit, []);
    bySuit.get(c.suit).push(c.rank);
  }
  let runCount = 0;
  let maxLen = 0;
  let cardsInRuns = 0;
  for (const ranks of bySuit.values()) {
    ranks.sort((a, b) => a - b);
    let len = 1;
    for (let i = 1; i <= ranks.length; i++) {
      if (i < ranks.length && ranks[i] === ranks[i - 1] + 1) {
        len++;
      } else {
        if (len >= 2) {
          runCount++;
          cardsInRuns += len;
          if (len > maxLen) maxLen = len;
        }
        len = 1;
      }
    }
  }
  return { runCount, maxLen, cardsInRuns };
}

function analyzeAnySuitRuns(hand) {
  const distinct = [...new Set(hand.map((c) => c.rank))].sort((a, b) => a - b);
  let runCount = 0;
  let maxLen = 0;
  let distinctInRuns = 0;
  let len = 1;
  for (let i = 1; i <= distinct.length; i++) {
    if (i < distinct.length && distinct[i] === distinct[i - 1] + 1) {
      len++;
    } else {
      if (len >= 2) {
        runCount++;
        distinctInRuns += len;
        if (len > maxLen) maxLen = len;
      }
      len = 1;
    }
  }
  return { runCount, maxLen, distinctInRuns };
}

export function formatQuestionPrompt(question) {
  if (question.type === "suit") {
    const s = SUITS[question.value];
    return `Bạn có bao nhiêu lá chất ${s.symbol} (${s.name})?`;
  }
  if (question.type === "rank") {
    const lbl = RANK_LABELS[question.value] || String(question.value);
    return `Bạn có bao nhiêu lá số ${lbl}?`;
  }
  if (question.type === "run") {
    if (question.value === "any") {
      return "Trên tay bạn có sảnh số liên tiếp (bất kỳ chất, ≥ 2 số) nào không?";
    }
    return "Trên tay bạn có dây liên tiếp cùng chất (≥ 2 lá) nào không?";
  }
  return "Hỏi thông tin";
}

export function answerQuestion(hand, question) {
  if (question.type === "suit") {
    const count = hand.filter((c) => c.suit === question.value).length;
    const s = SUITS[question.value];
    return {
      key: `suit:${count}`,
      count,
      text: `Có ${count} lá ${s.symbol}`,
    };
  }
  if (question.type === "rank") {
    const rankNum = Number(question.value);
    const count = hand.filter((c) => c.rank === rankNum).length;
    const lbl = RANK_LABELS[rankNum] || String(rankNum);
    return {
      key: `rank:${count}`,
      count,
      text: `Có ${count} lá ${lbl}`,
    };
  }
  if (question.type === "run") {
    if (question.value === "any") {
      const { runCount, maxLen, distinctInRuns } = analyzeAnySuitRuns(hand);
      return {
        key: `run_any:${runCount}:${maxLen}:${distinctInRuns}`,
        count: runCount,
        text:
          runCount === 0
            ? "Không có sảnh số liên tiếp"
            : `${runCount} sảnh số (dài nhất ${maxLen} số)`,
      };
    }
    const { runCount, maxLen, cardsInRuns } = analyzeSameSuitRuns(hand);
    return {
      key: `run_suit:${runCount}:${maxLen}:${cardsInRuns}`,
      count: runCount,
      text:
        runCount === 0
          ? "Không có dây cùng chất"
          : `${runCount} dây cùng chất (dài nhất ${maxLen} lá, ${cardsInRuns} lá)`,
    };
  }
  return { key: "none", count: 0, text: "Không rõ" };
}

export function applyQuestion(state, question) {
  if (state.winner !== null) return state;
  const asker = state.currentPlayer;
  const target = asker === 1 ? 2 : 1;
  const answer = answerQuestion(state.hands[target], question);
  const nextTurn = state.turnCount + 1;

  const entry = {
    id: `${nextTurn}-${Date.now().toString(36)}`,
    turn: nextTurn,
    kind: "question",
    asker,
    target,
    question,
    promptText: formatQuestionPrompt(question),
    answer,
  };

  return {
    ...state,
    currentPlayer: target,
    turnCount: nextTurn,
    logs: [...state.logs, entry],
  };
}

export function applyAccusation(state, targetKey) {
  if (state.winner !== null) return state;
  const accuser = state.currentPlayer;
  const opponent = accuser === 1 ? 2 : 1;
  const accusedCard = ALL_COUNTER_SPY_CARDS.find((c) => cardKey(c) === targetKey);
  if (!accusedCard) return state;

  const isCorrect = cardKey(accusedCard) === cardKey(state.spyCard);
  const winner = isCorrect ? accuser : opponent;
  const winReason = isCorrect ? "accuse_hit" : "accuse_miss";
  const nextTurn = state.turnCount + 1;

  const entry = {
    id: `${nextTurn}-${Date.now().toString(36)}`,
    turn: nextTurn,
    kind: "accusation",
    asker: accuser,
    card: accusedCard,
    correct: isCorrect,
  };

  return {
    ...state,
    turnCount: nextTurn,
    winner,
    winReason,
    accusation: {
      player: accuser,
      card: accusedCard,
      correct: isCorrect,
    },
    logs: [...state.logs, entry],
  };
}
