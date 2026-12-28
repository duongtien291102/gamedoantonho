import { formatCoins, logout, requireSession } from "/shared/api.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  applyMove,
  createInitialState,
  getIntactIndices,
  getRemainingCounts,
  getTotalRemaining,
} from "./engine.js";
import { chooseBotMove } from "./ai.js";

const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");

const modeBotBtn = document.getElementById("modeBotBtn");
const modePvpBtn = document.getElementById("modePvpBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const firstTurnBtn = document.getElementById("firstTurnBtn");
const resetBtn = document.getElementById("resetBtn");
const rulesBtn = document.getElementById("rulesBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const turnDotEl = document.getElementById("turnDot");
const turnTitleEl = document.getElementById("turnTitle");
const turnSubtitleEl = document.getElementById("turnSubtitle");
const remainingTotalEl = document.getElementById("remainingTotal");
const nimBoardEl = document.getElementById("nimBoard");
const selectionSummaryEl = document.getElementById("selectionSummary");
const clearSelectionBtn = document.getElementById("clearSelectionBtn");
const confirmMoveBtn = document.getElementById("confirmMoveBtn");
const confirmMoveLabelEl = document.getElementById("confirmMoveLabel");
const turnCountBadgeEl = document.getElementById("turnCountBadge");
const moveHistoryListEl = document.getElementById("moveHistoryList");

if (logoutBtn) logoutBtn.addEventListener("click", () => logout());

let gameMode = "bot"; // "bot" | "pvp" | "online"
let botFirst = false;
let state = createInitialState(gameMode, botFirst);
let selectedRow = null;
let selectedSticks = new Set();
let botThinking = false;
let botTimer = null;

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "nim",
  anchorEl: modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
    botThinking = false;
    gameMode = "online";
    clearSelection();
    if (!room.state) {
      state = createInitialState("pvp", false);
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged }) {
    if (room.state && versionChanged) {
      state = room.state;
      clearSelection();
      renderAll();
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createInitialState("pvp", false, online.getFirstSeat());
      clearSelection();
      renderAll();
      online.pushState(state);
    } else if (!room.state && room.phase === "setup") {
      state = createInitialState("pvp", false, online.getFirstSeat());
      clearSelection();
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    clearSelection();
    if (gameMode === "online") {
      state = createInitialState("pvp", false);
      renderAll();
    }
  },
});

// Slight organic tilt per stick for hand-drawn feel
const STICK_TILTS = [
  [-2.2],
  [-3.1, 1.4, -1.8],
  [2.1, -2.5, 0.9, -1.6, 2.7],
  [-1.9, 2.4, -0.8, 1.9, -2.7, 1.2, -1.5],
];

function playerLabel(playerNum) {
  if (isOnlineMode()) {
    const seat = online.getSeat();
    if (seat) {
      return playerNum === seat ? `Bạn (P${playerNum})` : `Đối thủ (P${playerNum})`;
    }
    return playerNum === 1 ? "Người chơi 1" : "Người chơi 2";
  }
  if (state.mode === "bot") {
    return playerNum === 1 ? "Bạn" : "Bot";
  }
  return playerNum === 1 ? "Người chơi 1" : "Người chơi 2";
}

function isHumanTurn() {
  if (state.winner !== null || botThinking) return false;
  if (isOnlineMode()) {
    if (!online.isReady()) return false;
    return state.currentPlayer === online.getSeat();
  }
  if (state.mode === "bot" && state.currentPlayer === 2) return false;
  return true;
}

function clearSelection() {
  selectedRow = null;
  selectedSticks.clear();
}

function createStickSvg(rowIndex, stickIndex) {
  const tilt = STICK_TILTS[rowIndex]?.[stickIndex] ?? 0;
  return `
    <svg class="stick-svg" viewBox="0 0 36 82" style="transform: rotate(${tilt}deg);" aria-hidden="true">
      <path class="stick-body" d="M 18 7 C 16.8 27, 19.2 53, 18 75" />
      <path class="stick-grain" d="M 17.5 18 Q 16.8 34 18.2 50" />
      <path class="stick-strike" d="M 4 56 Q 18 41 32 24" />
    </svg>
  `;
}

function renderBoard() {
  const counts = getRemainingCounts(state);
  const canInteract = isHumanTurn();

  nimBoardEl.innerHTML = "";

  state.rows.forEach((row, rowIndex) => {
    const remaining = counts[rowIndex];
    const isActiveRow = selectedRow === rowIndex;
    const isEmpty = remaining === 0;

    const rowEl = document.createElement("div");
    rowEl.className = [
      "nim-row rounded-2xl border px-3.5 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3",
      isActiveRow ? "active-row" : "border-gold/20 bg-dark-surface-container-lowest/70",
      isEmpty ? "empty-row" : "",
    ].join(" ");

    // Left: Row label + sticks
    const leftWrap = document.createElement("div");
    leftWrap.className = "flex items-center gap-3 sm:gap-5 flex-wrap";

    const labelBox = document.createElement("div");
    labelBox.className = "min-w-[74px]";
    labelBox.innerHTML = `
      <div class="font-display font-bold text-xs sm:text-sm text-gold">Hàng ${rowIndex + 1}</div>
      <div class="font-mono text-[11px] text-dark-on-surface-variant">${remaining}/${row.length} que</div>
    `;
    leftWrap.appendChild(labelBox);

    const sticksWrap = document.createElement("div");
    sticksWrap.className = "flex items-center gap-1.5 sm:gap-2.5 flex-wrap";

    row.forEach((intact, stickIndex) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const isSelected = isActiveRow && selectedSticks.has(stickIndex);
      btn.className = [
        "stick-btn",
        intact ? "" : "crossed",
        isSelected ? "selected" : "",
      ].join(" ");
      btn.disabled = !intact || !canInteract;
      btn.setAttribute(
        "aria-label",
        `Hàng ${rowIndex + 1}, que ${stickIndex + 1}${intact ? "" : " (đã gạch)"}`
      );
      btn.innerHTML = createStickSvg(rowIndex, stickIndex);

      if (intact && canInteract) {
        btn.addEventListener("click", () => handleStickClick(rowIndex, stickIndex));
      }
      sticksWrap.appendChild(btn);
    });

    leftWrap.appendChild(sticksWrap);
    rowEl.appendChild(leftWrap);

    // Right: Quick count buttons for this row
    const quickWrap = document.createElement("div");
    quickWrap.className = "flex items-center gap-1.5 flex-wrap sm:justify-end";

    if (remaining > 0 && canInteract) {
      const selectedCountInRow = isActiveRow ? selectedSticks.size : 0;
      for (let k = 1; k <= remaining; k++) {
        const qBtn = document.createElement("button");
        qBtn.type = "button";
        const isLastAll = k === remaining && remaining > 1;
        qBtn.className = [
          "quick-count-btn px-2.5 py-1 rounded-lg border border-gold/25 bg-dark-surface-container text-[11px] font-mono font-bold text-dark-on-surface hover:border-gold",
          selectedCountInRow === k ? "active" : "",
        ].join(" ");
        qBtn.textContent = isLastAll ? `Hết (${k})` : `${k}`;
        qBtn.title = `Chọn ${k} que ở Hàng ${rowIndex + 1}`;
        qBtn.addEventListener("click", () => handleQuickSelect(rowIndex, k));
        quickWrap.appendChild(qBtn);
      }
    } else if (isEmpty) {
      const doneTag = document.createElement("span");
      doneTag.className = "text-[11px] font-mono text-dark-on-surface-variant px-2";
      doneTag.textContent = "Đã hết";
      quickWrap.appendChild(doneTag);
    }

    rowEl.appendChild(quickWrap);
    nimBoardEl.appendChild(rowEl);
  });
}

function renderStatus() {
  const total = getTotalRemaining(state);
  remainingTotalEl.textContent = String(total);

  modeBotBtn.classList.toggle("active", gameMode === "bot");
  modePvpBtn.classList.toggle("active", gameMode === "pvp");
  modeOnlineBtn.classList.toggle("active", gameMode === "online");
  firstTurnBtn.hidden = gameMode !== "bot";
  firstTurnBtn.textContent = botFirst ? "Bot đi trước" : "Bạn đi trước";

  if (isOnlineMode() && !online.isReady()) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    turnTitleEl.textContent = "Đang chờ đủ 2 người chơi...";
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-gold";
    turnSubtitleEl.textContent = "Ghép ngẫu nhiên, tạo phòng hoặc nhập mã phòng để bắt đầu.";
  } else if (state.winner !== null) {
    const winnerName = playerLabel(state.winner);
    const loserName = playerLabel(state.loser);
    const humanWon = isOnlineMode()
      ? state.winner === online.getSeat()
      : state.mode === "bot"
        ? state.winner === 1
        : true;

    turnDotEl.className = `w-3 h-3 rounded-full ${humanWon ? "bg-gold" : "bg-tai"}`;
    turnTitleEl.textContent = isOnlineMode()
      ? state.winner === online.getSeat()
        ? "BẠN THẮNG!"
        : "ĐỐI THỦ THẮNG!"
      : state.mode === "bot"
        ? state.winner === 1
          ? "BẠN THẮNG!"
          : "BOT THẮNG!"
        : `${winnerName.toUpperCase()} THẮNG!`;
    turnTitleEl.className = `font-display font-extrabold text-sm sm:text-base ${
      (!humanWon && (state.mode === "bot" || isOnlineMode())) ? "text-dark-tertiary" : "text-gold"
    }`;
    turnSubtitleEl.textContent = `${loserName} đã phải gạch que cuối cùng nên thua cuộc.`;
  } else if (botThinking) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-ping";
    turnTitleEl.textContent = "Bot đang tính nước đi...";
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-amber-300";
    turnSubtitleEl.textContent = "Bot đang tính Nim-sum tối ưu.";
  } else if (isOnlineMode()) {
    const isMyTurn = state.currentPlayer === online.getSeat();
    turnDotEl.className = `w-3 h-3 rounded-full ${isMyTurn ? "bg-emerald-400" : "bg-sky-400"} animate-pulse`;
    turnTitleEl.textContent = isMyTurn ? "Lượt của bạn" : "Lượt của đối thủ";
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-gold";
    turnSubtitleEl.textContent = isMyTurn
      ? "Chọn ít nhất 1 que trong 1 hàng rồi bấm Gạch que."
      : "Vui lòng chờ đối thủ gạch que.";
  } else {
    const actor = playerLabel(state.currentPlayer);
    const isP1 = state.currentPlayer === 1;
    turnDotEl.className = `w-3 h-3 rounded-full ${isP1 ? "bg-emerald-400" : "bg-sky-400"} animate-pulse`;
    turnTitleEl.textContent = state.mode === "bot" ? "Lượt của bạn" : `Lượt của ${actor}`;
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-gold";
    turnSubtitleEl.textContent = "Chọn ít nhất 1 que trong 1 hàng rồi bấm Gạch que.";
  }

  // Selection action bar
  const count = selectedSticks.size;
  if (isOnlineMode() && !online.isReady()) {
    selectionSummaryEl.textContent = "Đang chờ đủ 2 người chơi trong phòng.";
    clearSelectionBtn.disabled = true;
    confirmMoveBtn.disabled = true;
    confirmMoveLabelEl.textContent = "Gạch que";
  } else if (state.winner !== null) {
    selectionSummaryEl.textContent = "Ván đấu đã kết thúc. Bấm Chơi lại để bắt đầu ván mới.";
    clearSelectionBtn.disabled = true;
    confirmMoveBtn.disabled = true;
    confirmMoveLabelEl.textContent = "Gạch que";
  } else if (botThinking) {
    selectionSummaryEl.textContent = "Đang chờ Bot đi...";
    clearSelectionBtn.disabled = true;
    confirmMoveBtn.disabled = true;
    confirmMoveLabelEl.textContent = "Gạch que";
  } else if (isOnlineMode() && state.currentPlayer !== online.getSeat()) {
    selectionSummaryEl.textContent = "Đang chờ đối thủ thực hiện nước đi...";
    clearSelectionBtn.disabled = true;
    confirmMoveBtn.disabled = true;
    confirmMoveLabelEl.textContent = "Gạch que";
  } else if (selectedRow !== null && count > 0) {
    selectionSummaryEl.innerHTML = `Đang chọn <strong class="text-gold">${count} que</strong> ở <strong class="text-gold">Hàng ${selectedRow + 1}</strong>`;
    clearSelectionBtn.disabled = false;
    confirmMoveBtn.disabled = false;
    confirmMoveLabelEl.textContent = `Gạch ${count} que`;
  } else {
    selectionSummaryEl.textContent = "Chưa chọn que nào.";
    clearSelectionBtn.disabled = true;
    confirmMoveBtn.disabled = true;
    confirmMoveLabelEl.textContent = "Gạch que";
  }
}

function renderHistory() {
  turnCountBadgeEl.textContent = `${state.turnCount} lượt`;
  if (state.moveHistory.length === 0) {
    moveHistoryListEl.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có nước đi nào.</div>`;
    return;
  }

  moveHistoryListEl.innerHTML = state.moveHistory
    .map((m) => {
      const actor = playerLabel(m.player);
      const badgeColor =
        m.player === 1
          ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/40"
          : "bg-amber-500/20 text-amber-300 border-amber-400/40";
      const loseTag =
        m.remainingAfter === 0
          ? `<span class="ml-1.5 px-1.5 py-0.5 rounded bg-tai/25 text-dark-error font-bold text-[10px]">Que cuối</span>`
          : "";
      return `
        <div class="px-3 py-2 rounded-xl bg-dark-surface-container-low border border-gold/15 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-mono text-[11px] text-dark-on-surface-variant">#${m.turn}</span>
            <span class="px-2 py-0.5 rounded-full border text-[11px] font-bold ${badgeColor}">${actor}</span>
            <span class="text-dark-on-surface truncate">gạch <strong>${m.count}</strong> que (Hàng ${m.rowIndex + 1})${loseTag}</span>
          </div>
          <span class="font-mono text-[11px] text-dark-on-surface-variant shrink-0">còn ${m.remainingAfter}</span>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderStatus();
  renderBoard();
  renderHistory();
}

function handleStickClick(rowIndex, stickIndex) {
  if (!isHumanTurn()) return;
  if (selectedRow !== rowIndex) {
    selectedRow = rowIndex;
    selectedSticks.clear();
  }
  if (selectedSticks.has(stickIndex)) {
    selectedSticks.delete(stickIndex);
    if (selectedSticks.size === 0) selectedRow = null;
  } else {
    selectedSticks.add(stickIndex);
  }
  renderAll();
}

function handleQuickSelect(rowIndex, count) {
  if (!isHumanTurn()) return;
  const intactIndices = getIntactIndices(state, rowIndex);
  if (count <= 0 || count > intactIndices.length) return;

  selectedRow = rowIndex;
  selectedSticks = new Set(intactIndices.slice(0, count));
  renderAll();
}

async function commitHumanMove() {
  if (!isHumanTurn() || selectedRow === null || selectedSticks.size === 0) return;

  state = applyMove(state, selectedRow, Array.from(selectedSticks));
  clearSelection();
  renderAll();

  if (online.isActive()) {
    await online.pushState(state);
    if (state.winner !== null && online.isReady()) {
      await online.reportFinish(state.winner);
    }
  } else {
    maybeTriggerBotTurn();
  }
}

function maybeTriggerBotTurn() {
  if (state.mode !== "bot" || state.winner !== null || state.currentPlayer !== 2) {
    return;
  }

  botThinking = true;
  renderAll();

  botTimer = setTimeout(() => {
    botTimer = null;
    if (state.winner !== null) {
      botThinking = false;
      renderAll();
      return;
    }

    const counts = getRemainingCounts(state);
    const move = chooseBotMove(counts);
    if (move) {
      const intact = getIntactIndices(state, move.rowIndex);
      const chosenSticks = intact.slice(0, move.count);
      state = applyMove(state, move.rowIndex, chosenSticks);
    }
    botThinking = false;
    renderAll();
  }, 480);
}

function resetGame(newMode = gameMode, newBotFirst = botFirst) {
  if (online.isActive()) {
    online.requestRematch();
    return;
  }
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  botThinking = false;
  gameMode = newMode;
  botFirst = newBotFirst;
  clearSelection();
  const engineMode = newMode === "online" ? "pvp" : newMode;
  state = createInitialState(engineMode, botFirst);
  renderAll();
  maybeTriggerBotTurn();
}

// Event listeners
modeBotBtn.addEventListener("click", () => {
  online.hide();
  modeOnlineBtn.classList.remove("active");
  resetGame("bot", botFirst);
});
modePvpBtn.addEventListener("click", () => {
  online.hide();
  modeOnlineBtn.classList.remove("active");
  resetGame("pvp", botFirst);
});
modeOnlineBtn.addEventListener("click", () => {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  botThinking = false;
  gameMode = "online";
  modeBotBtn.classList.remove("active");
  modePvpBtn.classList.remove("active");
  modeOnlineBtn.classList.add("active");
  clearSelection();
  state = createInitialState("pvp", false);
  online.show();
  renderAll();
});
firstTurnBtn.addEventListener("click", () => resetGame("bot", !botFirst));
resetBtn.addEventListener("click", () => resetGame(gameMode, botFirst));

clearSelectionBtn.addEventListener("click", () => {
  clearSelection();
  renderAll();
});

confirmMoveBtn.addEventListener("click", commitHumanMove);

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

// Init auth bar + game
async function init() {
  if (online.autoJoinFromUrl()) {
    gameMode = "online";
    modeBotBtn.classList.remove("active");
    modePvpBtn.classList.remove("active");
    modeOnlineBtn.classList.add("active");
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
