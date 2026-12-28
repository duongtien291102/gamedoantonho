import {
  applyFlee,
  applyResolveCard,
  canFlee,
  canUseWeaponOn,
  cardDisplay,
  getCardKind,
  getCardPower,
} from "./engine.js";

function evaluateState(state) {
  if (state.status === "won") return 10000 + state.hp * 20;
  if (state.status === "lost") return -10000;

  let score = state.hp * 15;
  if (state.weapon) {
    const maxTarget =
      state.weapon.slain.length === 0
        ? 14
        : state.weapon.slain[state.weapon.slain.length - 1].power - 1;
    // Value a weapon proportional to its attack and remaining ceiling
    score += state.weapon.power * 3.5 + Math.max(0, maxTarget) * 1.4;
  }
  return score;
}

function getActionsForRoomState(state) {
  const actions = [];
  for (const card of state.room) {
    const kind = getCardKind(card);
    const power = getCardPower(card);
    if (kind === "monster") {
      if (canUseWeaponOn(state.weapon, power)) {
        actions.push({ card, mode: "weapon" });
      }
      actions.push({ card, mode: "bare" });
    } else {
      actions.push({ card, mode: "auto" });
    }
  }
  return actions;
}

/**
 * Search best sequence within the current room (depth <= 3) to avoid
 * common pitfalls like wasting a weapon ceiling on a weak monster first
 * or drinking a second potion in the same room.
 */
function bestRoomValue(state, depthLeft) {
  if (state.status !== "playing" || depthLeft <= 0 || state.room.length === 0) {
    return { val: evaluateState(state), firstAction: null };
  }
  // If we transitioned to a new room, stop lookahead (unknown cards)
  const actions = getActionsForRoomState(state);
  let bestVal = -Infinity;
  let bestAction = null;

  for (const act of actions) {
    const next = applyResolveCard(state, act.card.id, act.mode);
    let val;
    if (next.roomNumber !== state.roomNumber || next.status !== "playing") {
      val = evaluateState(next);
    } else {
      val = bestRoomValue(next, depthLeft - 1).val;
    }

    // Small tie-breakers
    if (getCardKind(act.card) === "potion" && state.usedPotionInRoom) {
      val -= 8; // avoid discarding potion unless carrying over is worse
    }

    if (val > bestVal) {
      bestVal = val;
      bestAction = act;
    }
  }

  return { val: bestVal, firstAction: bestAction };
}

export function getScoundrelHint(state) {
  if (state.status !== "playing") return null;

  const remainingToResolve =
    state.dungeon.length > 0 ? Math.max(1, 3 - state.resolvedInRoom) : state.room.length;
  const { val: stayBestVal, firstAction } = bestRoomValue(state, remainingToResolve);

  if (canFlee(state)) {
    const monsters = state.room.filter((c) => getCardKind(c) === "monster");
    const hasPotion = state.room.some((c) => getCardKind(c) === "potion");
    const hasWeapon = state.room.some((c) => getCardKind(c) === "weapon");

    // Recommend fleeing if staying drops HP very low or forces death
    if (stayBestVal < -5000 || (monsters.length >= 3 && !hasWeapon && !hasPotion && state.hp <= 14)) {
      return {
        flee: true,
        cardId: null,
        message: "Gợi ý: Phòng này quá nguy hiểm — hãy bấm Bỏ chạy để giữ máu!",
      };
    }
    const afterFlee = applyFlee(state);
    // Estimate baseline value if fleeing (slight penalty for losing flee next turn)
    if (stayBestVal < evaluateState(afterFlee) - 45 && monsters.length >= 3) {
      return {
        flee: true,
        cardId: null,
        message: "Gợi ý: Nên Bỏ chạy khỏi phòng toàn quái mạnh này!",
      };
    }
  }

  if (!firstAction) return null;
  const { card, mode } = firstAction;
  const kind = getCardKind(card);
  const power = getCardPower(card);
  const label = cardDisplay(card);

  if (kind === "potion") {
    if (state.usedPotionInRoom) {
      return {
        flee: false,
        cardId: card.id,
        message: `Gợi ý: Bỏ ${label} (tuy không hồi thêm máu nhưng giúp đi tiếp an toàn).`,
      };
    }
    return {
      flee: false,
      cardId: card.id,
      message: `Gợi ý: Uống bình máu ${label} để hồi tối đa +${Math.min(20 - state.hp, power)} HP.`,
    };
  }
  if (kind === "weapon") {
    return {
      flee: false,
      cardId: card.id,
      message: `Gợi ý: Trang bị vũ khí ${label} (${power} ATK).`,
    };
  }
  if (mode === "weapon") {
    const dmg = Math.max(0, power - state.weapon.power);
    return {
      flee: false,
      cardId: card.id,
      mode: "weapon",
      message: `Gợi ý: Dùng vũ khí chém quái ${label} (chỉ mất ${dmg} HP).`,
    };
  }
  return {
    flee: false,
    cardId: card.id,
    mode: "bare",
    message: `Gợi ý: Đánh tay không quái ${label} (mất ${power} HP) để giữ độ bền cho vũ khí!`,
  };
}
