import { canFlipTarget, getTotalMatCards, getUnflippedCount } from "./engine.js";

function hasSkullOnMat(player) {
  return player.mat.some((m) => m.card.kind === "skull");
}

function pickCardIndexToPlace(player) {
  const roseIndices = [];
  let skullIdx = -1;
  player.hand.forEach((c, idx) => {
    if (c.kind === "skull") skullIdx = idx;
    else roseIndices.push(idx);
  });

  if (roseIndices.length === 0) return skullIdx;
  if (skullIdx < 0) return roseIndices[0];

  // Bluff with Skull ~26% on setup or when hand gets small
  const bluffChance = player.mat.length === 0 ? 0.25 : 0.32;
  if (Math.random() < bluffChance) return skullIdx;
  return roseIndices[0];
}

export function chooseBotAction(state, botIndex) {
  const bot = state.players[botIndex];
  if (!bot || bot.eliminated) return null;

  if (state.phase === "setup_place") {
    return { type: "place", handIndex: pickCardIndexToPlace(bot) };
  }

  if (state.phase === "place_or_bid") {
    const total = getTotalMatCards(state);
    const botHasSkullOnMat = hasSkullOnMat(bot);

    // If no cards left in hand, MUST challenge
    if (bot.hand.length === 0) {
      const safeMin = botHasSkullOnMat ? 1 : Math.min(total, Math.max(1, bot.mat.length));
      return { type: "bid", bid: safeMin };
    }

    // Never willingly start a bid when own mat holds a Skull!
    if (botHasSkullOnMat) {
      return { type: "place", handIndex: pickCardIndexToPlace(bot) };
    }

    // Decide whether to bid or add another card
    const shouldBid = total >= 4 && (bot.mat.length >= 2 ? Math.random() < 0.65 : Math.random() < 0.32);
    if (shouldBid) {
      const desired = Math.min(total, bot.mat.length + (Math.random() < 0.45 ? 1 : 0));
      return { type: "bid", bid: Math.max(1, desired) };
    }
    return { type: "place", handIndex: pickCardIndexToPlace(bot) };
  }

  if (state.phase === "bidding") {
    const total = getTotalMatCards(state);
    const botHasSkullOnMat = hasSkullOnMat(bot);

    // If Bot's own mat has a Skull, Bot must NEVER win the bid
    if (botHasSkullOnMat) {
      return { type: "pass" };
    }

    // Max comfortable bid: own mat cards + conservative estimate of safe opponent cards
    const otherCards = total - bot.mat.length;
    const maxSafe = Math.min(
      total,
      bot.mat.length + Math.max(1, Math.floor(otherCards * 0.42))
    );

    if (state.currentBid < maxSafe && Math.random() < 0.72) {
      return { type: "raise", bid: state.currentBid + 1 };
    }
    return { type: "pass" };
  }

  if (state.phase === "flipping") {
    // Must flip own mat first
    if (getUnflippedCount(bot) > 0) {
      return { type: "flip", targetIndex: botIndex };
    }

    // Pick opponent mat with unflipped cards, preferring those with more cards or who bid earlier
    const candidates = state.players
      .map((p, idx) => ({ idx, unflipped: getUnflippedCount(p), points: p.points }))
      .filter((c) => c.idx !== botIndex && c.unflipped > 0 && canFlipTarget(state, c.idx));

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.unflipped - a.unflipped || a.points - b.points);
    const topTier = candidates.slice(0, Math.min(2, candidates.length));
    const chosen = topTier[Math.floor(Math.random() * topTier.length)];
    return { type: "flip", targetIndex: chosen.idx };
  }

  return null;
}
