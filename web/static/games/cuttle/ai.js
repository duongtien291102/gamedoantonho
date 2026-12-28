import {
  canPlayCardAnyWay,
  canScuttle,
  getPlayerStats,
  getValidBounceTargets,
  getValidJackTargets,
  getValidRoyalTargets,
} from "./engine.js";

function pickLowestDiscard(hand) {
  const sorted = [...hand].sort((a, b) => a.rank - b.rank);
  return sorted[0]?.id ?? null;
}

function pickBestSevenAction(state, player, card) {
  const opp = player === 1 ? 2 : 1;
  const selfStats = getPlayerStats(state, player);
  if (card.rank <= 10 && selfStats.points + card.rank >= selfStats.target) {
    return { kind: "point" };
  }
  if (card.rank === 13) return { kind: "royal" };
  if (card.rank === 12) return { kind: "royal" };
  if (card.rank === 8) return { kind: "royal" };
  if (card.rank === 11) {
    const targets = getValidJackTargets(state, player);
    if (targets.length > 0) {
      targets.sort((a, b) => b.card.rank - a.card.rank);
      return { kind: "royal", targetIndex: targets[0].index };
    }
  }
  if (card.rank <= 10) {
    return { kind: "point" };
  }
  // If unplayable Jack (no targets), scrap
  if (!canPlayCardAnyWay(state, player, card)) {
    return { kind: "scrap" };
  }
  return { kind: "scrap" };
}

export function chooseBotMove(state, botPlayer = 2) {
  const opp = botPlayer === 1 ? 2 : 1;

  if (state.pending) {
    if (state.pending.type === "discard" && state.pending.player === botPlayer) {
      return { type: "discard", cardId: pickLowestDiscard(state.hands[botPlayer]) };
    }
    if (state.pending.type === "seven" && state.pending.player === botPlayer) {
      return { type: "seven", action: pickBestSevenAction(state, botPlayer, state.pending.card) };
    }
    return null;
  }

  const hand = state.hands[botPlayer];
  const selfStats = getPlayerStats(state, botPlayer);
  const oppStats = getPlayerStats(state, opp);

  // 1. Immediate winning point play
  const pointCards = hand.filter((c) => c.rank <= 10).sort((a, b) => b.rank - a.rank);
  for (const c of pointCards) {
    if (selfStats.points + c.rank >= selfStats.target) {
      return { type: "play", cardId: c.id, action: { kind: "point" } };
    }
  }

  // 2. Immediate winning Jack steal
  const jackCard = hand.find((c) => c.rank === 11);
  if (jackCard) {
    const jackTargets = getValidJackTargets(state, botPlayer).sort((a, b) => b.card.rank - a.card.rank);
    if (jackTargets.length > 0 && selfStats.points + jackTargets[0].card.rank >= selfStats.target) {
      return { type: "play", cardId: jackCard.id, action: { kind: "royal", targetIndex: jackTargets[0].index } };
    }
  }

  // 3. Immediate winning King threshold drop
  const kingCard = hand.find((c) => c.rank === 13);
  if (kingCard) {
    const nextTargets = [21, 14, 10, 7, 5];
    const nextTarget = nextTargets[Math.min(4, selfStats.kings + 1)];
    if (selfStats.points >= nextTarget) {
      return { type: "play", cardId: kingCard.id, action: { kind: "royal" } };
    }
  }

  // 4. Stop opponent if close to winning
  if (oppStats.points >= oppStats.target - 4) {
    // Try Jack steal on big point card
    if (jackCard) {
      const jackTargets = getValidJackTargets(state, botPlayer).sort((a, b) => b.card.rank - a.card.rank);
      if (jackTargets.length > 0 && jackTargets[0].card.rank >= 6) {
        return { type: "play", cardId: jackCard.id, action: { kind: "royal", targetIndex: jackTargets[0].index } };
      }
    }
    // Try Scuttle opponent's biggest point card
    const oppPoints = state.fields[opp].points
      .map((item, index) => ({ item, index }))
      .sort((a, b) => b.item.card.rank - a.item.card.rank);
    for (const target of oppPoints) {
      const killers = pointCards
        .filter((c) => canScuttle(c, target.item.card))
        .sort((a, b) => a.rank - b.rank);
      if (killers.length > 0) {
        return { type: "play", cardId: killers[0].id, action: { kind: "scuttle", targetIndex: target.index } };
      }
    }
    // Try Ace if opponent ahead in points
    const aceCard = hand.find((c) => c.rank === 1);
    if (aceCard && oppStats.points > selfStats.points + 4) {
      return { type: "play", cardId: aceCard.id, action: { kind: "oneoff" } };
    }
  }

  // 5. Destroy opponent King/Queen with 2
  const twoCard = hand.find((c) => c.rank === 2);
  if (twoCard) {
    const oppRoyals = getValidRoyalTargets(state, true)
      .filter((t) => t.owner === opp)
      .sort((a, b) => b.card.rank - a.card.rank);
    if (oppRoyals.length > 0) {
      return { type: "play", cardId: twoCard.id, action: { kind: "oneoff", target: oppRoyals[0] } };
    }
  }

  // 6. Play King or Queen to build board
  if (kingCard && selfStats.kings < 3) {
    return { type: "play", cardId: kingCard.id, action: { kind: "royal" } };
  }
  const queenCard = hand.find((c) => c.rank === 12);
  if (queenCard && !selfStats.hasQueen && (selfStats.points >= 6 || selfStats.kings >= 1)) {
    return { type: "play", cardId: queenCard.id, action: { kind: "royal" } };
  }

  // 7. Play 4 (opponent discards) or 5 (draw 2)
  const fourCard = hand.find((c) => c.rank === 4);
  if (fourCard && state.hands[opp].length >= 2) {
    return { type: "play", cardId: fourCard.id, action: { kind: "oneoff" } };
  }
  const fiveCard = hand.find((c) => c.rank === 5);
  if (fiveCard && state.deck.length >= 2 && hand.length <= 6) {
    return { type: "play", cardId: fiveCard.id, action: { kind: "oneoff" } };
  }

  // 8. Play highest point card >= 5
  const bigPoint = pointCards.find((c) => c.rank >= 5);
  if (bigPoint) {
    return { type: "play", cardId: bigPoint.id, action: { kind: "point" } };
  }

  // 9. Bounce strong opponent permanent with 9
  const nineCard = hand.find((c) => c.rank === 9);
  if (nineCard) {
    const oppTargets = getValidBounceTargets(state)
      .filter((t) => t.owner === opp)
      .sort((a, b) => b.card.rank - a.card.rank);
    if (oppTargets.length > 0 && oppTargets[0].card.rank >= 7) {
      return { type: "play", cardId: nineCard.id, action: { kind: "oneoff", target: oppTargets[0] } };
    }
  }

  // 10. Revive high card from scrap with 3
  const threeCard = hand.find((c) => c.rank === 3);
  if (threeCard && state.scrap.length > 0) {
    const bestScrap = [...state.scrap].sort((a, b) => b.rank - a.rank)[0];
    if (bestScrap.rank >= 7) {
      return { type: "play", cardId: threeCard.id, action: { kind: "oneoff", scrapCardId: bestScrap.id } };
    }
  }

  // 11. Play 8 or any point card
  const eightCard = hand.find((c) => c.rank === 8);
  if (eightCard && !selfStats.hasGlasses && hand.length >= 3) {
    return { type: "play", cardId: eightCard.id, action: { kind: "royal" } };
  }
  if (pointCards.length > 0 && (state.deck.length === 0 || pointCards[0].rank >= 3)) {
    return { type: "play", cardId: pointCards[0].id, action: { kind: "point" } };
  }

  // 12. Draw if deck has cards, else pass or play anything
  if (state.deck.length > 0) {
    return { type: "draw" };
  }
  if (pointCards.length > 0) {
    return { type: "play", cardId: pointCards[0].id, action: { kind: "point" } };
  }
  const sevenCard = hand.find((c) => c.rank === 7);
  if (sevenCard && state.deck.length > 0) {
    return { type: "play", cardId: sevenCard.id, action: { kind: "oneoff" } };
  }
  return { type: "pass" };
}
