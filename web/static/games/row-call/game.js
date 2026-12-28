import { requireSession, logout, formatCoins } from "/shared/api.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  BOARD_SIZE,
  LINES,
  PHASES,
  PLAYERS,
  createInitialState,
  getEmptyCellsOnLine,
  getLineById,
  getOpponent,
  isCellOnLine,
  pickCell,
  pickLine,
} from "./engine.js";
import { chooseBotCell, chooseBotLine } from "./ai.js";

const BOT_SYMBOL = PLAYERS.P2;
const BOT_DELAY_MS = 480;

const els = {
  balance: document.getElementById("balance"),
  adminLink: document.getElementById("adminLink"),
  userName: document.getElementById("userName"),
  logoutBtn: document.getElementById("logoutBtn"),
  modeBotBtn: document.getElementById("modeBotBtn"),
  modePvpBtn: document.getElementById("modePvpBtn"),
  modeOnlineBtn: document.getElementById("modeOnlineBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  resetBtn: document.getElementById("resetBtn"),
  phaseBanner: document.getElementById("phaseBanner"),
  phaseBadge: document.getElementById("phaseBadge"),
  turnBadge: document.getElementById("turnBadge"),
  phaseTitle: document.getElementById("phaseTitle"),
  phaseSubtitle: document.getElementById("phaseSubtitle"),
  activeSymbolPill: document.getElementById("activeSymbolPill"),
  boardShell: document.getElementById("boardShell"),
  boardHint: document.getElementById("boardHint"),
  p1Label: document.getElementById("p1Label"),
  p2Label: document.getElementById("p2Label"),
  scoreX: document.getElementById("scoreX"),
  scoreDraw: document.getElementById("scoreDraw"),
  scoreO: document.getElementById("scoreO"),
  moveCountBadge: document.getElementById("moveCountBadge"),
  moveHistory: document.getElementById("moveHistory"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  confirmRulesBtn: document.getElementById("confirmRulesBtn"),
};

let mode = "bot"; // "bot" | "pvp" | "online"
let state = createInitialState();
let hoveredLineId = null;
let botTimer = null;
const scores = { X: 0, O: 0, DRAW: 0 };

const online = createOnlineRoom({
  gameId: "row-call",
  anchorEl: els.modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(seat, room) {
    mode = "online";
    els.modeBotBtn.classList.remove("active");
    els.modePvpBtn.classList.remove("active");
    els.modeOnlineBtn.classList.add("active");
    els.modeBotBtn.classList.add("text-dark-on-surface-variant");
    els.modePvpBtn.classList.add("text-dark-on-surface-variant");
    els.modeOnlineBtn.classList.remove("text-dark-on-surface-variant");
    clearBotTimer();
    hoveredLineId = null;
    state = room?.state ? room.state : createInitialState();
    render();
  },
  onRoomUpdate(room, seat, { versionChanged }) {
    if (room.state && versionChanged) {
      const prevPhase = state.phase;
      const prevTurnCount = state.turnCount;
      state = room.state;
      hoveredLineId = null;
      if (
        prevPhase !== PHASES.GAME_OVER &&
        state.phase === PHASES.GAME_OVER &&
        state.winner &&
        state.turnCount >= prevTurnCount
      ) {
        scores[state.winner] = (scores[state.winner] || 0) + 1;
      }
      render();
      if (online.isActive() && room.phase === "playing" && state.phase === PHASES.GAME_OVER) {
        const winnerSeat = state.winner === PLAYERS.P1 ? 1 : state.winner === PLAYERS.P2 ? 2 : 0;
        online.reportFinish(winnerSeat);
      }
    } else if (online.isActive() && room.phase === "playing" && !room.state) {
      const firstSeat = online.getFirstSeat();
      state = createInitialState();
      state.activePlayer = firstSeat === 2 ? PLAYERS.P2 : PLAYERS.P1;
      hoveredLineId = null;
      render();
      if (seat === 1) {
        online.pushState(state);
      }
    } else {
      if (!room.state && room.phase === "setup" && (state.history.length > 0 || state.phase !== PHASES.PICK_LINE)) {
        state = createInitialState();
        hoveredLineId = null;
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

function getActingOnlineSeat() {
  if (state.phase === PHASES.PICK_LINE) {
    return state.activePlayer === PLAYERS.P1 ? 1 : 2;
  }
  if (state.phase === PHASES.PICK_CELL) {
    // Opponent of activePlayer picks the cell
    return getOpponent(state.activePlayer) === PLAYERS.P1 ? 1 : 2;
  }
  return 0;
}

function isOnlineTurn() {
  if (!online.isActive()) return true;
  if (!online.isReady() || state.phase === PHASES.GAME_OVER) return false;
  return online.getSeat() === getActingOnlineSeat();
}

function playerName(symbol) {
  if (online.isActive() && online.isReady()) {
    const seat = online.getSeat();
    if (symbol === PLAYERS.P1) return seat === 1 ? "P1 (X · Bạn)" : "P1 (X · Đối thủ)";
    return seat === 2 ? "P2 (O · Bạn)" : "P2 (O · Đối thủ)";
  }
  if (symbol === PLAYERS.P1) return "P1 (X)";
  return mode === "bot" ? "Bot (O)" : "P2 (O)";
}

function isBotTurn() {
  if (mode !== "bot" || state.phase === PHASES.GAME_OVER) return false;
  if (state.phase === PHASES.PICK_LINE) {
    return state.activePlayer === BOT_SYMBOL;
  }
  if (state.phase === PHASES.PICK_CELL) {
    // Opponent of activePlayer picks the cell
    return getOpponent(state.activePlayer) === BOT_SYMBOL;
  }
  return false;
}

function clearBotTimer() {
  if (botTimer !== null) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function scheduleBotIfNeeded() {
  clearBotTimer();
  if (!isBotTurn()) return;

  botTimer = setTimeout(() => {
    botTimer = null;
    if (state.phase === PHASES.PICK_LINE && state.activePlayer === BOT_SYMBOL) {
      const lineId = chooseBotLine(state, BOT_SYMBOL);
      if (lineId) {
        applyState(pickLine(state, lineId));
      }
    } else if (state.phase === PHASES.PICK_CELL && getOpponent(state.activePlayer) === BOT_SYMBOL) {
      const cell = chooseBotCell(state, BOT_SYMBOL);
      if (cell) {
        applyState(pickCell(state, cell[0], cell[1]));
      }
    }
  }, BOT_DELAY_MS);
}

async function applyState(nextState) {
  state = nextState;
  hoveredLineId = null;
  if (state.phase === PHASES.GAME_OVER && state.winner) {
    scores[state.winner] = (scores[state.winner] || 0) + 1;
  }
  render();
  if (online.isActive()) {
    if (online.isReady()) {
      await online.pushState(state);
      if (state.phase === PHASES.GAME_OVER) {
        const winnerSeat = state.winner === PLAYERS.P1 ? 1 : state.winner === PLAYERS.P2 ? 2 : 0;
        await online.reportFinish(winnerSeat);
      }
    }
    return;
  }
  scheduleBotIfNeeded();
}

function handlePickLine(lineId) {
  if (isBotTurn() || (online.isActive() && !isOnlineTurn()) || state.phase !== PHASES.PICK_LINE) return;
  try {
    applyState(pickLine(state, lineId));
  } catch {
    // Ignore invalid clicks
  }
}

function handlePickCell(r, c) {
  if (isBotTurn() || (online.isActive() && !isOnlineTurn()) || state.phase !== PHASES.PICK_CELL) return;
  try {
    applyState(pickCell(state, r, c));
  } catch {
    // Ignore invalid clicks
  }
}

function renderPhaseBanner() {
  const activeName = playerName(state.activePlayer);
  const opponentSym = getOpponent(state.activePlayer);
  const opponentName = playerName(opponentSym);

  els.turnBadge.textContent = `Lượt ${state.turnCount}`;

  if (state.phase === PHASES.GAME_OVER) {
    els.phaseBadge.textContent = "KẾT THÚC";
    els.phaseBadge.className =
      "px-2.5 py-0.5 rounded-full text-[11px] font-mono font-extrabold bg-amber-500 text-on-gold border border-yellow-200";
    els.activeSymbolPill.textContent = state.winner === "DRAW" ? "HÒA" : `THẮNG: ${state.winner}`;
    els.activeSymbolPill.className =
      "px-4 py-2 rounded-xl bg-gold-container border border-gold font-display font-extrabold text-base sm:text-lg text-on-gold-container";

    if (state.winner === "DRAW") {
      els.phaseTitle.textContent = "Ván đấu hòa! Cả 16 ô đều đã kín.";
      els.phaseSubtitle.textContent = "Bấm \"Chơi lại\" để bắt đầu ván mới.";
    } else {
      els.phaseTitle.textContent = `🏆 ${playerName(state.winner)} giành chiến thắng!`;
      els.phaseSubtitle.textContent = "Đã tạo được 3 quân liên tiếp theo hàng ngang hoặc cột dọc.";
    }
    els.boardHint.textContent = "Ván đấu đã kết thúc. Bấm Chơi lại để đấu tiếp.";
    return;
  }

  if (state.phase === PHASES.PICK_LINE) {
    els.phaseBadge.textContent = "PHA A · CHỌN HÀNG / CỘT";
    els.phaseBadge.className =
      "px-2.5 py-0.5 rounded-full text-[11px] font-mono font-extrabold bg-gold-container text-on-gold-container border border-gold/60";
    els.activeSymbolPill.textContent = `Quân: ${state.activePlayer}`;
    els.activeSymbolPill.className =
      state.activePlayer === PLAYERS.P1
        ? "px-4 py-2 rounded-xl bg-dark-surface-dim border border-rose-400/40 font-display font-extrabold text-lg text-dark-tertiary"
        : "px-4 py-2 rounded-xl bg-dark-surface-dim border border-emerald-400/40 font-display font-extrabold text-lg text-dark-secondary";

    if (online.isActive() && !online.isReady()) {
      els.phaseTitle.textContent = "Đang chờ đủ 2 người chơi...";
      els.phaseSubtitle.textContent = "Chọn ghép ngẫu nhiên, tạo phòng hoặc nhập mã phòng để bắt đầu.";
      els.boardHint.textContent = "Phòng chưa đủ 2 người chơi.";
    } else if (isBotTurn()) {
      els.phaseTitle.textContent = `${activeName} đang chọn Hàng hoặc Cột...`;
      els.phaseSubtitle.textContent = "Chờ Bot đưa ra lựa chọn ở Pha A.";
      els.boardHint.textContent = "Bot đang suy nghĩ chọn hàng/cột...";
    } else if (online.isActive() && !isOnlineTurn()) {
      els.phaseTitle.textContent = `${activeName} đang chọn Hàng hoặc Cột...`;
      els.phaseSubtitle.textContent = `Chờ đối thủ chọn xong để bạn chỉ định ô ở Pha B.`;
      els.boardHint.textContent = "Đang chờ đối thủ chọn hàng/cột...";
    } else {
      els.phaseTitle.textContent = `${activeName} chọn 1 Hàng (H1–H4) hoặc Cột (C1–C4)`;
      els.phaseSubtitle.textContent = `Sau khi chọn, ${opponentName} sẽ chỉ định ô đặt quân ${state.activePlayer}.`;
      els.boardHint.textContent = "Bấm vào nút H1–H4 hoặc C1–C4 còn ô trống.";
    }
  } else {
    els.phaseBadge.textContent = "PHA B · ĐỐI THỦ CHỌN Ô";
    els.phaseBadge.className =
      "px-2.5 py-0.5 rounded-full text-[11px] font-mono font-extrabold bg-emerald-900/90 text-emerald-200 border border-emerald-400/60";
    els.activeSymbolPill.textContent = `Đặt: ${state.activePlayer}`;
    els.activeSymbolPill.className =
      state.activePlayer === PLAYERS.P1
        ? "px-4 py-2 rounded-xl bg-dark-surface-dim border border-rose-400/40 font-display font-extrabold text-lg text-dark-tertiary"
        : "px-4 py-2 rounded-xl bg-dark-surface-dim border border-emerald-400/40 font-display font-extrabold text-lg text-dark-secondary";

    const lineLabel = state.selectedLine ? state.selectedLine.label : "";
    if (online.isActive() && !online.isReady()) {
      els.phaseTitle.textContent = "Đang chờ đủ 2 người chơi...";
      els.phaseSubtitle.textContent = "Chọn ghép ngẫu nhiên, tạo phòng hoặc nhập mã phòng để bắt đầu.";
      els.boardHint.textContent = "Phòng chưa đủ 2 người chơi.";
    } else if (isBotTurn()) {
      els.phaseTitle.textContent = `${opponentName} đang chọn ô trên ${lineLabel} cho ${activeName}...`;
      els.phaseSubtitle.textContent = `Bot sẽ quyết định ô trống nào nhận quân ${state.activePlayer}.`;
      els.boardHint.textContent = `Bot đang chọn 1 ô trống trên ${lineLabel}...`;
    } else if (online.isActive() && !isOnlineTurn()) {
      els.phaseTitle.textContent = `${opponentName} đang chọn ô trên ${lineLabel} cho ${activeName}...`;
      els.phaseSubtitle.textContent = `Chờ đối thủ chọn ô trống trên ${lineLabel}.`;
      els.boardHint.textContent = `Đang chờ đối thủ chọn 1 ô trống trên ${lineLabel}...`;
    } else {
      els.phaseTitle.textContent = `${opponentName} chọn 1 ô trống trên ${lineLabel}`;
      els.phaseSubtitle.textContent = `Ô bạn chọn sẽ nhận quân ${state.activePlayer} của ${activeName}, sau đó đổi vai.`;
      els.boardHint.textContent = `Bấm vào ô trống viền xanh trên ${lineLabel} để đặt quân ${state.activePlayer}.`;
    }
  }
}

function renderBoard() {
  els.boardShell.innerHTML = "";
  const previewLine = hoveredLineId ? getLineById(hoveredLineId) : null;
  const botBusy = isBotTurn() || (online.isActive() && !isOnlineTurn());

  // Top-left corner spacer
  const corner = document.createElement("div");
  corner.className = "flex items-center justify-center text-[11px] font-mono text-gold/60 font-bold";
  corner.textContent = "4×4";
  els.boardShell.appendChild(corner);

  // Column buttons C1..C4
  for (let c = 0; c < BOARD_SIZE; c++) {
    const line = LINES.find((l) => l.type === "col" && l.index === c);
    const hasEmpty = getEmptyCellsOnLine(state.board, line).length > 0;
    const isSelected = state.selectedLine?.id === line.id;
    const canPick = state.phase === PHASES.PICK_LINE && hasEmpty && !botBusy;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `line-btn${isSelected ? " selected" : ""}`;
    btn.textContent = line.id;
    btn.disabled = !canPick && !isSelected;
    if (isSelected) btn.disabled = false;

    if (canPick) {
      btn.addEventListener("mouseenter", () => {
        hoveredLineId = line.id;
        updateLinePreviewClasses();
      });
      btn.addEventListener("mouseleave", () => {
        hoveredLineId = null;
        updateLinePreviewClasses();
      });
      btn.addEventListener("click", () => handlePickLine(line.id));
    }
    els.boardShell.appendChild(btn);
  }

  // Rows: Row button H1..H4 + 4 cells
  for (let r = 0; r < BOARD_SIZE; r++) {
    const rowLine = LINES.find((l) => l.type === "row" && l.index === r);
    const hasEmpty = getEmptyCellsOnLine(state.board, rowLine).length > 0;
    const isSelected = state.selectedLine?.id === rowLine.id;
    const canPick = state.phase === PHASES.PICK_LINE && hasEmpty && !botBusy;

    const rowBtn = document.createElement("button");
    rowBtn.type = "button";
    rowBtn.className = `line-btn${isSelected ? " selected" : ""}`;
    rowBtn.textContent = rowLine.id;
    rowBtn.disabled = !canPick && !isSelected;
    if (isSelected) rowBtn.disabled = false;

    if (canPick) {
      rowBtn.addEventListener("mouseenter", () => {
        hoveredLineId = rowLine.id;
        updateLinePreviewClasses();
      });
      rowBtn.addEventListener("mouseleave", () => {
        hoveredLineId = null;
        updateLinePreviewClasses();
      });
      rowBtn.addEventListener("click", () => handlePickLine(rowLine.id));
    }
    els.boardShell.appendChild(rowBtn);

    for (let c = 0; c < BOARD_SIZE; c++) {
      const val = state.board[r][c];
      const cell = document.createElement("button");
      cell.type = "button";
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);

      const classes = ["board-cell"];
      if (val) classes.push(`symbol-${val}`);

      const isWinCell = state.winningCells.some(([wr, wc]) => wr === r && wc === c);
      if (isWinCell) classes.push("winning-cell");

      if (state.lastMove && state.lastMove.r === r && state.lastMove.c === c) {
        classes.push("last-move");
      }

      if (state.phase === PHASES.PICK_CELL && state.selectedLine) {
        const onSelected = isCellOnLine(r, c, state.selectedLine);
        if (onSelected) {
          classes.push("line-locked");
          if (val === null && !botBusy) {
            classes.push("pickable");
            cell.addEventListener("click", () => handlePickCell(r, c));
          }
        } else {
          classes.push("dimmed");
        }
      } else if (previewLine && isCellOnLine(r, c, previewLine)) {
        classes.push("line-preview");
      }

      cell.className = classes.join(" ");
      cell.textContent = val || "";
      if (val !== null || state.phase !== PHASES.PICK_CELL || !isCellOnLine(r, c, state.selectedLine) || botBusy) {
        cell.disabled = true;
      }

      els.boardShell.appendChild(cell);
    }
  }
}

function updateLinePreviewClasses() {
  const previewLine = hoveredLineId ? getLineById(hoveredLineId) : null;
  const cells = els.boardShell.querySelectorAll(".board-cell");
  cells.forEach((cell) => {
    const r = Number(cell.dataset.r);
    const c = Number(cell.dataset.c);
    if (previewLine && isCellOnLine(r, c, previewLine)) {
      cell.classList.add("line-preview");
    } else {
      cell.classList.remove("line-preview");
    }
  });
}

function renderScoreboardAndHistory() {
  els.p1Label.textContent = playerName(PLAYERS.P1);
  els.p2Label.textContent = playerName(PLAYERS.P2);
  els.scoreX.textContent = String(scores.X);
  els.scoreDraw.textContent = String(scores.DRAW);
  els.scoreO.textContent = String(scores.O);

  els.moveCountBadge.textContent = `${state.history.length} nước`;
  if (state.history.length === 0) {
    els.moveHistory.innerHTML = `<p class="text-dark-on-surface-variant/70 italic">Chưa có nước đi nào.</p>`;
    return;
  }

  els.moveHistory.innerHTML = state.history
    .map((item) => {
      const symColor = item.active === PLAYERS.P1 ? "text-dark-tertiary" : "text-dark-secondary";
      return `
        <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-dark-surface-container border border-gold/15 font-mono">
          <span class="text-dark-on-surface-variant">#${item.turn}</span>
          <span><strong class="${symColor}">${item.active}</strong> chọn <strong>${item.lineId}</strong></span>
          <span class="text-gold">→ ${item.coord}</span>
        </div>
      `;
    })
    .join("");
}

function render() {
  renderPhaseBanner();
  renderBoard();
  renderScoreboardAndHistory();
}

function resetGame() {
  clearBotTimer();
  state = createInitialState();
  hoveredLineId = null;
  render();
  if (online.isActive() && online.isReady()) {
    online.pushState(state);
  }
  scheduleBotIfNeeded();
}

function setMode(nextMode) {
  if (nextMode === "online") {
    if (mode === "online") {
      online.show();
      return;
    }
    mode = "online";
    els.modeBotBtn.classList.remove("active");
    els.modePvpBtn.classList.remove("active");
    els.modeOnlineBtn.classList.add("active");
    els.modeBotBtn.classList.add("text-dark-on-surface-variant");
    els.modePvpBtn.classList.add("text-dark-on-surface-variant");
    els.modeOnlineBtn.classList.remove("text-dark-on-surface-variant");
    scores.X = 0;
    scores.O = 0;
    scores.DRAW = 0;
    clearBotTimer();
    state = createInitialState();
    hoveredLineId = null;
    online.show();
    render();
    return;
  }

  if (mode === nextMode && !online.isActive()) return;
  mode = nextMode;
  els.modeBotBtn.classList.toggle("active", mode === "bot");
  els.modePvpBtn.classList.toggle("active", mode === "pvp");
  els.modeOnlineBtn.classList.remove("active");
  els.modeBotBtn.classList.toggle("text-dark-on-surface-variant", mode !== "bot");
  els.modePvpBtn.classList.toggle("text-dark-on-surface-variant", mode !== "pvp");
  els.modeOnlineBtn.classList.add("text-dark-on-surface-variant");
  online.hide();
  scores.X = 0;
  scores.O = 0;
  scores.DRAW = 0;
  resetGame();
}

function toggleRules(show) {
  els.rulesModal.hidden = !show;
}

async function initAuth() {
  const me = await requireSession("/login/");
  if (!me) return;
  els.userName.textContent = me.username;
  els.balance.textContent = formatCoins(me.balance);
  els.adminLink.hidden = me.role !== "admin";
  els.logoutBtn.addEventListener("click", () => logout());
  online.autoJoinFromUrl();
}

function bindEvents() {
  els.modeBotBtn.addEventListener("click", () => setMode("bot"));
  els.modePvpBtn.addEventListener("click", () => setMode("pvp"));
  els.modeOnlineBtn.addEventListener("click", () => setMode("online"));
  els.resetBtn.addEventListener("click", () => {
    if (online.isActive()) {
      online.requestRematch();
      return;
    }
    resetGame();
  });
  els.rulesBtn.addEventListener("click", () => toggleRules(true));
  els.closeRulesBtn.addEventListener("click", () => toggleRules(false));
  els.confirmRulesBtn.addEventListener("click", () => toggleRules(false));
  els.rulesModal.addEventListener("click", (e) => {
    if (e.target === els.rulesModal) toggleRules(false);
  });
}

bindEvents();
render();
initAuth();
