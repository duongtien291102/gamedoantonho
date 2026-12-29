import { highRankValue } from "/shared/card-rules.js";
import { BIG_BLIND, evaluateBestHand } from "./rules.js";

/* =========================================================================
   BOT AI (Easy / Medium / Hard)
   ========================================================================= */

export function estimatePreflopStrength(cards) {
  if (!cards || cards.length < 2) return 0.3;
  const v1 = highRankValue(cards[0].rank);
  const v2 = highRankValue(cards[1].rank);
  const hi = Math.max(v1, v2);
  const lo = Math.min(v1, v2);
  const suited = cards[0].suit === cards[1].suit;
  const gap = hi - lo;

  if (hi === lo) {
    return 0.58 + ((hi - 2) / 12) * 0.4; // AA=0.98, 22=0.58
  }
  let score = ((hi - 2) / 12) * 0.42 + ((lo - 2) / 12) * 0.22;
  if (suited) score += 0.08;
  if (gap === 1) score += 0.07;
  else if (gap === 2) score += 0.04;
  else if (gap >= 5) score -= 0.08;
  return Math.max(0.08, Math.min(0.95, score));
}

export function estimateHandStrength(player, communityCards) {
  if (communityCards.length === 0) {
    return estimatePreflopStrength(player.cards);
  }
  const ev = evaluateBestHand([...player.cards, ...communityCards]);
  const rankBase = {
    1: 0.16,
    2: 0.44,
    3: 0.64,
    4: 0.78,
    5: 0.85,
    6: 0.89,
    7: 0.94,
    8: 0.97,
    9: 0.99,
    10: 1.0,
  }[ev.rank] || 0.2;
  const kickerBoost = ((ev.kickers[0] || 2) - 2) / 12 * 0.12;
  return Math.min(1, rankBase + kickerBoost);
}

export function decideBotAction(bot, { communityCards, currentBet, minRaise, pot, aiLevel }) {
  const toCall = Math.max(0, currentBet - bot.streetBet);
  const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0;
  const strength = estimateHandStrength(bot, communityCards);
  const maxTotal = bot.streetBet + bot.chips;
  const minRaiseTarget = currentBet + minRaise;

  const noise =
    aiLevel === "easy"
      ? (Math.random() - 0.5) * 0.34
      : aiLevel === "medium"
      ? (Math.random() - 0.5) * 0.18
      : (Math.random() - 0.5) * 0.09;

  const bluffChance =
    aiLevel === "easy" ? 0.16 : aiLevel === "medium" ? 0.1 : 0.14;
  const eff = strength + noise;

  // Can check for free
  if (toCall === 0) {
    if (maxTotal >= minRaiseTarget && (eff > 0.68 || Math.random() < bluffChance * 0.75)) {
      const raiseAmt = Math.random() < 0.5 ? BIG_BLIND : Math.max(BIG_BLIND * 2, Math.floor(pot * 0.5 / 250) * 250);
      const target = Math.min(maxTotal, currentBet + Math.max(minRaise, raiseAmt));
      return { action: target >= maxTotal ? "allin" : "raise", targetBet: target };
    }
    return { action: "check" };
  }

  // Must call or fold
  const callPriceRatio = bot.chips > 0 ? toCall / bot.chips : 1;

  // Strong hand: raise or all-in
  if (maxTotal >= minRaiseTarget && eff > 0.78 && (aiLevel !== "easy" || Math.random() < 0.65)) {
    if (eff > 0.92 && Math.random() < 0.45) {
      return { action: "allin", targetBet: maxTotal };
    }
    const mult = eff > 0.85 ? 2 : 1;
    const target = Math.min(maxTotal, currentBet + Math.max(minRaise, BIG_BLIND * mult));
    return { action: target >= maxTotal ? "allin" : "raise", targetBet: target };
  }

  // Playable hand vs pot odds
  const threshold = aiLevel === "hard" ? potOdds + 0.06 : potOdds;
  if (eff >= Math.max(0.28, threshold)) {
    if (callPriceRatio > 0.75 && eff < 0.58) return { action: "fold" };
    return { action: "call" };
  }

  // Occasional bluff call on small bets
  if (toCall <= BIG_BLIND && Math.random() < bluffChance) {
    return { action: "call" };
  }

  return { action: "fold" };
}
