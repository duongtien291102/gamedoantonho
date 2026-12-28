import { RANK_LABELS, SUITS, createDeck, shuffleCards } from "/shared/card-ui.js";

const HAND_LIMITS = { 1: 8, 2: 7, 3: 6, 4: 5 };
const JOKERS_IN_TAVERN = { 1: 0, 2: 0, 3: 1, 4: 2 };

export const ROYAL_STATS = {
  11: { title: "J", hp: 20, atk: 10 },
  12: { title: "Q", hp: 30, atk: 15 },
  13: { title: "K", hp: 40, atk: 20 },
};

export function getCardValue(card) {
  if (!card) return 0;
  if (card.suit === "joker" || card.rank === 0) return 0;
  if (card.rank === 11) return 10;
  if (card.rank === 12) return 15;
  if (card.rank === 13) return 20;
  return card.rank;
}

export function cardDisplay(card) {
  if (!card) return "?";
  if (card.suit === "joker" || card.rank === 0) return "🃏JK";
  const s = SUITS[card.suit] || SUITS.spade;
  const label = card.label || RANK_LABELS[card.rank] || String(card.rank);
  return `${label}${s.symbol}`;
}

export function getHandTotalValue(hand) {
  return hand.reduce((sum, c) => sum + getCardValue(c), 0);
}

function makeEnemyFromCard(card) {
  const stats = ROYAL_STATS[card.rank] || ROYAL_STATS[11];
  return {
    card,
    hp: stats.hp,
    maxHp: stats.hp,
    maxAtk: stats.atk,
    shield: 0,
    immunityDisabled: false,
  };
}

export function getEffectiveEnemyAtk(enemy) {
  if (!enemy) return 0;
  return Math.max(0, enemy.maxAtk - enemy.shield);
}

export function isValidPlay(cards) {
  if (!Array.isArray(cards) || cards.length === 0 || cards.length > 4) {
    return { valid: false, reason: "Chọn từ 1 đến 4 lá bài." };
  }
  if (cards.length === 1) {
    return { valid: true, kind: cards[0].suit === "joker" ? "joker" : "single" };
  }
  if (cards.some((c) => c.suit === "joker")) {
    return { valid: false, reason: "Không thể ghép Joker với lá khác." };
  }
  if (cards.length === 2) {
    const hasAce = cards.some((c) => c.rank === 1);
    if (hasAce) {
      return { valid: true, kind: "companion" };
    }
    if (cards[0].rank === cards[1].rank && cards[0].rank * 2 <= 10) {
      return { valid: true, kind: "combo" };
    }
    return {
      valid: false,
      reason: "2 lá phải có ít nhất 1 lá A (Thú đồng hành) hoặc cùng số có tổng ≤ 10.",
    };
  }
  const firstRank = cards[0].rank;
  const allSame = cards.every((c) => c.rank === firstRank);
  const total = cards.reduce((s, c) => s + getCardValue(c), 0);
  if (allSame && firstRank >= 1 && firstRank <= 5 && total <= 10) {
    return { valid: true, kind: "combo" };
  }
  return {
    valid: false,
    reason: "Combo 3–4 lá phải cùng số và có tổng điểm ≤ 10.",
  };
}

export function previewPlayEffect(state, cards) {
  const enemy = state.currentEnemy;
  if (!enemy || cards.length === 0) return null;
  if (cards.length === 1 && cards[0].suit === "joker") {
    return {
      isJoker: true,
      baseAttack: 0,
      damage: 0,
      heal: 0,
      draw: 0,
      shield: 0,
      activeSuits: [],
      immuneSuits: [],
    };
  }

  const baseAttack = cards.reduce((s, c) => s + getCardValue(c), 0);
  const suitsPresent = [...new Set(cards.map((c) => c.suit))];
  const activeSuits = [];
  const immuneSuits = [];

  for (const s of suitsPresent) {
    if (!enemy.immunityDisabled && s === enemy.card.suit) {
      immuneSuits.push(s);
    } else {
      activeSuits.push(s);
    }
  }

  const hasHeart = activeSuits.includes("heart");
  const hasDiamond = activeSuits.includes("diamond");
  const hasClub = activeSuits.includes("club");
  const hasSpade = activeSuits.includes("spade");

  return {
    isJoker: false,
    baseAttack,
    damage: hasClub ? baseAttack * 2 : baseAttack,
    heal: hasHeart ? Math.min(baseAttack, state.discardPile.length) : 0,
    draw: hasDiamond ? baseAttack : 0,
    shield: hasSpade ? baseAttack : 0,
    activeSuits,
    immuneSuits,
  };
}

function addLog(logs, text, tone = "info") {
  return [...logs, { id: `${logs.length + 1}-${Date.now().toString(36)}`, text, tone }];
}

export function createInitialState(playerCount = 1) {
  const count = Math.max(1, Math.min(4, Number(playerCount) || 1));
  const maxHand = HAND_LIMITS[count];

  // Castle deck: 4 J, 4 Q, 4 K (each tier shuffled)
  const jacks = shuffleCards(createDeck({ ranks: [11] })).map((c, i) => ({ ...c, id: 1000 + i }));
  const queens = shuffleCards(createDeck({ ranks: [12] })).map((c, i) => ({ ...c, id: 1100 + i }));
  const kings = shuffleCards(createDeck({ ranks: [13] })).map((c, i) => ({ ...c, id: 1200 + i }));
  const castleDeck = [...jacks, ...queens, ...kings];

  const tavernCards = createDeck({
    ranks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    jokers: JOKERS_IN_TAVERN[count],
  });
  const tavernDeck = shuffleCards(tavernCards);

  const players = [];
  for (let i = 0; i < count; i++) {
    players.push({
      id: i,
      name: i === 0 ? "Bạn" : `Đồng đội AI ${i}`,
      isAI: i !== 0,
      hand: tavernDeck.splice(0, maxHand),
    });
  }

  const firstRoyal = castleDeck.shift();
  const enemy = makeEnemyFromCard(firstRoyal);

  return {
    playerCount: count,
    maxHand,
    jesterTokens: count === 1 ? 2 : 0,
    players,
    currentPlayer: 0,
    phase: "play", // "play" | "defend"
    pendingDefenseAtk: 0,
    castleDeck,
    currentEnemy: enemy,
    playedAgainstEnemy: [],
    defeatedRoyals: [],
    tavernDeck,
    discardPile: [],
    status: "playing", // "playing" | "won" | "lost"
    endReason: "",
    logs: [
      {
        id: "init",
        text: `Trận chiến bắt đầu (${count === 1 ? "Solo" : `${count} người Co-op`})! Đối đầu ${cardDisplay(firstRoyal)} (${enemy.maxHp} HP, ${enemy.maxAtk} ATK).`,
        tone: "gold",
      },
    ],
  };
}

function cloneState(state) {
  return {
    ...state,
    players: state.players.map((p) => ({ ...p, hand: [...p.hand] })),
    castleDeck: [...state.castleDeck],
    currentEnemy: state.currentEnemy ? { ...state.currentEnemy } : null,
    playedAgainstEnemy: [...state.playedAgainstEnemy],
    defeatedRoyals: [...state.defeatedRoyals],
    tavernDeck: [...state.tavernDeck],
    discardPile: [...state.discardPile],
    logs: [...state.logs],
  };
}

function checkCanNextPlayerAct(next) {
  const cur = next.players[next.currentPlayer];
  if (cur.hand.length === 0 && !(next.playerCount === 1 && next.jesterTokens > 0)) {
    next.status = "lost";
    next.endReason = `${cur.name} hết bài trên tay và không thể ra đòn tiếp!`;
    next.logs = addLog(next.logs, `💀 Thất bại: ${next.endReason}`, "danger");
  }
}

export function applyUseSoloJester(state) {
  if (
    state.status !== "playing" ||
    state.playerCount !== 1 ||
    state.phase !== "play" ||
    state.jesterTokens <= 0
  ) {
    return state;
  }

  const next = cloneState(state);
  const p = next.players[0];
  const discardedCount = p.hand.length;
  next.discardPile.push(...p.hand);
  p.hand = [];
  next.jesterTokens -= 1;

  while (p.hand.length < next.maxHand && next.tavernDeck.length > 0) {
    p.hand.push(next.tavernDeck.shift());
  }

  next.logs = addLog(
    next.logs,
    `🃏 Dùng Jester: bỏ ${discardedCount} lá, rút lại ${p.hand.length} lá mới (còn ${next.jesterTokens} Jester).`,
    "purple"
  );

  checkCanNextPlayerAct(next);
  return next;
}

export function applyPlayCards(state, cardIds) {
  if (state.status !== "playing" || state.phase !== "play") return state;
  const pIdx = state.currentPlayer;
  const player = state.players[pIdx];
  const idSet = new Set(cardIds);
  const played = player.hand.filter((c) => idSet.has(c.id));
  if (played.length !== cardIds.length) return state;

  const check = isValidPlay(played);
  if (!check.valid) return state;

  const next = cloneState(state);
  const nextPlayer = next.players[pIdx];
  nextPlayer.hand = nextPlayer.hand.filter((c) => !idSet.has(c.id));
  next.playedAgainstEnemy.push(...played);

  const cardsStr = played.map(cardDisplay).join(" + ");

  // Joker play in 3-4P Co-op
  if (check.kind === "joker") {
    next.currentEnemy.immunityDisabled = true;
    next.logs = addLog(
      next.logs,
      `🃏 ${nextPlayer.name} đánh ${cardsStr}: vô hiệu hóa miễn nhiễm chất của Boss và bỏ qua lượt phản công!`,
      "purple"
    );
    next.currentPlayer = (pIdx + 1) % next.playerCount;
    checkCanNextPlayerAct(next);
    return next;
  }

  const effect = previewPlayEffect(next, played);

  // 1. Heart Heal (before Diamond Draw)
  let healedCount = 0;
  if (effect.activeSuits.includes("heart") && next.discardPile.length > 0) {
    const shuffledDiscard = shuffleCards(next.discardPile);
    const take = Math.min(effect.baseAttack, shuffledDiscard.length);
    const recovered = shuffledDiscard.slice(0, take);
    next.discardPile = shuffledDiscard.slice(take);
    next.tavernDeck.push(...recovered);
    healedCount = take;
  }

  // 2. Diamond Draw
  let drawnCount = 0;
  if (effect.activeSuits.includes("diamond")) {
    let remainingToDraw = effect.baseAttack;
    while (remainingToDraw > 0 && next.tavernDeck.length > 0) {
      let drewAnyInCycle = false;
      for (let offset = 0; offset < next.playerCount && remainingToDraw > 0; offset++) {
        if (next.tavernDeck.length === 0) break;
        const targetIdx = (pIdx + offset) % next.playerCount;
        const targetPlayer = next.players[targetIdx];
        if (targetPlayer.hand.length < next.maxHand) {
          targetPlayer.hand.push(next.tavernDeck.shift());
          remainingToDraw--;
          drawnCount++;
          drewAnyInCycle = true;
        }
      }
      if (!drewAnyInCycle) break;
    }
  }

  // 3. Spade Shield
  if (effect.activeSuits.includes("spade")) {
    next.currentEnemy.shield += effect.baseAttack;
  }

  // 4. Damage (Club x2 already baked into effect.damage)
  next.currentEnemy.hp -= effect.damage;

  const powerNotes = [];
  if (healedCount > 0) powerNotes.push(`♥ Hồi ${healedCount} lá`);
  if (drawnCount > 0) powerNotes.push(`♦ Rút ${drawnCount} lá`);
  if (effect.activeSuits.includes("club")) powerNotes.push(`♣ Sát thương x2`);
  if (effect.activeSuits.includes("spade")) powerNotes.push(`♠ Giảm ${effect.baseAttack} ATK`);
  if (effect.immuneSuits.length > 0) {
    powerNotes.push(
      `Boss miễn nhiễm ${effect.immuneSuits.map((s) => SUITS[s].symbol).join(",")}`
    );
  }

  next.logs = addLog(
    next.logs,
    `⚔️ ${nextPlayer.name} đánh ${cardsStr} → gây ${effect.damage} sát thương${
      powerNotes.length ? ` (${powerNotes.join(" · ")})` : ""
    }.`,
    "info"
  );

  // 5. Check Enemy Defeat
  if (next.currentEnemy.hp <= 0) {
    const exactKill = next.currentEnemy.hp === 0;
    const defeatedCard = next.currentEnemy.card;
    next.discardPile.push(...next.playedAgainstEnemy);
    next.playedAgainstEnemy = [];
    next.defeatedRoyals.push(defeatedCard);

    if (exactKill) {
      next.tavernDeck.unshift(defeatedCard);
      next.logs = addLog(
        next.logs,
        `🎯 HẠ CHUẨN XÁC ${cardDisplay(defeatedCard)} (0 HP)! Đưa lên đầu chồng rút làm đồng minh.`,
        "gold"
      );
    } else {
      next.discardPile.push(defeatedCard);
      next.logs = addLog(
        next.logs,
        `💥 Đã hạ gục ${cardDisplay(defeatedCard)}!`,
        "gold"
      );
    }

    if (next.castleDeck.length === 0) {
      next.currentEnemy = null;
      next.status = "won";
      next.endReason = "Toàn bộ 12 quân Hoàng gia đã bị tiêu diệt!";
      next.logs = addLog(next.logs, `🏆 CHIẾN THẮNG! ${next.endReason}`, "gold");
      return next;
    }

    const nextRoyal = next.castleDeck.shift();
    next.currentEnemy = makeEnemyFromCard(nextRoyal);
    next.phase = "play";
    next.logs = addLog(
      next.logs,
      `👑 Hoàng gia mới xuất hiện: ${cardDisplay(nextRoyal)} (${next.currentEnemy.maxHp} HP, ${next.currentEnemy.maxAtk} ATK). ${nextPlayer.name} tiếp tục ra đòn!`,
      "info"
    );
    checkCanNextPlayerAct(next);
    return next;
  }

  // 6. Enemy Counter-Attack
  const incomingAtk = getEffectiveEnemyAtk(next.currentEnemy);
  if (incomingAtk === 0) {
    next.logs = addLog(
      next.logs,
      `🛡️ ${cardDisplay(next.currentEnemy.card)} còn 0 sức đánh — không cần bỏ bài phòng thủ.`,
      "info"
    );
    next.currentPlayer = (pIdx + 1) % next.playerCount;
    next.phase = "play";
    checkCanNextPlayerAct(next);
    return next;
  }

  const handValue = getHandTotalValue(nextPlayer.hand);
  if (handValue < incomingAtk) {
    next.status = "lost";
    next.endReason = `${nextPlayer.name} chỉ có tổng ${handValue} điểm bài, không đủ chặn đòn ${incomingAtk} ATK từ ${cardDisplay(next.currentEnemy.card)}!`;
    next.logs = addLog(next.logs, `💀 THẤT BẠI: ${next.endReason}`, "danger");
    return next;
  }

  next.phase = "defend";
  next.pendingDefenseAtk = incomingAtk;
  return next;
}

export function applyDefendDiscard(state, cardIds) {
  if (state.status !== "playing" || state.phase !== "defend") return state;
  const pIdx = state.currentPlayer;
  const player = state.players[pIdx];
  const idSet = new Set(cardIds);
  const discarded = player.hand.filter((c) => idSet.has(c.id));
  if (discarded.length !== cardIds.length) return state;

  const sum = getHandTotalValue(discarded);
  if (sum < state.pendingDefenseAtk) return state;

  const next = cloneState(state);
  const nextPlayer = next.players[pIdx];
  nextPlayer.hand = nextPlayer.hand.filter((c) => !idSet.has(c.id));
  next.discardPile.push(...discarded);

  next.logs = addLog(
    next.logs,
    `🛡️ ${nextPlayer.name} bỏ ${discarded.map(cardDisplay).join(", ")} (${sum} ≥ ${next.pendingDefenseAtk} ATK) để đỡ đòn.`,
    "info"
  );

  next.phase = "play";
  next.pendingDefenseAtk = 0;
  next.currentPlayer = (pIdx + 1) % next.playerCount;
  checkCanNextPlayerAct(next);
  return next;
}
