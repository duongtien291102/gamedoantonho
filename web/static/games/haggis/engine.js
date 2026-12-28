import { createDeck, shuffleCards } from "/shared/card-ui.js";

export const TARGET_SCORE = 150;
export const BET_OPTIONS = [0, 15, 30];

const SUIT_ORDER = { spade: 0, club: 1, diamond: 2, heart: 3, joker: 4 };

export function sortCards(cards) {
  return [...cards].sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return (SUIT_ORDER[a.suit] ?? 9) - (SUIT_ORDER[b.suit] ?? 9);
  });
}

function makeWildSet(playerNum) {
  const base = playerNum * 100;
  return [
    { id: base + 11, suit: "joker", rank: 11, label: "J", wild: true },
    { id: base + 12, suit: "joker", rank: 12, label: "Q", wild: true },
    { id: base + 13, suit: "joker", rank: 13, label: "K", wild: true },
  ];
}

export function createMatchState(mode = "bot", firstPlayer = 1) {
  const first = firstPlayer === 2 ? 2 : 1;
  const state = {
    mode,
    round: 1,
    scores: [0, 0],
    firstPlayer: first,
    matchWinner: null,
    roundWinner: null,
    roundSummary: null,
    phase: "bet", // "bet" | "playing" | "round_over" | "match_over"
    bets: [null, null], // [p1Bet, p2Bet]
    hands: [[], []],
    wilds: [[], []],
    haggis: [],
    currentPlayer: first,
    trickCombo: null,
    trickPlays: [],
    lastPlayPlayer: null,
    history: [],
    passMaskPending: false,
  };
  dealRound(state);
  return state;
}

export function dealRound(state) {
  const deck = shuffleCards(
    createDeck({
      suits: ["spade", "heart", "diamond", "club"],
      ranks: [2, 3, 4, 5, 6, 7, 8, 9, 10],
    })
  );
  state.hands = [sortCards(deck.slice(0, 14)), sortCards(deck.slice(14, 28))];
  state.haggis = deck.slice(28, 36);
  state.wilds = [makeWildSet(1), makeWildSet(2)];
  state.bets = [null, null];
  state.phase = "bet";
  state.currentPlayer = state.firstPlayer;
  state.trickCombo = null;
  state.trickPlays = [];
  state.lastPlayPlayer = null;
  state.roundWinner = null;
  state.roundSummary = null;
  state.passMaskPending = false;
  state.history.unshift({
    round: state.round,
    text: `Bắt đầu Ván ${state.round} — Chọn mức cược (0 / +15 / +30).`,
  });
}

export function startNextRound(state) {
  state.round += 1;
  state.firstPlayer = state.firstPlayer === 1 ? 2 : 1;
  dealRound(state);
}

/**
 * Enumerate all valid combo interpretations of `cards`.
 * Returns array of { type, length, rank, bombLevel, label }
 */
export function getComboInterpretations(cards) {
  if (!cards || cards.length === 0) return [];
  const naturals = cards.filter((c) => !c.wild);
  const wilds = cards.filter((c) => c.wild);
  const results = [];

  // 1. Pure wild combos
  if (naturals.length === 0) {
    if (wilds.length === 1) {
      const r = wilds[0].rank;
      results.push({
        type: "single",
        length: 1,
        rank: r,
        bombLevel: 0,
        label: `Lẻ ${wilds[0].label}`,
      });
    } else if (wilds.length === 2) {
      const ranks = wilds.map((w) => w.rank).sort((a, b) => a - b);
      let bombLevel = 101;
      let label = "Bom J+Q";
      if (ranks[0] === 11 && ranks[1] === 12) {
        bombLevel = 101;
        label = "Bom J+Q";
      } else if (ranks[0] === 11 && ranks[1] === 13) {
        bombLevel = 102;
        label = "Bom J+K";
      } else if (ranks[0] === 12 && ranks[1] === 13) {
        bombLevel = 103;
        label = "Bom Q+K";
      }
      results.push({
        type: "bomb",
        length: 2,
        rank: bombLevel,
        bombLevel,
        label,
      });
    } else if (wilds.length === 3) {
      results.push({
        type: "bomb",
        length: 3,
        rank: 104,
        bombLevel: 104,
        label: "Bom J+Q+K",
      });
    }
    return results;
  }

  // 2. Single natural
  if (cards.length === 1) {
    const c = naturals[0];
    results.push({
      type: "single",
      length: 1,
      rank: c.rank,
      bombLevel: 0,
      label: `Lẻ ${c.label}`,
    });
    return results;
  }

  // Check if all naturals share the same rank (Pair / Triple / 4-of-a-kind Bomb)
  const natRanks = naturals.map((c) => c.rank);
  const allSameRank = natRanks.every((r) => r === natRanks[0]);

  if (allSameRank) {
    const r = natRanks[0];
    const lbl = naturals[0].label;
    if (cards.length === 2) {
      results.push({
        type: "pair",
        length: 2,
        rank: r,
        bombLevel: 0,
        label: `Đôi ${lbl}`,
      });
    } else if (cards.length === 3) {
      results.push({
        type: "triple",
        length: 3,
        rank: r,
        bombLevel: 0,
        label: `Sám ${lbl}`,
      });
    } else if (cards.length === 4) {
      results.push({
        type: "bomb",
        length: 4,
        rank: r,
        bombLevel: r,
        label: `Tứ quý ${lbl}`,
      });
    }
  }

  // 3. Straight / Run (length >= 3, distinct natural ranks)
  if (cards.length >= 3) {
    const uniqueNat = new Set(natRanks);
    if (uniqueNat.size === natRanks.length) {
      const L = cards.length;
      const minNat = Math.min(...natRanks);
      const maxNat = Math.max(...natRanks);
      if (maxNat - minNat < L) {
        // Pick the highest valid run [start..end] within [2..13] covering all naturals
        let bestEnd = -1;
        for (let end = Math.min(13, minNat + L - 1); end >= Math.max(maxNat, 2 + L - 1); end--) {
          const start = end - L + 1;
          if (start >= 2 && start <= minNat && end >= maxNat) {
            bestEnd = end;
            break;
          }
        }
        if (bestEnd !== -1) {
          const start = bestEnd - L + 1;
          const rankName = (v) => (v === 11 ? "J" : v === 12 ? "Q" : v === 13 ? "K" : String(v));
          results.push({
            type: "straight",
            length: L,
            rank: bestEnd,
            bombLevel: 0,
            label: `Sảnh ${rankName(start)}–${rankName(bestEnd)} (${L} lá)`,
          });
        }
      }
    }
  }

  return results;
}

/**
 * Check if `cards` can validly play on `trickCombo` (or lead if `trickCombo` is null).
 * Returns the best matching combo object, or null if invalid.
 */
export function classifyPlay(cards, trickCombo = null) {
  const options = getComboInterpretations(cards);
  if (options.length === 0) return null;

  if (!trickCombo) {
    // Leading: prefer bomb/triple/pair/straight/single cleanly
    return options[0];
  }

  for (const combo of options) {
    if (combo.type === "bomb") {
      if (trickCombo.type !== "bomb") return combo;
      if (combo.bombLevel > trickCombo.bombLevel) return combo;
    } else if (
      trickCombo.type !== "bomb" &&
      combo.type === trickCombo.type &&
      combo.length === trickCombo.length &&
      combo.rank > trickCombo.rank
    ) {
      return combo;
    }
  }
  return null;
}

export function setPlayerBet(state, playerNum, amount) {
  if (state.phase !== "bet") return false;
  if (!BET_OPTIONS.includes(amount)) return false;
  const idx = playerNum - 1;
  if (state.bets[idx] !== null) return false;
  state.bets[idx] = amount;

  if (state.bets[0] !== null && state.bets[1] !== null) {
    state.phase = "playing";
    state.currentPlayer = state.firstPlayer;
    state.passMaskPending = state.mode === "pvp";
    state.history.unshift({
      round: state.round,
      text: `Chốt cược: P1 (+${state.bets[0]}), P2 (+${state.bets[1]}). P${state.firstPlayer} đi trước.`,
    });
  } else if (state.mode === "pvp") {
    state.currentPlayer = playerNum === 1 ? 2 : 1;
    state.passMaskPending = true;
  }
  return true;
}

export function playCards(state, playerNum, cardIds) {
  if (state.phase !== "playing" || state.currentPlayer !== playerNum) return null;
  const idx = playerNum - 1;
  const idSet = new Set(cardIds);
  const selected = [
    ...state.hands[idx].filter((c) => idSet.has(c.id)),
    ...state.wilds[idx].filter((c) => idSet.has(c.id)),
  ];
  if (selected.length !== cardIds.length || selected.length === 0) return null;

  const combo = classifyPlay(selected, state.trickCombo);
  if (!combo) return null;

  state.hands[idx] = state.hands[idx].filter((c) => !idSet.has(c.id));
  state.wilds[idx] = state.wilds[idx].filter((c) => !idSet.has(c.id));
  state.trickCombo = combo;
  state.lastPlayPlayer = playerNum;
  state.trickPlays.push({
    player: playerNum,
    cards: sortCards(selected),
    combo,
  });

  state.history.unshift({
    round: state.round,
    text: `P${playerNum} đánh ${combo.label}`,
  });

  // Check if player emptied their main hand
  if (state.hands[idx].length === 0) {
    finishRound(state, playerNum);
    return combo;
  }

  state.currentPlayer = playerNum === 1 ? 2 : 1;
  if (state.mode === "pvp") {
    state.passMaskPending = true;
  }
  return combo;
}

export function passTurn(state, playerNum) {
  if (state.phase !== "playing" || state.currentPlayer !== playerNum) return false;
  if (!state.trickCombo) return false;

  const winner = playerNum === 1 ? 2 : 1;
  state.history.unshift({
    round: state.round,
    text: `P${playerNum} bỏ lượt — P${winner} thắng vòng và nắm cái.`,
  });

  state.trickCombo = null;
  state.trickPlays = [];
  state.lastPlayPlayer = null;
  state.currentPlayer = winner;
  if (state.mode === "pvp") {
    state.passMaskPending = true;
  }
  return true;
}

function finishRound(state, winner) {
  const loser = winner === 1 ? 2 : 1;
  const loserHand = state.hands[loser - 1];
  const cardPoints = loserHand.reduce((sum, c) => sum + c.rank, 0);
  const betBonus = state.bets[winner - 1] || 0;
  const totalEarned = cardPoints + betBonus;

  state.scores[winner - 1] += totalEarned;
  state.roundWinner = winner;
  state.passMaskPending = false;
  state.roundSummary = {
    winner,
    loser,
    remainingCards: loserHand.length,
    cardPoints,
    betBonus,
    totalEarned,
  };

  state.history.unshift({
    round: state.round,
    text: `🏆 P${winner} về nhất Ván ${state.round}! +${cardPoints}đ bài thừa + ${betBonus}đ cược = +${totalEarned}đ.`,
  });

  if (state.scores[winner - 1] >= TARGET_SCORE) {
    state.phase = "match_over";
    state.matchWinner = winner;
  } else {
    state.phase = "round_over";
  }
}
