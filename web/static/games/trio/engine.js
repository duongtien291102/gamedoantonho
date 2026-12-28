import { createDeck, shuffleCards } from "/shared/card-ui.js";

const SUIT_ORDER = { spade: 0, heart: 1, diamond: 2 };

export const DEAL_CONFIG = {
  3: { handSize: 9, centerSize: 9 },
  4: { handSize: 7, centerSize: 8 },
  5: { handSize: 6, centerSize: 6 },
  6: { handSize: 5, centerSize: 6 },
};

export function sortHand(cards) {
  return [...cards].sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return (SUIT_ORDER[a.suit] ?? 9) - (SUIT_ORDER[b.suit] ?? 9);
  });
}

export function createInitialState(mode = "bot", playerCount = 4) {
  const count = Math.min(6, Math.max(3, Number(playerCount) || 4));
  const cfg = DEAL_CONFIG[count];
  const deck = shuffleCards(
    createDeck({
      suits: ["spade", "heart", "diamond"],
      ranks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    })
  );

  const players = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const hand = sortHand(deck.slice(cursor, cursor + cfg.handSize));
    cursor += cfg.handSize;
    players.push({
      id: i,
      name:
        mode === "bot"
          ? i === 0
            ? "Bạn"
            : `Bot ${i}`
          : `Người chơi ${i + 1}`,
      isBot: mode === "bot" && i > 0,
      hand,
      trios: [],
    });
  }

  const centerCards = deck.slice(cursor).map((card, idx) => ({
    index: idx,
    card,
    removed: false,
  }));

  return {
    mode,
    playerCount: count,
    players,
    centerCards,
    currentTurn: 0,
    turnNumber: 1,
    revealed: [], // { card, sourceType: 'center'|'hand', centerIndex?, playerIndex?, edge? }
    turnStatus: "picking", // "picking" | "mismatch" | "trio_found" | "finished"
    winnerIndex: null,
    winReason: "",
    lastEvent: "Bắt đầu ván mới! Chọn 1 lá trên bàn hoặc bài nhỏ/lớn nhất của một người chơi.",
    history: [],
  };
}

export function isCardRevealed(state, cardId) {
  return state.revealed.some((r) => r.card.id === cardId);
}

/**
 * Returns indices in player.hand of the lowest & highest cards not currently revealed.
 */
export function getUnrevealedEdgeIndices(state, playerIndex) {
  const player = state.players[playerIndex];
  if (!player) return { minIdx: -1, maxIdx: -1 };
  const avail = [];
  for (let i = 0; i < player.hand.length; i++) {
    if (!isCardRevealed(state, player.hand[i].id)) {
      avail.push(i);
    }
  }
  if (avail.length === 0) return { minIdx: -1, maxIdx: -1 };
  return { minIdx: avail[0], maxIdx: avail[avail.length - 1] };
}

function addHistory(state, text, tone = "neutral") {
  state.history.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    turn: state.turnNumber,
    text,
    tone,
  });
  if (state.history.length > 60) state.history.length = 60;
}

function afterRevealAdded(state, entry) {
  const actor = state.players[state.currentTurn];
  state.revealed.push(entry);

  if (state.revealed.length === 1) {
    state.lastEvent = `${actor.name} đã lật ${entry.card.label} (${sourceLabel(state, entry)}). Chọn tiếp lá thứ 2!`;
    return { ok: true, status: "picking", revealedEntry: entry };
  }

  const targetRank = state.revealed[0].card.rank;
  const allMatch = state.revealed.every((r) => r.card.rank === targetRank);

  if (!allMatch) {
    state.turnStatus = "mismatch";
    const labels = state.revealed.map((r) => r.card.label).join(" – ");
    state.lastEvent = `${actor.name} lật ${labels} — không khớp! Trả bài lại chỗ cũ.`;
    addHistory(state, `${actor.name} lật ${labels} (không khớp).`, "fail");
    return { ok: true, status: "mismatch", revealedEntry: entry };
  }

  if (state.revealed.length < 3) {
    state.lastEvent = `${actor.name} khớp đôi ${entry.card.label}! Tìm thêm lá ${entry.card.label} thứ 3!`;
    return { ok: true, status: "picking", revealedEntry: entry };
  }

  // Found 3 matching cards -> collect Trio!
  state.turnStatus = "trio_found";
  const trioCards = state.revealed.map((r) => r.card);
  const removedIds = new Set(trioCards.map((c) => c.id));

  for (const r of state.revealed) {
    if (r.sourceType === "center") {
      const slot = state.centerCards[r.centerIndex];
      if (slot) slot.removed = true;
    } else if (r.sourceType === "hand") {
      const owner = state.players[r.playerIndex];
      if (owner) {
        owner.hand = sortHand(owner.hand.filter((c) => !removedIds.has(c.id)));
      }
    }
  }

  actor.trios.push({ rank: targetRank, cards: trioCards });
  const trioLabel = `${trioCards[0].label}-${trioCards[0].label}-${trioCards[0].label}`;
  addHistory(state, `${actor.name} thu thập thành công bộ ba ${trioLabel}!`, "trio");

  if (targetRank === 7) {
    state.turnStatus = "finished";
    state.winnerIndex = state.currentTurn;
    state.winReason = "Thu thập bộ ba 7-7-7 (Thắng tuyệt đối!)";
    state.lastEvent = `🏆 ${actor.name} sở hữu bộ ba 7-7-7 và CHIẾN THẮNG NGAY LẬP TỨC!`;
    addHistory(state, `🏆 ${actor.name} thắng với bộ ba 7-7-7!`, "win");
    state.revealed = [];
    return { ok: true, status: "finished", revealedEntry: entry };
  }

  if (actor.trios.length >= 3) {
    state.turnStatus = "finished";
    state.winnerIndex = state.currentTurn;
    state.winReason = "Đủ 3 bộ ba (3 Trios)";
    state.lastEvent = `🏆 ${actor.name} thu thập đủ 3 bộ ba và GIÀNH CHIẾN THẮNG!`;
    addHistory(state, `🏆 ${actor.name} thắng với 3 bộ ba!`, "win");
    state.revealed = [];
    return { ok: true, status: "finished", revealedEntry: entry };
  }

  state.lastEvent = `✨ ${actor.name} ghi điểm bộ ba ${trioLabel}! (${actor.trios.length}/3 bộ)`;
  return { ok: true, status: "trio_found", revealedEntry: entry };
}

function sourceLabel(state, entry) {
  if (entry.sourceType === "center") {
    return `Giữa bàn #${entry.centerIndex + 1}`;
  }
  const owner = state.players[entry.playerIndex];
  const edgeText = entry.edge === "min" ? "Nhỏ nhất" : "Lớn nhất";
  return `${owner ? owner.name : "?"} — ${edgeText}`;
}

export function pickCenterCard(state, centerIndex) {
  if (state.turnStatus !== "picking") return { ok: false, error: "Chưa thể chọn bài lúc này." };
  const slot = state.centerCards[centerIndex];
  if (!slot || slot.removed) return { ok: false, error: "Lá bài này đã được thu thập." };
  if (isCardRevealed(state, slot.card.id)) {
    return { ok: false, error: "Lá bài này đang được lật trong lượt." };
  }
  return afterRevealAdded(state, {
    card: slot.card,
    sourceType: "center",
    centerIndex,
  });
}

export function pickPlayerEdge(state, targetPlayerIndex, edge) {
  if (state.turnStatus !== "picking") return { ok: false, error: "Chưa thể chọn bài lúc này." };
  if (edge !== "min" && edge !== "max") return { ok: false, error: "Lựa chọn không hợp lệ." };
  const target = state.players[targetPlayerIndex];
  if (!target) return { ok: false, error: "Người chơi không tồn tại." };

  const { minIdx, maxIdx } = getUnrevealedEdgeIndices(state, targetPlayerIndex);
  const chosenIdx = edge === "min" ? minIdx : maxIdx;
  if (chosenIdx < 0) return { ok: false, error: "Người chơi này không còn bài úp để lật." };

  const card = target.hand[chosenIdx];
  return afterRevealAdded(state, {
    card,
    sourceType: "hand",
    playerIndex: targetPlayerIndex,
    edge,
  });
}

export function hasAnyRemainingTrio(state) {
  const counts = new Map();
  for (const s of state.centerCards) {
    if (!s.removed) counts.set(s.card.rank, (counts.get(s.card.rank) || 0) + 1);
  }
  for (const p of state.players) {
    for (const c of p.hand) {
      counts.set(c.rank, (counts.get(c.rank) || 0) + 1);
    }
  }
  for (const v of counts.values()) {
    if (v >= 3) return true;
  }
  return false;
}

export function resolveTurnTransition(state) {
  if (state.turnStatus === "finished") return state;
  if (state.turnStatus !== "mismatch" && state.turnStatus !== "trio_found") return state;

  state.revealed = [];

  if (!hasAnyRemainingTrio(state)) {
    let bestIdx = 0;
    for (let i = 1; i < state.players.length; i++) {
      if (state.players[i].trios.length > state.players[bestIdx].trios.length) {
        bestIdx = i;
      }
    }
    state.turnStatus = "finished";
    state.winnerIndex = bestIdx;
    state.winReason = "Hết bộ ba khả dụng — nhiều bộ ba nhất thắng";
    state.lastEvent = `🏆 Hết bài trên bàn! ${state.players[bestIdx].name} thắng với ${state.players[bestIdx].trios.length} bộ ba.`;
    addHistory(state, state.lastEvent, "win");
    return state;
  }

  state.currentTurn = (state.currentTurn + 1) % state.playerCount;
  state.turnNumber += 1;
  state.turnStatus = "picking";
  state.lastEvent = `Đến lượt ${state.players[state.currentTurn].name}.`;
  return state;
}
