export function makeWineCard(uid) {
  return { id: `wine-${uid}`, suit: "heart", rank: 1, label: "🍷", kind: "wine" };
}

export function makePoisonCard(uid) {
  return { id: `poison-${uid}`, suit: "spade", rank: 13, label: "☠", kind: "poison" };
}

export function createInitialState(mode = "bot", playerCount = 5) {
  const count = Math.min(8, Math.max(3, Number(playerCount) || 5));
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
      eliminated: false,
      cup: null, // { id, suit, rank, label, kind }
      cupDrunk: false,
      swapCount: 0,
      actedThisRound: false,
      lastActionLabel: "",
    });
  }

  return {
    mode,
    playerCount: count,
    players,
    roundNumber: 1,
    dealerIndex: 0,
    pendingGuests: [],
    currentTurn: 0,
    phase: "dealing", // "dealing" | "guest_turns" | "round_result" | "finished"
    roundSummary: null,
    winnerIndex: null,
    winReason: "",
    lastEvent: `Vòng 1: ${players[0].name} làm Chủ tiệc, hãy bí mật chia Rượu hoặc Thuốc Độc cho mọi người.`,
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

export function getNextAliveIndex(state, fromIndex) {
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIndex + step) % n;
    if (!state.players[idx].eliminated) return idx;
  }
  return fromIndex;
}

export function getSwappableTargets(state, actorIndex) {
  return state.players
    .map((p, idx) => ({ idx, player: p }))
    .filter(
      ({ idx, player }) =>
        idx !== actorIndex && !player.eliminated && !player.cupDrunk && player.cup
    )
    .map(({ idx }) => idx);
}

/**
 * assignments: Record<playerIndex, "wine" | "poison">
 */
export function submitDeal(state, assignments) {
  if (state.phase !== "dealing") {
    return { ok: false, error: "Hiện không phải giai đoạn chia bài." };
  }
  const alive = getAliveIndices(state);
  let wineCount = 0;
  let poisonCount = 0;

  for (const idx of alive) {
    const kind = assignments[idx];
    if (kind !== "wine" && kind !== "poison") {
      return { ok: false, error: "Mỗi người còn sống phải được chia 1 lá Rượu hoặc Thuốc Độc." };
    }
    if (kind === "wine") wineCount += 1;
    else poisonCount += 1;
  }

  if (alive.length >= 2 && (wineCount < 1 || poisonCount < 1)) {
    return { ok: false, error: "Phải có ít nhất 1 ly Rượu (🍷) và 1 ly Thuốc Độc (☠️)." };
  }
  if (wineCount > 8 || poisonCount > 8) {
    return { ok: false, error: "Vượt quá số lá trong bộ bài (tối đa 8 Rượu, 8 Độc)." };
  }

  let uid = state.roundNumber * 100;
  for (const p of state.players) {
    p.cup = null;
    p.cupDrunk = false;
    p.swapCount = 0;
    p.actedThisRound = false;
    p.lastActionLabel = "";
  }

  for (const idx of alive) {
    uid += 1;
    const kind = assignments[idx];
    state.players[idx].cup =
      kind === "wine" ? makeWineCard(uid) : makePoisonCard(uid);
  }

  // Build clockwise guest turn order (all alive except dealer)
  const guests = [];
  let cursor = getNextAliveIndex(state, state.dealerIndex);
  while (cursor !== state.dealerIndex) {
    guests.push(cursor);
    cursor = getNextAliveIndex(state, cursor);
  }

  state.pendingGuests = guests;
  const dealer = state.players[state.dealerIndex];
  addHistory(
    state,
    `🎭 Chủ tiệc ${dealer.name} đã chia bí mật ${wineCount} Rượu & ${poisonCount} Thuốc Độc.`,
    "deal"
  );

  if (guests.length === 0) {
    revealRound(state);
  } else {
    state.phase = "guest_turns";
    state.currentTurn = guests[0];
    state.lastEvent = `Chủ tiệc đã chia xong! Đến lượt ${state.players[state.currentTurn].name}: Uống ly hay Đổi ly?`;
  }
  return { ok: true };
}

export function drinkCup(state, playerIndex) {
  if (state.phase !== "guest_turns" || state.currentTurn !== playerIndex) {
    return { ok: false, error: "Chưa đến lượt bạn." };
  }
  const actor = state.players[playerIndex];
  actor.cupDrunk = true;
  actor.actedThisRound = true;
  actor.lastActionLabel = "Đã uống ly";

  addHistory(state, `🍷 ${actor.name} chọn Uống ly của mình (khóa ly).`, "drink");
  advanceGuestTurn(state);
  return { ok: true };
}

export function swapCup(state, playerIndex, targetIndex) {
  if (state.phase !== "guest_turns" || state.currentTurn !== playerIndex) {
    return { ok: false, error: "Chưa đến lượt bạn." };
  }
  const valid = getSwappableTargets(state, playerIndex);
  if (!valid.includes(targetIndex)) {
    return { ok: false, error: "Không thể đổi ly với người này (ly đã uống hoặc không hợp lệ)." };
  }

  const actor = state.players[playerIndex];
  const target = state.players[targetIndex];
  const tmp = actor.cup;
  actor.cup = target.cup;
  target.cup = tmp;

  actor.swapCount += 1;
  target.swapCount += 1;
  actor.actedThisRound = true;
  actor.lastActionLabel = `Đã đổi với ${target.name}`;

  addHistory(state, `🔄 ${actor.name} Đổi ly với ${target.name}!`, "swap");
  advanceGuestTurn(state);
  return { ok: true };
}

function advanceGuestTurn(state) {
  state.pendingGuests.shift();
  if (state.pendingGuests.length === 0) {
    revealRound(state);
    return;
  }
  state.currentTurn = state.pendingGuests[0];
  state.lastEvent = `Đến lượt ${state.players[state.currentTurn].name}: chọn Uống ly hoặc Đổi ly với người khác!`;
}

function revealRound(state) {
  const aliveBefore = getAliveIndices(state);
  const survived = [];
  const poisoned = [];

  for (const idx of aliveBefore) {
    const p = state.players[idx];
    if (p.cup && p.cup.kind === "poison") {
      p.eliminated = true;
      poisoned.push(p.name);
      addHistory(state, `☠️ ${p.name} mở ly ra THUỐC ĐỘC và bị loại!`, "poison");
    } else {
      survived.push(p.name);
      addHistory(state, `🍷 ${p.name} uống được Rượu ngon — sống sót!`, "wine");
    }
  }

  state.roundSummary = { survived, poisoned };
  const aliveAfter = getAliveIndices(state);

  if (aliveAfter.length === 1) {
    const winner = state.players[aliveAfter[0]];
    state.phase = "finished";
    state.winnerIndex = aliveAfter[0];
    state.winReason = "Người sống sót cuối cùng trong bữa tiệc!";
    state.lastEvent = `🏆 ${winner.name} là người sống sót cuối cùng và CHIẾN THẮNG!`;
    addHistory(state, state.lastEvent, "win");
    return;
  }

  state.phase = "round_result";
  state.lastEvent =
    poisoned.length > 0
      ? `Mở ly vòng ${state.roundNumber}: ${poisoned.join(", ")} trúng độc bị loại! Còn ${aliveAfter.length} người sống sót.`
      : `Mở ly vòng ${state.roundNumber}: Không ai bị loại!`;
}

export function advanceToNextRound(state) {
  if (state.phase !== "round_result") return state;

  state.roundNumber += 1;
  state.dealerIndex = getNextAliveIndex(state, state.dealerIndex);
  state.currentTurn = state.dealerIndex;
  state.pendingGuests = [];
  state.roundSummary = null;

  for (const p of state.players) {
    p.cup = null;
    p.cupDrunk = false;
    p.swapCount = 0;
    p.actedThisRound = false;
    p.lastActionLabel = "";
  }

  state.phase = "dealing";
  const dealer = state.players[state.dealerIndex];
  state.lastEvent = `Vòng ${state.roundNumber}: ${dealer.name} lên làm Chủ tiệc mới và chia bài bí mật.`;
  return state;
}
