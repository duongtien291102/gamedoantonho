import { RANK_LABELS, SUITS, createDeck, shuffleCards } from "/shared/card-ui.js";

export const MAX_HP = 20;

export function getCardPower(card) {
  if (!card) return 0;
  if (card.rank === 1) return 14; // Ace = 14 in Scoundrel
  return card.rank;
}

export function cardDisplay(card) {
  const s = SUITS[card.suit] || SUITS.spade;
  const label = card.label || RANK_LABELS[card.rank] || String(card.rank);
  return `${label}${s.symbol}`;
}

export function getCardKind(card) {
  if (card.suit === "heart") return "potion";
  if (card.suit === "diamond") return "weapon";
  return "monster";
}

export function canUseWeaponOn(weapon, monsterPower) {
  if (!weapon) return false;
  if (weapon.slain.length === 0) return true;
  const lastSlain = weapon.slain[weapon.slain.length - 1];
  return monsterPower < lastSlain.power;
}

export function getWeaponMaxTarget(weapon) {
  if (!weapon) return null;
  if (weapon.slain.length === 0) return Infinity;
  return weapon.slain[weapon.slain.length - 1].power - 1;
}

export function createScoundrelDeck() {
  const potions = createDeck({
    suits: ["heart"],
    ranks: [2, 3, 4, 5, 6, 7, 8, 9, 10],
  });
  const weapons = createDeck({
    suits: ["diamond"],
    ranks: [2, 3, 4, 5, 6, 7, 8, 9, 10],
  }).map((c, i) => ({ ...c, id: 100 + i }));
  const monsters = createDeck({
    suits: ["spade", "club"],
    ranks: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 1],
  }).map((c, i) => ({ ...c, id: 200 + i }));
  return [...potions, ...weapons, ...monsters];
}

function dealIntoRoom(dungeon, existingRoom = []) {
  const room = [...existingRoom];
  const nextDungeon = [...dungeon];
  while (room.length < 4 && nextDungeon.length > 0) {
    room.push(nextDungeon.shift());
  }
  return { room, dungeon: nextDungeon };
}

export function createInitialState() {
  const shuffled = shuffleCards(createScoundrelDeck());
  const { room, dungeon } = dealIntoRoom(shuffled, []);

  return {
    hp: MAX_HP,
    maxHp: MAX_HP,
    weapon: null, // { card, power, slain: [{ card, power }] }
    dungeon,
    room,
    discardPile: [],
    roomNumber: 1,
    resolvedInRoom: 0,
    usedPotionInRoom: false,
    fledLastRoom: false,
    status: "playing", // "playing" | "won" | "lost"
    score: 0,
    endReason: "",
    logs: [
      {
        id: "start",
        text: "Bước vào Hầm Ngục 44 lá với 20/20 HP. Khám phá Phòng #1!",
        tone: "gold",
      },
    ],
  };
}

export function canFlee(state) {
  return (
    state.status === "playing" &&
    state.resolvedInRoom === 0 &&
    !state.fledLastRoom &&
    state.dungeon.length > 0
  );
}

function cloneState(state) {
  return {
    ...state,
    weapon: state.weapon
      ? {
          ...state.weapon,
          slain: [...state.weapon.slain],
        }
      : null,
    dungeon: [...state.dungeon],
    room: [...state.room],
    discardPile: [...state.discardPile],
    logs: [...state.logs],
  };
}

function computeRemainingMonsterSum(state) {
  return [...state.room, ...state.dungeon]
    .filter((c) => getCardKind(c) === "monster")
    .reduce((sum, c) => sum + getCardPower(c), 0);
}

function addLog(logs, text, tone = "info") {
  return [...logs, { id: `${logs.length + 1}-${Date.now().toString(36)}`, text, tone }];
}

export function applyFlee(state) {
  if (!canFlee(state)) return state;
  const next = cloneState(state);
  const fledCards = next.room.map(cardDisplay).join(", ");
  next.dungeon.push(...next.room);
  const dealt = dealIntoRoom(next.dungeon, []);
  next.room = dealt.room;
  next.dungeon = dealt.dungeon;
  next.roomNumber += 1;
  next.resolvedInRoom = 0;
  next.usedPotionInRoom = false;
  next.fledLastRoom = true;

  next.logs = addLog(
    next.logs,
    `🏃 Bỏ chạy khỏi phòng! Đẩy [${fledCards}] xuống đáy hầm ngục, mở Phòng #${next.roomNumber}.`,
    "amber"
  );
  return next;
}

/**
 * Resolve a card in the current room.
 * @param {object} state
 * @param {number} cardId
 * @param {"auto"|"weapon"|"bare"} mode
 */
export function applyResolveCard(state, cardId, mode = "auto") {
  if (state.status !== "playing") return state;
  const idx = state.room.findIndex((c) => c.id === cardId);
  if (idx === -1) return state;

  const next = cloneState(state);
  const [card] = next.room.splice(idx, 1);
  const kind = getCardKind(card);
  const power = getCardPower(card);
  let lastPotionBonus = 0;

  if (kind === "potion") {
    if (next.usedPotionInRoom) {
      next.discardPile.push(card);
      next.logs = addLog(
        next.logs,
        `🧪 Bỏ ${cardDisplay(card)} (+0 HP vì đã dùng 1 bình máu trong phòng này).`,
        "amber"
      );
    } else {
      const before = next.hp;
      next.hp = Math.min(next.maxHp, next.hp + power);
      const gained = next.hp - before;
      if (before === next.maxHp) lastPotionBonus = power;
      next.usedPotionInRoom = true;
      next.discardPile.push(card);
      next.logs = addLog(
        next.logs,
        `❤️ Uống ${cardDisplay(card)}: hồi +${gained} HP (${next.hp}/${next.maxHp}).`,
        "heal"
      );
    }
  } else if (kind === "weapon") {
    if (next.weapon) {
      next.discardPile.push(next.weapon.card);
      for (const s of next.weapon.slain) {
        next.discardPile.push(s.card);
      }
    }
    next.weapon = { card, power, slain: [] };
    next.logs = addLog(
      next.logs,
      `⚔️ Trang bị vũ khí ${cardDisplay(card)} (${power} ATK).`,
      "gold"
    );
  } else {
    // Monster
    const useWeapon = mode === "weapon" && canUseWeaponOn(next.weapon, power);
    if (mode === "weapon" && !useWeapon) return state;

    if (useWeapon) {
      const dmg = Math.max(0, power - next.weapon.power);
      next.hp = Math.max(0, next.hp - dmg);
      next.weapon.slain.push({ card, power });
      next.logs = addLog(
        next.logs,
        `⚔️ Chém ${cardDisplay(card)} (${power}) bằng ${cardDisplay(next.weapon.card)} (${next.weapon.power}) → mất ${dmg} HP (còn ${next.hp}/${next.maxHp}).`,
        dmg === 0 ? "heal" : "danger"
      );
    } else {
      next.hp = Math.max(0, next.hp - power);
      next.discardPile.push(card);
      next.logs = addLog(
        next.logs,
        `👊 Đánh tay không ${cardDisplay(card)} (${power}) → mất ${power} HP (còn ${next.hp}/${next.maxHp}).`,
        "danger"
      );
    }
  }

  next.resolvedInRoom += 1;

  // Check defeat
  if (next.hp <= 0) {
    next.hp = 0;
    next.status = "lost";
    const remMonsters = computeRemainingMonsterSum(next);
    next.score = -remMonsters;
    next.endReason = `Bạn đã gục ngã ở Phòng #${next.roomNumber}! Điểm Scoundrel: ${next.score}.`;
    next.logs = addLog(next.logs, `💀 THẤT BẠI: ${next.endReason}`, "danger");
    return next;
  }

  // Check victory (dungeon empty AND room empty)
  if (next.dungeon.length === 0 && next.room.length === 0) {
    next.status = "won";
    next.score = next.hp + lastPotionBonus;
    next.endReason = `Bạn đã chinh phục toàn bộ Hầm Ngục với ${next.hp}/20 HP! Điểm: ${next.score}.`;
    next.logs = addLog(next.logs, `🏆 CHIẾN THẮNG! ${next.endReason}`, "gold");
    return next;
  }

  // Check room transition (resolved 3 cards leaving 1 carry-over while dungeon has cards, OR room emptied with dungeon remaining)
  if (
    (next.resolvedInRoom >= 3 && next.room.length === 1 && next.dungeon.length > 0) ||
    (next.room.length === 0 && next.dungeon.length > 0)
  ) {
    const dealt = dealIntoRoom(next.dungeon, next.room);
    next.room = dealt.room;
    next.dungeon = dealt.dungeon;
    next.roomNumber += 1;
    next.resolvedInRoom = 0;
    next.usedPotionInRoom = false;
    next.fledLastRoom = false;
    next.logs = addLog(
      next.logs,
      `🚪 Sang Phòng #${next.roomNumber} (mang theo 1 lá cũ + rút mới).`,
      "info"
    );
  }

  return next;
}
