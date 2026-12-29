import { mountCardTable } from "/shared/card-table-motion.js";
import { mountUserBar } from "/shared/api.js";
import { renderCardHtml } from "/shared/card-ui.js";
import {
  advanceToNextRound,
  createInitialState,
  drinkCup,
  getAliveIndices,
  getSwappableTargets,
  submitDeal,
  swapCup,
} from "./engine.js";
import { chooseBotDeal, chooseBotGuestAction } from "./ai.js";

mountCardTable({
  hand: "#banquetGrid", draggable: "#banquetGrid .active-turn", edgeScroll: true,
  offer(card, over) {
    const target = over.closest(".swap-target");
    if (swapPickMode && target && isHumanTurn()) {
      return { label: "Đổi ly", target, run: () => target.click() };
    }
  },
});

const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");

const modeBotBtn = document.getElementById("modeBotBtn");
const modePvpBtn = document.getElementById("modePvpBtn");
const countBtns = Array.from(document.querySelectorAll(".count-pill"));
const resetBtn = document.getElementById("resetBtn");

const rulesBtn = document.getElementById("rulesBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const turnDotEl = document.getElementById("turnDot");
const turnTitleEl = document.getElementById("turnTitle");
const turnSubtitleEl = document.getElementById("turnSubtitle");
const aliveCountBadgeEl = document.getElementById("aliveCountBadge");
const totalPlayersBadgeEl = document.getElementById("totalPlayersBadge");
const dealerBadgeEl = document.getElementById("dealerBadge");
const banquetGridEl = document.getElementById("banquetGrid");
const controlPanelEl = document.getElementById("controlPanel");
const roundCountBadgeEl = document.getElementById("roundCountBadge");
const moveHistoryListEl = document.getElementById("moveHistoryList");

let gameMode = "bot";
let playerCount = 5;
let state = createInitialState(gameMode, playerCount);

let draftDeal = {};
let pvpDealerUnlocked = false;
let swapPickMode = false;
let dealErrorMsg = "";
let botTimer = null;

function clearTimers() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function initDraftDeal() {
  draftDeal = {};
  const alive = getAliveIndices(state);
  alive.forEach((idx, pos) => {
    draftDeal[idx] = pos === 0 ? "wine" : pos % 2 === 1 ? "poison" : "wine";
  });
  dealErrorMsg = "";
  pvpDealerUnlocked = false;
}

function startNewGame() {
  clearTimers();
  swapPickMode = false;
  state = createInitialState(gameMode, playerCount);
  initDraftDeal();
  renderAll();
  scheduleBotStep();
}

function randomizeDraftDeal() {
  const alive = getAliveIndices(state);
  const next = {};
  for (const idx of alive) {
    next[idx] = Math.random() < 0.45 ? "poison" : "wine";
  }
  const hasWine = alive.some((i) => next[i] === "wine");
  const hasPoison = alive.some((i) => next[i] === "poison");
  if (!hasWine && alive.length > 0) next[alive[0]] = "wine";
  if (!hasPoison && alive.length > 1) next[alive[1]] = "poison";
  draftDeal = next;
  dealErrorMsg = "";
  renderControlPanel();
}

function scheduleBotStep() {
  if (state.phase === "finished" || state.phase === "round_result") return;

  if (state.phase === "dealing") {
    const dealer = state.players[state.dealerIndex];
    if (!dealer || !dealer.isBot) return;

    botTimer = setTimeout(() => {
      botTimer = null;
      if (state.phase !== "dealing") return;
      const assignments = chooseBotDeal(state, state.dealerIndex);
      submitDeal(state, assignments);
      swapPickMode = false;
      renderAll();
      scheduleBotStep();
    }, 850);
    return;
  }

  if (state.phase === "guest_turns") {
    const actor = state.players[state.currentTurn];
    if (!actor || !actor.isBot) return;

    botTimer = setTimeout(() => {
      botTimer = null;
      if (state.phase !== "guest_turns") return;
      const action = chooseBotGuestAction(state, state.currentTurn);
      if (action.type === "swap") {
        swapCup(state, state.currentTurn, action.targetIndex);
      } else {
        drinkCup(state, state.currentTurn);
      }
      renderAll();
      scheduleBotStep();
    }, 780);
  }
}

function isHumanTurn() {
  if (state.phase === "dealing") {
    return !state.players[state.dealerIndex].isBot;
  }
  if (state.phase === "guest_turns") {
    return !state.players[state.currentTurn].isBot;
  }
  return false;
}

function renderBanner() {
  const alive = getAliveIndices(state);
  aliveCountBadgeEl.textContent = String(alive.length);
  totalPlayersBadgeEl.textContent = String(state.playerCount);
  roundCountBadgeEl.textContent = `Vòng ${state.roundNumber}`;

  const dealer = state.players[state.dealerIndex];
  dealerBadgeEl.textContent = `Chủ tiệc: ${dealer ? dealer.name : "?"}`;

  if (state.phase === "finished") {
    const winner = state.players[state.winnerIndex];
    turnDotEl.className = "w-3 h-3 rounded-full bg-gold shrink-0";
    turnTitleEl.textContent = `🏆 ${winner ? winner.name : "?"} sống sót cuối cùng!`;
    turnSubtitleEl.textContent = state.winReason || state.lastEvent;
  } else if (state.phase === "round_result") {
    turnDotEl.className = "w-3 h-3 rounded-full bg-rose-400 shrink-0";
    turnTitleEl.textContent = `Mở ly vòng ${state.roundNumber}`;
    turnSubtitleEl.textContent = state.lastEvent;
  } else if (state.phase === "dealing") {
    turnDotEl.className = dealer.isBot
      ? "w-3 h-3 rounded-full bg-amber-400 animate-pulse shrink-0"
      : "w-3 h-3 rounded-full bg-emerald-400 animate-pulse shrink-0";
    turnTitleEl.textContent = dealer.isBot
      ? `Chủ tiệc ${dealer.name} đang chia bài bí mật...`
      : `Chủ tiệc ${dealer.name}: Hãy chia Rượu & Thuốc Độc`;
    turnSubtitleEl.textContent = state.lastEvent;
  } else {
    const actor = state.players[state.currentTurn];
    turnDotEl.className = actor.isBot
      ? "w-3 h-3 rounded-full bg-amber-400 animate-pulse shrink-0"
      : "w-3 h-3 rounded-full bg-emerald-400 animate-pulse shrink-0";
    turnTitleEl.textContent = actor.isBot
      ? `${actor.name} đang cân nhắc...`
      : `Lượt của ${actor.name}`;
    turnSubtitleEl.textContent = state.lastEvent;
  }
}

function renderBanquet() {
  const showAllCups = state.phase === "round_result" || state.phase === "finished";
  const canPickSwapTarget =
    state.phase === "guest_turns" && isHumanTurn() && swapPickMode;
  const swappableSet = canPickSwapTarget
    ? new Set(getSwappableTargets(state, state.currentTurn))
    : new Set();

  banquetGridEl.innerHTML = state.players
    .map((p, idx) => {
      const isDealer = idx === state.dealerIndex && state.phase !== "finished";
      const isActive =
        (state.phase === "dealing" && idx === state.dealerIndex) ||
        (state.phase === "guest_turns" && idx === state.currentTurn);
      const isWinner = idx === state.winnerIndex && state.phase === "finished";
      const isSwapTarget = swappableSet.has(idx);

      let cardHtml = `<div class="w-[60px] h-[86px] rounded-xl border border-dashed border-gold/25 flex items-center justify-center text-[11px] text-dark-on-surface-variant">Trống</div>`;
      if (p.cup) {
        const badge = showAllCups
          ? p.cup.kind === "poison"
            ? "ĐỘC"
            : "RƯỢU"
          : p.cupDrunk
          ? "ĐÃ UỐNG"
          : p.swapCount > 0
          ? `ĐỔI ×${p.swapCount}`
          : "";
        cardHtml = renderCardHtml(p.cup, {
          size: "md",
          faceDown: !showAllCups,
          playable: isSwapTarget,
          selected: showAllCups && p.cup.kind === "poison",
          badge,
        });
      }

      const roleBadge = isDealer
        ? `<span class="px-2 py-0.5 rounded-full bg-gold-container/70 border border-gold/50 text-on-gold-container text-[10px] font-bold">Chủ tiệc</span>`
        : p.eliminated
        ? `<span class="px-2 py-0.5 rounded-full bg-rose-950/70 border border-rose-400/50 text-rose-300 text-[10px] font-bold">Bị loại</span>`
        : p.cupDrunk
        ? `<span class="px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold">Đã uống</span>`
        : "";

      return `
        <div data-seat-idx="${idx}" class="vip-card seat-card p-3 flex flex-col items-center gap-2 text-center ${p.eliminated ? "opacity-45" : ""} ${isActive ? "active-turn" : ""} ${isSwapTarget ? "swap-target" : ""} ${isWinner ? "winner-card" : ""}">
          <div class="w-full flex items-center justify-between gap-1">
            <span class="font-display font-extrabold text-xs truncate ${isWinner ? "text-gold" : isActive ? "text-gold" : "text-dark-on-surface"}">${p.name}</span>
            ${roleBadge}
          </div>

          ${cardHtml}

          <div class="text-[10px] font-mono text-dark-on-surface-variant min-h-[14px]">
            ${
              isSwapTarget
                ? `<span class="text-emerald-300 font-bold">👆 Bấm để Đổi ly</span>`
                : p.lastActionLabel || (p.eliminated ? "Đã ngã xuống" : isDealer ? "Chia bài" : "Đang chờ")
            }
          </div>
        </div>
      `;
    })
    .join("");

  if (canPickSwapTarget) {
    banquetGridEl.querySelectorAll("[data-seat-idx]").forEach((el) => {
      el.addEventListener("click", () => {
        const idx = Number(el.dataset.seatIdx);
        if (!swappableSet.has(idx)) return;
        swapPickMode = false;
        swapCup(state, state.currentTurn, idx);
        renderAll();
        scheduleBotStep();
      });
    });
  }
}

function renderControlPanel() {
  if (state.phase === "finished") {
    controlPanelEl.innerHTML = `
      <div class="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div class="font-display font-extrabold text-sm text-gold">🏆 Trận đấu kết thúc!</div>
          <div class="text-xs text-dark-on-surface-variant mt-0.5">${state.lastEvent}</div>
        </div>
        <button id="playAgainBtn" type="button" class="gold-btn px-5 py-2.5 rounded-xl text-xs sm:text-sm">Chơi ván mới</button>
      </div>
    `;
    document.getElementById("playAgainBtn").addEventListener("click", startNewGame);
    return;
  }

  if (state.phase === "round_result") {
    const summary = state.roundSummary || { survived: [], poisoned: [] };
    controlPanelEl.innerHTML = `
      <div class="flex items-center justify-between gap-3 flex-wrap">
        <div class="space-y-1 text-xs sm:text-sm">
          <div class="font-display font-extrabold text-gold">Kết quả mở ly vòng ${state.roundNumber}</div>
          <div class="text-emerald-300">🍷 Sống sót: ${summary.survived.join(", ") || "Không có"}</div>
          <div class="text-rose-300">☠️ Trúng độc (bị loại): ${summary.poisoned.join(", ") || "Không có"}</div>
        </div>
        <button id="nextRoundBtn" type="button" class="gold-btn px-5 py-2.5 rounded-xl text-xs sm:text-sm">
          Sang vòng tiếp theo →
        </button>
      </div>
    `;
    document.getElementById("nextRoundBtn").addEventListener("click", () => {
      advanceToNextRound(state);
      initDraftDeal();
      renderAll();
      scheduleBotStep();
    });
    return;
  }

  if (state.phase === "dealing") {
    const dealer = state.players[state.dealerIndex];
    if (dealer.isBot) {
      controlPanelEl.innerHTML = `
        <div class="text-xs sm:text-sm text-dark-on-surface-variant">
          🎭 Chủ tiệc <strong class="text-gold">${dealer.name}</strong> đang bí mật xếp Rượu và Thuốc Độc vào từng ly...
        </div>
      `;
      return;
    }

    if (gameMode === "pvp" && !pvpDealerUnlocked) {
      controlPanelEl.innerHTML = `
        <div class="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div class="font-display font-extrabold text-sm text-gold">🎭 Màn hình riêng cho Chủ tiệc: ${dealer.name}</div>
            <div class="text-xs text-dark-on-surface-variant mt-0.5">Các người chơi khác hãy quay đi trước khi Chủ tiệc chọn bài chia!</div>
          </div>
          <button id="unlockDealBtn" type="button" class="gold-btn px-5 py-2.5 rounded-xl text-xs sm:text-sm">
            Mở bảng chia ly bí mật
          </button>
        </div>
      `;
      document.getElementById("unlockDealBtn").addEventListener("click", () => {
        pvpDealerUnlocked = true;
        renderControlPanel();
      });
      return;
    }

    const alive = getAliveIndices(state);
    const wineCount = alive.filter((i) => draftDeal[i] === "wine").length;
    const poisonCount = alive.filter((i) => draftDeal[i] === "poison").length;

    const rowsHtml = alive
      .map((idx) => {
        const p = state.players[idx];
        const kind = draftDeal[idx] || "wine";
        return `
          <div class="rounded-xl border border-gold/25 bg-dark-surface-container p-2.5 flex items-center justify-between gap-2">
            <span class="text-xs font-bold truncate">${p.name}${idx === state.dealerIndex ? " (Chủ tiệc)" : ""}</span>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" data-deal-idx="${idx}" data-kind="wine" class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${kind === "wine" ? "bg-rose-700 text-white border-rose-400" : "bg-dark-surface-dim text-dark-on-surface-variant border-gold/20"}">🍷 Rượu</button>
              <button type="button" data-deal-idx="${idx}" data-kind="poison" class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${kind === "poison" ? "bg-zinc-900 text-amber-300 border-amber-400" : "bg-dark-surface-dim text-dark-on-surface-variant border-gold/20"}">☠️ Độc</button>
            </div>
          </div>
        `;
      })
      .join("");

    controlPanelEl.innerHTML = `
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="font-display font-extrabold text-sm text-gold">
            🎭 Chủ tiệc ${dealer.name} chia ly bí mật (🍷 ${wineCount} Rượu · ☠️ ${poisonCount} Độc)
          </div>
          <button id="randomDealBtn" type="button" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-dark-surface-container border border-gold/35 hover:border-gold text-gold transition">
            🎲 Chia ngẫu nhiên
          </button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          ${rowsHtml}
        </div>

        ${
          dealErrorMsg
            ? `<div class="text-xs text-rose-300 font-semibold">${dealErrorMsg}</div>`
            : `<div class="text-[11px] text-dark-on-surface-variant">Quy tắc: Phải có ít nhất 1 Rượu và 1 Thuốc Độc trên bàn.</div>`
        }

        <div class="flex justify-end">
          <button id="confirmDealBtn" type="button" class="gold-btn px-5 py-2.5 rounded-xl text-xs sm:text-sm">
            Xác nhận chia ly bí mật
          </button>
        </div>
      </div>
    `;

    controlPanelEl.querySelectorAll("[data-deal-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.dealIdx);
        draftDeal[idx] = btn.dataset.kind;
        dealErrorMsg = "";
        renderControlPanel();
      });
    });

    document.getElementById("randomDealBtn").addEventListener("click", randomizeDraftDeal);
    document.getElementById("confirmDealBtn").addEventListener("click", () => {
      const res = submitDeal(state, draftDeal);
      if (!res.ok) {
        dealErrorMsg = res.error;
        renderControlPanel();
        return;
      }
      pvpDealerUnlocked = false;
      swapPickMode = false;
      renderAll();
      scheduleBotStep();
    });
    return;
  }

  // phase === "guest_turns"
  const actor = state.players[state.currentTurn];
  if (actor.isBot) {
    controlPanelEl.innerHTML = `
      <div class="text-xs sm:text-sm text-dark-on-surface-variant">
        ⏳ <strong class="text-gold">${actor.name}</strong> đang quyết định Uống ly hay Đổi ly...
      </div>
    `;
    return;
  }

  const targets = getSwappableTargets(state, state.currentTurn);
  controlPanelEl.innerHTML = `
    <div class="flex items-center justify-between gap-3 flex-wrap">
      <div>
        <div class="font-display font-extrabold text-sm text-gold">🍷 Lượt của ${actor.name}</div>
        <div class="text-xs text-dark-on-surface-variant mt-0.5">
          ${
            swapPickMode
              ? "Kéo ly của bạn đến người muốn đổi hoặc chạm vào chỗ của họ."
              : "Chọn giữ ly của mình để Uống, hoặc Đổi ly với một người khác chưa uống."
          }
        </div>
      </div>
      <div class="flex items-center gap-2 ml-auto flex-wrap">
        <button id="drinkBtn" type="button" class="felt-btn px-4 py-2.5 rounded-xl text-xs sm:text-sm">
          🍷 Uống ly mình
        </button>
        ${
          targets.length > 0
            ? `<button id="swapModeBtn" type="button" class="gold-btn px-4 py-2.5 rounded-xl text-xs sm:text-sm">
                ${swapPickMode ? "✖ Hủy chọn đổi" : "🔄 Đổi ly với người khác"}
              </button>`
            : ""
        }
      </div>
    </div>
  `;

  document.getElementById("drinkBtn").addEventListener("click", () => {
    swapPickMode = false;
    drinkCup(state, state.currentTurn);
    renderAll();
    scheduleBotStep();
  });

  const swapBtn = document.getElementById("swapModeBtn");
  if (swapBtn) {
    swapBtn.addEventListener("click", () => {
      swapPickMode = !swapPickMode;
      renderBanquet();
      renderControlPanel();
    });
  }
}

function renderHistory() {
  if (state.history.length === 0) {
    moveHistoryListEl.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có diễn biến nào.</div>`;
    return;
  }

  moveHistoryListEl.innerHTML = state.history
    .map((h) => {
      const cls =
        h.tone === "win"
          ? "border-gold/70 bg-gold-container/30 text-on-gold-container"
          : h.tone === "wine"
          ? "border-emerald-500/45 bg-emerald-950/35 text-emerald-200"
          : h.tone === "poison"
          ? "border-rose-500/50 bg-rose-950/40 text-rose-200"
          : h.tone === "swap"
          ? "border-amber-500/40 bg-amber-950/30 text-amber-200"
          : "border-gold/20 bg-dark-surface-container text-dark-on-surface-variant";
      return `
        <div class="rounded-xl border px-3 py-2 ${cls}">
          <span class="font-mono text-[10px] opacity-75 mr-1.5">[V${h.round}]</span>${h.text}
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderBanner();
  renderBanquet();
  renderControlPanel();
  renderHistory();
}

modeBotBtn.addEventListener("click", () => {
  gameMode = "bot";
  modeBotBtn.classList.add("active");
  modePvpBtn.classList.remove("active");
  startNewGame();
});

modePvpBtn.addEventListener("click", () => {
  gameMode = "pvp";
  modePvpBtn.classList.add("active");
  modeBotBtn.classList.remove("active");
  startNewGame();
});

countBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    playerCount = Number(btn.dataset.count) || 5;
    countBtns.forEach((b) => b.classList.toggle("active", b === btn));
    startNewGame();
  });
});

resetBtn.addEventListener("click", startNewGame);

function openRules() {
  rulesModal.hidden = false;
}
function closeRules() {
  rulesModal.hidden = true;
}
rulesBtn.addEventListener("click", openRules);
closeRulesBtn.addEventListener("click", closeRules);
closeRulesFooterBtn.addEventListener("click", closeRules);
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) closeRules();
});

mountUserBar({ balanceEl, userEl: userNameEl, adminLinkEl, logoutBtn }).catch(() => {});
initDraftDeal();
renderAll();
scheduleBotStep();
