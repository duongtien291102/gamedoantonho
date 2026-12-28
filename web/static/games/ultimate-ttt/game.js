import { formatCoins, logout, requireSession } from "/shared/api.js";
import { createOnlineRoom } from "/shared/online-room.js";
import { applyMove, createGameState, getPlayableBoards, isLegalMove } from "./engine.js";
import { chooseBotMove } from "./ai.js";

const BOARD_NAMES = [
  "Trên-Trái",
  "Trên-Giữa",
  "Trên-Phải",
  "Giữa-Trái",
  "Trung tâm",
  "Giữa-Phải",
  "Dưới-Trái",
  "Dưới-Giữa",
  "Dưới-Phải",
];

const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");
const metaBoardEl = document.getElementById("metaBoard");
const turnBadgeEl = document.getElementById("turnBadge");
const targetBoardBadgeEl = document.getElementById("targetBoardBadge");
const statusTitleEl = document.getElementById("statusTitle");
const statusDescEl = document.getElementById("statusDesc");
const modePvpBtn = document.getElementById("modePvpBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const modeBotBtn = document.getElementById("modeBotBtn");
const restartBtn = document.getElementById("restartBtn");
const rulesBtn = document.getElementById("rulesBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const confirmRulesBtn = document.getElementById("confirmRulesBtn");
const scoreXEl = document.getElementById("scoreX");
const scoreOEl = document.getElementById("scoreO");
const scoreDEl = document.getElementById("scoreD");
const scoreOLabelEl = document.getElementById("scoreOLabel");
const moveHistoryEl = document.getElementById("moveHistory");
const moveCountBadgeEl = document.getElementById("moveCountBadge");

if (logoutBtn) {
  logoutBtn.addEventListener("click", () => logout());
}

let mode = "pvp"; // "pvp" | "bot" | "online"
let state = createGameState();
let botThinking = false;
let botTimer = null;
const scores = { X: 0, O: 0, D: 0 };

const online = createOnlineRoom({
  gameId: "ultimate-ttt",
  anchorEl: modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(seat, room) {
    mode = "online";
    modePvpBtn.classList.remove("active");
    modeBotBtn.classList.remove("active");
    modeOnlineBtn.classList.add("active");
    scoreOLabelEl.textContent = "Người chơi O";
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
    botThinking = false;
    state = room?.state ? room.state : createGameState();
    render();
  },
  onRoomUpdate(room, seat, { versionChanged }) {
    if (room.state && versionChanged) {
      const prevWinner = state.winner;
      const prevMoveCount = state.moveCount;
      state = room.state;
      if (prevWinner === null && state.winner !== null && state.moveCount > prevMoveCount) {
        scores[state.winner] += 1;
      }
      render();
      if (online.isActive() && room.phase === "playing" && state.winner !== null) {
        const winnerSeat = state.winner === "X" ? 1 : state.winner === "O" ? 2 : 0;
        online.reportFinish(winnerSeat);
      }
    } else if (online.isActive() && room.phase === "playing" && !room.state) {
      const firstSeat = online.getFirstSeat();
      state = createGameState();
      state.currentPlayer = firstSeat === 2 ? "O" : "X";
      render();
      if (seat === 1) {
        online.pushState(state);
      }
    } else {
      if (!room.state && room.phase === "setup" && (state.moveCount > 0 || state.winner !== null)) {
        state = createGameState();
      }
      render();
    }
  },
  onExitOnline() {
    if (mode === "online") {
      setMode("pvp");
    }
  },
});

function isMyOnlineTurn() {
  if (!online.isActive()) return true;
  if (!online.isReady()) return false;
  const mySymbol = online.getSeat() === 1 ? "X" : "O";
  return state.currentPlayer === mySymbol;
}

function resetGame() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  botThinking = false;
  state = createGameState();
  render();
  if (online.isActive() && online.isReady()) {
    online.pushState(state);
  }
}

function setMode(nextMode) {
  if (nextMode === "online") {
    if (mode === "online") {
      online.show();
      return;
    }
    mode = "online";
    modePvpBtn.classList.remove("active");
    modeBotBtn.classList.remove("active");
    modeOnlineBtn.classList.add("active");
    scoreOLabelEl.textContent = "Người chơi O";
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
    botThinking = false;
    state = createGameState();
    online.show();
    render();
    return;
  }

  if (mode === nextMode && !online.isActive()) return;
  mode = nextMode;
  modePvpBtn.classList.toggle("active", mode === "pvp");
  modeBotBtn.classList.toggle("active", mode === "bot");
  modeOnlineBtn.classList.remove("active");
  online.hide();
  scoreOLabelEl.textContent = mode === "bot" ? "Bot (O)" : "Người chơi O";
  resetGame();
}

function openRules() {
  rulesModal.classList.remove("hidden");
  rulesModal.classList.add("flex");
}

function closeRules() {
  rulesModal.classList.add("hidden");
  rulesModal.classList.remove("flex");
}

function handleCellClick(boardIdx, cellIdx) {
  if (botThinking || state.winner !== null) return;
  if (mode === "bot" && state.currentPlayer === "O") return;
  if (online.isActive() && !isMyOnlineTurn()) return;
  if (!isLegalMove(state, boardIdx, cellIdx)) return;

  advanceMove(boardIdx, cellIdx);
}

async function advanceMove(boardIdx, cellIdx) {
  const next = applyMove(state, boardIdx, cellIdx);
  if (!next) return;
  state = next;

  if (state.winner !== null) {
    scores[state.winner] += 1;
  }

  render();

  if (online.isActive()) {
    if (online.isReady()) {
      await online.pushState(state);
      if (state.winner !== null) {
        const winnerSeat = state.winner === "X" ? 1 : state.winner === "O" ? 2 : 0;
        await online.reportFinish(winnerSeat);
      }
    }
    return;
  }

  if (mode === "bot" && state.winner === null && state.currentPlayer === "O") {
    botThinking = true;
    renderStatus();
    botTimer = setTimeout(() => {
      const move = chooseBotMove(state, "O");
      botThinking = false;
      botTimer = null;
      if (move) {
        advanceMove(move.board, move.cell);
      } else {
        render();
      }
    }, 240);
  }
}

function renderBoard() {
  const playable = new Set(getPlayableBoards(state));
  const metaWinSet = new Set(state.metaWinLine || []);
  const frag = document.createDocumentFragment();

  for (let b = 0; b < 9; b++) {
    const miniEl = document.createElement("div");
    miniEl.className = "mini-board";
    miniEl.setAttribute("aria-label", `Bàn nhỏ ${b + 1} (${BOARD_NAMES[b]})`);

    const isPlayable = state.winner === null && playable.has(b);
    if (state.winner === null) {
      miniEl.classList.add(isPlayable ? "is-active" : "is-inactive");
    }
    if (metaWinSet.has(b)) {
      miniEl.classList.add("is-meta-win");
    }

    const miniWinSet = new Set(state.miniWinLines[b] || []);

    for (let c = 0; c < 9; c++) {
      const val = state.boards[b][c];
      const cellEl = document.createElement("button");
      cellEl.type = "button";
      cellEl.className = "mini-cell";
      cellEl.setAttribute("aria-label", `Bàn ${b + 1} ô ${c + 1}`);

      if (val === "X") {
        cellEl.textContent = "X";
        cellEl.classList.add("is-x");
      } else if (val === "O") {
        cellEl.textContent = "O";
        cellEl.classList.add("is-o");
      }

      if (
        state.lastMove &&
        state.lastMove.board === b &&
        state.lastMove.cell === c
      ) {
        cellEl.classList.add("is-last");
      }

      if (miniWinSet.has(c)) {
        cellEl.classList.add("is-mini-win");
      }

      const canClick =
        !botThinking &&
        !(mode === "bot" && state.currentPlayer === "O") &&
        (!online.isActive() || isMyOnlineTurn()) &&
        isPlayable &&
        val === null;

      if (canClick) {
        cellEl.classList.add("is-clickable");
        cellEl.addEventListener("click", () => handleCellClick(b, c));
      } else {
        cellEl.disabled = true;
      }

      miniEl.appendChild(cellEl);
    }

    const owner = state.meta[b];
    if (owner !== null) {
      const overlay = document.createElement("div");
      overlay.className = `mini-overlay ${
        owner === "X" ? "win-x" : owner === "O" ? "win-o" : "draw"
      }`;
      overlay.textContent = owner === "D" ? "HÒA" : owner;
      miniEl.appendChild(overlay);
    }

    frag.appendChild(miniEl);
  }

  metaBoardEl.replaceChildren(frag);
}

function renderStatus() {
  const isX = state.currentPlayer === "X";
  const dotClass = isX ? "bg-dark-tertiary" : "bg-dark-secondary";

  if (state.winner !== null) {
    if (state.winner === "D") {
      turnBadgeEl.innerHTML = `<span class="w-2.5 h-2.5 rounded-full bg-gold"></span><span>Kết thúc: Hòa</span>`;
      statusTitleEl.textContent = "Ván đấu hòa!";
      statusTitleEl.className = "font-display font-extrabold text-base sm:text-lg text-gold";
      statusDescEl.textContent = "Không còn bàn nhỏ nào hợp lệ. Bấm Chơi lại để đấu ván mới.";
    } else {
      const winnerName =
        state.winner === "O" && mode === "bot" ? "Bot (O)" : `Người chơi ${state.winner}`;
      const colorClass = state.winner === "X" ? "text-dark-tertiary" : "text-dark-secondary";
      turnBadgeEl.innerHTML = `<span class="w-2.5 h-2.5 rounded-full ${
        state.winner === "X" ? "bg-dark-tertiary" : "bg-dark-secondary"
      }"></span><span>${winnerName} thắng!</span>`;
      statusTitleEl.textContent = `${winnerName} chiến thắng!`;
      statusTitleEl.className = `font-display font-extrabold text-base sm:text-lg ${colorClass}`;
      statusDescEl.textContent = "Đã hoàn thành 3 bàn nhỏ thẳng hàng trên bàn lớn.";
    }
    targetBoardBadgeEl.textContent = "Ván đã kết thúc";
  } else if (botThinking) {
    turnBadgeEl.innerHTML = `<span class="w-2.5 h-2.5 rounded-full bg-dark-secondary animate-pulse"></span><span>Bot (O) đang nghĩ...</span>`;
    statusTitleEl.textContent = "Bot đang phân tích nước đi...";
    statusTitleEl.className = "font-display font-extrabold text-base sm:text-lg text-dark-secondary";
    statusDescEl.textContent =
      state.activeBoard === -1
        ? "Bot được tự do chọn bàn nhỏ còn trống."
        : `Bot bắt buộc phải đánh vào bàn ${state.activeBoard + 1} (${BOARD_NAMES[state.activeBoard]}).`;
  } else if (online.isActive() && !online.isReady()) {
    turnBadgeEl.innerHTML = `<span class="w-2.5 h-2.5 rounded-full bg-gold animate-pulse"></span><span>Chờ đủ 2 người</span>`;
    statusTitleEl.textContent = "Đang chờ đối thủ vào phòng...";
    statusTitleEl.className = "font-display font-extrabold text-base sm:text-lg text-gold";
    statusDescEl.textContent = "Chọn ghép ngẫu nhiên, tạo phòng hoặc nhập mã phòng để bắt đầu.";
    targetBoardBadgeEl.textContent = "Chưa sẵn sàng";
  } else {
    const mySymbol = online.isActive() ? (online.getSeat() === 1 ? "X" : "O") : null;
    const playerLabel =
      state.currentPlayer === "O" && mode === "bot"
        ? "Bot (O)"
        : online.isActive()
          ? `Người chơi ${state.currentPlayer} (${state.currentPlayer === mySymbol ? "Bạn" : "Đối thủ"})`
          : `Người chơi ${state.currentPlayer}`;
    turnBadgeEl.innerHTML = `<span class="w-2.5 h-2.5 rounded-full ${dotClass}"></span><span>Lượt của ${state.currentPlayer}</span>`;
    statusTitleEl.textContent = `Đến lượt ${playerLabel}`;
    statusTitleEl.className = `font-display font-extrabold text-base sm:text-lg ${
      isX ? "text-dark-tertiary" : "text-dark-secondary"
    }`;

    if (state.activeBoard === -1) {
      targetBoardBadgeEl.textContent = "Bàn hợp lệ: Tự do";
      statusDescEl.textContent =
        state.moveCount === 0
          ? `Nước đi đầu tiên: ${state.currentPlayer} được chọn bất kỳ ô nào.`
          : "Bàn được chỉ định đã kết thúc — bạn được chọn bất kỳ bàn nhỏ còn trống.";
    } else {
      const bNum = state.activeBoard + 1;
      targetBoardBadgeEl.textContent = `Bàn hợp lệ: #${bNum} (${BOARD_NAMES[state.activeBoard]})`;
      statusDescEl.textContent = `Phải đánh vào bàn nhỏ #${bNum} (${BOARD_NAMES[state.activeBoard]}).`;
    }
  }

  scoreXEl.textContent = String(scores.X);
  scoreOEl.textContent = String(scores.O);
  scoreDEl.textContent = String(scores.D);
}

function renderHistory() {
  moveCountBadgeEl.textContent = `${state.moveCount} nước`;
  if (state.history.length === 0) {
    moveHistoryEl.innerHTML =
      '<div class="text-dark-on-surface-variant/70 italic">Chưa có nước đi nào.</div>';
    return;
  }

  const rows = [];
  for (let i = state.history.length - 1; i >= 0; i--) {
    const m = state.history[i];
    const color = m.player === "X" ? "text-dark-tertiary" : "text-dark-secondary";
    rows.push(
      `<div class="flex items-center justify-between px-2 py-1 rounded bg-dark-surface-container/70 border border-gold/10">
        <span>#${i + 1} <strong class="${color}">${m.player}</strong></span>
        <span class="text-dark-on-surface-variant">Bàn ${m.board + 1} (${BOARD_NAMES[m.board]}) → Ô ${m.cell + 1}</span>
      </div>`
    );
  }
  moveHistoryEl.innerHTML = rows.join("");
}

function render() {
  renderBoard();
  renderStatus();
  renderHistory();
}

modePvpBtn.addEventListener("click", () => setMode("pvp"));
modeOnlineBtn.addEventListener("click", () => setMode("online"));
modeBotBtn.addEventListener("click", () => setMode("bot"));
restartBtn.addEventListener("click", () => {
  if (online.isActive()) {
    online.requestRematch();
    return;
  }
  resetGame();
});
rulesBtn.addEventListener("click", openRules);
closeRulesBtn.addEventListener("click", closeRules);
confirmRulesBtn.addEventListener("click", closeRules);
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) closeRules();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !rulesModal.classList.contains("hidden")) {
    closeRules();
  }
});

async function init() {
  render();
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (userNameEl) userNameEl.textContent = me.username;
    if (balanceEl) balanceEl.textContent = formatCoins(me.balance);
    if (adminLinkEl) adminLinkEl.hidden = me.role !== "admin";
    online.autoJoinFromUrl();
  } catch {
    // Keep game playable if auth check fails transiently
  }
}

init();
