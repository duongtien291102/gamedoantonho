import { getUnrevealedEdgeIndices, isCardRevealed } from "./engine.js";

export function createBotMemory() {
  return {
    knownCards: new Map(), // card.id -> rank (only populated from revealed cards!)
    reset() {
      this.knownCards.clear();
    },
    observeReveal(entry) {
      if (entry && entry.card) {
        this.knownCards.set(entry.card.id, entry.card.rank);
      }
    },
  };
}

function getAllVisibleCandidates(state, memory, botIndex) {
  const candidates = [];
  const bot = state.players[botIndex];

  // Center slots
  for (const slot of state.centerCards) {
    if (!slot.removed && !isCardRevealed(state, slot.card.id)) {
      const knownRank = memory.knownCards.has(slot.card.id)
        ? memory.knownCards.get(slot.card.id)
        : null;
      candidates.push({
        type: "center",
        centerIndex: slot.index,
        cardId: slot.card.id,
        knownRank,
        isOwn: false,
      });
    }
  }

  // Players' unrevealed min & max
  for (let p = 0; p < state.players.length; p++) {
    const { minIdx, maxIdx } = getUnrevealedEdgeIndices(state, p);
    if (minIdx >= 0) {
      const cMin = state.players[p].hand[minIdx];
      const knownRank =
        p === botIndex
          ? cMin.rank
          : memory.knownCards.has(cMin.id)
          ? memory.knownCards.get(cMin.id)
          : null;
      candidates.push({
        type: "hand",
        playerIndex: p,
        edge: "min",
        cardId: cMin.id,
        knownRank,
        isOwn: p === botIndex,
        handLen: state.players[p].hand.length,
      });
    }
    if (maxIdx >= 0 && maxIdx !== minIdx) {
      const cMax = state.players[p].hand[maxIdx];
      const knownRank =
        p === botIndex
          ? cMax.rank
          : memory.knownCards.has(cMax.id)
          ? memory.knownCards.get(cMax.id)
          : null;
      candidates.push({
        type: "hand",
        playerIndex: p,
        edge: "max",
        cardId: cMax.id,
        knownRank,
        isOwn: p === botIndex,
        handLen: state.players[p].hand.length,
      });
    }
  }

  // Also check if bot holds 2 copies of the same rank at its edge
  if (bot && bot.hand.length > 0) {
    // Already reflected dynamically on subsequent picks after first reveal
  }

  return candidates;
}

export function chooseBotPick(state, memory, botIndex) {
  const candidates = getAllVisibleCandidates(state, memory, botIndex);
  if (candidates.length === 0) return null;

  // If 1 or 2 cards are already revealed this turn, match their rank!
  if (state.revealed.length >= 1) {
    const targetRank = state.revealed[0].card.rank;
    const exactMatches = candidates.filter((c) => c.knownRank === targetRank);
    if (exactMatches.length > 0) {
      // Prefer picking from own hand or known center/player
      return exactMatches[0];
    }

    // Smart heuristic guess based on targetRank (1..12)
    const unknownHands = candidates.filter((c) => c.type === "hand" && c.knownRank === null);
    const unknownCenter = candidates.filter((c) => c.type === "center" && c.knownRank === null);

    if (targetRank <= 4) {
      const mins = unknownHands.filter((c) => c.edge === "min");
      if (mins.length > 0) {
        mins.sort((a, b) => a.handLen - b.handLen);
        return mins[0];
      }
    } else if (targetRank >= 9) {
      const maxs = unknownHands.filter((c) => c.edge === "max");
      if (maxs.length > 0) {
        maxs.sort((a, b) => a.handLen - b.handLen);
        return maxs[0];
      }
    }

    if (unknownCenter.length > 0) {
      return unknownCenter[Math.floor(Math.random() * unknownCenter.length)];
    }
    const unknowns = candidates.filter((c) => c.knownRank === null);
    if (unknowns.length > 0) {
      return unknowns[Math.floor(Math.random() * unknowns.length)];
    }
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  // First pick of the turn: check if Bot knows 3 cards of same rank (or 2+1 via bot's consecutive edge)
  const rankMap = new Map();
  for (const c of candidates) {
    if (c.knownRank !== null) {
      if (!rankMap.has(c.knownRank)) rankMap.set(c.knownRank, []);
      rankMap.get(c.knownRank).push(c);
    }
  }

  // Also check bot's own 2nd card at min/max if bot has a pair at the very start or end of hand!
  const bot = state.players[botIndex];
  if (bot && bot.hand.length >= 2) {
    if (bot.hand[0].rank === bot.hand[1].rank) {
      const r = bot.hand[0].rank;
      const list = rankMap.get(r) || [];
      // Bot knows it has 2 accessible from min!
      if (list.length >= 2) {
        return list[0];
      }
    }
    const L = bot.hand.length;
    if (bot.hand[L - 1].rank === bot.hand[L - 2].rank) {
      const r = bot.hand[L - 1].rank;
      const list = rankMap.get(r) || [];
      if (list.length >= 2) {
        return list[0];
      }
    }
  }

  // Priority 1: Guaranteed Trio (especially rank 7!)
  if (rankMap.has(7) && rankMap.get(7).length >= 3) {
    return rankMap.get(7)[0];
  }
  for (const [, list] of rankMap.entries()) {
    if (list.length >= 3) return list[0];
  }

  // Priority 2: Known pair (explore 3rd card)
  if (rankMap.has(7) && rankMap.get(7).length >= 2) {
    return rankMap.get(7)[0];
  }
  for (const [, list] of rankMap.entries()) {
    if (list.length >= 2) return list[0];
  }

  // Priority 3: Explore unknown center cards first, or opponent edges
  const unknownCenter = candidates.filter((c) => c.type === "center" && c.knownRank === null);
  if (unknownCenter.length > 0) {
    return unknownCenter[Math.floor(Math.random() * unknownCenter.length)];
  }
  const unknowns = candidates.filter((c) => c.knownRank === null);
  if (unknowns.length > 0) {
    return unknowns[Math.floor(Math.random() * unknowns.length)];
  }

  return candidates[Math.floor(Math.random() * candidates.length)];
}
