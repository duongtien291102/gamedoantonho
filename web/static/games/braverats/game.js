import { mountCardTable, throwToButton } from "/shared/card-table-motion.js";
import { formatCoins, logout, requireSession } from "/shared/api.js";
import { renderCardHtml } from "/shared/card-ui.js";
import { createOnlineRoom } from "/shared/online-room.js";
import { chooseBotCard } from "./ai.js";
import {
  canPlayerPickNow,
  createInitialState,
  getExpectedPicker,
  makeWarriorCard,
  submitPick,
  WARRIOR_BY_STRENGTH,
  WARRIORS,
} from "./engine.js";

mountCardTable({
  hand: "#selfHandGrid", table: "#selfDuelSlot, #oppDuelSlot", opponents: "#oppHandRow",
  offer: throwToButton("Chọn chiến binh"),
});

const els = {
  balance: document.getElementById("balance"),
  userName: document.getElementById("userName"),
  adminLink: document.getElementById("adminLink"),
  logoutBtn: document.getElementById("logoutBtn"),
  modeBotBtn: document.getElementById("modeBotBtn"),
  modePvpBtn: document.getElementById("modePvpBtn"),
  modeOnlineBtn: document.getElementById("modeOnlineBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  resetBtn: document.getElementById("resetBtn"),
  turnDot: document.getElementById("turnDot"),
  turnTitle: document.getElementById("turnTitle"),
  turnSubtitle: document.getElementById("turnSubtitle"),
  privacyToggleBtn: document.getElementById("privacyToggleBtn"),
  roundLabel: document.getElementById("roundLabel"),
  selfScoreLabel: document.getElementById("selfScoreLabel"),
  selfScore: document.getElementById("selfScore"),
  selfBuffTags: document.getElementById("selfBuffTags"),
  holdCount: document.getElementById("holdCount"),
  oppScoreLabel: document.getElementById("oppScoreLabel"),
  oppScore: document.getElementById("oppScore"),
  oppBuffTags: document.getElementById("oppBuffTags"),
  oppHandLabel: document.getElementById("oppHandLabel"),
  oppHandCount: document.getElementById("oppHandCount"),
  oppHandRow: document.getElementById("oppHandRow"),
  selfSlotLabel: document.getElementById("selfSlotLabel"),
  selfDuelSlot: document.getElementById("selfDuelSlot"),
  clashResultBadge: document.getElementById("clashResultBadge"),
  oppSlotLabel: document.getElementById("oppSlotLabel"),
  oppDuelSlot: document.getElementById("oppDuelSlot"),
  clashSummaryText: document.getElementById("clashSummaryText"),
  selfHandLabel: document.getElementById("selfHandLabel"),
  selfHandCount: document.getElementById("selfHandCount"),
  selfHandGrid: document.getElementById("selfHandGrid"),
  historyCountBadge: document.getElementById("historyCountBadge"),
  roundHistoryList: document.getElementById("roundHistoryList"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
};

if (els.logoutBtn) els.logoutBtn.addEventListener("click", () => logout());

let gameMode = "bot"; // "bot" | "pvp" | "online"
let state = createInitialState("bot");
let pvpRevealed = false;
let botTimer = null;
let botThinking = false;
let localPendingPick = null; // { round, seat, strength } for concurrent online pick protection

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "braverats",
  anchorEl: els.modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    clearBotTimer();
    gameMode = "online";
    localPendingPick = null;
    if (!room.state) {
      state = createInitialState("pvp");
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged, phaseChanged }) {
    if (room.state && versionChanged) {
      state = room.state;
      // If concurrent push lost a race on the same round, merge local pick and re-push
      if (
        localPendingPick &&
        state.round === localPendingPick.round &&
        localPendingPick.seat === seat &&
        state.choices[seat] === null &&
        canPlayerPickNow(state, seat)
      ) {
        const merged = submitPick(state, seat, localPendingPick.strength);
        state = merged;
        if (state.choices[seat] !== null || state.lastReveal?.round === localPendingPick.round) {
          localPendingPick = null;
        }
        renderAll();
        const winner = state.winner;
        online.pushState(state).then(() => {
          if (winner !== null && online.isReady()) {
            online.reportFinish(winner);
          }
        });
        return;
      }
      if (localPendingPick && (state.round !== localPendingPick.round || state.choices[seat] !== null)) {
        localPendingPick = null;
      }
      renderAll();
      if (room.phase === "playing" && state.winner !== null) {
        online.reportFinish(state.winner);
      }
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createInitialState("pvp");
      localPendingPick = null;
      renderAll();
      online.pushState(state);
    } else if (phaseChanged && room.phase === "setup" && !room.state) {
      state = createInitialState("pvp");
      localPendingPick = null;
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    localPendingPick = null;
    if (gameMode === "online") {
      state = createInitialState("pvp");
      renderAll();
    }
  },
});

function clearBotTimer() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  botThinking = false;
}

function getPerspective() {
  if (isOnlineMode()) {
    const seat = online.getSeat() || 1;
    return { self: seat, opp: seat === 1 ? 2 : 1 };
  }
  if (gameMode === "pvp") {
    const picker = getExpectedPicker(state) || 1;
    return { self: picker, opp: picker === 1 ? 2 : 1 };
  }
  return { self: 1, opp: 2 };
}

function playerLabel(p) {
  if (p === 0) return "Hòa";
  if (isOnlineMode()) {
    const seat = online.getSeat();
    return p === seat ? `Bạn (P${p})` : `Đối thủ (P${p})`;
  }
  if (gameMode === "bot") return p === 1 ? "Bạn" : "Bot";
  return `Người ${p}`;
}

function maybeTriggerBotPrePick() {
  if (gameMode !== "bot" || state.winner !== null) return;
  // If Spy revealed Bot's next pick to Human, Bot picks first right away!
  if (state.spyFor === 1 && state.choices[2] === null) {
    botThinking = true;
    renderStatus();
    botTimer = setTimeout(() => {
      botTimer = null;
      botThinking = false;
      const pick = chooseBotCard(state, 2);
      if (pick !== null) {
        state = submitPick(state, 2, pick);
      }
      renderAll();
    }, 450);
  }
}

function handlePick(strength) {
  if (botThinking || state.winner !== null) return;
  const { self } = getPerspective();

  if (isOnlineMode()) {
    if (!online.isReady()) return;
    if (!canPlayerPickNow(state, self)) return;
    localPendingPick = { round: state.round, seat: self, strength };
    state = submitPick(state, self, strength);
    renderAll();
    const winner = state.winner;
    online.pushState(state).then(() => {
      if (winner !== null && online.isReady()) {
        online.reportFinish(winner);
      }
    });
    return;
  }

  if (gameMode === "pvp") {
    if (!pvpRevealed || !canPlayerPickNow(state, self)) return;
    state = submitPick(state, self, strength);
    pvpRevealed = false;
    renderAll();
    return;
  }

  // Bot mode
  if (!canPlayerPickNow(state, 1)) return;
  state = submitPick(state, 1, strength);
  renderAll();

  if (state.winner === null && state.choices[1] !== null && state.choices[2] === null) {
    botThinking = true;
    renderStatus();
    botTimer = setTimeout(() => {
      botTimer = null;
      botThinking = false;
      const pick = chooseBotCard(state, 2);
      if (pick !== null) {
        state = submitPick(state, 2, pick);
      }
      renderAll();
      maybeTriggerBotPrePick();
    }, 520);
  } else {
    maybeTriggerBotPrePick();
  }
}

function renderStatus() {
  els.modeBotBtn.classList.toggle("active", gameMode === "bot");
  els.modePvpBtn.classList.toggle("active", gameMode === "pvp");
  els.modeOnlineBtn.classList.toggle("active", gameMode === "online");
  els.roundLabel.textContent = String(state.round);

  const picker = getExpectedPicker(state);
  els.privacyToggleBtn.hidden = !(gameMode === "pvp" && state.winner === null);
  if (!els.privacyToggleBtn.hidden) {
    els.privacyToggleBtn.textContent = pvpRevealed ? "Ẩn bài" : `Mở bài Người ${picker}`;
  }

  if (state.winner !== null) {
    els.turnDot.className = `w-3 h-3 rounded-full ${state.winner === 0 ? "bg-amber-400" : "bg-gold"}`;
    els.turnTitle.textContent = state.winner === 0 ? "TRẬN ĐẤU HÒA!" : `${playerLabel(state.winner).toUpperCase()} CHIẾN THẮNG!`;
    els.turnSubtitle.textContent = state.winReason;
    return;
  }

  if (isOnlineMode() && !online.isReady()) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    els.turnTitle.textContent = "Đang chờ đủ 2 người chơi...";
    els.turnSubtitle.textContent = "Ghép ngẫu nhiên, tạo phòng hoặc nhập mã phòng để bắt đầu.";
    return;
  }

  if (botThinking) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-ping";
    els.turnTitle.textContent = "Bot đang chọn chiến binh...";
    els.turnSubtitle.textContent = "Đọc vị nước đi tiếp theo.";
    return;
  }

  const { self, opp } = getPerspective();
  if (gameMode === "pvp" && !pvpRevealed) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    els.turnTitle.textContent = `Chuyển máy cho Người ${picker}`;
    els.turnSubtitle.textContent = state.spyFor === picker
      ? `Gián điệp (2): Bạn được nhìn thấy lá Người ${picker === 1 ? 2 : 1} đã chọn!`
      : `Bấm "Mở bài Người ${picker}" để chọn bí mật.`;
    return;
  }

  if (isOnlineMode() && state.choices[self] !== null && state.choices[opp] === null) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-sky-400 animate-pulse";
    els.turnTitle.textContent = "Bạn đã khóa chiến binh!";
    els.turnSubtitle.textContent = "Đang chờ đối thủ chọn để mở bài đồng thời.";
    return;
  }

  if (state.spyFor === self && state.choices[opp] === null) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-sky-400 animate-pulse";
    els.turnTitle.textContent = "Hiệu ứng Gián điệp (2): Chờ đối thủ chọn trước";
    els.turnSubtitle.textContent = "Đối thủ phải chọn và lộ lá bài trước khi bạn ra bài.";
    return;
  }

  els.turnDot.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse";
  els.turnTitle.textContent = `Vòng ${state.round}: ${playerLabel(self)} chọn 1 chiến binh`;
  els.turnSubtitle.textContent = state.spyFor === self
    ? "Gián điệp: Đã nhìn thấy bài đối thủ — hãy chọn lá khắc chế!"
    : "Cả hai chọn bí mật, sau đó lật bài cùng lúc.";
}

function renderArena() {
  const { self, opp } = getPerspective();
  els.selfScoreLabel.textContent = playerLabel(self).toUpperCase();
  els.oppScoreLabel.textContent = playerLabel(opp).toUpperCase();
  els.selfScore.textContent = String(state.scores[self]);
  els.oppScore.textContent = String(state.scores[opp]);
  els.holdCount.textContent = `+${state.hold}`;

  const renderBuffs = (p, el) => {
    const tags = [];
    if (state.bonus[p] > 0) tags.push(`<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">+2 SM (Tướng)</span>`);
    if (state.spyFor === p) tags.push(`<span class="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold">👁 Soi bài</span>`);
    el.innerHTML = tags.join("");
  };
  renderBuffs(self, els.selfBuffTags);
  renderBuffs(opp, els.oppBuffTags);

  // Opponent remaining hand (face down)
  els.oppHandLabel.textContent = `Bài còn lại của ${playerLabel(opp)}`;
  els.oppHandCount.textContent = `${state.hands[opp].length} lá`;
  els.oppHandRow.innerHTML = state.hands[opp]
    .map((str) => renderCardHtml(makeWarriorCard(opp, str), { size: "sm", faceDown: true }))
    .join("") || `<span class="text-xs text-dark-on-surface-variant italic">Hết bài</span>`;

  // Center Duel Slots
  els.selfSlotLabel.textContent = `${playerLabel(self).toUpperCase()} CHỌN`;
  els.oppSlotLabel.textContent = `${playerLabel(opp).toUpperCase()} CHỌN`;

  const selfCurrent = state.choices[self];
  const oppCurrent = state.choices[opp];
  const showLastReveal = selfCurrent === null && oppCurrent === null && state.lastReveal !== null;

  if (showLastReveal) {
    const rev = state.lastReveal;
    const selfC = self === 1 ? rev.c1 : rev.c2;
    const oppC = opp === 1 ? rev.c1 : rev.c2;
    els.selfDuelSlot.innerHTML = renderCardHtml(makeWarriorCard(self, selfC), {
      size: "md",
      badge: WARRIOR_BY_STRENGTH[selfC].short,
    });
    els.oppDuelSlot.innerHTML = renderCardHtml(makeWarriorCard(opp, oppC), {
      size: "md",
      badge: WARRIOR_BY_STRENGTH[oppC].short,
    });
    els.clashResultBadge.textContent = rev.roundWinner === 0
      ? `Vòng ${rev.round}: HÒA (Hold)`
      : `Vòng ${rev.round}: ${playerLabel(rev.roundWinner)} +${rev.pointsAwarded}đ`;
    els.clashSummaryText.textContent = rev.reason;
  } else {
    els.selfDuelSlot.innerHTML = selfCurrent !== null
      ? renderCardHtml(makeWarriorCard(self, selfCurrent), {
          size: "md",
          faceDown: gameMode === "pvp" && !pvpRevealed,
          badge: WARRIOR_BY_STRENGTH[selfCurrent].short,
        })
      : `<span class="text-[11px] text-dark-on-surface-variant">Chưa chọn</span>`;

    const canSeeOppPick = oppCurrent !== null && state.spyFor === self && (gameMode !== "pvp" || pvpRevealed);
    els.oppDuelSlot.innerHTML = oppCurrent !== null
      ? renderCardHtml(makeWarriorCard(opp, oppCurrent), {
          size: "md",
          faceDown: !canSeeOppPick,
          badge: canSeeOppPick ? WARRIOR_BY_STRENGTH[oppCurrent].short : "",
        })
      : `<span class="text-[11px] text-dark-on-surface-variant">Chưa chọn</span>`;

    els.clashResultBadge.textContent = canSeeOppPick
      ? "Đã lộ bài đối thủ!"
      : `Vòng ${state.round}`;
    els.clashSummaryText.textContent = canSeeOppPick
      ? `Đối thủ chọn ${WARRIOR_BY_STRENGTH[oppCurrent].name} (${oppCurrent}). Hãy chọn lá đáp trả!`
      : "Chọn 1 chiến binh bên dưới để ra trận.";
  }

  // Self Hand Grid (all 8 cards, used ones disabled)
  const hideSelfHand = gameMode === "pvp" && !pvpRevealed && state.winner === null;
  const allowPick =
    !botThinking &&
    state.winner === null &&
    (!isOnlineMode() || online.isReady()) &&
    (gameMode !== "pvp" || pvpRevealed) &&
    canPlayerPickNow(state, self);

  els.selfHandLabel.textContent = `CHIẾN BINH CỦA ${playerLabel(self).toUpperCase()}`;
  els.selfHandCount.textContent = `${state.hands[self].length} / 8 lá`;

  els.selfHandGrid.innerHTML = WARRIORS.map((w) => {
    const inHand = state.hands[self].includes(w.strength);
    const isPickedNow = state.choices[self] === w.strength;
    const card = makeWarriorCard(self, w.strength);
    return `
      <button type="button" class="rat-card-btn" data-strength="${w.strength}" ${!inHand || !allowPick || hideSelfHand ? "disabled" : ""}>
        ${renderCardHtml(card, {
          size: "md",
          faceDown: hideSelfHand && inHand,
          selected: isPickedNow,
          playable: inHand && allowPick && !hideSelfHand,
          disabled: !inHand,
          badge: hideSelfHand ? "" : `${w.strength}`,
        })}
        <span class="text-[10px] font-bold text-center leading-tight ${inHand ? "text-gold" : "text-dark-on-surface-variant line-through"}">
          ${w.strength} · ${w.name}
        </span>
      </button>
    `;
  }).join("");

  els.selfHandGrid.querySelectorAll(".rat-card-btn:not([disabled])").forEach((btn) => {
    btn.addEventListener("click", () => handlePick(Number(btn.dataset.strength)));
  });
}

function renderHistory() {
  els.historyCountBadge.textContent = `${state.history.length} vòng`;
  if (state.history.length === 0) {
    els.roundHistoryList.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có vòng nào kết thúc.</div>`;
    return;
  }

  els.roundHistoryList.innerHTML = state.history
    .map((h) => {
      const w1 = WARRIOR_BY_STRENGTH[h.c1];
      const w2 = WARRIOR_BY_STRENGTH[h.c2];
      const badge =
        h.roundWinner === 0
          ? `<span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40 text-[10px] font-bold">Hòa</span>`
          : `<span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[10px] font-bold">${playerLabel(h.roundWinner)} +${h.pointsAwarded}đ</span>`;
      return `
        <div class="px-3 py-2 rounded-xl bg-dark-surface-container-low border border-gold/15 space-y-1">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono font-bold text-gold">Vòng ${h.round}: ${w1.strength} (${w1.name}) vs ${w2.strength} (${w2.name})</span>
            ${badge}
          </div>
          <div class="text-[11px] text-dark-on-surface-variant">${h.reason}</div>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderStatus();
  renderArena();
  renderHistory();
}

function resetGame(newMode = gameMode) {
  clearBotTimer();
  gameMode = newMode;
  pvpRevealed = false;
  localPendingPick = null;
  state = createInitialState(newMode === "online" ? "pvp" : newMode);
  renderAll();
  if (online.isActive() && online.isReady()) {
    online.pushState(state);
  }
}

els.modeBotBtn.addEventListener("click", () => {
  online.hide();
  resetGame("bot");
});
els.modePvpBtn.addEventListener("click", () => {
  online.hide();
  resetGame("pvp");
});
els.modeOnlineBtn.addEventListener("click", () => {
  clearBotTimer();
  gameMode = "online";
  localPendingPick = null;
  state = createInitialState("pvp");
  online.show();
  renderAll();
});
els.resetBtn.addEventListener("click", () => {
  if (online.isActive()) {
    const room = online.getRoom();
    if (room && (room.phase === "playing" || room.phase === "finished")) {
      online.requestRematch();
    }
    return;
  }
  resetGame(gameMode);
});
els.privacyToggleBtn.addEventListener("click", () => {
  pvpRevealed = !pvpRevealed;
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
  if (online.autoJoinFromUrl()) {
    gameMode = "online";
  }
  renderAll();
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (els.userName) els.userName.textContent = me.username;
    if (els.balance) els.balance.textContent = formatCoins(me.balance);
    if (els.adminLink) els.adminLink.hidden = me.role !== "admin";
  } catch {
    // Allow local UI rendering
  }
}

init();
