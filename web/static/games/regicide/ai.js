import {
  cardDisplay,
  getCardValue,
  getEffectiveEnemyAtk,
  getHandTotalValue,
  isValidPlay,
  previewPlayEffect,
} from "./engine.js";

function enumerateValidPlays(hand) {
  const plays = [];
  // 1-card plays
  for (let i = 0; i < hand.length; i++) {
    plays.push([hand[i]]);
  }
  // 2-card plays (companions & pairs)
  for (let i = 0; i < hand.length; i++) {
    for (let j = i + 1; j < hand.length; j++) {
      const pair = [hand[i], hand[j]];
      if (isValidPlay(pair).valid) plays.push(pair);
    }
  }
  // 3-card & 4-card matching rank combos
  const byRank = new Map();
  for (const c of hand) {
    if (c.rank >= 1 && c.rank <= 5) {
      if (!byRank.has(c.rank)) byRank.set(c.rank, []);
      byRank.get(c.rank).push(c);
    }
  }
  for (const [rank, cards] of byRank.entries()) {
    if (cards.length >= 3 && rank * 3 <= 10) {
      plays.push(cards.slice(0, 3));
    }
    if (cards.length >= 4 && rank * 4 <= 10) {
      plays.push(cards.slice(0, 4));
    }
  }
  return plays;
}

function scorePlay(state, player, cards) {
  const enemy = state.currentEnemy;
  const eff = previewPlayEffect(state, cards);
  const remainingHand = player.hand.filter((c) => !cards.some((p) => p.id === c.id));
  const remainingVal = getHandTotalValue(remainingHand);

  if (eff.isJoker) {
    // Use Joker when enemy immunity hurts us or hand is weak vs incoming ATK
    const curAtk = getEffectiveEnemyAtk(enemy);
    const needsEscape = remainingVal < curAtk || !enemy.immunityDisabled;
    return needsEscape ? 40 : -50;
  }

  const newHp = enemy.hp - eff.damage;
  const newAtk = Math.max(0, enemy.maxAtk - enemy.shield - eff.shield);

  // Check survival if enemy survives
  if (newHp > 0 && remainingVal < newAtk) {
    return -10000 + remainingVal - newAtk;
  }

  let score = 0;

  if (newHp === 0) {
    // Exact Kill! Huge priority, prefer saving strong cards if possible
    score += 5000 - eff.baseAttack * 4;
  } else if (newHp < 0) {
    // Kill with minimal overkill
    score += 3200 + newHp * 15 - eff.baseAttack * 2;
  } else {
    // Enemy survives
    score += eff.damage * 14;
    if (eff.heal > 0) score += eff.heal * 11;
    if (eff.draw > 0) {
      const room = Math.max(
        0,
        state.players.reduce((s, p) => s + (state.maxHand - p.hand.length), 0)
      );
      score += Math.min(eff.draw, room) * 16;
    }
    if (eff.shield > 0) {
      const effectiveReduction = Math.min(eff.shield, getEffectiveEnemyAtk(enemy));
      score += effectiveReduction * 15;
    }
    // Prefer keeping comfortable defense margin
    const margin = remainingVal - newAtk;
    score += Math.min(margin, 15) * 3;
    // Slight preference to save high cards unless needed
    score -= eff.baseAttack * 1.5;
  }

  // Penalty for playing multiple cards if single card achieves same kill
  score -= (cards.length - 1) * 4;

  return score;
}

export function chooseAiPlay(state, playerIndex) {
  const player = state.players[playerIndex];
  if (!player || player.hand.length === 0) return [];
  const plays = enumerateValidPlays(player.hand);
  let best = plays[0];
  let bestScore = -Infinity;

  for (const play of plays) {
    const sc = scorePlay(state, player, play);
    if (sc > bestScore) {
      bestScore = sc;
      best = play;
    }
  }
  return best.map((c) => c.id);
}

/**
 * Find minimal-waste subset of cards summing >= requiredAtk.
 */
export function chooseAiDefend(hand, requiredAtk) {
  if (requiredAtk <= 0) return [];
  const n = hand.length;
  let bestIds = null;
  let bestWaste = Infinity;
  let bestUtilityCost = Infinity;

  const limit = 1 << n;
  for (let mask = 1; mask < limit; mask++) {
    let sum = 0;
    let utilityCost = 0;
    const ids = [];
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        const c = hand[i];
        sum += getCardValue(c);
        // Slightly prefer keeping Aces, Hearts, Diamonds, and Royals
        utilityCost += c.rank === 1 ? 4 : c.rank >= 11 ? 5 : 1;
        if (c.suit === "heart" || c.suit === "diamond") utilityCost += 1;
        ids.push(c.id);
      }
    }
    if (sum < requiredAtk) continue;
    const waste = sum - requiredAtk;
    if (waste < bestWaste || (waste === bestWaste && utilityCost < bestUtilityCost)) {
      bestWaste = waste;
      bestUtilityCost = utilityCost;
      bestIds = ids;
    }
  }

  return bestIds || hand.map((c) => c.id);
}

export function getHumanHint(state) {
  if (state.status !== "playing" || state.currentPlayer !== 0) return null;
  const player = state.players[0];

  if (state.phase === "defend") {
    const ids = chooseAiDefend(player.hand, state.pendingDefenseAtk);
    const chosen = player.hand.filter((c) => ids.includes(c.id));
    const total = getHandTotalValue(chosen);
    return {
      cardIds: ids,
      useJester: false,
      message: `Gợi ý phòng thủ: Bỏ ${chosen.map(cardDisplay).join(" + ")} (tổng ${total} ≥ ${state.pendingDefenseAtk} ATK, dư ít nhất).`,
    };
  }

  const plays = enumerateValidPlays(player.hand);
  if (plays.length === 0) {
    if (state.playerCount === 1 && state.jesterTokens > 0) {
      return {
        cardIds: [],
        useJester: true,
        message: "Gợi ý: Hết bài — hãy bấm Dùng Jester để rút lại 8 lá mới!",
      };
    }
    return null;
  }

  let best = plays[0];
  let bestScore = -Infinity;
  for (const play of plays) {
    const sc = scorePlay(state, player, play);
    if (sc > bestScore) {
      bestScore = sc;
      best = play;
    }
  }

  if (bestScore < -5000 && state.playerCount === 1 && state.jesterTokens > 0) {
    return {
      cardIds: [],
      useJester: true,
      message: "Gợi ý: Bài hiện tại không đủ lực chống đòn phản công — nên dùng 1 Jester để đổi bộ bài mới!",
    };
  }

  const eff = previewPlayEffect(state, best);
  const killNote =
    state.currentEnemy.hp - eff.damage === 0
      ? " (Hạ chuẩn xác 0 HP!)"
      : state.currentEnemy.hp - eff.damage < 0
      ? " (Hạ gục Hoàng gia!)"
      : "";

  return {
    cardIds: best.map((c) => c.id),
    useJester: false,
    message: `Gợi ý đánh: ${best.map(cardDisplay).join(" + ")} → ${eff.damage} sát thương${killNote}`,
  };
}
