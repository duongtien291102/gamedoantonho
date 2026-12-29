import { highRankValue } from "/shared/card-rules.js";
import { canBeat, getTableRanks, remainingDefendCapacity } from "./rules.js";

export function pickBotAttack(bot, defender, trumpSuit) {
  if (!bot.hand.length || !defender.hand.length) return [];

  const nonTrumps = bot.hand.filter((c) => c.suit !== trumpSuit);
  const pool = nonTrumps.length > 0 ? nonTrumps : bot.hand;
  pool.sort((a, b) => highRankValue(a.rank) - highRankValue(b.rank));

  const lowestRank = pool[0].rank;
  const sameRank = pool.filter((c) => c.rank === lowestRank);
  // Attack with 1-2 cards of same rank (up to defender hand size)
  const maxTake = Math.min(sameRank.length, defender.hand.length, nonTrumps.length > 0 ? 2 : 1);
  return sameRank.slice(0, maxTake);
}

export function pickBotDefense(bot, atkCard, trumpSuit, deckLength, tableLength) {
  const candidates = bot.hand.filter((c) => canBeat(atkCard, c, trumpSuit));
  if (!candidates.length) return null;

  const nonTrumps = candidates
    .filter((c) => c.suit !== trumpSuit)
    .sort((a, b) => highRankValue(a.rank) - highRankValue(b.rank));
  if (nonTrumps.length > 0) return nonTrumps[0];

  const trumps = candidates.sort((a, b) => highRankValue(a.rank) - highRankValue(b.rank));
  const bestTrump = trumps[0];
  const deckHasCards = deckLength > 0;
  // Don't waste high trump (Q/K/A) early on a low non-trump card if bot can afford to pick up
  if (
    deckHasCards &&
    atkCard.suit !== trumpSuit &&
    highRankValue(atkCard.rank) <= 9 &&
    highRankValue(bestTrump.rank) >= 13 &&
    tableLength >= 2
  ) {
    return null;
  }
  return bestTrump;
}

export function pickBotThrowIn(bot, defender, table, trumpSuit, deckLength) {
  if (remainingDefendCapacity(defender, table) <= 0) return null;
  const ranks = getTableRanks(table);
  const matches = bot.hand
    .filter((c) => ranks.has(c.rank))
    .sort((a, b) => {
      const at = a.suit === trumpSuit ? 1 : 0;
      const bt = b.suit === trumpSuit ? 1 : 0;
      if (at !== bt) return at - bt;
      return highRankValue(a.rank) - highRankValue(b.rank);
    });
  if (!matches.length) return null;

  const candidate = matches[0];
  const isTrump = candidate.suit === trumpSuit;
  if (deckLength > 0) {
    if (isTrump) return null;
    if (highRankValue(candidate.rank) >= 12) return null;
  }
  return candidate;
}
