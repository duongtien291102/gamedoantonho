import { RANK_LABELS, SUITS } from "/shared/card-ui.js";
import { highRankValue } from "/shared/card-rules.js";

export const STARTING_CHIPS = 50000;
export const POINT_UNIT = 200; // 200 xu per deadwood point difference
export const MOM_PENALTY = 3000;
export const U_BONUS_PER_PLAYER = 5000;
export const U_KHAN_BONUS_PER_PLAYER = 5000;
export const SUIT_ORDER = { spade: 0, club: 1, diamond: 2, heart: 3 };

export function fmtCoins(n) {
  return Number(n || 0).toLocaleString("vi-VN");
}

export function cardText(c) {
  if (!c) return "";
  const s = SUITS[c.suit] || SUITS.spade;
  const r = c.label || RANK_LABELS[c.rank] || String(c.rank);
  return `${r}${s.symbol}`;
}

/** Deadwood point in Phỏm: A=1, 2..10=face, J=11, Q=12, K=13 */
export function deadwoodValue(card) {
  return card.rank; // createDeck uses 1 for A, 11 J, 12 Q, 13 K
}

export function sumDeadwood(cards) {
  return cards.reduce((acc, c) => acc + deadwoodValue(c), 0);
}

export function compareCardRankSuit(a, b) {
  if (a.rank !== b.rank) return a.rank - b.rank;
  return (SUIT_ORDER[a.suit] ?? 0) - (SUIT_ORDER[b.suit] ?? 0);
}

export function compareCardSuitRank(a, b) {
  const ds = (SUIT_ORDER[a.suit] ?? 0) - (SUIT_ORDER[b.suit] ?? 0);
  if (ds !== 0) return ds;
  return a.rank - b.rank;
}

/**
 * Generate all candidate valid Phỏms from a hand:
 * - Phỏm ngang (Set): 3 or 4 cards of same rank (also includes 3-card subsets of a quad)
 * - Phỏm dọc (Run): 3+ consecutive same suit, A=1 low
 */
export function findCandidatePhoms(cards) {
  const candidates = [];

  // 1. Sets (Phỏm ngang)
  const byRank = new Map();
  for (const c of cards) {
    if (!byRank.has(c.rank)) byRank.set(c.rank, []);
    byRank.get(c.rank).push(c);
  }
  for (const group of byRank.values()) {
    if (group.length >= 3) {
      if (group.length === 3) {
        candidates.push({ type: "ngang", cards: [...group].sort(compareCardRankSuit) });
      } else if (group.length === 4) {
        candidates.push({ type: "ngang", cards: [...group].sort(compareCardRankSuit) });
        for (let i = 0; i < 4; i++) {
          const sub = group.filter((_, idx) => idx !== i).sort(compareCardRankSuit);
          candidates.push({ type: "ngang", cards: sub });
        }
      }
    }
  }

  // 2. Runs (Phỏm dọc), A=1 low
  const bySuit = new Map();
  for (const c of cards) {
    if (!bySuit.has(c.suit)) bySuit.set(c.suit, []);
    bySuit.get(c.suit).push(c);
  }
  for (const group of bySuit.values()) {
    const sorted = [...group].sort((a, b) => a.rank - b.rank);
    // Deduplicate same rank (deck has unique cards per suit anyway)
    let start = 0;
    while (start < sorted.length) {
      let end = start;
      while (end + 1 < sorted.length && sorted[end + 1].rank === sorted[end].rank + 1) {
        end++;
      }
      const len = end - start + 1;
      if (len >= 3) {
        for (let i = start; i <= end - 2; i++) {
          for (let j = i + 2; j <= end; j++) {
            candidates.push({ type: "doc", cards: sorted.slice(i, j + 1) });
          }
        }
      }
      start = end + 1;
    }
  }

  return candidates;
}

/**
 * Find the optimal set of non-overlapping Phỏms that covers every id in mustIncludeIds.
 * Minimizes remaining deadwood point sum.
 */
export function findBestPhoms(cards, mustIncludeIds = new Set()) {
  const mustArr = Array.from(mustIncludeIds).filter((id) => cards.some((c) => c.id === id));
  const candidates = findCandidatePhoms(cards).map((m) => ({
    ...m,
    idSet: new Set(m.cards.map((c) => c.id)),
    points: sumDeadwood(m.cards),
  }));

  // Sort candidates by points desc so DFS finds strong solutions first
  candidates.sort((a, b) => b.points - a.points || b.cards.length - a.cards.length);

  let best = null;
  const totalPoints = sumDeadwood(cards);

  function evaluate(chosen) {
    const usedIds = new Set();
    let coveredMust = 0;
    let meldedPts = 0;
    let meldedCount = 0;
    for (const m of chosen) {
      meldedPts += m.points;
      meldedCount += m.cards.length;
      for (const c of m.cards) {
        usedIds.add(c.id);
        if (mustIncludeIds.has(c.id)) coveredMust++;
      }
    }
    if (coveredMust < mustArr.length) return;

    const deadwoodSum = totalPoints - meldedPts;
    const score = {
      deadwoodSum,
      phomCount: chosen.length,
      meldedCount,
      chosen: chosen.map((m) => ({ type: m.type, cards: m.cards })),
      usedIds,
    };

    if (!best) {
      best = score;
      return;
    }
    // Prefer lower deadwoodSum; tie-break by more melded cards, then more Phỏms
    if (
      score.deadwoodSum < best.deadwoodSum ||
      (score.deadwoodSum === best.deadwoodSum && score.meldedCount > best.meldedCount) ||
      (score.deadwoodSum === best.deadwoodSum && score.meldedCount === best.meldedCount && score.phomCount > best.phomCount)
    ) {
      best = score;
    }
  }

  function dfs(idx, usedMaskSet, chosen) {
    evaluate(chosen);
    for (let i = idx; i < candidates.length; i++) {
      const m = candidates[i];
      let conflict = false;
      for (const id of m.idSet) {
        if (usedMaskSet.has(id)) {
          conflict = true;
          break;
        }
      }
      if (conflict) continue;
      for (const id of m.idSet) usedMaskSet.add(id);
      chosen.push(m);
      dfs(i + 1, usedMaskSet, chosen);
      chosen.pop();
      for (const id of m.idSet) usedMaskSet.delete(id);
    }
  }

  dfs(0, new Set(), []);

  if (!best) {
    return {
      valid: false,
      phoms: [],
      phomCardIds: new Set(),
      deadwood: [...cards],
      deadwoodSum: totalPoints,
      phomCount: 0,
    };
  }

  const deadwood = cards.filter((c) => !best.usedIds.has(c.id));
  return {
    valid: true,
    phoms: best.chosen,
    phomCardIds: best.usedIds,
    deadwood,
    deadwoodSum: best.deadwoodSum,
    phomCount: best.phomCount,
  };
}

/**
 * Check if a player can eat `candidateCard` (forms a valid Phỏm with >= 2 cards in hand
 * while still allowing all previously eaten cards to remain in valid disjoint Phỏms).
 */
export function canEatCard(player, candidateCard) {
  if (!candidateCard) return false;
  const combined = [...player.hand, candidateCard];
  const mustSet = new Set(player.eatenCardIds);
  mustSet.add(candidateCard.id);
  const res = findBestPhoms(combined, mustSet);
  return res.valid;
}

/**
 * Check if a card can be sent (Gửi bài) into a laid Phỏm.
 */
export function canSendToPhom(card, phom) {
  if (!card || !phom || !phom.cards || phom.cards.length === 0) return false;
  if (phom.type === "ngang") {
    return phom.cards.length < 4 && phom.cards[0].rank === card.rank;
  }
  if (phom.type === "doc") {
    const suit = phom.cards[0].suit;
    if (card.suit !== suit) return false;
    const ranks = phom.cards.map((c) => c.rank).sort((a, b) => a - b);
    const min = ranks[0];
    const max = ranks[ranks.length - 1];
    return card.rank === min - 1 || card.rank === max + 1;
  }
  return false;
}

/**
 * Return all sendable actions for `player` across opponents' laid Phỏms.
 */
export function findSendableOptions(player, players) {
  if (!player.hasLaid || player.isMom) return [];
  const options = [];
  for (const card of player.hand) {
    if (player.eatenCardIds.has(card.id)) continue;
    for (const opp of players) {
      if (opp.id === player.id || !opp.hasLaid || opp.isMom) continue;
      for (let pi = 0; pi < opp.laidPhoms.length; pi++) {
        if (canSendToPhom(card, opp.laidPhoms[pi])) {
          options.push({ card, targetSeat: opp.id, phomIndex: pi });
        }
      }
    }
  }
  return options;
}

/**
 * Check Ù khan: no pairs (2 same rank) and no same-suit connectors (diff 1 or 2, A=1 low).
 */
export function isUKhan(cards) {
  if (!cards || cards.length < 9) return false;
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i];
      const b = cards[j];
      if (a.rank === b.rank) return false;
      if (a.suit === b.suit && Math.abs(a.rank - b.rank) <= 2) return false;
    }
  }
  return true;
}

/**
 * Check Ù: player has 3 valid Phỏms covering all required eaten cards and 0 deadwood remaining
 * (or after laying Phỏms, 0 remaining cards in hand).
 */
export function checkHasU(player) {
  if (player.hasLaid && !player.isMom && player.hand.length === 0) {
    return true;
  }
  const res = findBestPhoms(player.hand, player.eatenCardIds);
  if (!res.valid) return false;
  // Classic Ù: 0 deadwood cards OR 3 Phỏms with 0 deadwood
  return res.deadwood.length === 0 && res.phomCount >= 2;
}

export function getPreviousSeat(seat) {
  return (seat + 3) % 4;
}

export function sortCardsForDisplay(player, sortMode) {
  const res = findBestPhoms(player.hand, player.eatenCardIds);
  if (sortMode === "rank") {
    return [...player.hand].sort(compareCardRankSuit);
  }
  if (sortMode === "suit") {
    return [...player.hand].sort(compareCardSuitRank);
  }
  // Default: Phỏm groups first, then deadwood sorted by rank
  const ordered = [];
  for (const phom of res.phoms) {
    ordered.push(...phom.cards);
  }
  const rest = player.hand.filter((c) => !res.phomCardIds.has(c.id)).sort(compareCardRankSuit);
  ordered.push(...rest);
  return ordered;
}

export function getPhomBadgeMap(player) {
  const res = findBestPhoms(player.hand, player.eatenCardIds);
  const map = new Map();
  res.phoms.forEach((phom, idx) => {
    for (const c of phom.cards) {
      map.set(c.id, `P${idx + 1}`);
    }
  });
  return { res, map };
}

/**
 * Rank players at round end: non-Móm first by lowest deadwoodSum;
 * tie-break by laidOrder, then lowest highRankValue card.
 */
export function rankPlayersAtRoundEnd(players, laidOrder) {
  return [...players].sort((a, b) => {
    if (a.isMom !== b.isMom) return a.isMom ? 1 : -1;
    if (a.deadwoodSum !== b.deadwoodSum) return a.deadwoodSum - b.deadwoodSum;
    const ia = laidOrder.indexOf(a.id);
    const ib = laidOrder.indexOf(b.id);
    if (ia !== ib) return ia - ib;
    const maxA = a.hand.length ? Math.max(...a.hand.map((c) => highRankValue(c.rank))) : 0;
    const maxB = b.hand.length ? Math.max(...b.hand.map((c) => highRankValue(c.rank))) : 0;
    return maxA - maxB;
  });
}
