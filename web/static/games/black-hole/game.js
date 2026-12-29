import { formatCoins, logout, requireSession } from "/shared/api.js";
import { createOnlineRoom } from "/shared/online-room.js";
import { chooseBotMove } from "./ai.js";
import {
  CELLS,
  MAX_NUMBER,
  ROWS,
  TOTAL_MOVES,
  applyMove,
  createInitialState,
  getTurnInfo,
} from "./engine.js";

const els = {
  balance: document.getElementById("balance"),
  userName: document.getElementById("userName"),
  adminLink: document.getElementById("adminLink"),
  logoutBtn: document.getElementById("logoutBtn"),
  modePvpBtn: document.getElementById("modePvpBtn"),
  modeOnlineBtn: document.getElementById("modeOnlineBtn"),
  modeBotBtn: document.getElementById("modeBotBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  resetBtn: document.getElementById("resetBtn"),
  turnDot: document.getElementById("turnDot"),
  turnText: document.getElementById("turnText"),
  moveCounter: document.getElementById("moveCounter"),
  pyramidBoard: document.getElementById("pyramidBoard"),
  boardHint: document.getElementById("boardHint"),
  p1Card: document.getElementById("p1Card"),
  p2Card: document.getElementById("p2Card"),
  p1Label: document.getElementById("p1Label"),
  p2Label: document.getElementById("p2Label"),
  p1TurnTag: document.getElementById("p1TurnTag"),
  p2TurnTag: document.getElementById("p2TurnTag"),
  p1Rack: document.getElementById("p1Rack"),
  p2Rack: document.getElementById("p2Rack"),
  resultBadge: document.getElementById("resultBadge"),
  resultBody: document.getElementById("resultBody"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  okRulesBtn: document.getElementById("okRulesBtn"),
};

let gameMode = "bot"; // "pvp" | "bot" | "online"
let state = createInitialState();
let botTimerId = null;
let isBotThinking = false;

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "black-hole",
  anchorEl: els.modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    clearBotTimer();
    gameMode = "online";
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
    if (gameMode === "online") {
      state = createInitialState();
      render();
    }
  },
});

async function initAuth() {
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (els.userName) els.userName.textContent = me.username;
    if (els.balance) els.balance.textContent = formatCoins(me.balance);
    if (els.adminLink) els.adminLink.hidden = me.role !== "admin";
    if (els.logoutBtn) {
      els.logoutBtn.addEventListener("click", () => logout());
    }
  } catch (err) {
    console.error("Không thể tải thông tin phiên:", err);
  }
}

function clearBotTimer() {
  if (botTimerId !== null) {
    clearTimeout(botTimerId);
    botTimerId = null;
  }
  isBotThinking = false;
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

function setMode(mode) {
  if (gameMode === mode) return;
  gameMode = mode;
  els.modePvpBtn.classList.toggle("active", mode === "pvp");
  els.modeBotBtn.classList.toggle("active", mode === "bot");
  els.modeOnlineBtn.classList.toggle("active", mode === "online");
  els.p2Label.textContent = mode === "bot" ? "Bot Hố Đen" : "Người 2";
  resetGame();
}

async function handleCellClick(cellIndex) {
  if (state.finished || isBotThinking) return;
  if (state.board[cellIndex] !== null) return;

  const turn = getTurnInfo(state.moveCount, state.startingSeat ?? 1);
  if (isOnlineMode()) {
    if (!online.isReady()) return;
    if (turn.player !== online.getSeat()) return;
  } else if (gameMode === "bot" && turn.player === 2) {
    return;
  }

  state = applyMove(state, cellIndex);
  render();

  if (online.isActive()) {
    await online.pushState(state);
    if (state.finished && state.result && online.isReady()) {
      await online.reportFinish(state.result.winner);
    }
  } else if (!state.finished && gameMode === "bot") {
    const nextTurn = getTurnInfo(state.moveCount, state.startingSeat ?? 1);
    if (nextTurn.player === 2) {
      triggerBotTurn();
    }
  }
}

function triggerBotTurn() {
  isBotThinking = true;
  renderTurnHeader();
  botTimerId = setTimeout(() => {
    botTimerId = null;
    isBotThinking = false;
    if (state.finished) return;
    const move = chooseBotMove(state);
    if (move !== -1) {
      state = applyMove(state, move);
    }
    render();
  }, 380);
}

function renderBoard() {
  els.pyramidBoard.innerHTML = "";
  const turn = getTurnInfo(state.moveCount, state.startingSeat ?? 1);
  const adjacentSet = new Set(state.result ? state.result.adjacentIndices : []);

  let cursor = 0;
  for (let row = 0; row < ROWS; row++) {
    const rowEl = document.createElement("div");
    rowEl.className = "pyramid-row";

    for (let col = 0; col <= row; col++) {
      const idx = cursor++;
      const cell = state.board[idx];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "bh-cell";
      btn.dataset.index = String(idx);

      if (state.finished && idx === state.blackHoleIndex) {
        btn.classList.add("black-hole");
        btn.textContent = "●";
        btn.disabled = true;
        btn.setAttribute("aria-label", `Hố Đen tại hàng ${row + 1} cột ${col + 1}`);
      } else if (cell !== null) {
        btn.classList.add(cell.player === 1 ? "p1" : "p2");
        if (idx === state.lastMoveIndex) {
          btn.classList.add("last-move");
        }
        if (adjacentSet.has(idx)) {
          btn.classList.add("sucked-in");
        }
        btn.textContent = String(cell.value);
        btn.disabled = true;
        btn.setAttribute(
          "aria-label",
          `Hàng ${row + 1} cột ${col + 1}: Người ${cell.player} số ${cell.value}`
        );
      } else {
        btn.classList.add("empty");
        const onlineBlocked = isOnlineMode() && (!online.isReady() || turn.player !== online.getSeat());
        if (!state.finished && !isBotThinking && !onlineBlocked && turn.value !== null) {
          btn.classList.add(turn.player === 1 ? "preview-p1" : "preview-p2");
          btn.dataset.preview = String(turn.value);
        }
        btn.disabled = state.finished || isBotThinking || onlineBlocked;
        btn.setAttribute("aria-label", `Ô trống hàng ${row + 1} cột ${col + 1}`);
        btn.addEventListener("click", () => handleCellClick(idx));
      }

      rowEl.appendChild(btn);
    }
    els.pyramidBoard.appendChild(rowEl);
  }
}

function renderTurnHeader() {
  els.moveCounter.textContent = `${state.moveCount} / ${TOTAL_MOVES}`;

  if (isOnlineMode() && !online.isReady()) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-gold animate-pulse";
    els.turnText.textContent = "Đang chờ đủ 2 người chơi...";
    els.boardHint.textContent = "Ghép ngẫu nhiên, tạo phòng hoặc nhập mã phòng để bắt đầu.";
    return;
  }

  if (state.finished) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-purple-400 shadow-[0_0_8px_rgba(192,132,252,0.9)]";
    els.turnText.textContent = "Đã hình thành Hố Đen!";
    els.boardHint.textContent = "Các ô gắn nhãn HÚT là những ô kề cạnh trực tiếp với Hố Đen.";
    return;
  }

  const turn = getTurnInfo(state.moveCount, state.startingSeat ?? 1);
  const p2Name = gameMode === "bot" ? "Bot Hố Đen" : "Người 2";
  if (isOnlineMode()) {
    const seat = online.getSeat();
    const isMyTurn = turn.player === seat;
    els.turnDot.className = `w-3 h-3 rounded-full ${turn.player === 1 ? "bg-amber-400" : "bg-emerald-400"}`;
    els.turnText.textContent = isMyTurn
      ? `Lượt của bạn (Người ${turn.player}) — Đặt số ${turn.value}`
      : `Lượt đối thủ (Người ${turn.player}) — Đặt số ${turn.value}`;
    els.boardHint.textContent = isMyTurn
      ? `Chọn một ô tròn trống để đặt số ${turn.value} của bạn.`
      : `Đang chờ đối thủ đặt số ${turn.value}.`;
  } else if (turn.player === 1) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400";
    els.turnText.textContent = `Lượt Người 1 — Đặt số ${turn.value}`;
    els.boardHint.textContent = `Chọn một ô tròn trống để đặt số ${turn.value} của Người 1.`;
  } else if (isBotThinking) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse";
    els.turnText.textContent = `${p2Name} đang tính nước đặt số ${turn.value}...`;
    els.boardHint.textContent = "Vui lòng chờ Bot đặt số.";
  } else {
    els.turnDot.className = "w-3 h-3 rounded-full bg-emerald-400";
    els.turnText.textContent = `Lượt ${p2Name} — Đặt số ${turn.value}`;
    els.boardHint.textContent = `Chọn một ô tròn trống để đặt số ${turn.value} của ${p2Name}.`;
  }
}

function renderRacks() {
  if (isOnlineMode() && online.isReady()) {
    const seat = online.getSeat();
    els.p1Label.textContent = seat === 1 ? "Người 1 (Bạn)" : "Người 1 (Đối thủ)";
    els.p2Label.textContent = seat === 2 ? "Người 2 (Bạn)" : "Người 2 (Đối thủ)";
  } else {
    els.p1Label.textContent = "Người 1";
    els.p2Label.textContent = gameMode === "bot" ? "Bot Hố Đen" : "Người 2";
  }
  const startingSeat = state.startingSeat ?? 1;
  const turn = getTurnInfo(state.moveCount, startingSeat);
  const firstPlacedMax = Math.ceil(state.moveCount / 2);
  const secondPlacedMax = Math.floor(state.moveCount / 2);
  const p1PlacedMax = startingSeat === 1 ? firstPlacedMax : secondPlacedMax;
  const p2PlacedMax = startingSeat === 2 ? firstPlacedMax : secondPlacedMax;

  renderPlayerRack(els.p1Rack, 1, p1PlacedMax, !state.finished && turn.player === 1 ? turn.value : null);
  renderPlayerRack(els.p2Rack, 2, p2PlacedMax, !state.finished && turn.player === 2 ? turn.value : null);

  if (state.finished) {
    els.p1TurnTag.textContent = "Hoàn tất";
    els.p2TurnTag.textContent = "Hoàn tất";
    els.p1TurnTag.className = "text-[11px] font-mono px-2 py-0.5 rounded-full bg-dark-surface-dim text-dark-on-surface-variant border border-dark-outline-variant";
    els.p2TurnTag.className = els.p1TurnTag.className;
    return;
  }

  if (turn.player === 1) {
    els.p1TurnTag.textContent = `Đặt số ${turn.value}`;
    els.p1TurnTag.className = "text-[11px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/40";
    els.p2TurnTag.textContent = "Chờ";
    els.p2TurnTag.className = "text-[11px] font-mono px-2 py-0.5 rounded-full bg-dark-surface-dim text-dark-on-surface-variant border border-dark-outline-variant";
  } else {
    els.p2TurnTag.textContent = `Đặt số ${turn.value}`;
    els.p2TurnTag.className = "text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40";
    els.p1TurnTag.textContent = "Chờ";
    els.p1TurnTag.className = "text-[11px] font-mono px-2 py-0.5 rounded-full bg-dark-surface-dim text-dark-on-surface-variant border border-dark-outline-variant";
  }
}

function renderPlayerRack(container, player, placedCount, activeValue) {
  container.innerHTML = "";
  for (let n = 1; n <= MAX_NUMBER; n++) {
    const pill = document.createElement("div");
    pill.className = "rack-pill";
    pill.textContent = String(n);
    if (n <= placedCount) {
      pill.classList.add("used");
    } else if (n === activeValue) {
      pill.classList.add(player === 1 ? "current-p1" : "current-p2");
    }
    container.appendChild(pill);
  }
}

function formatBreakdown(cells, sum) {
  if (cells.length === 0) {
    return "Không có ô nào bị hút → <strong class='font-mono'>0 điểm</strong>";
  }
  const nums = cells.map((c) => c.value).join(" + ");
  return `<span class="font-mono">${nums}</span> = <strong class="font-mono text-base">${sum} điểm</strong>`;
}

function renderResultPanel() {
  if (!state.finished || !state.result) {
    els.resultBadge.textContent = "Đang đấu";
    els.resultBadge.className = "text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface-variant";
    els.resultBody.innerHTML = `
      <p>Khi cả 20 số được đặt xong, ô trống duy nhất còn lại sẽ hóa thành <strong class="text-purple-300">Hố Đen</strong> và hút toàn bộ các ô kề cạnh trực tiếp.</p>
      <p>Bên nào có <strong class="text-gold">tổng điểm bị hút thấp hơn</strong> sẽ giành chiến thắng.</p>
    `;
    return;
  }

  const res = state.result;
  const bhCell = CELLS[res.blackHoleIndex];
  const p2Name = gameMode === "bot" ? "Bot Hố Đen" : "Người 2";

  let headline = "Hòa nhau!";
  let badgeClass = "bg-gold-container/70 text-on-gold-container border-gold/60";
  if (res.winner === 1) {
    headline = "🏆 Người 1 chiến thắng!";
    badgeClass = "bg-amber-500/20 text-amber-200 border-amber-400/60";
  } else if (res.winner === 2) {
    headline = `🏆 ${p2Name} chiến thắng!`;
    badgeClass = "bg-emerald-500/20 text-emerald-200 border-emerald-400/60";
  }

  els.resultBadge.textContent = "Kết thúc";
  els.resultBadge.className = `text-[11px] font-mono px-2.5 py-0.5 rounded-full border ${badgeClass}`;

  els.resultBody.innerHTML = `
    <div class="p-3 rounded-xl bg-dark-surface-container border border-gold/40 text-center">
      <div class="font-display font-extrabold text-base sm:text-lg text-gold">${headline}</div>
      <div class="text-xs text-dark-on-surface-variant mt-1">
        Hố Đen tại hàng ${bhCell.row + 1}, cột ${bhCell.col + 1} · Hút ${res.adjacentIndices.length} ô kề cạnh
      </div>
    </div>
    <div class="space-y-2 pt-1">
      <div class="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/35 flex flex-col gap-1">
        <span class="font-bold text-amber-300 text-xs">Người 1 bị hút (${res.p1Cells.length} ô):</span>
        <div class="text-xs text-amber-100">${formatBreakdown(res.p1Cells, res.p1Sum)}</div>
      </div>
      <div class="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 flex flex-col gap-1">
        <span class="font-bold text-emerald-300 text-xs">${p2Name} bị hút (${res.p2Cells.length} ô):</span>
        <div class="text-xs text-emerald-100">${formatBreakdown(res.p2Cells, res.p2Sum)}</div>
      </div>
    </div>
    <p class="text-[11px] text-dark-on-surface-variant">Tổng điểm bị hút thấp hơn là người chiến thắng.</p>
  `;
}

function render() {
  renderTurnHeader();
  renderBoard();
  renderRacks();
  renderResultPanel();
}

function openRulesModal() {
  els.rulesModal.classList.remove("hidden");
  els.rulesModal.classList.add("flex");
}

function closeRulesModal() {
  els.rulesModal.classList.add("hidden");
  els.rulesModal.classList.remove("flex");
}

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
  gameMode = "online";
  els.modePvpBtn.classList.remove("active");
  els.modeBotBtn.classList.remove("active");
  els.modeOnlineBtn.classList.add("active");
  online.show();
  state = createInitialState();
  render();
});
els.resetBtn.addEventListener("click", resetGame);
els.rulesBtn.addEventListener("click", openRulesModal);
els.closeRulesBtn.addEventListener("click", closeRulesModal);
els.okRulesBtn.addEventListener("click", closeRulesModal);
els.rulesModal.addEventListener("click", (e) => {
  if (e.target === els.rulesModal) closeRulesModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.rulesModal.classList.contains("hidden")) {
    closeRulesModal();
  }
});

function init() {
  initAuth();
  if (online.autoJoinFromUrl()) {
    gameMode = "online";
    els.modePvpBtn.classList.remove("active");
    els.modeBotBtn.classList.remove("active");
    els.modeOnlineBtn.classList.add("active");
  }
  render();
}

init();
