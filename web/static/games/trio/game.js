import { mountCardTable, throwToButton } from "/shared/card-table-motion.js";
import { mountUserBar } from "/shared/api.js";
import { renderCardHtml } from "/shared/card-ui.js";
import {
  createInitialState,
  getUnrevealedEdgeIndices,
  isCardRevealed,
  pickCenterCard,
  pickPlayerEdge,
  resolveTurnTransition,
} from "./engine.js";
import { chooseBotPick, createBotMemory } from "./ai.js";

mountCardTable({
  hand: "#playersList, #centerGrid", table: "#revealedTray",
  draggable: "[data-player-index][data-edge], [data-center-index]",
  offer: throwToButton("Lật bài"),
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
const revealedCountBadgeEl = document.getElementById("revealedCountBadge");
const revealHintBadgeEl = document.getElementById("revealHintBadge");
const revealedTrayEl = document.getElementById("revealedTray");
const centerRemainCountEl = document.getElementById("centerRemainCount");
const centerGridEl = document.getElementById("centerGrid");
const togglePeekBtn = document.getElementById("togglePeekBtn");
const playersListEl = document.getElementById("playersList");
const turnCountBadgeEl = document.getElementById("turnCountBadge");
const moveHistoryListEl = document.getElementById("moveHistoryList");

let gameMode = "bot";
let playerCount = 4;
let state = createInitialState(gameMode, playerCount);
const botMemory = createBotMemory();
let pvpPeekAllowed = false;

let transitionTimer = null;
let botTimer = null;

function clearTimers() {
  if (transitionTimer) {
    clearTimeout(transitionTimer);
    transitionTimer = null;
  }
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function startNewGame() {
  clearTimers();
  botMemory.reset();
  pvpPeekAllowed = false;
  state = createInitialState(gameMode, playerCount);
  renderAll();
  scheduleNextStep();
}

function handleRevealResult(res) {
  if (!res || !res.ok) return;
  if (res.revealedEntry) {
    botMemory.observeReveal(res.revealedEntry);
  }
  renderAll();

  if (res.status === "mismatch" || res.status === "trio_found") {
    const delay = res.status === "trio_found" ? 1200 : 1050;
    transitionTimer = setTimeout(() => {
      transitionTimer = null;
      pvpPeekAllowed = false;
      resolveTurnTransition(state);
      renderAll();
      scheduleNextStep();
    }, delay);
  } else if (res.status === "picking") {
    scheduleNextStep();
  }
}

function scheduleNextStep() {
  if (state.turnStatus !== "picking") return;
  const active = state.players[state.currentTurn];
  if (!active || !active.isBot) return;

  botTimer = setTimeout(() => {
    botTimer = null;
    if (state.turnStatus !== "picking") return;
    const pick = chooseBotPick(state, botMemory, state.currentTurn);
    if (!pick) return;
    const res =
      pick.type === "center"
        ? pickCenterCard(state, pick.centerIndex)
        : pickPlayerEdge(state, pick.playerIndex, pick.edge);
    handleRevealResult(res);
  }, 650);
}

function isHumanTurn() {
  if (state.turnStatus !== "picking") return false;
  const active = state.players[state.currentTurn];
  return active && !active.isBot;
}

function renderBanner() {
  const active = state.players[state.currentTurn];
  revealedCountBadgeEl.textContent = String(state.revealed.length);
  turnCountBadgeEl.textContent = `Lượt ${state.turnNumber}`;

  if (state.turnStatus === "finished") {
    const winner = state.players[state.winnerIndex];
    turnDotEl.className = "w-3 h-3 rounded-full bg-gold shrink-0";
    turnTitleEl.textContent = `🏆 ${winner ? winner.name : "Người chơi"} chiến thắng!`;
    turnSubtitleEl.textContent = state.winReason || state.lastEvent;
  } else if (state.turnStatus === "mismatch") {
    turnDotEl.className = "w-3 h-3 rounded-full bg-rose-400 shrink-0";
    turnTitleEl.textContent = "Không khớp số — Đang úp bài lại...";
    turnSubtitleEl.textContent = state.lastEvent;
  } else if (state.turnStatus === "trio_found") {
    turnDotEl.className = "w-3 h-3 rounded-full bg-emerald-400 shrink-0";
    turnTitleEl.textContent = "✨ Thu thập thành công 1 Trio!";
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

  if (state.revealed.length > 0 && state.turnStatus === "picking") {
    revealHintBadgeEl.textContent = `Mục tiêu số: ${state.revealed[0].card.label}`;
  } else {
    revealHintBadgeEl.textContent = "";
  }
}

function renderRevealedTray() {
  if (state.revealed.length === 0) {
    revealedTrayEl.innerHTML = `<span class="text-xs text-emerald-100/60">Chưa có lá bài nào được lật trong lượt này.</span>`;
    return;
  }

  revealedTrayEl.innerHTML = state.revealed
    .map((entry) => {
      const origin =
        entry.sourceType === "center"
          ? `Giữa bàn #${entry.centerIndex + 1}`
          : `${state.players[entry.playerIndex].name} (${entry.edge === "min" ? "Nhỏ" : "Lớn"})`;
      return `
        <div class="flex flex-col items-center gap-1.5">
          ${renderCardHtml(entry.card, { size: "md", selected: state.turnStatus === "trio_found" })}
          <span class="text-[10px] font-mono px-2 py-0.5 rounded-full bg-black/40 text-gold border border-gold/30">${origin}</span>
        </div>
      `;
    })
    .join("");
}

function renderCenter() {
  const canPick = isHumanTurn();
  const remaining = state.centerCards.filter((s) => !s.removed).length;
  centerRemainCountEl.textContent = String(remaining);

  centerGridEl.innerHTML = state.centerCards
    .map((slot) => {
      if (slot.removed) {
        return `<div class="w-[46px] h-[66px] rounded-xl border border-dashed border-emerald-300/20 bg-black/15 opacity-35"></div>`;
      }
      const revealedNow = isCardRevealed(state, slot.card.id);
      if (revealedNow) {
        return renderCardHtml(slot.card, { size: "sm", selected: true });
      }
      return `
        <button type="button" class="card-btn" data-center-index="${slot.index}" ${canPick ? "" : "disabled"}>
          ${renderCardHtml(slot.card, {
            size: "sm",
            faceDown: true,
            playable: canPick,
            badge: `#${slot.index + 1}`,
          })}
        </button>
      `;
    })
    .join("");

  centerGridEl.querySelectorAll("[data-center-index]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!isHumanTurn()) return;
      const idx = Number(btn.dataset.centerIndex);
      handleRevealResult(pickCenterCard(state, idx));
    });
  });
}

function renderPlayers() {
  const canPick = isHumanTurn();

  if (gameMode === "pvp" && state.turnStatus !== "finished") {
    togglePeekBtn.hidden = false;
    const active = state.players[state.currentTurn];
    togglePeekBtn.textContent = pvpPeekAllowed
      ? `🙈 Ẩn bài của ${active.name}`
      : `👁️ Xem bài của ${active.name}`;
  } else {
    togglePeekBtn.hidden = true;
  }

  playersListEl.innerHTML = state.players
    .map((p, idx) => {
      const isActive = idx === state.currentTurn && state.turnStatus !== "finished";
      const isWinner = idx === state.winnerIndex && state.turnStatus === "finished";
      const showFaceUp =
        state.turnStatus === "finished" ||
        (gameMode === "bot" && idx === 0) ||
        (gameMode === "pvp" && idx === state.currentTurn && pvpPeekAllowed);

      const { minIdx, maxIdx } = getUnrevealedEdgeIndices(state, idx);
      const triosHtml =
        p.trios.length === 0
          ? `<span class="text-[11px] text-dark-on-surface-variant">Chưa có bộ ba</span>`
          : p.trios
              .map(
                (t) =>
                  `<span class="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 font-mono text-[11px] font-bold">${t.cards[0].label}×3</span>`
              )
              .join("");

      const cardsHtml =
        p.hand.length === 0
          ? `<span class="text-xs text-dark-on-surface-variant italic">Đã hết bài trên tay</span>`
          : p.hand
              .map((card, cIdx) => {
                const revealedNow = isCardRevealed(state, card.id);
                if (revealedNow) {
                  return renderCardHtml(card, { size: "sm", selected: true });
                }
                const isMin = cIdx === minIdx;
                const isMax = cIdx === maxIdx;
                const clickable = canPick && (isMin || isMax);
                const edgeTag = isMin && isMax ? "DUY NHẤT" : isMin ? "NHỎ" : isMax ? "LỚN" : "";
                const edgeType = isMin ? "min" : "max";

                if (clickable) {
                  return `
                    <button type="button" class="card-btn" data-player-index="${idx}" data-edge="${edgeType}" title="Lật lá ${edgeTag} của ${p.name}">
                      ${renderCardHtml(card, {
                        size: "sm",
                        faceDown: !showFaceUp,
                        playable: true,
                        badge: edgeTag,
                      })}
                    </button>
                  `;
                }
                return renderCardHtml(card, {
                  size: "sm",
                  faceDown: !showFaceUp,
                  disabled: p.hand.length > 2 && !isMin && !isMax,
                });
              })
              .join("");

      return `
        <div class="vip-card player-panel p-3.5 space-y-2.5 ${isActive ? "active-turn" : ""} ${isWinner ? "winner-card" : ""}">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2">
              <span class="font-display font-extrabold text-sm ${isWinner ? "text-emerald-300" : isActive ? "text-gold" : "text-dark-on-surface"}">${p.name}</span>
              <span class="px-2 py-0.5 rounded-full bg-dark-surface-container border border-gold/25 font-mono text-[10px] text-dark-on-surface-variant">${p.hand.length} lá</span>
            </div>
            <div class="flex items-center gap-1 flex-wrap">${triosHtml}</div>
          </div>

          <div class="flex items-center gap-1.5 flex-wrap pt-1">
            ${cardsHtml}
          </div>

          ${
            canPick && minIdx >= 0
              ? `<div class="flex items-center gap-2 pt-1">
                  <button type="button" data-player-index="${idx}" data-edge="min" class="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-dark-surface-container border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/20 transition">Lật nhỏ nhất</button>
                  ${
                    maxIdx !== minIdx
                      ? `<button type="button" data-player-index="${idx}" data-edge="max" class="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-dark-surface-container border border-gold/50 text-gold hover:bg-gold/20 transition">Lật lớn nhất</button>`
                      : ""
                  }
                </div>`
              : ""
          }
        </div>
      `;
    })
    .join("");

  playersListEl.querySelectorAll("[data-player-index]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!isHumanTurn()) return;
      const pIdx = Number(btn.dataset.playerIndex);
      const edge = btn.dataset.edge;
      handleRevealResult(pickPlayerEdge(state, pIdx, edge));
    });
  });
}

function renderHistory() {
  if (state.history.length === 0) {
    moveHistoryListEl.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có nước đi nào.</div>`;
    return;
  }

  moveHistoryListEl.innerHTML = state.history
    .map((h) => {
      const cls =
        h.tone === "win"
          ? "border-gold/70 bg-gold-container/30 text-on-gold-container"
          : h.tone === "trio"
          ? "border-emerald-500/50 bg-emerald-950/40 text-emerald-200"
          : h.tone === "fail"
          ? "border-rose-500/35 bg-rose-950/25 text-rose-200"
          : "border-gold/20 bg-dark-surface-container text-dark-on-surface-variant";
      return `
        <div class="rounded-xl border px-3 py-2 ${cls}">
          <span class="font-mono text-[10px] opacity-75 mr-1.5">[L${h.turn}]</span>${h.text}
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderBanner();
  renderRevealedTray();
  renderCenter();
  renderPlayers();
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

togglePeekBtn.addEventListener("click", () => {
  pvpPeekAllowed = !pvpPeekAllowed;
  renderPlayers();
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
scheduleNextStep();
