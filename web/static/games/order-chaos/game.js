import { requireSession, logout, formatCoins } from "/shared/api.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  ROLES,
  SYMBOLS,
  TOTAL_CELLS,
  applyMove,
  createInitialState,
  formatCoord,
} from "./engine.js";
import { chooseBestMove } from "./ai.js";

const els = {
  balance: document.getElementById("balance"),
  adminLink: document.getElementById("adminLink"),
  userName: document.getElementById("userName"),
  logoutBtn: document.getElementById("logoutBtn"),

  modePvpBtn: document.getElementById("modePvpBtn"),
  modeOnlineBtn: document.getElementById("modeOnlineBtn"),
  modeBotBtn: document.getElementById("modeBotBtn"),
  botRoleGroup: document.getElementById("botRoleGroup"),
  roleOrderBtn: document.getElementById("roleOrderBtn"),
  roleChaosBtn: document.getElementById("roleChaosBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  resetBtn: document.getElementById("resetBtn"),

  orderCard: document.getElementById("orderCard"),
  chaosCard: document.getElementById("chaosCard"),
  orderBadge: document.getElementById("orderBadge"),
  chaosBadge: document.getElementById("chaosBadge"),
  chaosPlayerLabel: document.getElementById("chaosPlayerLabel"),
  moveCounter: document.getElementById("moveCounter"),
  turnStatusText: document.getElementById("turnStatusText"),

  selectXBtn: document.getElementById("selectXBtn"),
  selectOBtn: document.getElementById("selectOBtn"),
  resultBanner: document.getElementById("resultBanner"),
  resultTitle: document.getElementById("resultTitle"),
  resultSubtitle: document.getElementById("resultSubtitle"),
  boardGrid: document.getElementById("boardGrid"),

  statX: document.getElementById("statX"),
  statO: document.getElementById("statO"),
  statEmpty: document.getElementById("statEmpty"),
  historyCount: document.getElementById("historyCount"),
  historyList: document.getElementById("historyList"),

  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  confirmRulesBtn: document.getElementById("confirmRulesBtn"),
};

let gameState = createInitialState();
let gameMode = "pvp"; // "pvp" | "bot" | "online"
let humanRoleInBot = ROLES.ORDER; // ROLES.ORDER | ROLES.CHAOS
let selectedSymbol = SYMBOLS.X;
let botTimer = null;
let isBotThinking = false;

const online = createOnlineRoom({
  gameId: "order-chaos",
  anchorEl: els.modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(seat, room) {
    gameMode = "online";
    els.modePvpBtn.classList.remove("active");
    els.modeBotBtn.classList.remove("active");
    els.modeOnlineBtn.classList.add("active");
    els.botRoleGroup.hidden = true;
    clearBotTimer();
    gameState = room?.state ? room.state : createInitialState();
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged }) {
    if (room.state && versionChanged) {
      gameState = room.state;
      renderAll();
      if (online.isActive() && room.phase === "playing" && gameState.winner) {
        const winnerSeat = gameState.winner === ROLES.ORDER ? 1 : 2;
        online.reportFinish(winnerSeat);
      }
    } else if (online.isActive() && room.phase === "playing" && !room.state) {
      const firstSeat = online.getFirstSeat();
      gameState = createInitialState();
      gameState.turn = firstSeat === 2 ? ROLES.CHAOS : ROLES.ORDER;
      renderAll();
      if (seat === 1) {
        online.pushState(gameState);
      }
    } else {
      if (!room.state && room.phase === "setup" && (gameState.moveCount > 0 || gameState.winner)) {
        gameState = createInitialState();
      }
      renderAll();
    }
  },
  onExitOnline() {
    if (gameMode === "online") {
      setMode("pvp");
    }
  },
});

function isOnlineTurn() {
  if (!online.isActive()) return true;
  if (!online.isReady()) return false;
  const myRole = online.getSeat() === 1 ? ROLES.ORDER : ROLES.CHAOS;
  return gameState.turn === myRole;
}

function getBotRole() {
  return humanRoleInBot === ROLES.ORDER ? ROLES.CHAOS : ROLES.ORDER;
}

function isBotTurn() {
  return gameMode === "bot" && !gameState.winner && gameState.turn === getBotRole();
}

function clearBotTimer() {
  if (botTimer !== null) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  isBotThinking = false;
}

function setSymbol(sym) {
  selectedSymbol = sym;
  const isX = sym === SYMBOLS.X;
  els.selectXBtn.classList.toggle("active", isX);
  els.selectXBtn.setAttribute("aria-pressed", String(isX));
  els.selectOBtn.classList.toggle("active", !isX);
  els.selectOBtn.setAttribute("aria-pressed", String(!isX));
  renderBoard();
}

function resetGame() {
  clearBotTimer();
  gameState = createInitialState();
  renderAll();
  if (online.isActive() && online.isReady()) {
    online.pushState(gameState);
  }
  maybeTriggerBotMove();
}

function setMode(mode) {
  if (mode === "online") {
    if (gameMode === "online") {
      online.show();
      return;
    }
    gameMode = "online";
    els.modePvpBtn.classList.remove("active");
    els.modeBotBtn.classList.remove("active");
    els.modeOnlineBtn.classList.add("active");
    els.botRoleGroup.hidden = true;
    clearBotTimer();
    gameState = createInitialState();
    online.show();
    renderAll();
    return;
  }

  if (gameMode === mode && !online.isActive()) return;
  gameMode = mode;
  els.modePvpBtn.classList.toggle("active", mode === "pvp");
  els.modeBotBtn.classList.toggle("active", mode === "bot");
  els.modeOnlineBtn.classList.remove("active");
  els.botRoleGroup.hidden = mode !== "bot";
  online.hide();
  resetGame();
}

function setHumanRole(role) {
  humanRoleInBot = role;
  els.roleOrderBtn.classList.toggle("active", role === ROLES.ORDER);
  els.roleChaosBtn.classList.toggle("active", role === ROLES.CHAOS);
  resetGame();
}

async function handleCellClick(index) {
  if (gameState.winner || isBotThinking || isBotTurn()) return;
  if (online.isActive() && !isOnlineTurn()) return;
  if (gameState.board[index] !== null) return;

  gameState = applyMove(gameState, index, selectedSymbol);
  renderAll();
  if (online.isActive()) {
    if (online.isReady()) {
      await online.pushState(gameState);
      if (gameState.winner) {
        const winnerSeat = gameState.winner === ROLES.ORDER ? 1 : 2;
        await online.reportFinish(winnerSeat);
      }
    }
    return;
  }
  maybeTriggerBotMove();
}

function maybeTriggerBotMove() {
  if (!isBotTurn()) return;
  isBotThinking = true;
  renderStatus();

  botTimer = setTimeout(() => {
    botTimer = null;
    if (gameState.winner) {
      isBotThinking = false;
      return;
    }
    const move = chooseBestMove(gameState, getBotRole());
    isBotThinking = false;
    if (move) {
      gameState = applyMove(gameState, move.index, move.symbol);
      renderAll();
    }
  }, 280);
}

function renderBoard() {
  const winSet = new Set(gameState.winningCells);
  const lastIdx = gameState.lastMove ? gameState.lastMove.index : -1;
  const boardLocked =
    Boolean(gameState.winner) ||
    isBotThinking ||
    isBotTurn() ||
    (online.isActive() && !isOnlineTurn());

  els.boardGrid.innerHTML = "";

  for (let i = 0; i < TOTAL_CELLS; i++) {
    const val = gameState.board[i];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cell-btn";
    btn.setAttribute("role", "gridcell");
    btn.setAttribute("aria-label", `Ô ${formatCoord(i)}${val ? `, quân ${val}` : ", trống"}`);

    if (val === SYMBOLS.X) {
      btn.textContent = "X";
      btn.classList.add("cell-x");
      btn.disabled = true;
    } else if (val === SYMBOLS.O) {
      btn.textContent = "O";
      btn.classList.add("cell-o");
      btn.disabled = true;
    } else {
      btn.classList.add("empty-cell");
      btn.dataset.preview = selectedSymbol;
      btn.disabled = boardLocked;
      btn.addEventListener("click", () => handleCellClick(i));
    }

    if (i === lastIdx) {
      btn.classList.add("last-move");
    }
    if (winSet.has(i)) {
      btn.classList.add("winning-cell");
    }

    els.boardGrid.appendChild(btn);
  }
}

function renderStatus() {
  els.moveCounter.textContent = `${gameState.moveCount} / ${TOTAL_CELLS}`;

  // Labels for PvP vs Bot vs Online
  if (gameMode === "bot") {
    els.chaosPlayerLabel.textContent =
      humanRoleInBot === ROLES.CHAOS ? "Bạn" : "Bot AI";
    els.orderCard.querySelector("span").textContent =
      humanRoleInBot === ROLES.ORDER ? "Bạn" : "Bot AI";
  } else if (online.isActive() && online.isReady()) {
    const seat = online.getSeat();
    els.orderCard.querySelector("span").textContent =
      seat === 1 ? "Người chơi 1 (Bạn)" : "Người chơi 1 (Đối thủ)";
    els.chaosPlayerLabel.textContent =
      seat === 2 ? "Người chơi 2 (Bạn)" : "Người chơi 2 (Đối thủ)";
  } else {
    els.orderCard.querySelector("span").textContent = "Người chơi 1";
    els.chaosPlayerLabel.textContent = "Người chơi 2";
  }

  const isOrderTurn = !gameState.winner && gameState.turn === ROLES.ORDER;
  const isChaosTurn = !gameState.winner && gameState.turn === ROLES.CHAOS;

  els.orderCard.classList.toggle("active-order", isOrderTurn);
  els.chaosCard.classList.toggle("active-chaos", isChaosTurn);
  els.orderBadge.hidden = !isOrderTurn;
  els.chaosBadge.hidden = !isChaosTurn;

  if (gameState.winner === ROLES.ORDER) {
    els.turnStatusText.textContent = "Trật Tự (Order) thắng!";
    els.turnStatusText.className = "text-xs font-bold text-gold";

    els.resultBanner.hidden = false;
    els.resultBanner.className =
      "rounded-2xl p-4 border border-gold/70 bg-gold-container/50 text-center space-y-1";
    els.resultTitle.textContent = "🏆 TRẬT TỰ (ORDER) CHIẾN THẮNG!";
    els.resultTitle.className = "font-display font-extrabold text-lg sm:text-xl text-gold";
    els.resultSubtitle.textContent = `Đã tạo thành công chuỗi 5 quân ${gameState.winSymbol} liên tiếp sau ${gameState.moveCount} lượt.`;
    els.resultSubtitle.className = "text-xs sm:text-sm text-on-gold-container";
  } else if (gameState.winner === ROLES.CHAOS) {
    els.turnStatusText.textContent = "Hỗn Loạn (Chaos) thắng!";
    els.turnStatusText.className = "text-xs font-bold text-sky-300";

    els.resultBanner.hidden = false;
    els.resultBanner.className =
      "rounded-2xl p-4 border border-sky-400/70 bg-sky-950/60 text-center space-y-1";
    els.resultTitle.textContent = "🌀 HỖN LOẠN (CHAOS) CHIẾN THẮNG!";
    els.resultTitle.className = "font-display font-extrabold text-lg sm:text-xl text-sky-300";
    els.resultSubtitle.textContent =
      "Toàn bộ 36 ô đã được lấp đầy mà không có chuỗi 5 nào xuất hiện.";
    els.resultSubtitle.className = "text-xs sm:text-sm text-sky-100";
  } else {
    els.resultBanner.hidden = true;
    if (online.isActive() && !online.isReady()) {
      els.turnStatusText.textContent = "Đang chờ đủ 2 người chơi...";
      els.turnStatusText.className = "text-xs font-semibold text-amber-300 animate-pulse";
    } else if (isBotThinking) {
      els.turnStatusText.textContent = "Bot đang tính nước đi...";
      els.turnStatusText.className = "text-xs font-semibold text-amber-300 animate-pulse";
    } else if (gameState.turn === ROLES.ORDER) {
      els.turnStatusText.textContent = "Lượt Trật Tự (Order)";
      els.turnStatusText.className = "text-xs font-semibold text-gold";
    } else {
      els.turnStatusText.textContent = "Lượt Hỗn Loạn (Chaos)";
      els.turnStatusText.className = "text-xs font-semibold text-sky-300";
    }
  }
}

function renderStatsAndHistory() {
  let xCount = 0;
  let oCount = 0;
  for (const cell of gameState.board) {
    if (cell === SYMBOLS.X) xCount++;
    else if (cell === SYMBOLS.O) oCount++;
  }
  els.statX.textContent = String(xCount);
  els.statO.textContent = String(oCount);
  els.statEmpty.textContent = String(TOTAL_CELLS - xCount - oCount);
  els.historyCount.textContent = `${gameState.history.length} nước`;

  if (gameState.history.length === 0) {
    els.historyList.innerHTML =
      '<p class="text-dark-on-surface-variant italic">Chưa có nước đi nào. Trật Tự (Order) đi trước.</p>';
    return;
  }

  els.historyList.innerHTML = gameState.history
    .slice()
    .reverse()
    .map((m) => {
      const roleLabel = m.by === ROLES.ORDER ? "Trật Tự" : "Hỗn Loạn";
      const roleColor = m.by === ROLES.ORDER ? "text-gold" : "text-sky-300";
      const symColor = m.symbol === SYMBOLS.X ? "text-dark-tertiary" : "text-dark-secondary";
      return `
        <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-dark-surface-container border border-dark-outline-variant">
          <div class="flex items-center gap-2">
            <span class="font-mono text-dark-outline">#${String(m.moveNo).padStart(2, "0")}</span>
            <span class="font-bold ${roleColor}">${roleLabel}</span>
          </div>
          <div class="font-mono font-bold">
            đặt <span class="${symColor}">${m.symbol}</span> tại <span class="text-dark-on-surface">${formatCoord(m.index)}</span>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderStatus();
  renderBoard();
  renderStatsAndHistory();
}

function openRulesModal() {
  els.rulesModal.hidden = false;
}

function closeRulesModal() {
  els.rulesModal.hidden = true;
}

function bindEvents() {
  els.modePvpBtn.addEventListener("click", () => setMode("pvp"));
  els.modeOnlineBtn.addEventListener("click", () => setMode("online"));
  els.modeBotBtn.addEventListener("click", () => setMode("bot"));
  els.roleOrderBtn.addEventListener("click", () => setHumanRole(ROLES.ORDER));
  els.roleChaosBtn.addEventListener("click", () => setHumanRole(ROLES.CHAOS));

  els.selectXBtn.addEventListener("click", () => setSymbol(SYMBOLS.X));
  els.selectOBtn.addEventListener("click", () => setSymbol(SYMBOLS.O));
  els.resetBtn.addEventListener("click", () => {
    if (online.isActive()) {
      online.requestRematch();
      return;
    }
    resetGame();
  });

  els.rulesBtn.addEventListener("click", openRulesModal);
  els.closeRulesBtn.addEventListener("click", closeRulesModal);
  els.confirmRulesBtn.addEventListener("click", closeRulesModal);
  els.rulesModal.addEventListener("click", (e) => {
    if (e.target === els.rulesModal) closeRulesModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !els.rulesModal.hidden) {
      closeRulesModal();
      return;
    }
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    if (e.key === "x" || e.key === "X") setSymbol(SYMBOLS.X);
    if (e.key === "o" || e.key === "O") setSymbol(SYMBOLS.O);
  });

  els.logoutBtn.addEventListener("click", () => logout());
}

async function init() {
  bindEvents();
  renderAll();

  const me = await requireSession("/login/");
  if (!me) return;
  els.userName.textContent = me.username;
  els.balance.textContent = formatCoins(me.balance);
  if (els.adminLink) {
    els.adminLink.hidden = me.role !== "admin";
  }
  online.autoJoinFromUrl();
}

init();
