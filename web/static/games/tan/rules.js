import { highRankValue } from "/shared/card-rules.js";
import { SUITS } from "/shared/card-ui.js";

export const HAND_SIZE = 8;
export const RANKS_36 = [6, 7, 8, 9, 10, 11, 12, 13, 1];
export const RANKS_52 = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 1];
export const SUIT_ORDER = { spade: 0, club: 1, diamond: 2, heart: 3 };

export function suitInfo(suit) {
  return SUITS[suit] || SUITS.spade;
}

export function cardLabel(card) {
  const s = suitInfo(card.suit);
  return `${card.label}${s.symbol}`;
}

export function canBeat(atk, def, trumpSuit) {
  if (!atk || !def) return false;
  if (def.suit === atk.suit) {
    return highRankValue(def.rank) > highRankValue(atk.rank);
  }
  return def.suit === trumpSuit && atk.suit !== trumpSuit;
}

export function sortHand(hand, trumpSuit, sortTrumpRight = true) {
  const out = [...hand];
  out.sort((a, b) => {
    const at = a.suit === trumpSuit ? 1 : 0;
    const bt = b.suit === trumpSuit ? 1 : 0;
    if (at !== bt) return sortTrumpRight ? at - bt : bt - at;
    if (a.suit !== b.suit) return (SUIT_ORDER[a.suit] ?? 0) - (SUIT_ORDER[b.suit] ?? 0);
    return highRankValue(a.rank) - highRankValue(b.rank);
  });
  return out;
}

export function getTableRanks(table) {
  const ranks = new Set();
  for (const p of table) {
    ranks.add(p.atk.rank);
    if (p.def) ranks.add(p.def.rank);
  }
  return ranks;
}

export function undefendedPairs(table) {
  return table
    .map((pair, idx) => ({ pair, idx }))
    .filter(({ pair }) => !pair.def);
}

export function remainingDefendCapacity(defender, table) {
  if (!defender) return 0;
  const openCount = undefendedPairs(table).length;
  return Math.max(0, defender.hand.length - openCount);
}

export function activePlayerIndices(players) {
  const arr = [];
  for (let i = 0; i < players.length; i++) {
    if (!players[i].finished) arr.push(i);
  }
  return arr;
}

export function nextActiveIdx(players, fromIdx, skipIdx = -1) {
  const n = players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIdx + step) % n;
    if (idx === skipIdx) continue;
    if (!players[idx].finished) return idx;
  }
  return -1;
}

export function findStartingAttacker(players, trumpSuit) {
  let bestPlayer = 0;
  let bestVal = Infinity;
  for (let i = 0; i < players.length; i++) {
    for (const c of players[i].hand) {
      if (c.suit === trumpSuit) {
        const val = highRankValue(c.rank);
        if (val < bestVal) {
          bestVal = val;
          bestPlayer = i;
        }
      }
    }
  }
  return bestPlayer;
}

export function getThrowInEligibleIndices(players, defenderIdx) {
  const res = [];
  for (let i = 0; i < players.length; i++) {
    if (i === defenderIdx) continue;
    if (players[i].finished) continue;
    if (players[i].hand.length === 0) continue;
    res.push(i);
  }
  return res;
}

export function getThrowInPlayableCards(player, table, defender) {
  if (remainingDefendCapacity(defender, table) <= 0) return [];
  const tableRanks = getTableRanks(table);
  return player.hand.filter((c) => tableRanks.has(c.rank));
}

export function getCardPlayableStatus(state, card) {
  if (!state || state.phase === "gameover") return false;
  if (state.phase === "attack" && state.attackerIdx === 0) {
    if (state.selectedCardIds.length === 0) return true;
    const first = state.players[0].hand.find((c) => c.id === state.selectedCardIds[0]);
    if (!first) return true;
    return card.rank === first.rank;
  }
  if (state.phase === "defend" && state.defenderIdx === 0) {
    const pair = state.table[state.targetPairIdx] || undefendedPairs(state.table)[0]?.pair;
    if (!pair) return false;
    return canBeat(pair.atk, card, state.trumpSuit);
  }
  if (state.phase === "throwin" && state.defenderIdx !== 0 && !state.passedThrowIn.has(0)) {
    const defender = state.players[state.defenderIdx];
    if (remainingDefendCapacity(defender, state.table) <= 0) return false;
    const tableRanks = getTableRanks(state.table);
    if (!tableRanks.has(card.rank)) return false;
    return true;
  }
  return false;
}
