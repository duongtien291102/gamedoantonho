import { mountCardTable } from "/shared/card-table-motion.js";
import { formatCoins, logout, requireSession } from "/shared/api.js";
import { renderCardHtml } from "/shared/card-ui.js";
import { getScoundrelHint } from "./ai.js";
import {
  applyFlee,
  applyResolveCard,
  canFlee,
  canUseWeaponOn,
  cardDisplay,
  createInitialState,
  getCardKind,
  getCardPower,
  getWeaponMaxTarget,
} from "./engine.js";

mountCardTable({
  hand: "#roomGrid", table: "#weaponSlot, #slainStackRow",
  offer(card, over, up) {
    const slot = card.closest(".room-card-slot");
    const target = over.closest("button:enabled");
    if (target && slot.contains(target)) {
      return { label: target.textContent, target, run: () => target.click() };
    }
    const choices = slot.querySelectorAll("button");
    if (up && choices.length === 1 && !choices[0].disabled) {
      return { label: choices[0].textContent, run: () => choices[0].click() };
    }
  },
});

const els = {
  balance: document.getElementById("balance"),
  userName: document.getElementById("userName"),
  adminLink: document.getElementById("adminLink"),
  logoutBtn: document.getElementById("logoutBtn"),

  roomBadge: document.getElementById("roomBadge"),
  dungeonBadge: document.getElementById("dungeonBadge"),
  hintBtn: document.getElementById("hintBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  resetBtn: document.getElementById("resetBtn"),

  statusDot: document.getElementById("statusDot"),
  statusTitle: document.getElementById("statusTitle"),
  statusSubtitle: document.getElementById("statusSubtitle"),
  hpText: document.getElementById("hpText"),
  hpBar: document.getElementById("hpBar"),

  potionLimitNote: document.getElementById("potionLimitNote"),
  fleeBtn: document.getElementById("fleeBtn"),
  roomGrid: document.getElementById("roomGrid"),

  hintBox: document.getElementById("hintBox"),
  hintText: document.getElementById("hintText"),
  closeHintBtn: document.getElementById("closeHintBtn"),

  weaponLimitBadge: document.getElementById("weaponLimitBadge"),
  weaponSlot: document.getElementById("weaponSlot"),
  slainStackRow: document.getElementById("slainStackRow"),

  logCountBadge: document.getElementById("logCountBadge"),
  adventureLog: document.getElementById("adventureLog"),

  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
};

if (els.logoutBtn) els.logoutBtn.addEventListener("click", () => logout());

let state = createInitialState();
let hintTargetId = null;

function renderBanner() {
  const neededInRoom = state.dungeon.length > 0 ? 3 : Math.min(3, state.room.length + state.resolvedInRoom);
  els.roomBadge.textContent = `Phòng #${state.roomNumber} · ${state.resolvedInRoom}/${neededInRoom} lá`;
  els.dungeonBadge.textContent = `Còn trong hầm: ${state.dungeon.length} lá`;

  els.hpText.textContent = `${state.hp} / ${state.maxHp}`;
  els.hpBar.style.width = `${Math.max(0, Math.min(100, (state.hp / state.maxHp) * 100))}%`;

  els.fleeBtn.disabled = !canFlee(state);
  els.hintBtn.disabled = state.status !== "playing";

  if (state.status === "won") {
    els.statusDot.className = "w-3 h-3 rounded-full bg-gold";
    els.statusTitle.textContent = `CHIẾN THẮNG HẦM NGỤC! (Điểm: ${state.score})`;
    els.statusSubtitle.textContent = state.endReason;
  } else if (state.status === "lost") {
    els.statusDot.className = "w-3 h-3 rounded-full bg-tai";
    els.statusTitle.textContent = `THẤT BẠI — ĐÃ GỤC NGÃ! (Điểm: ${state.score})`;
    els.statusSubtitle.textContent = state.endReason;
  } else {
    els.statusDot.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse";
    els.statusTitle.textContent = `Khám phá Phòng #${state.roomNumber}`;
    els.statusSubtitle.textContent =
      state.dungeon.length > 0
        ? `Xử lý ${3 - state.resolvedInRoom} lá nữa để qua phòng mới (để lại 1 lá).`
        : "Phòng cuối cùng! Hạ hết các lá còn lại để chiến thắng.";
  }

  if (state.usedPotionInRoom) {
    els.potionLimitNote.innerHTML = `<span class="text-amber-300 font-semibold">Bình hồi máu ♥: Đã dùng 1 bình phòng này (bình thêm sẽ bị bỏ +0 HP).</span>`;
  } else {
    els.potionLimitNote.textContent =
      "Bình hồi máu ♥: Chưa dùng trong phòng này (tối đa 1 bình/phòng).";
  }
}

function renderRoom() {
  els.roomGrid.innerHTML = "";
  const playing = state.status === "playing";

  if (state.room.length === 0) {
    els.roomGrid.innerHTML = `<div class="col-span-full text-center text-sm text-emerald-200 py-8">Phòng đã trống!</div>`;
    return;
  }

  for (const card of state.room) {
    const kind = getCardKind(card);
    const power = getCardPower(card);
    const slot = document.createElement("div");
    slot.className = `room-card-slot ${hintTargetId === card.id ? "hint-target" : ""}`;

    const badge =
      kind === "monster"
        ? `ATK ${power}`
        : kind === "weapon"
        ? `VK ${power}`
        : `+${power} HP`;

    const cardWrap = document.createElement("div");
    cardWrap.innerHTML = renderCardHtml(card, { size: "lg", badge });
    slot.appendChild(cardWrap);

    const actionsWrap = document.createElement("div");
    actionsWrap.className = "w-full flex flex-col gap-1.5";

    if (kind === "potion") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.disabled = !playing;
      const healPreview = state.usedPotionInRoom ? 0 : Math.min(state.maxHp - state.hp, power);
      btn.className = state.usedPotionInRoom
        ? "w-full px-2.5 py-2 rounded-xl text-[11px] font-bold bg-dark-surface-container border border-amber-400/40 text-amber-200 hover:border-amber-300 disabled:opacity-40 transition"
        : "w-full px-2.5 py-2 rounded-xl text-[11px] font-bold bg-emerald-600/30 border border-emerald-400/60 text-emerald-200 hover:bg-emerald-600/45 disabled:opacity-40 transition";
      btn.textContent = state.usedPotionInRoom
        ? "Bỏ bình (+0 HP)"
        : `Uống hồi (+${healPreview} HP)`;
      btn.addEventListener("click", () => handleResolve(card.id, "auto"));
      actionsWrap.appendChild(btn);
    } else if (kind === "weapon") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.disabled = !playing;
      btn.className =
        "w-full px-2.5 py-2 rounded-xl text-[11px] font-bold gold-btn disabled:opacity-40";
      btn.textContent = `Trang bị (${power} ATK)`;
      btn.addEventListener("click", () => handleResolve(card.id, "auto"));
      actionsWrap.appendChild(btn);
    } else {
      // Monster: weapon option + barehanded option
      const canWeapon = canUseWeaponOn(state.weapon, power);
      if (state.weapon) {
        const wBtn = document.createElement("button");
        wBtn.type = "button";
        wBtn.disabled = !playing || !canWeapon;
        const dmg = Math.max(0, power - state.weapon.power);
        wBtn.className =
          "w-full px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-gold/20 border border-gold/60 text-gold hover:bg-gold/30 disabled:opacity-35 disabled:cursor-not-allowed transition";
        wBtn.textContent = canWeapon
          ? `⚔️ Vũ khí (-${dmg} HP)`
          : `⚔️ Khóa (cần < ${state.weapon.slain[state.weapon.slain.length - 1]?.power})`;
        wBtn.addEventListener("click", () => handleResolve(card.id, "weapon"));
        actionsWrap.appendChild(wBtn);
      }

      const bBtn = document.createElement("button");
      bBtn.type = "button";
      bBtn.disabled = !playing;
      bBtn.className =
        "w-full px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-tai/25 border border-tai/55 text-dark-error hover:bg-tai/40 disabled:opacity-40 transition";
      bBtn.textContent = `👊 Tay không (-${power} HP)`;
      bBtn.addEventListener("click", () => handleResolve(card.id, "bare"));
      actionsWrap.appendChild(bBtn);
    }

    slot.appendChild(actionsWrap);
    els.roomGrid.appendChild(slot);
  }
}

function renderWeapon() {
  if (!state.weapon) {
    els.weaponLimitBadge.textContent = "Chưa có vũ khí";
    els.weaponSlot.innerHTML = `<span class="text-xs text-dark-on-surface-variant text-center px-2">Tay không</span>`;
    els.slainStackRow.innerHTML = `<span class="text-xs text-dark-on-surface-variant">Trang bị lá ♦ để giảm sát thương từ quái vật.</span>`;
    return;
  }

  const maxTarget = getWeaponMaxTarget(state.weapon);
  els.weaponLimitBadge.textContent =
    maxTarget === Infinity
      ? `${cardDisplay(state.weapon.card)} (${state.weapon.power} ATK) · Chưa hạn chế`
      : maxTarget >= 2
      ? `${cardDisplay(state.weapon.card)} (${state.weapon.power} ATK) · Chém được quái ≤ ${maxTarget}`
      : `${cardDisplay(state.weapon.card)} (${state.weapon.power} ATK) · Không thể chém thêm`;

  els.weaponSlot.innerHTML = renderCardHtml(state.weapon.card, {
    size: "md",
    badge: `${state.weapon.power}`,
  });

  if (state.weapon.slain.length === 0) {
    els.slainStackRow.innerHTML = `<span class="text-xs text-dark-on-surface-variant">Chưa hạ quái nào bằng vũ khí này (đánh được mọi quái 2–14).</span>`;
  } else {
    els.slainStackRow.innerHTML = state.weapon.slain
      .map((item) => renderCardHtml(item.card, { size: "sm", badge: `${item.power}` }))
      .join("");
  }
}

function renderLogs() {
  els.logCountBadge.textContent = `${state.logs.length} bước`;
  els.adventureLog.innerHTML = [...state.logs]
    .reverse()
    .map((entry) => {
      const cls =
        entry.tone === "gold"
          ? "border-gold/45 bg-gold-container/25 text-on-gold-container"
          : entry.tone === "danger"
          ? "border-tai/50 bg-tai/20 text-dark-error"
          : entry.tone === "heal"
          ? "border-emerald-400/45 bg-emerald-950/35 text-emerald-200"
          : entry.tone === "amber"
          ? "border-amber-400/45 bg-amber-950/30 text-amber-200"
          : "border-gold/20 bg-dark-surface-container text-dark-on-surface";
      return `<div class="p-2.5 rounded-xl border ${cls} leading-relaxed">${entry.text}</div>`;
    })
    .join("");
}

function renderAll() {
  renderBanner();
  renderRoom();
  renderWeapon();
  renderLogs();
}

function handleResolve(cardId, mode) {
  if (state.status !== "playing") return;
  hintTargetId = null;
  els.hintBox.hidden = true;
  state = applyResolveCard(state, cardId, mode);
  renderAll();
}

els.fleeBtn.addEventListener("click", () => {
  if (!canFlee(state)) return;
  hintTargetId = null;
  els.hintBox.hidden = true;
  state = applyFlee(state);
  renderAll();
});

els.hintBtn.addEventListener("click", () => {
  const hint = getScoundrelHint(state);
  if (!hint) return;
  hintTargetId = hint.cardId;
  els.hintText.textContent = hint.message;
  els.hintBox.hidden = false;
  renderRoom();
});

els.closeHintBtn.addEventListener("click", () => {
  hintTargetId = null;
  els.hintBox.hidden = true;
  renderRoom();
});

els.resetBtn.addEventListener("click", () => {
  hintTargetId = null;
  els.hintBox.hidden = true;
  state = createInitialState();
  renderAll();
});

els.rulesBtn.addEventListener("click", () => {
  els.rulesModal.hidden = false;
});
els.closeRulesBtn.addEventListener("click", () => {
  els.rulesModal.hidden = true;
});
els.closeRulesFooterBtn.addEventListener("click", () => {
  els.rulesModal.hidden = true;
});
els.rulesModal.addEventListener("click", (e) => {
  if (e.target === els.rulesModal) els.rulesModal.hidden = true;
});

async function init() {
  renderAll();
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (els.userName) els.userName.textContent = me.username;
    if (els.balance) els.balance.textContent = formatCoins(me.balance);
    if (els.adminLink) els.adminLink.hidden = me.role !== "admin";
  } catch {
    // Allow local play even if auth endpoint is unreachable
  }
}

init();
