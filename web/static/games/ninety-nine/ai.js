import { SUIT_BID_VALUE, computeBidTarget, getPlayableCardIds } from "./engine.js";

/**
 * Estimate how many tricks a 9-card hand will take given `trump`.
 */
function estimateTricks(hand9, trump) {
  let est = 0;
  for (const c of hand9) {
    if (c.suit === trump) {
      if (c.rank >= 13) est += 0.95;
      else if (c.rank >= 10) est += 0.72;
      else est += 0.45;
    } else {
      if (c.rank === 14) est += 0.85;
      else if (c.rank === 13) est += 0.6;
      else if (c.rank === 12) est += 0.35;
      else if (c.rank >= 10) est += 0.15;
    }
  }
  return Math.max(0, Math.min(9, Math.round(est)));
}

/**
 * Choose 3 bid cards out of 12 so that bidTarget closely matches expected tricks
 * on the remaining 9 cards while keeping strong trumps/aces in hand.
 */
export function chooseBotBid(state, botId) {
  const hand = state.hands[botId - 1];
  const trump = state.trump;
  let bestCombo = hand.slice(0, 3);
  let bestErr = Infinity;

  const n = hand.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const bid3 = [hand[i], hand[j], hand[k]];
        const bidSet = new Set(bid3.map((c) => c.id));
        const rem9 = hand.filter((c) => !bidSet.has(c.id));
        const target = computeBidTarget(bid3);
        const expected = estimateTricks(rem9, trump);

        // Penalize sacrificing high trumps or Aces
        let sacrificePenalty = 0;
        for (const c of bid3) {
          if (c.suit === trump) sacrificePenalty += 0.6 + c.rank * 0.04;
          else if (c.rank >= 13) sacrificePenalty += 0.5;
        }
        const err = Math.abs(target - expected) * 2.5 + sacrificePenalty;
        if (err < bestErr) {
          bestErr = err;
          bestCombo = bid3;
        }
      }
    }
  }

  return bestCombo.map((c) => c.id);
}

/**
 * Choose which legal card to play based on whether bot still needs tricks or wants to avoid winning.
 */
export function chooseBotPlay(state, botId) {
  const idx = botId - 1;
  const hand = state.hands[idx];
  const playableIds = getPlayableCardIds(state, botId);
  const legal = hand.filter((c) => playableIds.has(c.id));
  if (legal.length === 1) return legal[0].id;

  const needTricks = (state.bidTargets[idx] ?? 0) - state.tricksWon[idx];
  const trump = state.trump;

  const strength = (c) => (c.suit === trump ? 100 + c.rank : c.rank);
  const sortedAsc = [...legal].sort((a, b) => strength(a) - strength(b));

  // If bot already hit or exceeded bid target -> dump lowest / avoid winning
  if (needTricks <= 0) {
    // If following, try to play highest card that STILL loses to current trick winner, else lowest
    if (state.currentTrick.length > 0) {
      const leadSuit = state.leadSuit;
      const curBest = state.currentTrick.reduce((best, p) => {
        const bT = best.card.suit === trump;
        const pT = p.card.suit === trump;
        if (pT && !bT) return p;
        if (pT && bT) return p.card.rank > best.card.rank ? p : best;
        if (!pT && !bT && p.card.suit === leadSuit && p.card.rank > best.card.rank) return p;
        return best;
      }, state.currentTrick[0]);

      const losingOptions = sortedAsc.filter((c) => {
        if (c.suit === trump && curBest.card.suit !== trump) return false;
        if (c.suit === trump && curBest.card.suit === trump) return c.rank < curBest.card.rank;
        if (curBest.card.suit === trump) return true;
        if (c.suit === leadSuit) return c.rank < curBest.card.rank;
        return true;
      });
      if (losingOptions.length > 0) {
        return losingOptions[losingOptions.length - 1].id;
      }
    }
    return sortedAsc[0].id;
  }

  // Bot still needs tricks -> try to win cleanly!
  if (state.currentTrick.length === 0) {
    // Lead highest non-trump Ace/King or mid card
    const nonTrumpHigh = sortedAsc.filter((c) => c.suit !== trump).pop();
    if (nonTrumpHigh && nonTrumpHigh.rank >= 13) return nonTrumpHigh.id;
    return sortedAsc[sortedAsc.length - 1].id;
  }

  const leadSuit = state.leadSuit;
  const curBest = state.currentTrick.reduce((best, p) => {
    const bT = best.card.suit === trump;
    const pT = p.card.suit === trump;
    if (pT && !bT) return p;
    if (pT && bT) return p.card.rank > best.card.rank ? p : best;
    if (!pT && !bT && p.card.suit === leadSuit && p.card.rank > best.card.rank) return p;
    return best;
  }, state.currentTrick[0]);

  const winningOptions = sortedAsc.filter((c) => {
    if (c.suit === trump && curBest.card.suit !== trump) return true;
    if (c.suit === trump && curBest.card.suit === trump) return c.rank > curBest.card.rank;
    if (curBest.card.suit === trump) return false;
    return c.suit === leadSuit && c.rank > curBest.card.rank;
  });

  if (winningOptions.length > 0) {
    // Win with the cheapest winning card
    return winningOptions[0].id;
  }
  // Cannot win -> shed weakest card
  return sortedAsc[0].id;
}
