import {
  getAliveCards,
  getAlivePlayers,
  getAllowedActions,
  getAllowedBlockRoles,
  getPlayer,
} from "./engine.js";

function countRevealedRole(state, roleKey) {
  let n = 0;
  for (const p of state.players) {
    for (const c of p.cards) {
      if (c.revealed && c.role === roleKey) n++;
    }
  }
  return n;
}

function hasRole(player, roleKey) {
  return player.cards.some((c) => !c.revealed && c.role === roleKey);
}

function pickStrongestTarget(state, botId) {
  const opps = getAlivePlayers(state).filter((p) => p.id !== botId);
  opps.sort((a, b) => {
    const la = getAliveCards(a).length;
    const lb = getAliveCards(b).length;
    if (lb !== la) return lb - la;
    return b.coins - a.coins;
  });
  return opps[0] || null;
}

export function chooseBotDecision(state, botId) {
  const bot = getPlayer(state, botId);
  if (!bot) return null;

  if (state.phase === "action") {
    const allowed = getAllowedActions(state, botId);
    if (allowed.includes("coup") && bot.coins >= 10) {
      const target = pickStrongestTarget(state, botId);
      return { kind: "action", actionType: "coup", targetId: target.id };
    }

    // Assassinate if holds Assassin or occasional bluff
    if (allowed.includes("assassinate") && (hasRole(bot, "assassin") || Math.random() < 0.18)) {
      const target = pickStrongestTarget(state, botId);
      if (target) return { kind: "action", actionType: "assassinate", targetId: target.id };
    }

    if (allowed.includes("coup") && bot.coins >= 7) {
      const target = pickStrongestTarget(state, botId);
      if (target) return { kind: "action", actionType: "coup", targetId: target.id };
    }

    // Tax if holds Duke or 25% bluff
    if (hasRole(bot, "duke") || (countRevealedRole(state, "duke") < 2 && Math.random() < 0.25)) {
      return { kind: "action", actionType: "tax", targetId: null };
    }

    // Steal if holds Captain and someone has >= 2 coins
    const richOpp = getAlivePlayers(state)
      .filter((p) => p.id !== botId && p.coins >= 2)
      .sort((a, b) => b.coins - a.coins)[0];
    if (richOpp && (hasRole(bot, "captain") || Math.random() < 0.2)) {
      return { kind: "action", actionType: "steal", targetId: richOpp.id };
    }

    // Exchange if holds Ambassador and wants better cards
    if (hasRole(bot, "ambassador") && Math.random() < 0.45) {
      return { kind: "action", actionType: "exchange", targetId: null };
    }

    // Foreign Aid vs Income
    if (countRevealedRole(state, "duke") >= 2 || Math.random() < 0.45) {
      return { kind: "action", actionType: "foreign_aid", targetId: null };
    }
    return { kind: "action", actionType: "income", targetId: null };
  }

  if (state.phase === "await_challenge") {
    const act = state.pendingAction;
    const revealedOfClaim = countRevealedRole(state, act.claimedRole);
    const botHoldsCount = bot.cards.filter((c) => !c.revealed && c.role === act.claimedRole).length;
    const impossible = revealedOfClaim + botHoldsCount >= 3;
    if (impossible) return { kind: "challenge", value: true };

    // Challenge assassinate on self if bot only has 1 card left (worth the gamble)
    if (act.type === "assassinate" && act.targetId === botId && getAliveCards(bot).length === 1 && !hasRole(bot, "contessa")) {
      return { kind: "challenge", value: Math.random() < 0.45 };
    }

    const baseChance = revealedOfClaim + botHoldsCount >= 2 ? 0.35 : 0.1;
    return { kind: "challenge", value: Math.random() < baseChance };
  }

  if (state.phase === "await_block") {
    const allowedBlocks = getAllowedBlockRoles(state.pendingAction.type);
    for (const r of allowedBlocks) {
      if (hasRole(bot, r)) {
        return { kind: "block", role: r };
      }
    }
    // Bluff Contessa if facing Assassinate with 1 card left
    if (state.pendingAction.type === "assassinate" && getAliveCards(bot).length === 1) {
      return { kind: "block", role: "contessa" };
    }
    if (state.pendingAction.type === "foreign_aid" && Math.random() < 0.18) {
      return { kind: "block", role: "duke" };
    }
    return { kind: "block", role: null };
  }

  if (state.phase === "await_block_challenge") {
    const blk = state.pendingBlock;
    const revealedCount = countRevealedRole(state, blk.blockRole);
    const botHoldsCount = bot.cards.filter((c) => !c.revealed && c.role === blk.blockRole).length;
    if (revealedCount + botHoldsCount >= 3) {
      return { kind: "block_challenge", value: true };
    }
    const chance = revealedCount + botHoldsCount >= 2 ? 0.35 : 0.12;
    return { kind: "block_challenge", value: Math.random() < chance };
  }

  if (state.phase === "lose_influence") {
    const alive = getAliveCards(bot);
    // Keep Duke / Contessa / Assassin over Ambassador
    const priority = { ambassador: 1, captain: 2, assassin: 3, contessa: 4, duke: 5 };
    alive.sort((a, b) => (priority[a.role] || 0) - (priority[b.role] || 0));
    return { kind: "lose", cardId: alive[0].id };
  }

  if (state.phase === "exchange_pick") {
    const ctx = state.exchangeContext;
    const priority = { duke: 5, assassin: 4, contessa: 3, captain: 2, ambassador: 1 };
    const sorted = [...ctx.pool].sort((a, b) => (priority[b.role] || 0) - (priority[a.role] || 0));
    return {
      kind: "exchange",
      keepIds: sorted.slice(0, ctx.keepCount).map((c) => c.id),
    };
  }

  return null;
}
