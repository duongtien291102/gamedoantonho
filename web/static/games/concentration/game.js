import { formatCoins, logout, requireSession } from "/shared/api.js";
import { renderDominoHtml } from "/shared/domino-ui.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  TARGET_SUM,
  createInitialState,
  flipBoardTile,
  getRemainingCount,
  resolveRevealedPair,
  tilePips,
} from "./engine.js";
import { createBotMemory } from "./ai.js";

const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");

const modeBotBtn = document.getElementById("modeBotBtn");
const modePvpBtn = document.getElementById("modePvpBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const playerCountGroup = document.getElementById("playerCountGroup");
const countBtns = Array.from(document.querySelectorAll(".count-pill"));

const resetBtn = document.getElementById("resetBtn");
const rulesBtn = document.getElementById("rulesBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const turnDotEl = document.getElementById("turnDot");
const turnTitleEl = document.getElementById("turnTitle");
const turnSubtitleEl = document.getElementById("turnSubtitle");
const remainingTilesEl = document.getElementById("remainingTiles");
const scoreboardEl = document.getElementById("scoreboard");
const pairStatusBadgeEl = document.getElementById("pairStatusBadge");
const dominoGridEl = document.getElementById("dominoGrid");
const turnCountBadgeEl = document.getElementById("turnCountBadge");
const moveHistoryListEl = document.getElementById("moveHistoryList");

if (logoutBtn) logoutBtn.addEventListener("click", () => logout());

let gameMode = "bot"; // "bot" | "pvp" | "online"
let playerCount = 2;
let state = createInitialState("bot", 2);
const botMemory = createBotMemory();

let resolveTimer = null;
let botTimer = null;

function clearTimers() {
  if (resolveTimer) {
    clearTimeout(resolveTimer);
    resolveTimer = null;
  }
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "concentration",
  anchorEl: modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    clearTimers();
    botMemory.reset();
    gameMode = "online";
    playerCount = 2;
    if (!room.state) {
      state = createInitialState("pvp", 2);
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged, phaseChanged }) {
    if (room.state && versionChanged) {
      clearTimers();
      state = room.state;
      renderAll();
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      clearTimers();
      state = createInitialState("pvp", 2, online.getFirstSeat() - 1);
      renderAll();
      online.pushState(state);
    } else if (phaseChanged && room.phase === "setup" && !room.state) {
      clearTimers();
      state = createInitialState("pvp", 2);
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    clearTimers();
    if (gameMode === "online") {
      state = createInitialState("pvp", playerCount);
      renderAll();
    }
  },
});

function playerLabel(playerId) {
  if (isOnlineMode()) {
    const seat = online.getSeat();
    if (seat) {
      return playerId === seat ? `Bạn (P${playerId})` : `Đối thủ (P${playerId})`;
    }
    return `Người chơi ${playerId}`;
  }
  if (state.mode === "bot") {
    return playerId === 1 ? "Bạn" : "Bot Trí Nhớ";
  }
  return `Người chơi ${playerId}`;
}

function isMyTurn() {
  if (state.phase === "finished" || state.phase === "resolving") return false;
  if (isOnlineMode()) {
    if (!online.isReady()) return false;
    return state.players[state.currentPlayerIndex]?.id === online.getSeat();
  }
  const active = state.players[state.currentPlayerIndex];
  if (!active || active.isBot) return false;
  return true;
}

async function pushOnlineIfActive() {
  if (online.isActive() && online.isReady()) {
    await online.pushState(state);
    if (state.phase === "finished" && online.getRoom()?.phase === "playing") {
      const winnerSeat = state.winnerIds.length === 1 ? state.winnerIds[0] : 0;
      await online.reportFinish(winnerSeat);
    }
  }
}

function observeRevealedForBot(curState) {
  if (curState.mode !== "bot") return;
  for (const idx of curState.revealedIndices) {
    const slot = curState.board[idx];
    if (slot && !slot.collected) {
      botMemory.observe(idx, slot.tile);
    }
  }
}

function schedulePairResolution() {
  if (state.phase !== "resolving") return;
  const delay = state.lastPairMatch ? 650 : 900;

  resolveTimer = setTimeout(() => {
    resolveTimer = null;
    if (state.phase !== "resolving") return;
    state = resolveRevealedPair(state);
    botMemory.pruneCollected(state.board);
    renderAll();
    pushOnlineIfActive();
    maybeTriggerBotTurn();
  }, delay);
}

function handleSlotClick(slotIndex) {
  if (!isMyTurn()) return;
  if (state.phase !== "pick_first" && state.phase !== "pick_second") return;

  const next = flipBoardTile(state, slotIndex);
  if (next === state) return;
  state = next;
  observeRevealedForBot(state);
  renderAll();
  pushOnlineIfActive();

  if (state.phase === "resolving") {
    schedulePairResolution();
  }
}

function maybeTriggerBotTurn() {
  if (isOnlineMode() || state.mode !== "bot" || state.phase === "finished") return;
  const active = state.players[state.currentPlayerIndex];
  if (!active || !active.isBot) return;

  if (state.phase === "pick_first") {
    botTimer = setTimeout(() => {
      botTimer = null;
      if (state.phase !== "pick_first") return;
      const idx1 = botMemory.chooseFirstPick(state);
      if (idx1 === null) return;
      state = flipBoardTile(state, idx1);
      observeRevealedForBot(state);
      renderAll();

      botTimer = setTimeout(() => {
        botTimer = null;
        if (state.phase !== "pick_second") return;
        const idx2 = botMemory.chooseSecondPick(state);
        if (idx2 === null) return;
        state = flipBoardTile(state, idx2);
        observeRevealedForBot(state);
        renderAll();

        if (state.phase === "resolving") {
          schedulePairResolution();
        }
      }, 560);
    }, 520);
  }
}

function getResponsiveDominoSize() {
  return window.innerWidth < 640 ? 18 : 28;
}

function renderStatus() {
  modeBotBtn.classList.toggle("active", gameMode === "bot");
  modePvpBtn.classList.toggle("active", gameMode === "pvp");
  modeOnlineBtn.classList.toggle("active", gameMode === "online");

  playerCountGroup.hidden = gameMode !== "pvp";
  countBtns.forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.count) === playerCount);
  });

  const remaining = getRemainingCount(state);
  remainingTilesEl.textContent = String(remaining);

  const active = state.players[state.currentPlayerIndex];

  if (isOnlineMode() && !online.isReady()) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse shrink-0";
    turnTitleEl.textContent = "Đang chờ đủ 2 người chơi...";
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-gold truncate";
    turnSubtitleEl.textContent = "Ghép ngẫu nhiên, tạo mã hoặc nhập mã phòng để bắt đầu.";
  } else if (state.phase === "finished") {
    const winners = state.winnerIds.map((id) => playerLabel(id));
    const humanWon = isOnlineMode()
      ? state.winnerIds.includes(online.getSeat())
      : state.mode === "bot"
        ? state.winnerIds.includes(1)
        : true;

    turnDotEl.className = `w-3 h-3 rounded-full shrink-0 ${humanWon ? "bg-gold" : "bg-tai"}`;
    turnTitleEl.textContent =
      winners.length > 1
        ? `HÒA ĐIỂM: ${winners.join(" & ").toUpperCase()}`
        : `${winners[0].toUpperCase()} THẮNG!`;
    turnTitleEl.className = `font-display font-extrabold text-sm sm:text-base truncate ${
      !humanWon ? "text-dark-tertiary" : "text-gold"
    }`;
    turnSubtitleEl.textContent = "Tất cả 28 quân Domino đã được thu thập hết!";
  } else if (active.isBot) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-ping shrink-0";
    turnTitleEl.textContent = "Lượt của Bot Trí Nhớ...";
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-amber-300 truncate";
    turnSubtitleEl.textContent =
      state.phase === "resolving"
        ? state.lastPairMatch
          ? "Bot tìm được cặp tổng 12 và được đi tiếp!"
          : "Tổng khác 12 — hai quân sắp úp lại."
        : "Bot đang dò trí nhớ và lật quân...";
  } else if (isOnlineMode()) {
    const myTurn = active.id === online.getSeat();
    turnDotEl.className = `w-3 h-3 rounded-full shrink-0 ${myTurn ? "bg-emerald-400" : "bg-sky-400"} animate-pulse`;
    turnTitleEl.textContent = myTurn ? "Lượt của bạn" : "Lượt của đối thủ";
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-gold truncate";
    turnSubtitleEl.textContent = myTurn
      ? state.phase === "pick_second"
        ? "Chọn quân thứ 2 sao cho tổng chấm bằng 12."
        : "Chọn 2 quân úp bất kỳ trên lưới 4×7."
      : "Vui lòng chờ đối thủ lật quân.";
  } else {
    const actor = playerLabel(active.id);
    turnDotEl.className = `w-3 h-3 rounded-full shrink-0 ${active.id === 1 ? "bg-emerald-400" : "bg-sky-400"} animate-pulse`;
    turnTitleEl.textContent = `Lượt của ${actor}`;
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-gold truncate";
    turnSubtitleEl.textContent =
      state.phase === "pick_second"
        ? "Chọn quân thứ 2 sao cho tổng chấm bằng 12."
        : "Lật 2 quân Domino úp có tổng số chấm bằng 12.";
  }

  // Pair status badge above the 4x7 grid
  if (state.revealedIndices.length === 1) {
    const t1 = state.board[state.revealedIndices[0]].tile;
    const p1 = tilePips(t1);
    const need = TARGET_SUM - p1;
    pairStatusBadgeEl.className = "text-xs font-mono font-bold text-gold";
    pairStatusBadgeEl.textContent = `[${t1.a}|${t1.b}] = ${p1} chấm • Cần ${need} chấm`;
  } else if (state.revealedIndices.length === 2) {
    const t1 = state.board[state.revealedIndices[0]].tile;
    const t2 = state.board[state.revealedIndices[1]].tile;
    const sum = tilePips(t1) + tilePips(t2);
    if (sum === TARGET_SUM) {
      pairStatusBadgeEl.className = "text-xs font-mono font-bold text-emerald-300";
      pairStatusBadgeEl.textContent = `[${t1.a}|${t1.b}] + [${t2.a}|${t2.b}] = 12 ✓ Thu thập!`;
    } else {
      pairStatusBadgeEl.className = "text-xs font-mono font-bold text-rose-300";
      pairStatusBadgeEl.textContent = `[${t1.a}|${t1.b}] + [${t2.a}|${t2.b}] = ${sum} ≠ 12`;
    }
  } else {
    pairStatusBadgeEl.className = "text-xs font-mono text-emerald-100/75";
    pairStatusBadgeEl.textContent = state.lastEvent
      ? `Vừa rồi: ${playerLabel(state.lastEvent.playerId)} ${state.lastEvent.matched ? "ăn +2!" : "trượt"}`
      : "Chưa lật quân nào";
  }
}

function renderScoreboard() {
  const isFinished = state.phase === "finished";
  scoreboardEl.className = `grid gap-2.5 ${
    state.players.length <= 2
      ? "grid-cols-2"
      : state.players.length === 3
        ? "grid-cols-3"
        : "grid-cols-2 sm:grid-cols-4"
  }`;

  scoreboardEl.innerHTML = state.players
    .map((p, idx) => {
      const isActive = !isFinished && idx === state.currentPlayerIndex;
      const isWinner = isFinished && state.winnerIds.includes(p.id);
      const pairs = p.collectedTiles.length / 2;

      return `
        <div class="score-card vip-card p-3 space-y-1 ${isActive ? "active-turn" : ""} ${isWinner ? "winner-card" : ""}">
          <div class="flex items-center justify-between gap-1.5">
            <span class="font-display font-bold text-xs sm:text-sm text-dark-on-surface truncate">${playerLabel(p.id)}</span>
            ${
              isWinner
                ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300 text-[10px] font-bold">THẮNG</span>`
                : isActive
                  ? `<span class="w-2 h-2 rounded-full bg-gold animate-pulse shrink-0"></span>`
                  : ""
            }
          </div>
          <div class="flex items-baseline justify-between">
            <span class="font-mono font-extrabold text-base sm:text-lg text-gold">${p.collectedTiles.length} <span class="text-[11px] font-normal text-dark-on-surface-variant">quân</span></span>
            <span class="font-mono text-[11px] text-dark-on-surface-variant">${pairs} đôi</span>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderGrid() {
  const size = getResponsiveDominoSize();
  const canPick = isMyTurn() && (state.phase === "pick_first" || state.phase === "pick_second");
  const w = size + 4;
  const h = size * 2 + 6;

  dominoGridEl.innerHTML = "";

  state.board.forEach((slot) => {
    if (slot.collected) {
      const empty = document.createElement("div");
      empty.className = "collected-slot";
      empty.style.width = `${w}px`;
      empty.style.height = `${h}px`;
      empty.innerHTML = `<span class="text-[10px] font-mono text-emerald-200/45">P${slot.collectedBy}</span>`;
      dominoGridEl.appendChild(empty);
      return;
    }

    const isRevealed = state.revealedIndices.includes(slot.index);
    const clickable = canPick && !isRevealed;
    const isMatched = state.phase === "resolving" && isRevealed && state.lastPairMatch === true;
    const isMismatch = state.phase === "resolving" && isRevealed && state.lastPairMatch === false;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = [
      "grid-slot-btn",
      clickable ? "interactive" : "",
      isMatched ? "matched-glow" : "",
      isMismatch ? "mismatch-glow" : "",
    ]
      .filter(Boolean)
      .join(" ");
    btn.disabled = !clickable;
    btn.setAttribute("aria-label", `Ô ${slot.index + 1}`);

    btn.innerHTML = renderDominoHtml(slot.tile, {
      orientation: "vertical",
      faceDown: !isRevealed,
      size,
      playable: clickable,
      highlight: isRevealed && !isMismatch,
    });

    if (clickable) {
      btn.addEventListener("click", () => handleSlotClick(slot.index));
    }
    dominoGridEl.appendChild(btn);
  });
}

function renderHistory() {
  turnCountBadgeEl.textContent = `${state.turnCount} lượt`;
  if (state.moveHistory.length === 0) {
    moveHistoryListEl.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có lượt lật nào.</div>`;
    return;
  }

  moveHistoryListEl.innerHTML = state.moveHistory
    .map((m) => {
      const actor = playerLabel(m.playerId);
      const badgeClass = m.matched
        ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/40"
        : "bg-amber-500/15 text-amber-200 border-amber-400/30";
      return `
        <div class="px-3 py-2 rounded-xl bg-dark-surface-container-low border border-gold/15 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-mono text-[11px] text-dark-on-surface-variant">#${m.turn}</span>
            <span class="px-2 py-0.5 rounded-full border text-[11px] font-bold shrink-0 ${badgeClass}">${actor}</span>
            <span class="text-dark-on-surface truncate">${m.text}</span>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderStatus();
  renderScoreboard();
  renderGrid();
  renderHistory();
}

function resetGame(newMode = gameMode, newCount = playerCount) {
  clearTimers();
  botMemory.reset();
  gameMode = newMode;
  playerCount = newMode === "pvp" ? newCount : 2;
  const engineMode = newMode === "online" ? "pvp" : newMode;
  state = createInitialState(engineMode, playerCount);
  renderAll();
  if (online.isActive() && online.isReady()) {
    online.pushState(state);
  } else {
    maybeTriggerBotTurn();
  }
}

// Event listeners
modeBotBtn.addEventListener("click", () => {
  online.hide();
  resetGame("bot", 2);
});
modePvpBtn.addEventListener("click", () => {
  online.hide();
  resetGame("pvp", playerCount);
});
modeOnlineBtn.addEventListener("click", () => {
  clearTimers();
  botMemory.reset();
  gameMode = "online";
  playerCount = 2;
  state = createInitialState("pvp", 2);
  online.show();
  renderAll();
});

countBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const count = Number(btn.dataset.count) || 2;
    resetGame("pvp", count);
  });
});

resetBtn.addEventListener("click", () => {
  if (online.isActive()) {
    online.requestRematch();
    return;
  }
  resetGame(gameMode, playerCount);
});

rulesBtn.addEventListener("click", () => {
  rulesModal.hidden = false;
});
closeRulesBtn.addEventListener("click", () => {
  rulesModal.hidden = true;
});
closeRulesFooterBtn.addEventListener("click", () => {
  rulesModal.hidden = true;
});
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) rulesModal.hidden = true;
});

window.addEventListener("resize", () => {
  renderGrid();
});

async function init() {
  if (online.autoJoinFromUrl()) {
    gameMode = "online";
    playerCount = 2;
  }
  renderAll();
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (userNameEl) userNameEl.textContent = me.username;
    if (balanceEl) balanceEl.textContent = formatCoins(me.balance);
    if (adminLinkEl) adminLinkEl.hidden = me.role !== "admin";
  } catch {
    // Allow local UI rendering even if auth endpoint is unreachable
  }
}

init();
