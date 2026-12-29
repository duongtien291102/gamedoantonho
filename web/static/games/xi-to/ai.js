import { highRankValue } from "/shared/card-rules.js";
import { evalXiToHand } from "./rules.js";

/**
 * Compute bot hand strength (0..1) from current 2..5 cards + draw potential.
 */
export function estimateBotStrength(hand) {
  const ev = evalXiToHand(hand);
  const tierBase = {
    9: 0.99,
    8: 0.97,
    7: 0.94,
    6: 0.89,
    5: 0.85,
    4: 0.78,
    3: 0.68,
    2: 0.48,
    1: 0.16,
  }[ev.tier] || 0.1;

  let bonus = 0;
  // Rank kicker adjustment
  const topVal = ev.key?.[1] ?? 7;
  bonus += ((topVal - 7) / 7) * 0.12;

  // Flush draw / straight draw potential before 5th card
  if (hand.length >= 3 && hand.length < 5) {
    const suitCounts = new Map();
    for (const c of hand) {
      suitCounts.set(c.suit, (suitCounts.get(c.suit) || 0) + 1);
    }
    const maxSuit = Math.max(...suitCounts.values());
    if (maxSuit === hand.length) bonus += 0.12;
    else if (maxSuit === hand.length - 1 && hand.length === 4) bonus += 0.08;

    const uniq = Array.from(new Set(hand.map((c) => highRankValue(c.rank)))).sort((a, b) => a - b);
    if (uniq.length >= 3 && uniq[uniq.length - 1] - uniq[0] <= 4) {
      bonus += 0.07;
    }
  }

  return Math.min(0.99, Math.max(0.05, tierBase + bonus));
}

export function chooseBotAction(bot, { players, highestStreetBet, pot, streetCards, aiDifficulty }) {
  const strength = estimateBotStrength(bot.hand);
  const toCall = Math.max(0, highestStreetBet - bot.streetBet);
  const potOdds = toCall > 0 ? toCall / Math.max(1, pot + toCall) : 0;

  // Check if any opponent shows a scary visible pair or higher
  let oppMaxVisibleTier = 1;
  for (const other of players) {
    if (other.id !== bot.id && !other.folded && other.hand.length >= 2) {
      const vis = evalXiToHand(other.hand.slice(1));
      if (vis.tier > oppMaxVisibleTier) oppMaxVisibleTier = vis.tier;
    }
  }
  const pressurePenalty = oppMaxVisibleTier >= 2 && evalXiToHand(bot.hand).tier < oppMaxVisibleTier ? 0.1 : 0;
  const effective = Math.max(0.05, strength - pressurePenalty);

  const bluffBias =
    bot.style === "bluffer" ? 0.14 : bot.style === "tight" ? -0.05 : 0.03;
  const r = Math.random();

  // Can check for free
  if (toCall === 0) {
    if (aiDifficulty === "easy") {
      if (effective >= 0.72 && r < 0.4) return { action: "raise", raiseAdd: 500 };
      return { action: "call" };
    }
    if (effective >= 0.85 && r < 0.78) {
      return { action: "raise", raiseAdd: r < 0.35 ? 2000 : 1000 };
    }
    if (effective >= 0.54 && r < 0.52) {
      return { action: "raise", raiseAdd: r < 0.25 ? 1000 : 500 };
    }
    if (r < 0.14 + bluffBias) {
      return { action: "raise", raiseAdd: 500 };
    }
    return { action: "call" };
  }

  // Facing a bet
  if (aiDifficulty === "easy") {
    if (bot.chips <= toCall) {
      return effective >= 0.36 || r < 0.4 ? { action: "allin" } : { action: "fold" };
    }
    if (effective < 0.25 && r < 0.5) return { action: "fold" };
    if (effective >= 0.75 && r < 0.45) return { action: "raise", raiseAdd: 500 };
    return { action: "call" };
  }

  if (aiDifficulty === "medium") {
    if (effective >= 0.88 && bot.chips > toCall) {
      return r < 0.28 && streetCards >= 4
        ? { action: "allin" }
        : { action: "raise", raiseAdd: r < 0.65 ? 2000 : 1000 };
    }
    if (effective >= 0.66 && bot.chips > toCall && r < 0.42) {
      return { action: "raise", raiseAdd: 1000 };
    }
    if (effective + bluffBias * 0.5 < potOdds + 0.18 && toCall >= 1000) {
      return { action: "fold" };
    }
    if (effective < 0.28 && toCall >= 500 && r < 0.68) {
      return { action: "fold" };
    }
    if (bot.chips <= toCall) {
      return effective >= 0.52 ? { action: "allin" } : { action: "fold" };
    }
    return { action: "call" };
  }

  // Hard AI: stronger pot odds awareness & street discipline
  if (effective >= 0.9) {
    if (bot.chips <= toCall) return { action: "allin" };
    if (streetCards === 5 && r < 0.5) return { action: "allin" };
    return { action: "raise", raiseAdd: r < 0.7 ? 2000 : 1000 };
  }
  if (effective >= 0.72) {
    if (bot.chips <= toCall) return { action: "allin" };
    if (r < 0.52) return { action: "raise", raiseAdd: r < 0.25 ? 2000 : 1000 };
    return { action: "call" };
  }
  if (effective >= 0.48) {
    if (toCall >= 3000 && effective < 0.58 && r < 0.55) return { action: "fold" };
    if (bot.chips > toCall && toCall <= 1000 && r < 0.22 + bluffBias) {
      return { action: "raise", raiseAdd: 500 };
    }
    return { action: "call" };
  }
  if (potOdds > 0.28 && r > bluffBias + 0.08) return { action: "fold" };
  if (toCall >= 1000 && r > bluffBias + 0.12) return { action: "fold" };
  if (toCall <= 500 && streetCards <= 3 && r < bluffBias + 0.16 && bot.chips > toCall) {
    return { action: "raise", raiseAdd: 500 };
  }
  return effective < 0.3 || bot.chips <= toCall ? { action: "fold" } : { action: "call" };
}
