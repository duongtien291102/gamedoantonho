import { createDeck, RANK_LABELS, shuffleCards, SUITS } from "/shared/card-ui.js";

export const SUIT_POWER = { club: 1, diamond: 2, heart: 3, spade: 4 };
export const KING_TARGETS = [21, 14, 10, 7, 5];

export function cardName(card) {
  if (!card) return "?";
  const label = card.label || RANK_LABELS[card.rank] || String(card.rank);
  const sym = SUITS[card.suit]?.symbol || "";
  return `${label}${sym}`;
}

export function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

export function getTargetPoints(kingCount) {
  return KING_TARGETS[Math.min(4, Math.max(0, kingCount))];
}

export function getPlayerStats(state, player) {
  const field = state.fields[player];
  const points = field.points.reduce((sum, item) => sum + item.card.rank, 0);
  const kings = field.royals.filter((c) => c.rank === 13).length;
  const target = getTargetPoints(kings);
  const hasGlasses = field.royals.some((c) => c.rank === 8);
  const hasQueen = field.royals.some((c) => c.rank === 12);
  return { points, kings, target, hasGlasses, hasQueen };
}

export function canScuttle(attackerCard, defenderCard) {
  if (!attackerCard || !defenderCard) return false;
  if (attackerCard.rank > 10 || defenderCard.rank > 10) return false;
  if (attackerCard.rank > defenderCard.rank) return true;
  if (attackerCard.rank === defenderCard.rank) {
    return SUIT_POWER[attackerCard.suit] > SUIT_POWER[defenderCard.suit];
  }
  return false;
}

export function isTargetProtected(state, owner, zone, index) {
  const royals = state.fields[owner].royals;
  const hasQueen = royals.some((c) => c.rank === 12);
  if (!hasQueen) return false;
  if (zone === "royal" && royals[index]?.rank === 12) return false;
  return true;
}

export function getValidRoyalTargets(state, includeJacks = true) {
  const targets = [];
  for (const owner of [1, 2]) {
    state.fields[owner].royals.forEach((c, index) => {
      if (!isTargetProtected(state, owner, "royal", index)) {
        targets.push({ owner, zone: "royal", index, card: c });
      }
    });
    if (includeJacks) {
      state.fields[owner].points.forEach((item, index) => {
        if (item.jacks.length > 0 && !isTargetProtected(state, owner, "jack", index)) {
          const topJack = item.jacks[item.jacks.length - 1];
          targets.push({ owner, zone: "jack", index, card: topJack.card });
        }
      });
    }
  }
  return targets;
}

export function getValidBounceTargets(state) {
  const targets = [...getValidRoyalTargets(state, true)];
  for (const owner of [1, 2]) {
    state.fields[owner].points.forEach((item, index) => {
      if (!isTargetProtected(state, owner, "point", index)) {
        targets.push({ owner, zone: "point", index, card: item.card });
      }
    });
  }
  return targets;
}

export function getValidJackTargets(state, player) {
  const opp = player === 1 ? 2 : 1;
  const targets = [];
  state.fields[opp].points.forEach((item, index) => {
    if (!isTargetProtected(state, opp, "point", index)) {
      targets.push({ owner: opp, zone: "point", index, card: item.card });
    }
  });
  return targets;
}

export function createInitialState(mode = "bot", firstPlayer = 1) {
  const deck = shuffleCards(createDeck());
  const first = firstPlayer === 2 ? 2 : 1;
  const second = first === 1 ? 2 : 1;
  const hands = { 1: [], 2: [] };
  hands[first] = deck.splice(0, 5);
  hands[second] = deck.splice(0, 6);

  return {
    mode,
    deck,
    scrap: [],
    hands,
    fields: {
      1: { points: [], royals: [] },
      2: { points: [], royals: [] },
    },
    currentPlayer: first,
    turnNumber: 1,
    consecutivePasses: 0,
    pending: null, // null | { type: "discard", player, remaining } | { type: "seven", player, card }
    winner: null,
    winReason: "",
    logs: [{ turn: 0, player: 0, text: `Chia bài: P${first} nhận 5 lá, P${second} nhận 6 lá. P${first} đi trước!` }],
  };
}

function addLog(state, player, text) {
  state.logs.unshift({ turn: state.turnNumber, player, text });
  if (state.logs.length > 35) state.logs.length = 35;
}

function checkWinner(state, activePlayer) {
  const order = activePlayer === 1 ? [1, 2] : [2, 1];
  for (const p of order) {
    const stats = getPlayerStats(state, p);
    if (stats.points >= stats.target) {
      state.winner = p;
      state.winReason = `Đạt ${stats.points}/${stats.target} điểm!`;
      addLog(state, p, `CHIẾN THẮNG (${stats.points}/${stats.target} điểm)!`);
      return;
    }
  }
}

function advanceTurn(state) {
  if (state.winner !== null || state.pending !== null) return;
  state.currentPlayer = state.currentPlayer === 1 ? 2 : 1;
  state.turnNumber += 1;
}

function removeHandCard(state, player, cardId) {
  const hand = state.hands[player];
  const idx = hand.findIndex((c) => c.id === cardId);
  if (idx === -1) return null;
  return hand.splice(idx, 1)[0];
}

function movePointItemToController(state, item, currentOwner) {
  const nextOwner = item.jacks.length > 0
    ? item.jacks[item.jacks.length - 1].owner
    : item.baseOwner;
  if (nextOwner !== currentOwner) {
    const idx = state.fields[currentOwner].points.indexOf(item);
    if (idx !== -1) state.fields[currentOwner].points.splice(idx, 1);
    state.fields[nextOwner].points.push(item);
  }
}

function removeTargetPermanent(state, target, bounceToHand) {
  const { owner, zone, index } = target;
  if (zone === "royal") {
    const removed = state.fields[owner].royals.splice(index, 1)[0];
    if (!removed) return null;
    if (bounceToHand) {
      state.hands[owner].push(removed);
    } else {
      state.scrap.push(removed);
    }
    return removed;
  }
  if (zone === "jack") {
    const item = state.fields[owner].points[index];
    if (!item || item.jacks.length === 0) return null;
    const topJack = item.jacks.pop();
    if (bounceToHand) {
      state.hands[topJack.owner].push(topJack.card);
    } else {
      state.scrap.push(topJack.card);
    }
    movePointItemToController(state, item, owner);
    return topJack.card;
  }
  if (zone === "point") {
    const item = state.fields[owner].points.splice(index, 1)[0];
    if (!item) return null;
    while (item.jacks.length > 0) {
      const j = item.jacks.pop();
      state.scrap.push(j.card);
    }
    if (bounceToHand) {
      state.hands[item.baseOwner].push(item.card);
    } else {
      state.scrap.push(item.card);
    }
    return item.card;
  }
  return null;
}

function executeCardPlay(state, player, card, action, fromSeven = false) {
  const opp = player === 1 ? 2 : 1;
  const tag = fromSeven ? " (từ lá 7)" : "";

  if (action.kind === "point") {
    state.fields[player].points.push({ card, baseOwner: player, jacks: [] });
    addLog(state, player, `hạ ${cardName(card)} lấy ${card.rank} điểm${tag}.`);
    checkWinner(state, player);
    advanceTurn(state);
    return state;
  }

  if (action.kind === "scuttle") {
    const targetItem = state.fields[opp].points[action.targetIndex];
    if (!targetItem || !canScuttle(card, targetItem.card)) return null;
    state.fields[opp].points.splice(action.targetIndex, 1);
    while (targetItem.jacks.length > 0) {
      state.scrap.push(targetItem.jacks.pop().card);
    }
    state.scrap.push(targetItem.card, card);
    addLog(state, player, `dùng ${cardName(card)} đè hủy ${cardName(targetItem.card)}${tag}.`);
    checkWinner(state, player);
    advanceTurn(state);
    return state;
  }

  if (action.kind === "royal") {
    if (card.rank === 8 || card.rank === 12 || card.rank === 13) {
      state.fields[player].royals.push(card);
      const roleDesc = card.rank === 8 ? "Kính (soi bài)" : card.rank === 12 ? "Hoàng hậu (bảo vệ)" : "Vua (giảm mốc thắng)";
      addLog(state, player, `hạ Hoàng gia ${cardName(card)} — ${roleDesc}${tag}.`);
      checkWinner(state, player);
      advanceTurn(state);
      return state;
    }
    if (card.rank === 11) {
      const targetIdx = action.targetIndex;
      const item = state.fields[opp].points[targetIdx];
      if (!item || isTargetProtected(state, opp, "point", targetIdx)) return null;
      state.fields[opp].points.splice(targetIdx, 1);
      item.jacks.push({ card, owner: player });
      state.fields[player].points.push(item);
      addLog(state, player, `dùng ${cardName(card)} cướp ${cardName(item.card)}${tag}.`);
      checkWinner(state, player);
      advanceTurn(state);
      return state;
    }
    return null;
  }

  if (action.kind === "oneoff") {
    switch (card.rank) {
      case 1: {
        // Ace: scrap all point cards (and attached jacks)
        for (const owner of [1, 2]) {
          while (state.fields[owner].points.length > 0) {
            const item = state.fields[owner].points.pop();
            while (item.jacks.length > 0) state.scrap.push(item.jacks.pop().card);
            state.scrap.push(item.card);
          }
        }
        state.scrap.push(card);
        addLog(state, player, `dùng ${cardName(card)} hủy toàn bộ bài Điểm trên sân${tag}.`);
        checkWinner(state, player);
        advanceTurn(state);
        return state;
      }
      case 2: {
        // 2: destroy a royal (or attached Jack)
        if (!action.target) return null;
        if (isTargetProtected(state, action.target.owner, action.target.zone, action.target.index)) return null;
        const removed = removeTargetPermanent(state, action.target, false);
        if (!removed) return null;
        state.scrap.push(card);
        addLog(state, player, `dùng ${cardName(card)} phá hủy ${cardName(removed)}${tag}.`);
        checkWinner(state, player);
        advanceTurn(state);
        return state;
      }
      case 3: {
        // 3: revive 1 card from scrap
        const sIdx = state.scrap.findIndex((c) => c.id === action.scrapCardId);
        if (sIdx === -1) return null;
        const revived = state.scrap.splice(sIdx, 1)[0];
        state.hands[player].push(revived);
        state.scrap.push(card);
        addLog(state, player, `dùng ${cardName(card)} hồi sinh ${cardName(revived)} từ Bãi bỏ${tag}.`);
        advanceTurn(state);
        return state;
      }
      case 4: {
        // 4: opponent discards up to 2 cards
        state.scrap.push(card);
        const discardCount = Math.min(2, state.hands[opp].length);
        if (discardCount === 0) {
          addLog(state, player, `dùng ${cardName(card)} nhưng đối thủ không còn bài để bỏ${tag}.`);
          advanceTurn(state);
          return state;
        }
        state.pending = { type: "discard", player: opp, remaining: discardCount };
        addLog(state, player, `dùng ${cardName(card)} ép đối thủ bỏ ${discardCount} lá${tag}.`);
        return state;
      }
      case 5: {
        // 5: draw 2 cards
        state.scrap.push(card);
        const drawn = state.deck.splice(0, Math.min(2, state.deck.length));
        state.hands[player].push(...drawn);
        addLog(state, player, `dùng ${cardName(card)} rút ${drawn.length} lá${tag}.`);
        advanceTurn(state);
        return state;
      }
      case 6: {
        // 6: scrap all royals (and return stolen points to baseOwner)
        for (const owner of [1, 2]) {
          while (state.fields[owner].royals.length > 0) {
            state.scrap.push(state.fields[owner].royals.pop());
          }
        }
        const allPoints = [...state.fields[1].points, ...state.fields[2].points];
        state.fields[1].points = [];
        state.fields[2].points = [];
        for (const item of allPoints) {
          while (item.jacks.length > 0) {
            state.scrap.push(item.jacks.pop().card);
          }
          state.fields[item.baseOwner].points.push(item);
        }
        state.scrap.push(card);
        addLog(state, player, `dùng ${cardName(card)} quét sạch toàn bộ Hoàng gia${tag}.`);
        checkWinner(state, player);
        advanceTurn(state);
        return state;
      }
      case 7: {
        // 7: reveal top card and play it
        state.scrap.push(card);
        if (state.deck.length === 0) {
          addLog(state, player, `dùng ${cardName(card)} nhưng bộ bài đã hết${tag}.`);
          advanceTurn(state);
          return state;
        }
        const topCard = state.deck.shift();
        state.pending = { type: "seven", player, card: topCard };
        addLog(state, player, `dùng ${cardName(card)} lật lá ${cardName(topCard)} từ đỉnh bộ bài${tag}.`);
        return state;
      }
      case 9: {
        // 9: bounce a permanent back to owner's hand
        if (!action.target) return null;
        if (isTargetProtected(state, action.target.owner, action.target.zone, action.target.index)) return null;
        const bounced = removeTargetPermanent(state, action.target, true);
        if (!bounced) return null;
        state.scrap.push(card);
        addLog(state, player, `dùng ${cardName(card)} đẩy ${cardName(bounced)} về tay${tag}.`);
        checkWinner(state, player);
        advanceTurn(state);
        return state;
      }
      default:
        return null;
    }
  }

  return null;
}

export function drawCard(state, player) {
  if (state.winner !== null || state.pending !== null || state.currentPlayer !== player) return state;
  if (state.deck.length === 0) return passTurn(state, player);

  const next = cloneState(state);
  const drawn = next.deck.shift();
  next.hands[player].push(drawn);
  next.consecutivePasses = 0;
  addLog(next, player, "rút 1 lá từ bộ bài.");
  advanceTurn(next);
  return next;
}

export function passTurn(state, player) {
  if (state.winner !== null || state.pending !== null || state.currentPlayer !== player) return state;
  if (state.deck.length > 0) return state;

  const next = cloneState(state);
  next.consecutivePasses += 1;
  addLog(next, player, "qua lượt (hết bộ bài).");
  if (next.consecutivePasses >= 2) {
    const p1 = getPlayerStats(next, 1);
    const p2 = getPlayerStats(next, 2);
    const p1Ratio = p1.points / p1.target;
    const p2Ratio = p2.points / p2.target;
    if (p1Ratio > p2Ratio || (p1Ratio === p2Ratio && p1.points > p2.points)) {
      next.winner = 1;
      next.winReason = `Hết bộ bài — P1 dẫn ${p1.points}/${p1.target} điểm!`;
    } else if (p2Ratio > p1Ratio || (p1Ratio === p2Ratio && p2.points > p1.points)) {
      next.winner = 2;
      next.winReason = `Hết bộ bài — P2 dẫn ${p2.points}/${p2.target} điểm!`;
    } else {
      next.winner = 0;
      next.winReason = `Hết bộ bài — Hòa (${p1.points} điểm)!`;
    }
    addLog(next, 0, next.winReason);
    return next;
  }
  advanceTurn(next);
  return next;
}

export function playHandCard(state, player, cardId, action) {
  if (state.winner !== null || state.pending !== null || state.currentPlayer !== player) return state;
  const next = cloneState(state);
  const card = removeHandCard(next, player, cardId);
  if (!card) return state;
  next.consecutivePasses = 0;
  const result = executeCardPlay(next, player, card, action, false);
  return result || state;
}

export function discardPendingCard(state, player, cardId) {
  if (state.winner !== null || !state.pending || state.pending.type !== "discard") return state;
  if (state.pending.player !== player) return state;
  const next = cloneState(state);
  const card = removeHandCard(next, player, cardId);
  if (!card) return state;
  next.scrap.push(card);
  next.pending.remaining -= 1;
  addLog(next, player, `bỏ lá ${cardName(card)}.`);
  if (next.pending.remaining <= 0 || next.hands[player].length === 0) {
    next.pending = null;
    advanceTurn(next);
  }
  return next;
}

export function canPlayCardAnyWay(state, player, card) {
  const opp = player === 1 ? 2 : 1;
  if (card.rank <= 10) return true; // Can always play as point
  if (card.rank === 8 || card.rank === 12 || card.rank === 13) return true;
  if (card.rank === 11) return getValidJackTargets(state, player).length > 0;
  return false;
}

export function resolveSeven(state, player, action) {
  if (state.winner !== null || !state.pending || state.pending.type !== "seven") return state;
  if (state.pending.player !== player) return state;

  const next = cloneState(state);
  const card = next.pending.card;
  next.pending = null;

  if (action.kind === "scrap") {
    next.scrap.push(card);
    addLog(next, player, `bỏ lá ${cardName(card)} (không đánh được từ lá 7).`);
    advanceTurn(next);
    return next;
  }

  const result = executeCardPlay(next, player, card, action, true);
  return result || state;
}
