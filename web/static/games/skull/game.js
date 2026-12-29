import { mountCardTable, throwToButton } from "/shared/card-table-motion.js";
import { mountUserBar } from "/shared/api.js";
import { renderCardHtml } from "/shared/card-ui.js";
import {
  advanceRound,
  canFlipTarget,
  createInitialState,
  flipMatCard,
  getTotalMatCards,
  getUnflippedCount,
  passBid,
  placeCard,
  raiseBid,
  startChallenge,
} from "./engine.js";
import { chooseBotAction } from "./ai.js";

mountCardTable({
  hand: "#activeHandRow", table: "#matsGrid",
  draggable: "[data-place-idx], .flip-target",
  offer(card, over, up) {
    const mat = card.closest(".flip-target");
    if (mat && up && card.classList.contains("card-svg-playable")) {
      return { label: "Lật lá trên cùng", run: () => mat.click() };
    }
    return throwToButton("Đặt úp")(card, over, up);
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
const totalOnTableBadgeEl = document.getElementById("totalOnTableBadge");
const bidStatusBadgeEl = document.getElementById("bidStatusBadge");
const flipPromptBadgeEl = document.getElementById("flipPromptBadge");
const matsGridEl = document.getElementById("matsGrid");

const handOwnerLabelEl = document.getElementById("handOwnerLabel");
const toggleHandBtn = document.getElementById("toggleHandBtn");
const activeHandRowEl = document.getElementById("activeHandRow");
const bidControlsRowEl = document.getElementById("bidControlsRow");
const roundCountBadgeEl = document.getElementById("roundCountBadge");
const moveHistoryListEl = document.getElementById("moveHistoryList");

let gameMode = "bot";
let playerCount = 4;
let state = createInitialState(gameMode, playerCount);
let pvpHandRevealed = false;
let selectedBidValue = 1;
let botTimer = null;

function clearTimers() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function startNewGame() {
  clearTimers();
  pvpHandRevealed = false;
  selectedBidValue = 1;
  state = createInitialState(gameMode, playerCount);
  renderAll();
  scheduleBotStep();
}

function isHumanTurn() {
  if (state.phase === "finished" || state.phase === "round_result") return false;
  const active = state.players[state.currentTurn];
  return active && !active.isBot;
}

function scheduleBotStep() {
  if (state.phase === "finished" || state.phase === "round_result") return;
  const active = state.players[state.currentTurn];
  if (!active || !active.isBot) return;

  botTimer = setTimeout(() => {
    botTimer = null;
    if (state.phase === "finished" || state.phase === "round_result") return;
    const action = chooseBotAction(state, state.currentTurn);
    if (!action) return;

    if (action.type === "place") {
      placeCard(state, state.currentTurn, action.handIndex);
    } else if (action.type === "bid") {
      startChallenge(state, state.currentTurn, action.bid);
    } else if (action.type === "raise") {
      raiseBid(state, state.currentTurn, action.bid);
    } else if (action.type === "pass") {
      passBid(state, state.currentTurn);
    } else if (action.type === "flip") {
      flipMatCard(state, action.targetIndex);
    }
    pvpHandRevealed = false;
    renderAll();
    scheduleBotStep();
  }, 750);
}

function renderBanner() {
  const total = getTotalMatCards(state);
  totalOnTableBadgeEl.textContent = String(total);
  roundCountBadgeEl.textContent = `Vòng ${state.roundNumber}`;

  if (state.currentBid > 0 && (state.phase === "bidding" || state.phase === "flipping" || state.phase === "round_result")) {
    bidStatusBadgeEl.hidden = false;
    const bidder = state.players[state.highestBidder];
    bidStatusBadgeEl.textContent = `${bidder ? bidder.name : "?"}: ${state.currentBid} lá`;
  } else {
    bidStatusBadgeEl.hidden = true;
  }

  const active = state.players[state.currentTurn];
  if (state.phase === "finished") {
    const winner = state.players[state.winnerIndex];
    turnDotEl.className = "w-3 h-3 rounded-full bg-gold shrink-0";
    turnTitleEl.textContent = `🏆 ${winner ? winner.name : "?"} chiến thắng!`;
    turnSubtitleEl.textContent = state.winReason || state.lastEvent;
  } else if (state.phase === "round_result") {
    turnDotEl.className =
      state.roundOutcome === "success"
        ? "w-3 h-3 rounded-full bg-emerald-400 shrink-0"
        : "w-3 h-3 rounded-full bg-rose-500 shrink-0";
    turnTitleEl.textContent =
      state.roundOutcome === "success"
        ? "🎉 Thử thách thành công (+1 điểm)!"
        : "💀 Thử thách thất bại — Dính Đầu Lâu!";
    turnSubtitleEl.textContent = state.lastEvent;
  } else {
    turnDotEl.className = active.isBot
      ? "w-3 h-3 rounded-full bg-amber-400 animate-pulse shrink-0"
      : "w-3 h-3 rounded-full bg-emerald-400 animate-pulse shrink-0";
    turnTitleEl.textContent = active.isBot
      ? `${active.name} đang suy nghĩ...`
      : `Lượt của ${active.name}`;
    turnSubtitleEl.textContent = state.lastEvent;
  }

  if (state.phase === "flipping") {
    const challenger = state.players[state.highestBidder];
    const ownLeft = getUnflippedCount(challenger);
    flipPromptBadgeEl.textContent =
      ownLeft > 0
        ? `Còn ${state.flipsRemaining} lá — LẬT CHỒNG CỦA ${challenger.name.toUpperCase()} TRƯỚC!`
        : `Còn ${state.flipsRemaining} lá — Chọn chồng bài đối thủ để lật`;
  } else {
    flipPromptBadgeEl.textContent = "";
  }
}

function renderMats() {
  const humanFlipTurn = state.phase === "flipping" && isHumanTurn();

  matsGridEl.innerHTML = state.players
    .map((p, idx) => {
      const isActive = idx === state.currentTurn && state.phase !== "finished" && state.phase !== "round_result";
      const isWinner = idx === state.winnerIndex && state.phase === "finished";
      const flipAllowed = humanFlipTurn && canFlipTarget(state, idx);
      const passed = state.phase === "bidding" && state.passedPlayers.includes(idx);

      const matCardsHtml =
        p.mat.length === 0
          ? `<div class="h-[66px] flex items-center justify-center text-[11px] text-emerald-100/45 italic">Chưa đặt bài</div>`
          : p.mat
              .map((slot, sIdx) => {
                const isTopUnflipped =
                  flipAllowed &&
                  !slot.flipped &&
                  sIdx ===
                    p.mat.reduce((acc, m, k) => (!m.flipped ? k : acc), -1);
                return renderCardHtml(slot.card, {
                  size: "sm",
                  faceDown: !slot.flipped,
                  playable: isTopUnflipped,
                  selected: slot.flipped && slot.card.kind === "skull",
                  badge: slot.flipped
                    ? slot.card.kind === "skull"
                      ? "ĐỘC"
                      : "HOA"
                    : `#${sIdx + 1}`,
                });
              })
              .join("");

      const statusTag = p.eliminated
        ? `<span class="px-2 py-0.5 rounded-full bg-rose-950/70 border border-rose-400/50 text-rose-300 text-[10px] font-bold">Bị loại</span>`
        : passed
        ? `<span class="px-2 py-0.5 rounded-full bg-dark-surface-container border border-gold/25 text-dark-on-surface-variant text-[10px] font-bold">Bỏ lượt</span>`
        : `<span class="px-2 py-0.5 rounded-full bg-gold-container/60 border border-gold/40 text-on-gold-container font-mono text-[10px] font-bold">${p.points}/2 điểm</span>`;

      return `
        <div data-mat-player="${idx}" class="vip-card mat-card-box p-3 space-y-2 ${p.eliminated ? "opacity-45" : ""} ${isActive ? "active-turn" : ""} ${flipAllowed ? "flip-target" : ""} ${isWinner ? "winner-card" : ""}">
          <div class="flex items-center justify-between gap-1.5 flex-wrap">
            <span class="font-display font-extrabold text-xs sm:text-sm ${isWinner ? "text-gold" : isActive ? "text-gold" : "text-dark-on-surface"}">${p.name}</span>
            ${statusTag}
          </div>

          <div class="flex items-center gap-1 flex-wrap min-h-[68px]">
            ${matCardsHtml}
          </div>

          <div class="flex items-center justify-between text-[10px] font-mono text-dark-on-surface-variant">
            <span>Trên tay: ${p.hand.length} lá</span>
            <span>Trên bàn: ${p.mat.length} lá</span>
          </div>
          ${
            flipAllowed
              ? `<div class="text-center text-[11px] font-bold text-emerald-300 pt-0.5">👆 Bấm để lật lá trên cùng</div>`
              : ""
          }
        </div>
      `;
    })
    .join("");

  if (humanFlipTurn) {
    matsGridEl.querySelectorAll("[data-mat-player]").forEach((el) => {
      el.addEventListener("click", () => {
        const idx = Number(el.dataset.matPlayer);
        if (!canFlipTarget(state, idx)) return;
        flipMatCard(state, idx);
        renderAll();
        scheduleBotStep();
      });
    });
  }
}

function renderActionPanel() {
  if (state.phase === "finished") {
    toggleHandBtn.hidden = true;
    handOwnerLabelEl.textContent = "Trận đấu kết thúc";
    activeHandRowEl.innerHTML = `<div class="text-sm text-emerald-300 font-bold">${state.lastEvent}</div>`;
    bidControlsRowEl.innerHTML = `
      <button id="playAgainInlineBtn" type="button" class="gold-btn px-5 py-2.5 rounded-xl text-xs sm:text-sm ml-auto">
        Chơi ván mới
      </button>
    `;
    document.getElementById("playAgainInlineBtn").addEventListener("click", startNewGame);
    return;
  }

  if (state.phase === "round_result") {
    toggleHandBtn.hidden = true;
    const challenger = state.players[state.highestBidder];
    handOwnerLabelEl.textContent = `Kết quả vòng ${state.roundNumber}`;
    activeHandRowEl.innerHTML = `
      <div class="text-xs sm:text-sm text-dark-on-surface-variant leading-relaxed">
        ${state.lastEvent}
        ${
          state.roundOutcome === "failed"
            ? `<div class="text-rose-300 font-semibold mt-1">${challenger.name} sẽ mất ngẫu nhiên 1 lá bài khi bước sang vòng mới.</div>`
            : ""
        }
      </div>
    `;
    bidControlsRowEl.innerHTML = `
      <button id="nextRoundBtn" type="button" class="gold-btn px-5 py-2.5 rounded-xl text-xs sm:text-sm ml-auto">
        Sang vòng tiếp theo →
      </button>
    `;
    document.getElementById("nextRoundBtn").addEventListener("click", () => {
      advanceRound(state);
      pvpHandRevealed = false;
      renderAll();
      scheduleBotStep();
    });
    return;
  }

  // Determine which player's hand to show
  const viewerIdx = gameMode === "bot" ? 0 : state.currentTurn;
  const viewer = state.players[viewerIdx];
  const humanTurn = isHumanTurn();
  const canPlaceNow =
    humanTurn &&
    (state.phase === "setup_place" || state.phase === "place_or_bid") &&
    viewerIdx === state.currentTurn &&
    viewer.hand.length > 0;

  if (gameMode === "pvp") {
    toggleHandBtn.hidden = false;
    toggleHandBtn.textContent = pvpHandRevealed
      ? `🙈 Ẩn bài của ${viewer.name}`
      : `👁️ Xem bài của ${viewer.name}`;
  } else {
    toggleHandBtn.hidden = true;
  }

  handOwnerLabelEl.textContent = `Bài trên tay: ${viewer.name} (${viewer.hand.length} lá)`;
  const showFaceUp = gameMode === "bot" || pvpHandRevealed;

  if (viewer.hand.length === 0) {
    activeHandRowEl.innerHTML = `<span class="text-xs text-dark-on-surface-variant italic">Đã đặt hết bài trên tay lên bàn.</span>`;
  } else {
    activeHandRowEl.innerHTML = viewer.hand
      .map((card, hIdx) => {
        const badge = showFaceUp ? (card.kind === "skull" ? "ĐẦU LÂU" : "HOA") : "";
        if (canPlaceNow) {
          return `
            <button type="button" class="card-btn" data-place-idx="${hIdx}" title="Bấm để đặt úp lá này lên bàn">
              ${renderCardHtml(card, { size: "md", faceDown: !showFaceUp, playable: true, badge })}
            </button>
          `;
        }
        return renderCardHtml(card, { size: "md", faceDown: !showFaceUp, badge });
      })
      .join("");

    if (canPlaceNow) {
      activeHandRowEl.querySelectorAll("[data-place-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.placeIdx);
          placeCard(state, state.currentTurn, idx);
          pvpHandRevealed = false;
          renderAll();
          scheduleBotStep();
        });
      });
    }
  }

  // Bidding / challenge controls
  const total = getTotalMatCards(state);
  if (humanTurn && state.phase === "place_or_bid") {
    const minBid = 1;
    selectedBidValue = Math.min(total, Math.max(minBid, selectedBidValue));
    bidControlsRowEl.innerHTML = `
      <div class="text-xs text-dark-on-surface-variant">
        ${viewer.hand.length > 0 ? "Chạm hoặc vuốt một lá lên để đặt úp. Bạn cũng có thể hô Thử thách." : "Bạn đã hết bài trên tay — hãy hô Thử thách:"}
      </div>
      <div class="flex items-center gap-2 ml-auto flex-wrap">
        <label class="text-xs font-mono text-gold flex items-center gap-1.5">
          Lật:
          <input id="bidRangeInput" type="range" min="1" max="${total}" value="${selectedBidValue}" class="w-24 accent-amber-400" />
          <span id="bidValSpan" class="w-6 text-center font-bold">${selectedBidValue}</span>
        </label>
        <button id="startBidBtn" type="button" class="gold-btn px-4 py-2 rounded-xl text-xs">
          🔥 Thử thách ${selectedBidValue} lá
        </button>
      </div>
    `;
    const rangeEl = document.getElementById("bidRangeInput");
    const valEl = document.getElementById("bidValSpan");
    const startBtn = document.getElementById("startBidBtn");
    rangeEl.addEventListener("input", () => {
      selectedBidValue = Number(rangeEl.value);
      valEl.textContent = String(selectedBidValue);
      startBtn.textContent = `🔥 Thử thách ${selectedBidValue} lá`;
    });
    startBtn.addEventListener("click", () => {
      startChallenge(state, state.currentTurn, selectedBidValue);
      pvpHandRevealed = false;
      renderAll();
      scheduleBotStep();
    });
  } else if (humanTurn && state.phase === "bidding") {
    const minRaise = state.currentBid + 1;
    selectedBidValue = Math.min(total, Math.max(minRaise, selectedBidValue));
    bidControlsRowEl.innerHTML = `
      <div class="text-xs text-dark-on-surface-variant">
        Mức cược hiện tại: <strong class="text-gold">${state.currentBid} lá</strong> (tối đa ${total})
      </div>
      <div class="flex items-center gap-2 ml-auto flex-wrap">
        ${
          minRaise <= total
            ? `<label class="text-xs font-mono text-gold flex items-center gap-1.5">
                Nâng:
                <input id="raiseRangeInput" type="range" min="${minRaise}" max="${total}" value="${selectedBidValue}" class="w-24 accent-amber-400" />
                <span id="raiseValSpan" class="w-6 text-center font-bold">${selectedBidValue}</span>
              </label>
              <button id="raiseBidBtn" type="button" class="gold-btn px-4 py-2 rounded-xl text-xs">
                ⬆️ Nâng lên ${selectedBidValue}
              </button>`
            : ""
        }
        <button id="passBidBtn" type="button" class="px-4 py-2 rounded-xl text-xs font-bold bg-dark-surface-container border border-rose-400/50 text-rose-200 hover:bg-rose-500/20 transition">
          Bỏ lượt (Pass)
        </button>
      </div>
    `;
    const rEl = document.getElementById("raiseRangeInput");
    const vEl = document.getElementById("raiseValSpan");
    const rBtn = document.getElementById("raiseBidBtn");
    if (rEl && rBtn) {
      rEl.addEventListener("input", () => {
        selectedBidValue = Number(rEl.value);
        vEl.textContent = String(selectedBidValue);
        rBtn.textContent = `⬆️ Nâng lên ${selectedBidValue}`;
      });
      rBtn.addEventListener("click", () => {
        raiseBid(state, state.currentTurn, selectedBidValue);
        pvpHandRevealed = false;
        renderAll();
        scheduleBotStep();
      });
    }
    document.getElementById("passBidBtn").addEventListener("click", () => {
      passBid(state, state.currentTurn);
      pvpHandRevealed = false;
      renderAll();
      scheduleBotStep();
    });
  } else if (humanTurn && state.phase === "flipping") {
    const challenger = state.players[state.highestBidder];
    const ownLeft = getUnflippedCount(challenger);
    bidControlsRowEl.innerHTML = `
      <div class="text-xs font-semibold ${ownLeft > 0 ? "text-amber-300" : "text-emerald-300"}">
        ${
          ownLeft > 0
            ? `Bấm vào chồng bài của ${challenger.name} ở phía trên để lật hết ${ownLeft} lá của mình trước!`
            : `Bấm vào chồng bài bất kỳ còn bài úp ở phía trên để lật (${state.flipsRemaining} lá còn lại).`
        }
      </div>
    `;
  } else {
    bidControlsRowEl.innerHTML = `<div class="text-xs text-dark-on-surface-variant">${state.lastEvent}</div>`;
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
          : h.tone === "bid"
          ? "border-amber-500/45 bg-amber-950/35 text-amber-200"
          : h.tone === "rose"
          ? "border-emerald-500/45 bg-emerald-950/35 text-emerald-200"
          : h.tone === "fail"
          ? "border-rose-500/50 bg-rose-950/40 text-rose-200"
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
  renderMats();
  renderActionPanel();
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
    playerCount = Number(btn.dataset.count) || 4;
    countBtns.forEach((b) => b.classList.toggle("active", b === btn));
    startNewGame();
  });
});

toggleHandBtn.addEventListener("click", () => {
  pvpHandRevealed = !pvpHandRevealed;
  renderActionPanel();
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
renderAll();
scheduleBotStep();
