import { formatCoins, logout, requireSession } from "/shared/api.js";
import { createOnlineRoom } from "/shared/online-room.js";
import { chooseBestMove } from "./ai.js";
import {
  GRID_SIZE,
  PLAYER_1,
  PLAYER_2,
  applyMove,
  createInitialState,
  getPlayerStats,
  getValidTargets,
} from "./engine.js";

const els = {
  balance: document.getElementById("balance"),
  adminLink: document.getElementById("adminLink"),
  userName: document.getElementById("userName"),
  logoutBtn: document.getElementById("logoutBtn"),

  boardGrid: document.getElementById("boardGrid"),
  turnBadge: document.getElementById("turnBadge"),
  turnDot: document.getElementById("turnDot"),
  turnText: document.getElementById("turnText"),
  moveCount: document.getElementById("moveCount"),
  statusBar: document.getElementById("statusBar"),

  resultBanner: document.getElementById("resultBanner"),
  resultTitle: document.getElementById("resultTitle"),
  resultDetail: document.getElementById("resultDetail"),
  playAgainBannerBtn: document.getElementById("playAgainBannerBtn"),

  modePvpBtn: document.getElementById("modePvpBtn"),
  modeOnlineBtn: document.getElementById("modeOnlineBtn"),
  modeBotBtn: document.getElementById("modeBotBtn"),
  resetBtn: document.getElementById("resetBtn"),

  p1Card: document.getElementById("p1Card"),
  p2Card: document.getElementById("p2Card"),
  p1Max: document.getElementById("p1Max"),
  p1Count: document.getElementById("p1Count"),
  p2Max: document.getElementById("p2Max"),
  p2Count: document.getElementById("p2Count"),
  p2Label: document.getElementById("p2Label"),

  rulesBtn: document.getElementById("rulesBtn"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  confirmRulesBtn: document.getElementById("confirmRulesBtn"),
};

let mode = "bot"; // "pvp" | "bot" | "online"
let state = createInitialState();
let botTimer = null;

function isOnlineMode() {
  return mode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "number-chain",
  anchorEl: els.modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    clearBotTimer();
    mode = "online";
    els.modePvpBtn.classList.remove("active");
    els.modeBotBtn.classList.remove("active");
    els.modeOnlineBtn.classList.add("active");
    if (!room.state) {
      state = createInitialState();
    }
    render();
  },
  onRoomUpdate(room, seat, { versionChanged }) {
    if (room.state && versionChanged) {
      state = room.state;
      render();
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createInitialState(online.getFirstSeat());
      render();
      online.pushState(state);
    } else if (!room.state && room.phase === "setup") {
      state = createInitialState(online.getFirstSeat());
      render();
    } else {
      render();
    }
  },
  onExitOnline() {
    if (mode === "online") {
      state = createInitialState();
      render();
    }
  },
});

function isBotTurn() {
  return mode === "bot" && !state.gameOver && state.currentPlayer === PLAYER_2;
}

function canLocalPlayerAct() {
  if (state.gameOver || isBotTurn()) return false;
  if (isOnlineMode()) {
    if (!online.isReady()) return false;
    return state.currentPlayer === online.getSeat();
  }
  return true;
}

function clearBotTimer() {
  if (botTimer !== null) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function playerLabel(player) {
  if (isOnlineMode() && online.isReady()) {
    const seat = online.getSeat();
    return player === seat ? `Bạn (P${player})` : `Đối thủ (P${player})`;
  }
  if (player === PLAYER_1) return "Người chơi 1";
  return mode === "bot" ? "Bot" : "Người chơi 2";
}

function resetGame() {
  if (online.isActive()) {
    online.requestRematch();
    return;
  }
  clearBotTimer();
  state = createInitialState();
  render();
}

function setMode(nextMode) {
  if (mode === nextMode) return;
  mode = nextMode;
  resetGame();
}

async function handleCellClick(r, c) {
  if (!canLocalPlayerAct()) return;

  const cell = state.board[r][c];
  const selected = state.selectedSource;

  // Check if clicking a valid target cell for the currently selected source
  if (selected) {
    const validTargets = getValidTargets(state.board, selected.r, selected.c);
    const isTarget = validTargets.some((t) => t.r === r && t.c === c);
    if (isTarget) {
      const next = applyMove(state, selected.r, selected.c, r, c);
      if (next) {
        state = next;
        render();
        if (online.isActive()) {
          await online.pushState(state);
          if (state.gameOver && state.winner !== null && online.isReady()) {
            await online.reportFinish(state.winner);
          }
        } else {
          scheduleBotIfNeeded();
        }
      }
      return;
    }
  }

  // Clicking own number: select or deselect
  if (cell && cell.owner === state.currentPlayer) {
    if (selected && selected.r === r && selected.c === c) {
      state.selectedSource = null;
      render();
      return;
    }
    const targets = getValidTargets(state.board, r, c);
    if (targets.length === 0) {
      state.selectedSource = null;
      render(`Số ${cell.value} không có ô trống xung quanh để đi tiếp. Hãy chọn số khác.`);
      return;
    }
    state.selectedSource = { r, c };
    render();
    return;
  }

  // Clicking elsewhere clears selection
  if (selected) {
    state.selectedSource = null;
    render();
  }
}

function scheduleBotIfNeeded() {
  clearBotTimer();
  if (!isBotTurn()) return;

  botTimer = setTimeout(() => {
    botTimer = null;
    if (!isBotTurn()) return;
    const move = chooseBestMove(state.board, PLAYER_2);
    if (!move) return;
    const next = applyMove(state, move.from.r, move.from.c, move.to.r, move.to.c);
    if (next) {
      state = next;
      render();
      if (isBotTurn()) {
        scheduleBotIfNeeded();
      }
    }
  }, 420);
}

function renderBoard() {
  const canAct = canLocalPlayerAct();
  const selected = canAct ? state.selectedSource : null;
  const validTargets = selected ? getValidTargets(state.board, selected.r, selected.c) : [];
  const targetSet = new Set(validTargets.map((t) => `${t.r},${t.c}`));
  const previewVal = selected && state.board[selected.r][selected.c]
    ? state.board[selected.r][selected.c].value + 1
    : null;

  els.boardGrid.innerHTML = "";
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = state.board[r][c];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cell-btn";
      btn.setAttribute("aria-label", `Hàng ${r + 1} cột ${c + 1}`);

      if (cell) {
        btn.classList.add(cell.owner === PLAYER_1 ? "cell-p1" : "cell-p2");
        btn.textContent = String(cell.value);

        if (canAct && cell.owner === state.currentPlayer) {
          btn.classList.add("cell-selectable");
        }
        if (selected && selected.r === r && selected.c === c) {
          btn.classList.add("cell-selected");
        }
      } else if (targetSet.has(`${r},${c}`)) {
        btn.classList.add("cell-target");
        if (state.currentPlayer === PLAYER_2) {
          btn.classList.add("cell-target-p2");
        }
        const span = document.createElement("span");
        span.className = "cell-preview";
        span.textContent = `+${previewVal}`;
        btn.appendChild(span);
      }

      if (state.lastMove && state.lastMove.to.r === r && state.lastMove.to.c === c) {
        btn.classList.add("cell-last-move");
      }

      btn.addEventListener("click", () => handleCellClick(r, c));
      els.boardGrid.appendChild(btn);
    }
  }
}

function render(customStatus = "") {
  const p1Stats = getPlayerStats(state.board, PLAYER_1);
  const p2Stats = getPlayerStats(state.board, PLAYER_2);

  els.p1Max.textContent = String(p1Stats.max);
  els.p1Count.textContent = String(p1Stats.count);
  els.p2Max.textContent = String(p2Stats.max);
  els.p2Count.textContent = String(p2Stats.count);
  els.p2Label.textContent =
    mode === "bot"
      ? "Bot (Ngọc)"
      : isOnlineMode() && online.isReady()
        ? online.getSeat() === 2
          ? "Người chơi 2 (Bạn)"
          : "Người chơi 2 (Đối thủ)"
        : "Người chơi 2";
  els.moveCount.textContent = String(state.moveCount);

  els.modePvpBtn.classList.toggle("active", mode === "pvp");
  els.modeBotBtn.classList.toggle("active", mode === "bot");
  els.modeOnlineBtn.classList.toggle("active", mode === "online");

  els.p1Card.classList.toggle("active-p1", !state.gameOver && state.currentPlayer === PLAYER_1);
  els.p2Card.classList.toggle("active-p2", !state.gameOver && state.currentPlayer === PLAYER_2);

  // Turn badge
  if (isOnlineMode() && !online.isReady()) {
    els.turnBadge.className = "px-3.5 py-1.5 rounded-full border border-gold/50 bg-dark-surface-container text-gold text-xs sm:text-sm font-bold inline-flex items-center gap-2";
    els.turnDot.className = "w-2.5 h-2.5 rounded-full bg-gold animate-pulse";
    els.turnText.textContent = "Chờ đủ 2 người chơi";
  } else if (state.gameOver) {
    els.turnBadge.className = "px-3.5 py-1.5 rounded-full border border-gold/60 bg-gold-container/60 text-on-gold-container text-xs sm:text-sm font-bold inline-flex items-center gap-2";
    els.turnDot.className = "w-2.5 h-2.5 rounded-full bg-gold";
    els.turnText.textContent = "Trận đấu kết thúc";
  } else if (state.currentPlayer === PLAYER_1) {
    els.turnBadge.className = "px-3.5 py-1.5 rounded-full border border-amber-400/60 bg-amber-500/15 text-amber-200 text-xs sm:text-sm font-bold inline-flex items-center gap-2";
    els.turnDot.className = "w-2.5 h-2.5 rounded-full bg-amber-400";
    els.turnText.textContent = `Lượt: ${playerLabel(PLAYER_1)}`;
  } else {
    els.turnBadge.className = "px-3.5 py-1.5 rounded-full border border-emerald-400/60 bg-emerald-500/15 text-emerald-200 text-xs sm:text-sm font-bold inline-flex items-center gap-2";
    els.turnDot.className = "w-2.5 h-2.5 rounded-full bg-emerald-400";
    els.turnText.textContent = `Lượt: ${playerLabel(PLAYER_2)}`;
  }

  // Status bar
  if (customStatus) {
    els.statusBar.textContent = customStatus;
  } else if (isOnlineMode() && !online.isReady()) {
    els.statusBar.textContent = "Đang chờ đủ 2 người chơi trong phòng để bắt đầu.";
  } else if (state.gameOver) {
    els.statusBar.textContent = "Ván đấu đã kết thúc. Bấm Chơi lại để bắt đầu ván mới.";
  } else if (isBotTurn()) {
    els.statusBar.textContent = "Bot đang tính toán nước đi...";
  } else if (isOnlineMode() && state.currentPlayer !== online.getSeat()) {
    els.statusBar.textContent = "Đang chờ đối thủ thực hiện nước đi...";
  } else if (state.passMessage) {
    els.statusBar.textContent = state.passMessage;
  } else if (state.selectedSource) {
    const val = state.board[state.selectedSource.r][state.selectedSource.c].value;
    els.statusBar.textContent = `Đã chọn số ${val}. Hãy bấm vào một ô sáng để đặt số ${val + 1}.`;
  } else {
    els.statusBar.textContent = `${playerLabel(state.currentPlayer)}: Chọn một số của bạn trên bàn cờ để đặt +1.`;
  }

  // End game banner
  if (state.gameOver) {
    els.resultBanner.hidden = false;
    if (state.winner === 0) {
      els.resultTitle.textContent = "HÒA NHAU!";
    } else {
      els.resultTitle.textContent = `${playerLabel(state.winner).toUpperCase()} CHIẾN THẮNG!`;
    }
    els.resultDetail.textContent = `Số lớn nhất: Người chơi 1 (${p1Stats.max}) vs ${playerLabel(PLAYER_2)} (${p2Stats.max})`;
  } else {
    els.resultBanner.hidden = true;
  }

  renderBoard();
}

function toggleRulesModal(show) {
  els.rulesModal.hidden = !show;
}

async function initAuth() {
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (els.userName) els.userName.textContent = me.username;
    if (els.balance) els.balance.textContent = formatCoins(me.balance);
    if (els.adminLink) els.adminLink.hidden = me.role !== "admin";
  } catch (err) {
    console.warn("Không thể tải thông tin phiên:", err);
  }
}

els.logoutBtn?.addEventListener("click", () => logout());
els.modePvpBtn.addEventListener("click", () => {
  online.hide();
  els.modeOnlineBtn.classList.remove("active");
  setMode("pvp");
});
els.modeBotBtn.addEventListener("click", () => {
  online.hide();
  els.modeOnlineBtn.classList.remove("active");
  setMode("bot");
});
els.modeOnlineBtn.addEventListener("click", () => {
  clearBotTimer();
  mode = "online";
  els.modePvpBtn.classList.remove("active");
  els.modeBotBtn.classList.remove("active");
  els.modeOnlineBtn.classList.add("active");
  online.show();
  state = createInitialState();
  render();
});
els.resetBtn.addEventListener("click", resetGame);
els.playAgainBannerBtn.addEventListener("click", resetGame);

els.rulesBtn.addEventListener("click", () => toggleRulesModal(true));
els.closeRulesBtn.addEventListener("click", () => toggleRulesModal(false));
els.confirmRulesBtn.addEventListener("click", () => toggleRulesModal(false));
els.rulesModal.addEventListener("click", (e) => {
  if (e.target === els.rulesModal) toggleRulesModal(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.rulesModal.hidden) {
    toggleRulesModal(false);
  }
});

function init() {
  if (online.autoJoinFromUrl()) {
    mode = "online";
    els.modePvpBtn.classList.remove("active");
    els.modeBotBtn.classList.remove("active");
    els.modeOnlineBtn.classList.add("active");
  }
  render();
  initAuth();
}

init();
