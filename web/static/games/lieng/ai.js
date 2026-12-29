import { evalLieng } from "/shared/card-rules.js";

/**
 * Compute bot decision based on evalLieng hand strength, pot odds, and AI difficulty.
 */
export function chooseBotAction(bot, { highestBet, pot, aiDifficulty }) {
  const ev = evalLieng(bot.hand);
  const toCall = Math.max(0, highestBet - bot.bet);
  const potOdds = toCall > 0 ? toCall / Math.max(1, pot + toCall) : 0;

  // Normalized hand strength roughly 0..1
  let strength = 0;
  if (ev.tier === 4) {
    strength = 0.99; // Sáp
  } else if (ev.tier === 3) {
    strength = 0.9 + ((ev.key?.[1] ?? 3) / 14) * 0.08; // Liêng
  } else if (ev.tier === 2) {
    strength = 0.8 + ((ev.key?.[1] ?? 40) / 60) * 0.08; // Ảnh
  } else {
    const pts = ev.key?.[1] ?? 0;
    const highTie = ev.key?.[2] ?? 0;
    strength = (pts / 9) * 0.7 + (highTie / 60) * 0.08;
  }

  // Personality tweak
  const bluffBias =
    bot.style === "bluffer" ? 0.14 : bot.style === "tight" ? -0.05 : 0.03;

  const r = Math.random();

  // Can check for free?
  if (toCall === 0) {
    if (aiDifficulty === "easy") {
      if (strength >= 0.72 && r < 0.45) return { action: "raise", raiseAdd: 500 };
      return { action: "call" };
    }
    if (strength >= 0.88 && r < 0.8) {
      return { action: "raise", raiseAdd: r < 0.35 ? 2000 : 1000 };
    }
    if (strength >= 0.6 && r < 0.55) {
      return { action: "raise", raiseAdd: r < 0.2 ? 1000 : 500 };
    }
    if (r < 0.12 + bluffBias) {
      return { action: "raise", raiseAdd: 500 };
    }
    return { action: "call" };
  }

  // Facing a bet
  if (aiDifficulty === "easy") {
    if (bot.chips <= toCall) {
      return strength >= 0.28 || r < 0.45 ? { action: "allin" } : { action: "fold" };
    }
    if (strength < 0.22 && r < 0.45) return { action: "fold" };
    if (strength >= 0.78 && r < 0.5) return { action: "raise", raiseAdd: 500 };
    return { action: "call" };
  }

  if (aiDifficulty === "medium") {
    if (strength >= 0.9 && bot.chips > toCall) {
      return r < 0.35 ? { action: "allin" } : { action: "raise", raiseAdd: r < 0.65 ? 2000 : 1000 };
    }
    if (strength >= 0.75 && bot.chips > toCall && r < 0.45) {
      return { action: "raise", raiseAdd: 1000 };
    }
    if (strength + bluffBias * 0.6 < potOdds + 0.14 && toCall >= 1000) {
      return { action: "fold" };
    }
    if (strength < 0.25 && toCall >= 500 && r < 0.68) {
      return { action: "fold" };
    }
    if (bot.chips <= toCall) {
      return strength >= 0.5 ? { action: "allin" } : { action: "fold" };
    }
    return { action: "call" };
  }

  // Hard AI: respects pot odds, value-bets strong hands, folds trash, mixes bluffs
  if (strength >= 0.92) {
    if (bot.chips <= toCall) return { action: "allin" };
    if (r < 0.45) return { action: "allin" };
    return { action: "raise", raiseAdd: r < 0.7 ? 2000 : 1000 };
  }
  if (strength >= 0.78) {
    if (bot.chips <= toCall) return { action: "allin" };
    if (r < 0.55) return { action: "raise", raiseAdd: r < 0.25 ? 2000 : 1000 };
    return { action: "call" };
  }
  if (strength >= 0.55) {
    if (toCall >= 4000 && strength < 0.66 && r < 0.55) return { action: "fold" };
    if (bot.chips > toCall && toCall <= 1000 && r < 0.25) return { action: "raise", raiseAdd: 500 };
    return { action: "call" };
  }
  // Weak hand
  if (potOdds > 0.32 && r > bluffBias + 0.08) return { action: "fold" };
  if (toCall >= 1000 && r > bluffBias + 0.12) return { action: "fold" };
  if (toCall <= 500 && r < bluffBias + 0.18 && bot.chips > toCall) {
    return { action: "raise", raiseAdd: 500 };
  }
  if (strength < 0.28 && r < 0.72) return { action: "fold" };
  return bot.chips <= toCall ? { action: "fold" } : { action: "call" };
}
