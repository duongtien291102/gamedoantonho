import { shuffleCards } from "/shared/card-ui.js";

export function createPlayerCards(playerId) {
  const base = playerId * 10;
  return shuffleCards([
    { id: base + 1, suit: "heart", rank: 1, label: "🌹", kind: "rose" },
    { id: base + 2, suit: "heart", rank: 1, label: "🌹", kind: "rose" },
    { id: base + 3, suit: "heart", rank: 1, label: "🌹", kind: "rose" },
    { id: base + 4, suit: "spade", rank: 13, label: "☠", kind: "skull" },
  ]);
}

export function createInitialState(mode = "bot", playerCount = 4) {
  const count = Math.min(6, Math.max(3, Number(playerCount) || 4));
  const players = [];
  for (let i = 0; i < count; i++) {
    players.push({
      id: i,
      name:
        mode === "bot"
          ? i === 0
            ? "Bạn"
            : `Bot ${i}`
          : `Người chơi ${i + 1}`,
      isBot: mode === "bot" && i > 0,
      hand: createPlayerCards(i),
      mat: [], // [{ card, flipped: false }]
      points: 0,
      eliminated: false,
    });
  }

  return {
    mode,
    playerCount: count,
    players,
    roundNumber: 1,
    startingPlayer: 0,
    currentTurn: 0,
    phase: "setup_place", // "setup_place" | "place_or_bid" | "bidding" | "flipping" | "round_result" | "finished"
    currentBid: 0,
    highestBidder: null,
    passedPlayers: [],
    flipsRemaining: 0,
    flippedCount: 0,
    roundOutcome: null, // "success" | "failed"
    skullOwnerIndex: null,
    lostCardKind: null,
    winnerIndex: null,
    winReason: "",
    lastEvent: "Vòng 1: Mỗi người chơi đặt úp 1 lá bài đầu tiên lên bàn.",
    history: [],
  };
}

function addHistory(state, text, tone = "neutral") {
  state.history.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    round: state.roundNumber,
    text,
    tone,
  });
  if (state.history.length > 60) state.history.length = 60;
}

export function getAliveIndices(state) {
  return state.players
    .map((p, idx) => (!p.eliminated ? idx : -1))
    .filter((idx) => idx >= 0);
}

export function getNextAliveIndex(state, fromIndex, skipSet = null) {
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIndex + step) % n;
    const p = state.players[idx];
    if (!p.eliminated && (!skipSet || !skipSet.has(idx))) {
      return idx;
    }
  }
  return fromIndex;
}

export function getTotalMatCards(state) {
  return state.players.reduce((sum, p) => sum + p.mat.length, 0);
}

export function getUnflippedCount(player) {
  return player.mat.filter((m) => !m.flipped).length;
}

export function canFlipTarget(state, targetPlayerIndex) {
  if (state.phase !== "flipping") return false;
  const challenger = state.players[state.highestBidder];
  if (!challenger) return false;
  const ownUnflipped = getUnflippedCount(challenger);
  if (ownUnflipped > 0 && targetPlayerIndex !== state.highestBidder) {
    return false;
  }
  const target = state.players[targetPlayerIndex];
  if (!target || target.eliminated) return false;
  return getUnflippedCount(target) > 0;
}

export function placeCard(state, playerIndex, handIndex) {
  if (state.phase !== "setup_place" && state.phase !== "place_or_bid") {
    return { ok: false, error: "Hiện không phải lúc đặt bài." };
  }
  if (playerIndex !== state.currentTurn) {
    return { ok: false, error: "Chưa đến lượt bạn." };
  }
  const player = state.players[playerIndex];
  if (!player || player.eliminated) return { ok: false, error: "Người chơi đã bị loại." };
  if (handIndex < 0 || handIndex >= player.hand.length) {
    return { ok: false, error: "Lá bài không hợp lệ." };
  }

  const [card] = player.hand.splice(handIndex, 1);
  player.mat.push({ card, flipped: false });
  addHistory(state, `${player.name} đặt úp 1 lá lên chồng bài (tổng ${player.mat.length} lá).`);

  if (state.phase === "setup_place") {
    const aliveReady = state.players.every((p) => p.eliminated || p.mat.length >= 1);
    if (aliveReady) {
      state.phase = "place_or_bid";
    }
  }

  state.currentTurn = getNextAliveIndex(state, state.currentTurn);
  const nextP = state.players[state.currentTurn];
  if (state.phase === "setup_place") {
    state.lastEvent = `${player.name} đã đặt bài. Đến lượt ${nextP.name} đặt lá đầu tiên.`;
  } else {
    state.lastEvent = `${player.name} đặt thêm bài. ${nextP.name} có thể Đặt bài hoặc Thử thách!`;
  }
  return { ok: true };
}

export function startChallenge(state, playerIndex, bid) {
  if (state.phase !== "place_or_bid") {
    return { ok: false, error: "Chỉ được thử thách từ lượt thứ 2 trở đi." };
  }
  if (playerIndex !== state.currentTurn) {
    return { ok: false, error: "Chưa đến lượt bạn." };
  }
  const total = getTotalMatCards(state);
  const numBid = Number(bid);
  if (!Number.isInteger(numBid) || numBid < 1 || numBid > total) {
    return { ok: false, error: `Mức cược phải từ 1 đến ${total}.` };
  }

  const player = state.players[playerIndex];
  state.currentBid = numBid;
  state.highestBidder = playerIndex;
  state.passedPlayers = [];
  addHistory(state, `🔥 ${player.name} phát động Thử thách: lật ${numBid} lá!`, "bid");

  if (numBid >= total) {
    enterFlippingPhase(state);
  } else {
    state.phase = "bidding";
    state.currentTurn = getNextAliveIndex(state, playerIndex);
    state.lastEvent = `${player.name} hô ${numBid} lá! Đến lượt ${state.players[state.currentTurn].name} Theo hoặc Bỏ lượt.`;
  }
  return { ok: true };
}

export function raiseBid(state, playerIndex, newBid) {
  if (state.phase !== "bidding") return { ok: false, error: "Không trong giai đoạn đấu giá." };
  if (playerIndex !== state.currentTurn) return { ok: false, error: "Chưa đến lượt bạn." };
  if (state.passedPlayers.includes(playerIndex)) return { ok: false, error: "Bạn đã bỏ lượt." };

  const total = getTotalMatCards(state);
  const numBid = Number(newBid);
  if (!Number.isInteger(numBid) || numBid <= state.currentBid || numBid > total) {
    return { ok: false, error: `Phải nâng lên từ ${state.currentBid + 1} đến ${total}.` };
  }

  const player = state.players[playerIndex];
  state.currentBid = numBid;
  state.highestBidder = playerIndex;
  addHistory(state, `⬆️ ${player.name} nâng thử thách lên ${numBid} lá!`, "bid");

  if (numBid >= total) {
    enterFlippingPhase(state);
  } else {
    const skip = new Set(state.passedPlayers);
    const activeBidders = getAliveIndices(state).filter((idx) => !skip.has(idx));
    if (activeBidders.length <= 1) {
      enterFlippingPhase(state);
    } else {
      state.currentTurn = getNextAliveIndex(state, playerIndex, skip);
      state.lastEvent = `${player.name} nâng lên ${numBid} lá! Lượt ${state.players[state.currentTurn].name}.`;
    }
  }
  return { ok: true };
}

export function passBid(state, playerIndex) {
  if (state.phase !== "bidding") return { ok: false, error: "Không trong giai đoạn đấu giá." };
  if (playerIndex !== state.currentTurn) return { ok: false, error: "Chưa đến lượt bạn." };
  if (!state.passedPlayers.includes(playerIndex)) {
    state.passedPlayers.push(playerIndex);
  }

  const player = state.players[playerIndex];
  addHistory(state, `${player.name} bỏ lượt đấu giá.`);

  const skip = new Set(state.passedPlayers);
  const remaining = getAliveIndices(state).filter((idx) => !skip.has(idx));
  if (remaining.length <= 1) {
    enterFlippingPhase(state);
  } else {
    state.currentTurn = getNextAliveIndex(state, playerIndex, skip);
    state.lastEvent = `${player.name} bỏ lượt. Lượt ${state.players[state.currentTurn].name} (mức hiện tại: ${state.currentBid}).`;
  }
  return { ok: true };
}

function enterFlippingPhase(state) {
  state.phase = "flipping";
  state.currentTurn = state.highestBidder;
  state.flipsRemaining = state.currentBid;
  state.flippedCount = 0;
  const challenger = state.players[state.highestBidder];
  state.lastEvent = `⚔️ ${challenger.name} thắng đấu giá (${state.currentBid} lá)! Phải lật hết bài của mình trước.`;
}

export function flipMatCard(state, targetPlayerIndex) {
  if (!canFlipTarget(state, targetPlayerIndex)) {
    return { ok: false, error: "Phải lật hết chồng bài của chính bạn trước khi chọn người khác!" };
  }

  const challenger = state.players[state.highestBidder];
  const target = state.players[targetPlayerIndex];
  let topSlot = null;
  for (let i = target.mat.length - 1; i >= 0; i--) {
    if (!target.mat[i].flipped) {
      topSlot = target.mat[i];
      break;
    }
  }
  if (!topSlot) return { ok: false, error: "Chồng bài này đã lật hết." };

  topSlot.flipped = true;
  state.flippedCount += 1;

  if (topSlot.card.kind === "skull") {
    state.phase = "round_result";
    state.roundOutcome = "failed";
    state.skullOwnerIndex = targetPlayerIndex;
    state.lastEvent = `💀 BÙM! ${challenger.name} lật trúng Đầu Lâu của ${target.name} và THẤT BẠI!`;
    addHistory(state, `💀 ${challenger.name} lật trúng Đầu Lâu của ${target.name} (mất 1 lá ngẫu nhiên).`, "fail");
    return { ok: true, outcome: "skull", card: topSlot.card };
  }

  state.flipsRemaining -= 1;
  addHistory(state, `🌹 ${challenger.name} lật được Hoa từ ${target.name} (${state.flippedCount}/${state.currentBid}).`, "rose");

  if (state.flipsRemaining <= 0) {
    challenger.points += 1;
    if (challenger.points >= 2) {
      state.phase = "finished";
      state.winnerIndex = state.highestBidder;
      state.winReason = "Hoàn thành 2 thử thách (đạt 2 điểm)!";
      state.lastEvent = `🏆 ${challenger.name} đạt 2 điểm và CHIẾN THẮNG!`;
      addHistory(state, `🏆 ${challenger.name} đạt 2 điểm — Vô địch!`, "win");
      return { ok: true, outcome: "win", card: topSlot.card };
    }
    state.phase = "round_result";
    state.roundOutcome = "success";
    state.lastEvent = `🎉 ${challenger.name} vượt qua thử thách ${state.currentBid} lá và ghi +1 điểm!`;
    addHistory(state, `✨ ${challenger.name} ghi +1 điểm (${challenger.points}/2).`, "win");
    return { ok: true, outcome: "success", card: topSlot.card };
  }

  const ownLeft = getUnflippedCount(challenger);
  state.lastEvent = ownLeft > 0
    ? `🌹 An toàn! ${challenger.name} cần lật thêm ${state.flipsRemaining} lá (còn ${ownLeft} lá trên chồng của mình).`
    : `🌹 An toàn! ${challenger.name} cần lật thêm ${state.flipsRemaining} lá từ bàn đối thủ.`;
  return { ok: true, outcome: "rose", card: topSlot.card };
}

export function advanceRound(state) {
  if (state.phase !== "round_result") return state;

  const challenger = state.players[state.highestBidder];
  // Return all mat cards back to owners' hands first
  for (const p of state.players) {
    for (const slot of p.mat) {
      p.hand.push(slot.card);
    }
    p.mat = [];
  }

  let nextStarter = state.highestBidder;

  if (state.roundOutcome === "failed" && challenger) {
    if (challenger.hand.length > 0) {
      const dropIdx = Math.floor(Math.random() * challenger.hand.length);
      const [removed] = challenger.hand.splice(dropIdx, 1);
      state.lostCardKind = removed.kind;
    }
    if (challenger.hand.length === 0) {
      challenger.eliminated = true;
      addHistory(state, `☠️ ${challenger.name} đã mất hết bài và bị loại!`, "fail");
    }

    const alive = getAliveIndices(state);
    if (alive.length === 1) {
      state.phase = "finished";
      state.winnerIndex = alive[0];
      state.winReason = "Người sống sót cuối cùng còn bài!";
      state.lastEvent = `🏆 ${state.players[alive[0]].name} là người cuối cùng còn bài và CHIẾN THẮNG!`;
      addHistory(state, state.lastEvent, "win");
      return state;
    }

    const skullOwner = state.players[state.skullOwnerIndex];
    if (skullOwner && !skullOwner.eliminated) {
      nextStarter = state.skullOwnerIndex;
    } else if (!challenger.eliminated) {
      nextStarter = state.highestBidder;
    } else {
      nextStarter = getNextAliveIndex(state, state.highestBidder);
    }
  } else {
    if (challenger && !challenger.eliminated) {
      nextStarter = state.highestBidder;
    } else {
      nextStarter = getNextAliveIndex(state, state.highestBidder);
    }
  }

  state.roundNumber += 1;
  state.startingPlayer = nextStarter;
  state.currentTurn = nextStarter;
  state.phase = "setup_place";
  state.currentBid = 0;
  state.highestBidder = null;
  state.passedPlayers = [];
  state.flipsRemaining = 0;
  state.flippedCount = 0;
  state.roundOutcome = null;
  state.skullOwnerIndex = null;
  state.lostCardKind = null;
  state.lastEvent = `Vòng ${state.roundNumber}: Mỗi người chơi đặt úp 1 lá bài mới! (Bắt đầu: ${state.players[nextStarter].name})`;
  return state;
}
