import { shuffleCards } from "/shared/card-ui.js";

export const ROLES = {
  duke: {
    key: "duke",
    name: "Duke (Công tước)",
    short: "DUKE",
    rank: 13,
    label: "K",
    suit: "diamond",
    ability: "Thu thuế (+3 xu) • Chặn Viện trợ (Foreign Aid)",
  },
  assassin: {
    key: "assassin",
    name: "Assassin (Sát thủ)",
    short: "ASSN",
    rank: 1,
    label: "A",
    suit: "spade",
    ability: "Ám sát (-3 xu, đối thủ mất 1 ảnh hưởng)",
  },
  captain: {
    key: "captain",
    name: "Captain (Thuyền trưởng)",
    short: "CAPT",
    rank: 11,
    label: "J",
    suit: "club",
    ability: "Cướp (+2 xu từ đối thủ) • Chặn Cướp",
  },
  ambassador: {
    key: "ambassador",
    name: "Ambassador (Đại sứ)",
    short: "AMBS",
    rank: 10,
    label: "10",
    suit: "heart",
    ability: "Đổi bài (rút 2 đổi với bài tay) • Chặn Cướp",
  },
  contessa: {
    key: "contessa",
    name: "Contessa (Nữ bá tước)",
    short: "CONT",
    rank: 12,
    label: "Q",
    suit: "heart",
    ability: "Chặn Ám sát (Assassinate)",
  },
};

export const ACTION_META = {
  income: { key: "income", label: "Thu nhập (+1 xu)", role: null, cost: 0, needsTarget: false },
  foreign_aid: { key: "foreign_aid", label: "Viện trợ (+2 xu)", role: null, cost: 0, needsTarget: false },
  coup: { key: "coup", label: "Đảo chính Coup (-7 xu)", role: null, cost: 7, needsTarget: true },
  tax: { key: "tax", label: "Thu thuế Duke (+3 xu)", role: "duke", cost: 0, needsTarget: false },
  assassinate: { key: "assassinate", label: "Ám sát (-3 xu)", role: "assassin", cost: 3, needsTarget: true },
  steal: { key: "steal", label: "Cướp (+2 xu)", role: "captain", cost: 0, needsTarget: true },
  exchange: { key: "exchange", label: "Đổi bài Ambassador", role: "ambassador", cost: 0, needsTarget: false },
};

function createCourtDeck() {
  const deck = [];
  let id = 1;
  for (const roleKey of Object.keys(ROLES)) {
    const r = ROLES[roleKey];
    for (let i = 0; i < 3; i++) {
      deck.push({
        id: id++,
        suit: r.suit,
        rank: r.rank,
        label: r.label,
        role: roleKey,
        revealed: false,
      });
    }
  }
  return shuffleCards(deck);
}

export function createCoupState({ mode = "bot", playerCount = 4, firstPlayerId = 1 } = {}) {
  const count = Math.max(2, Math.min(6, playerCount));
  const startId = firstPlayerId >= 1 && firstPlayerId <= count ? firstPlayerId : 1;
  const deck = createCourtDeck();
  const players = [];

  for (let i = 0; i < count; i++) {
    const isBot = mode === "bot" && i > 0;
    const name =
      mode === "bot"
        ? i === 0
          ? "Bạn"
          : `Bot ${i}`
        : `Người chơi ${i + 1}`;
    const c1 = deck.pop();
    const c2 = deck.pop();
    players.push({
      id: i + 1,
      name,
      isBot,
      coins: 2,
      cards: [c1, c2],
    });
  }

  return {
    mode,
    playerCount: count,
    deck,
    players,
    currentPlayerId: startId,
    turnNumber: 1,
    phase: "action", // "action" | "await_challenge" | "await_block" | "await_block_challenge" | "lose_influence" | "exchange_pick" | "game_over"
    pendingAction: null,
    pendingBlock: null,
    responderQueue: [],
    loseContext: null,
    exchangeContext: null,
    winnerId: null,
    logs: [
      { turn: 1, text: `Bắt đầu ván Coup ${count} người! Mỗi người có 2 lá bí mật và 2 xu.` },
    ],
  };
}

export function getPlayer(state, id) {
  return state.players.find((p) => p.id === id) || null;
}

export function isAlive(player) {
  return Boolean(player && player.cards.some((c) => !c.revealed));
}

export function getAlivePlayers(state) {
  return state.players.filter((p) => isAlive(p));
}

export function getAliveCards(player) {
  return player.cards.filter((c) => !c.revealed);
}

export function getAliveOpponentsClockwise(state, fromId) {
  const n = state.players.length;
  const startIdx = state.players.findIndex((p) => p.id === fromId);
  const res = [];
  for (let step = 1; step < n; step++) {
    const p = state.players[(startIdx + step) % n];
    if (isAlive(p)) res.push(p.id);
  }
  return res;
}

export function getActiveDecisionPlayerId(state) {
  if (state.phase === "action") return state.currentPlayerId;
  if (
    state.phase === "await_challenge" ||
    state.phase === "await_block" ||
    state.phase === "await_block_challenge"
  ) {
    return state.responderQueue[0] ?? null;
  }
  if (state.phase === "lose_influence") return state.loseContext?.playerId ?? null;
  if (state.phase === "exchange_pick") return state.exchangeContext?.playerId ?? null;
  return null;
}

export function getAllowedActions(state, playerId) {
  const p = getPlayer(state, playerId);
  if (!p || !isAlive(p)) return [];
  if (p.coins >= 10) return ["coup"];
  const list = ["income", "foreign_aid", "tax", "steal", "exchange"];
  if (p.coins >= 3) list.push("assassinate");
  if (p.coins >= 7) list.push("coup");
  return list;
}

export function getAllowedBlockRoles(actionType) {
  if (actionType === "foreign_aid") return ["duke"];
  if (actionType === "assassinate") return ["contessa"];
  if (actionType === "steal") return ["captain", "ambassador"];
  return [];
}

function addLog(state, text) {
  state.logs.unshift({ turn: state.turnNumber, text });
  if (state.logs.length > 60) state.logs.length = 60;
}

function checkGameOver(state) {
  const alive = getAlivePlayers(state);
  if (alive.length <= 1) {
    state.phase = "game_over";
    state.winnerId = alive[0]?.id ?? null;
    if (alive[0]) {
      addLog(state, `🏆 ${alive[0].name} là người sống sót cuối cùng và GIÀNH CHIẾN THẮNG!`);
    }
    return true;
  }
  return false;
}

function advanceTurn(state) {
  state.pendingAction = null;
  state.pendingBlock = null;
  state.responderQueue = [];
  state.loseContext = null;
  state.exchangeContext = null;

  if (checkGameOver(state)) return;

  const n = state.players.length;
  const idx = state.players.findIndex((p) => p.id === state.currentPlayerId);
  for (let step = 1; step <= n; step++) {
    const cand = state.players[(idx + step) % n];
    if (isAlive(cand)) {
      state.currentPlayerId = cand.id;
      break;
    }
  }
  state.turnNumber += 1;
  state.phase = "action";
}

function triggerLoseInfluence(state, playerId, next) {
  const p = getPlayer(state, playerId);
  if (!p || !isAlive(p)) {
    continueAfterLose(state, next);
    return;
  }
  const aliveCards = getAliveCards(p);
  if (aliveCards.length === 1) {
    aliveCards[0].revealed = true;
    addLog(state, `💀 ${p.name} lật lá cuối (${ROLES[aliveCards[0].role].name}) và bị loại!`);
    if (checkGameOver(state)) return;
    continueAfterLose(state, next);
    return;
  }
  state.phase = "lose_influence";
  state.loseContext = { playerId, next };
}

function continueAfterLose(state, next) {
  state.loseContext = null;
  if (checkGameOver(state)) return;

  if (next === "advance") {
    advanceTurn(state);
  } else if (next === "execute_action") {
    executePendingAction(state);
  } else if (next === "after_challenge_failed") {
    const act = state.pendingAction;
    if (!act) {
      advanceTurn(state);
      return;
    }
    if (act.type === "assassinate" || act.type === "steal") {
      const target = getPlayer(state, act.targetId);
      if (isAlive(target)) {
        state.phase = "await_block";
        state.responderQueue = [target.id];
      } else {
        advanceTurn(state);
      }
    } else {
      executePendingAction(state);
    }
  }
}

function swapCardWithDeck(state, player, roleKey) {
  const idx = player.cards.findIndex((c) => !c.revealed && c.role === roleKey);
  if (idx === -1) return;
  const oldCard = player.cards[idx];
  state.deck.push({ ...oldCard, revealed: false });
  state.deck = shuffleCards(state.deck);
  const drawn = state.deck.pop();
  player.cards[idx] = { ...drawn, revealed: false };
}

function executePendingAction(state) {
  const act = state.pendingAction;
  if (!act) {
    advanceTurn(state);
    return;
  }
  const actor = getPlayer(state, act.actorId);
  const target = act.targetId ? getPlayer(state, act.targetId) : null;

  if (!actor || !isAlive(actor)) {
    advanceTurn(state);
    return;
  }

  switch (act.type) {
    case "income": {
      actor.coins += 1;
      addLog(state, `${actor.name} nhận +1 xu (Thu nhập).`);
      advanceTurn(state);
      break;
    }
    case "foreign_aid": {
      actor.coins += 2;
      addLog(state, `${actor.name} nhận +2 xu (Viện trợ).`);
      advanceTurn(state);
      break;
    }
    case "tax": {
      actor.coins += 3;
      addLog(state, `${actor.name} thu thuế Duke (+3 xu).`);
      advanceTurn(state);
      break;
    }
    case "steal": {
      if (target && isAlive(target)) {
        const stolen = Math.min(2, target.coins);
        target.coins -= stolen;
        actor.coins += stolen;
        addLog(state, `${actor.name} cướp ${stolen} xu từ ${target.name}.`);
      }
      advanceTurn(state);
      break;
    }
    case "assassinate": {
      if (target && isAlive(target)) {
        addLog(state, `🗡️ ${actor.name} ám sát thành công ${target.name}!`);
        triggerLoseInfluence(state, target.id, "advance");
      } else {
        advanceTurn(state);
      }
      break;
    }
    case "exchange": {
      const aliveCards = getAliveCards(actor);
      const draw1 = state.deck.pop();
      const draw2 = state.deck.pop();
      const drawn = [draw1, draw2].filter(Boolean).map((c) => ({ ...c, revealed: false }));
      const pool = [...aliveCards, ...drawn];
      state.phase = "exchange_pick";
      state.exchangeContext = {
        playerId: actor.id,
        pool,
        keepCount: aliveCards.length,
      };
      addLog(state, `🔄 ${actor.name} rút ${drawn.length} lá để đổi bài (Ambassador).`);
      break;
    }
    default:
      advanceTurn(state);
  }
}

export function performAction(state, playerId, actionType, targetId = null) {
  if (state.phase !== "action" || state.currentPlayerId !== playerId) return false;
  const allowed = getAllowedActions(state, playerId);
  if (!allowed.includes(actionType)) return false;

  const actor = getPlayer(state, playerId);
  const meta = ACTION_META[actionType];
  let target = null;
  if (meta.needsTarget) {
    target = getPlayer(state, targetId);
    if (!target || target.id === playerId || !isAlive(target)) return false;
  }

  if (actionType === "income") {
    actor.coins += 1;
    addLog(state, `${actor.name} dùng Thu nhập (+1 xu).`);
    advanceTurn(state);
    return true;
  }

  if (actionType === "coup") {
    actor.coins -= 7;
    addLog(state, `💥 ${actor.name} trả 7 xu tung ĐẢO CHÍNH (Coup) vào ${target.name}!`);
    triggerLoseInfluence(state, target.id, "advance");
    return true;
  }

  if (actionType === "foreign_aid") {
    state.pendingAction = { type: "foreign_aid", actorId: playerId, targetId: null, claimedRole: null };
    state.phase = "await_block";
    state.responderQueue = getAliveOpponentsClockwise(state, playerId);
    addLog(state, `${actor.name} xin Viện trợ (+2 xu) — Ai có Duke có thể chặn.`);
    return true;
  }

  // Role-claimed actions: tax, assassinate, steal, exchange
  if (actionType === "assassinate") {
    actor.coins -= 3;
  }
  state.pendingAction = {
    type: actionType,
    actorId: playerId,
    targetId: target ? target.id : null,
    claimedRole: meta.role,
  };
  state.phase = "await_challenge";
  state.responderQueue = getAliveOpponentsClockwise(state, playerId);

  const targetText = target ? ` nhắm vào ${target.name}` : "";
  addLog(state, `${actor.name} tuyên bố [${ROLES[meta.role].short}] để ${meta.label}${targetText}.`);
  return true;
}

export function respondChallenge(state, playerId, doChallenge) {
  if (state.phase !== "await_challenge" || state.responderQueue[0] !== playerId) return false;
  const act = state.pendingAction;
  const actor = getPlayer(state, act.actorId);
  const challenger = getPlayer(state, playerId);

  if (!doChallenge) {
    state.responderQueue.shift();
    if (state.responderQueue.length === 0) {
      // No challenge: check if blockable
      if (act.type === "assassinate" || act.type === "steal") {
        const target = getPlayer(state, act.targetId);
        if (target && isAlive(target)) {
          state.phase = "await_block";
          state.responderQueue = [target.id];
        } else {
          advanceTurn(state);
        }
      } else {
        executePendingAction(state);
      }
    }
    return true;
  }

  // Challenge!
  const hasRole = actor.cards.some((c) => !c.revealed && c.role === act.claimedRole);
  if (hasRole) {
    swapCardWithDeck(state, actor, act.claimedRole);
    addLog(
      state,
      `❌ ${challenger.name} Bắt bài ${actor.name} nhưng THẤT BẠI! ${actor.name} thực sự có ${ROLES[act.claimedRole].short} (đổi lá mới).`
    );
    triggerLoseInfluence(state, challenger.id, "after_challenge_failed");
  } else {
    addLog(
      state,
      `🎯 ${challenger.name} Bắt bài ${actor.name} THÀNH CÔNG! ${actor.name} nói dối (không có ${ROLES[act.claimedRole].short}).`
    );
    triggerLoseInfluence(state, actor.id, "advance");
  }
  return true;
}

export function respondBlock(state, playerId, blockRole = null) {
  if (state.phase !== "await_block" || state.responderQueue[0] !== playerId) return false;
  const act = state.pendingAction;
  const blocker = getPlayer(state, playerId);

  if (!blockRole) {
    state.responderQueue.shift();
    if (state.responderQueue.length === 0) {
      executePendingAction(state);
    }
    return true;
  }

  const allowedBlocks = getAllowedBlockRoles(act.type);
  if (!allowedBlocks.includes(blockRole)) return false;

  state.pendingBlock = { blockerId: playerId, blockRole };
  state.phase = "await_block_challenge";
  state.responderQueue = getAliveOpponentsClockwise(state, playerId);
  addLog(state, `🛡️ ${blocker.name} tuyên bố có [${ROLES[blockRole].short}] để CHẶN!`);
  return true;
}

export function respondBlockChallenge(state, playerId, doChallenge) {
  if (state.phase !== "await_block_challenge" || state.responderQueue[0] !== playerId) return false;
  const blk = state.pendingBlock;
  const blocker = getPlayer(state, blk.blockerId);
  const challenger = getPlayer(state, playerId);

  if (!doChallenge) {
    state.responderQueue.shift();
    if (state.responderQueue.length === 0) {
      addLog(state, `🛡️ Pha chặn bằng ${ROLES[blk.blockRole].short} thành công — hành động bị hủy.`);
      advanceTurn(state);
    }
    return true;
  }

  const hasRole = blocker.cards.some((c) => !c.revealed && c.role === blk.blockRole);
  if (hasRole) {
    swapCardWithDeck(state, blocker, blk.blockRole);
    addLog(
      state,
      `❌ ${challenger.name} Bắt bài chặn THẤT BẠI! ${blocker.name} thực sự có ${ROLES[blk.blockRole].short}.`
    );
    triggerLoseInfluence(state, challenger.id, "advance");
  } else {
    addLog(
      state,
      `🎯 ${challenger.name} Bắt bài chặn THÀNH CÔNG! ${blocker.name} nói dối (không có ${ROLES[blk.blockRole].short}).`
    );
    triggerLoseInfluence(state, blocker.id, "execute_action");
  }
  return true;
}

export function chooseInfluenceToLose(state, playerId, cardId) {
  if (state.phase !== "lose_influence" || state.loseContext?.playerId !== playerId) return false;
  const p = getPlayer(state, playerId);
  const card = p?.cards.find((c) => c.id === cardId && !c.revealed);
  if (!card) return false;

  card.revealed = true;
  addLog(state, `💀 ${p.name} mất ảnh hưởng: lật lá ${ROLES[card.role].name}.`);
  const next = state.loseContext.next;
  if (checkGameOver(state)) return true;
  continueAfterLose(state, next);
  return true;
}

export function commitExchange(state, playerId, keepCardIds) {
  if (state.phase !== "exchange_pick" || state.exchangeContext?.playerId !== playerId) return false;
  const ctx = state.exchangeContext;
  if (keepCardIds.length !== ctx.keepCount) return false;

  const p = getPlayer(state, playerId);
  const keepSet = new Set(keepCardIds);
  const kept = ctx.pool.filter((c) => keepSet.has(c.id));
  const returned = ctx.pool.filter((c) => !keepSet.has(c.id));
  if (kept.length !== ctx.keepCount) return false;

  const deadCards = p.cards.filter((c) => c.revealed);
  p.cards = [...deadCards, ...kept.map((c) => ({ ...c, revealed: false }))];
  for (const r of returned) {
    state.deck.push({ ...r, revealed: false });
  }
  state.deck = shuffleCards(state.deck);
  addLog(state, `✅ ${p.name} đã đổi bài xong.`);
  advanceTurn(state);
  return true;
}
