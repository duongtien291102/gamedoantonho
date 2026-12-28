import { classifyPlay, sortCards } from "./engine.js";

/**
 * Evaluate bet for Bot based on hand quality (high cards, pairs, straight potential).
 */
export function chooseBotBet(state, botNum = 2) {
  const hand = state.hands[botNum - 1];
  const counts = {};
  let highCount = 0;
  for (const c of hand) {
    counts[c.rank] = (counts[c.rank] || 0) + 1;
    if (c.rank >= 8) highCount++;
  }
  const pairs = Object.values(counts).filter((n) => n >= 2).length;
  const score = highCount * 2 + pairs * 3;
  if (score >= 16) return 30;
  if (score >= 11) return 15;
  return 0;
}

/**
 * Generate all candidate plays from hand + wilds that validly beat `trickCombo` (or lead).
 */
function findCandidatePlays(hand, wilds, trickCombo) {
  const byRank = new Map();
  for (const c of hand) {
    if (!byRank.has(c.rank)) byRank.set(c.rank, []);
    byRank.get(c.rank).push(c);
  }

  const candidates = [];
  const pushIfValid = (cards) => {
    const combo = classifyPlay(cards, trickCombo);
    if (combo) {
      const wildUsed = cards.filter((c) => c.wild).length;
      candidates.push({
        cards,
        combo,
        wildUsed,
        score: computePlayCost(combo, wildUsed, cards.length, hand.length),
      });
    }
  };

  // 1. Singles (natural)
  if (!trickCombo || trickCombo.type === "single") {
    for (const c of hand) pushIfValid([c]);
    if (trickCombo && trickCombo.type === "single") {
      for (const w of wilds) pushIfValid([w]);
    }
  }

  // 2. Pairs & Triples & 4-of-a-kind Bombs
  for (const [, group] of byRank.entries()) {
    if (group.length >= 2) pushIfValid(group.slice(0, 2));
    if (group.length >= 3) pushIfValid(group.slice(0, 3));
    if (group.length === 4) pushIfValid(group.slice(0, 4));

    // With 1 wild
    if (wilds.length >= 1) {
      if (group.length >= 1) pushIfValid([group[0], wilds[0]]);
      if (group.length >= 2) pushIfValid([group[0], group[1], wilds[0]]);
      if (group.length >= 3) pushIfValid([group[0], group[1], group[2], wilds[0]]);
    }
  }

  // 3. Straights (length 3..8) from natural cards (+ optional 1 wild)
  const uniqueRanks = sortCards(
    Array.from(byRank.keys()).map((r) => byRank.get(r)[0])
  );
  const targetLen = trickCombo && trickCombo.type === "straight" ? trickCombo.length : null;
  const minLen = targetLen || 3;
  const maxLen = targetLen || Math.min(8, uniqueRanks.length + (wilds.length > 0 ? 1 : 0));

  for (let len = minLen; len <= maxLen; len++) {
    for (let start = 2; start <= 13 - len + 1; start++) {
      const end = start + len - 1;
      const picked = [];
      let missing = 0;
      for (let r = start; r <= end; r++) {
        if (byRank.has(r)) {
          picked.push(byRank.get(r)[0]);
        } else {
          missing++;
        }
      }
      if (missing === 0) {
        pushIfValid(picked);
      } else if (missing === 1 && wilds.length >= 1 && picked.length >= 2) {
        pushIfValid([...picked, wilds[0]]);
      }
    }
  }

  // 4. Wild bombs (only when following a strong play or opponent is low)
  if (trickCombo) {
    if (wilds.length >= 2) {
      for (let i = 0; i < wilds.length; i++) {
        for (let j = i + 1; j < wilds.length; j++) {
          pushIfValid([wilds[i], wilds[j]]);
        }
      }
    }
    if (wilds.length === 3) {
      pushIfValid([...wilds]);
    }
  }

  return candidates;
}

function computePlayCost(combo, wildUsed, cardCount, handLen) {
  // Lower score = preferred play
  if (cardCount - wildUsed === handLen) {
    return -10000; // Win immediately!
  }
  let cost = combo.rank * 3 + wildUsed * 28;
  if (combo.type === "bomb") {
    cost += 120 + combo.bombLevel;
  } else if (combo.type === "straight") {
    cost -= combo.length * 9; // Shed many cards on lead
  } else if (combo.type === "triple") {
    cost -= 14;
  } else if (combo.type === "pair") {
    cost -= 6;
  }
  return cost;
}

export function chooseBotMove(state, botNum = 2) {
  const idx = botNum - 1;
  const oppIdx = botNum === 1 ? 1 : 0;
  const hand = state.hands[idx];
  const wilds = state.wilds[idx];
  const oppCount = state.hands[oppIdx].length;

  const candidates = findCandidatePlays(hand, wilds, state.trickCombo);
  if (candidates.length === 0) {
    return { action: "pass" };
  }

  candidates.sort((a, b) => a.score - b.score);
  const best = candidates[0];

  // If following, avoid burning a Bomb unless opponent has <= 4 cards or trick rank is high (>= 9)
  if (state.trickCombo && best.combo.type === "bomb") {
    if (oppCount > 4 && state.trickCombo.rank < 9 && hand.length > 5) {
      return { action: "pass" };
    }
  }

  return {
    action: "play",
    cardIds: best.cards.map((c) => c.id),
  };
}
