import { requireSession, logout, formatCoins } from "/shared/api.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  BOARD_SIZE,
  CELL_LOCKED,
  PLAYER_1,
  PLAYER_2,
  applyMove,
  createInitialState,
  getLegalMoves,
  toSquareName,
} from "./engine.js";
import { chooseBestMove } from "./ai.js";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

const dom = {
  balance: document.getElementById("balance"),
  adminLink: document.getElementById("adminLink"),
  userName: document.getElementById("userName"),
  logoutBtn: document.getElementById("logoutBtn"),
  modePvpBtn: document.getElementById("modePvpBtn"),
  modeOnlineBtn: document.getElementById("modeOnlineBtn"),
  modeBotBtn: document.getElementById("modeBotBtn"),
  difficultySelect: document.getElementById("difficultySelect"),
  rulesBtn: document.getElementById("rulesBtn"),
  restartBtn: document.getElementById("restartBtn"),
  overlayRestartBtn: document.getElementById("overlayRestartBtn"),
  statusText: document.getElementById("statusText"),
  turnDot: document.getElementById("turnDot"),
  legalCountBadge: document.getElementById("legalCountBadge"),
  chessBoard: document.getElementById("chessBoard"),
  winnerOverlay: document.getElementById("winnerOverlay"),
  winnerTitle: document.getElementById("winnerTitle"),
  winnerDesc: document.getElementById("winnerDesc"),
  p1Card: document.getElementById("p1Card"),
  p2Card: document.getElementById("p2Card"),
  p2Label: document.getElementById("p2Label"),
  p1Pos: document.getElementById("p1Pos"),
  p2Pos: document.getElementById("p2Pos"),
  statMoves: document.getElementById("statMoves"),
  statLocked: document.getElementById("statLocked"),
  statOpen: document.getElementById("statOpen"),
  moveHistory: document.getElementById("moveHistory"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  confirmRulesBtn: document.getElementById("confirmRulesBtn"),
};

let state = createInitialState();
let mode = "bot"; // "pvp" | "bot" | "online"
let botThinking = false;
let botTimer = null;

function serializeState(s) {
  return {
    board: s.board.map((row) => row.slice()),
    knights: {
      1: { ...s.knights[PLAYER_1] },
      2: { ...s.knights[PLAYER_2] },
    },
    turn: s.turn,
    winner: s.winner,
    winReason: s.winReason,
    lockedCount: s.lockedCount,
    moves: s.moves.map((m) => ({
      ...m,
      from: { ...m.from },
      to: { ...m.to },
    })),
  };
}

function deserializeState(raw) {
  const base = createInitialState();
  return {
    board: Array.isArray(raw?.board) ? raw.board.map((row) => row.slice()) : base.board,
    knights: {
      [PLAYER_1]: { ...(raw?.knights?.[PLAYER_1] || raw?.knights?.["1"] || base.knights[PLAYER_1]) },
      [PLAYER_2]: { ...(raw?.knights?.[PLAYER_2] || raw?.knights?.["2"] || base.knights[PLAYER_2]) },
    },
    turn: raw?.turn ?? PLAYER_1,
    winner: raw?.winner ?? null,
    winReason: raw?.winReason ?? null,
    lockedCount: raw?.lockedCount ?? 0,
    moves: Array.isArray(raw?.moves) ? raw.moves.slice() : [],
  };
}

function activateOnlineModeUI() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  botThinking = false;
  mode = "online";
  dom.modePvpBtn.classList.remove("mode-btn-active", "active");
  dom.modeBotBtn.classList.remove("mode-btn-active", "active");
  dom.modeOnlineBtn.classList.add("active", "mode-btn-active");
  dom.difficultySelect.hidden = true;
  dom.p2Label.textContent = "P2 (Mã Đỏ)";
}

const online = createOnlineRoom({
  gameId: "knight-chase",
  anchorEl: dom.modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    activateOnlineModeUI();
    if (!room.state) {
      state = createInitialState();
      render();
    }
  },
  onRoomUpdate(room, seat, { versionChanged }) {
    if (room.state && versionChanged) {
      state = deserializeState(room.state);
      render();
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createInitialState(online.getFirstSeat());
      render();
      online.pushState(serializeState(state));
    } else if (!room.state && room.phase === "setup") {
      state = createInitialState(online.getFirstSeat());
      render();
    } else {
      render();
    }
  },
  onExitOnline() {
    if (mode === "online") {
      setMode("pvp");
    }
  },
});

async function initAuthBar() {
  const me = await requireSession("/login/");
  if (!me) return;
  dom.userName.textContent = me.username || "--";
  dom.balance.textContent = formatCoins(me.balance);
  dom.adminLink.hidden = me.role !== "admin";
  dom.logoutBtn.addEventListener("click", () => logout());
}

function setMode(nextMode) {
  mode = nextMode;
  online.hide();
  dom.modeOnlineBtn.classList.remove("active", "mode-btn-active");
  dom.modePvpBtn.classList.toggle("mode-btn-active", mode === "pvp");
  dom.modeBotBtn.classList.toggle("mode-btn-active", mode === "bot");
  dom.difficultySelect.hidden = mode !== "bot";
  dom.p2Label.textContent = mode === "bot" ? "Bot (Mã Đỏ)" : "P2 (Mã Đỏ)";
  resetGame();
}

function enterOnlineMode() {
  activateOnlineModeUI();
  state = createInitialState();
  online.show();
  render();
}

function resetGame() {
  if (online.isActive()) {
    online.requestRematch();
    return;
  }
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  botThinking = false;
  state = createInitialState();
  render();
}

async function handleSquareClick(r, c) {
  if (state.winner !== null || botThinking) return;
  if (mode === "bot" && state.turn === PLAYER_2) return;
  if (online.isActive()) {
    if (!online.isReady() || state.turn !== online.getSeat()) return;
  }

  const res = applyMove(state, r, c);
  if (!res.valid) return;

  state = res.state;
  render();

  if (online.isActive()) {
    await online.pushState(serializeState(state));
    if (state.winner !== null && online.isReady()) {
      await online.reportFinish(state.winner);
    }
    return;
  }

  if (mode === "bot" && state.winner === null && state.turn === PLAYER_2) {
    scheduleBotMove();
  }
}

function scheduleBotMove() {
  botThinking = true;
  renderStatus();

  botTimer = setTimeout(() => {
    botTimer = null;
    if (state.winner !== null || state.turn !== PLAYER_2) {
      botThinking = false;
      return;
    }

    const difficulty = dom.difficultySelect.value || "medium";
    const mv = chooseBestMove(state, PLAYER_2, difficulty);
    botThinking = false;

    if (mv) {
      const res = applyMove(state, mv.r, mv.c);
      if (res.valid) {
        state = res.state;
      }
    }
    render();
  }, 320);
}

function renderStatus() {
  const p2Name = mode === "bot" ? "Bot (Mã Đỏ)" : "P2 (Mã Đỏ)";

  if (state.winner !== null) {
    const winName = state.winner === PLAYER_1 ? "P1 (Mã Vàng)" : p2Name;
    const reasonText =
      state.winReason === "capture"
        ? "Đã bắt gọn quân Mã của đối thủ!"
        : "Đối thủ hết nước đi hợp lệ!";
    dom.statusText.textContent = `${winName} chiến thắng — ${reasonText}`;
    dom.turnDot.className = "w-3 h-3 rounded-full bg-success";
    dom.legalCountBadge.textContent = "Kết thúc";

    dom.winnerTitle.textContent = `${winName} THẮNG!`;
    dom.winnerDesc.textContent = reasonText;
    dom.winnerOverlay.hidden = false;
    return;
  }

  if (online.isActive() && !online.isReady()) {
    dom.winnerOverlay.hidden = true;
    dom.statusText.textContent = "Đang chờ người chơi thứ 2 vào phòng...";
    dom.turnDot.className = "w-3 h-3 rounded-full bg-gold animate-pulse";
    dom.legalCountBadge.textContent = "Đang chờ";
    return;
  }

  dom.winnerOverlay.hidden = true;
  const legal = getLegalMoves(state, state.turn);
  dom.legalCountBadge.textContent = `${legal.length} nước hợp lệ`;

  if (botThinking) {
    dom.statusText.textContent = "Bot (Mã Đỏ) đang tính nước đi...";
    dom.turnDot.className = "w-3 h-3 rounded-full bg-dark-tertiary animate-pulse";
    return;
  }

  if (online.isActive()) {
    const isMyTurn = state.turn === online.getSeat();
    const who = state.turn === PLAYER_1 ? "P1 (Mã Vàng)" : "P2 (Mã Đỏ)";
    dom.statusText.textContent = isMyTurn
      ? `Lượt của bạn (${who}) — Chọn ô sáng để di chuyển`
      : `Lượt đối thủ (${who}) — Đang chờ...`;
    dom.turnDot.className = `w-3 h-3 rounded-full ${state.turn === PLAYER_1 ? "bg-gold" : "bg-dark-tertiary"}`;
    return;
  }

  if (state.turn === PLAYER_1) {
    dom.statusText.textContent = "Lượt P1 (Mã Vàng) — Chọn ô sáng để di chuyển";
    dom.turnDot.className = "w-3 h-3 rounded-full bg-gold";
  } else {
    dom.statusText.textContent = `Lượt ${p2Name} — Chọn ô sáng để di chuyển`;
    dom.turnDot.className = "w-3 h-3 rounded-full bg-dark-tertiary";
  }
}

function renderBoard() {
  const canLocalMove =
    state.winner === null &&
    !botThinking &&
    (!online.isActive() || (online.isReady() && state.turn === online.getSeat()));
  const legal = canLocalMove ? getLegalMoves(state, state.turn) : [];
  const legalMap = new Map(legal.map((m) => [`${m.r},${m.c}`, m]));
  const lastMove = state.moves[state.moves.length - 1] || null;
  const p1 = state.knights[PLAYER_1];
  const p2 = state.knights[PLAYER_2];

  const frag = document.createDocumentFragment();

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const btn = document.createElement("button");
      btn.type = "button";
      const isLight = (r + c) % 2 === 0;
      const classes = ["sq", isLight ? "sq-light" : "sq-dark"];

      if (lastMove) {
        if (lastMove.from.r === r && lastMove.from.c === c) {
          classes.push("sq-last-from");
        }
        if (lastMove.to.r === r && lastMove.to.c === c) {
          classes.push("sq-last-to");
        }
      }

      const isLocked = state.board[r][c] === CELL_LOCKED;
      if (isLocked) {
        classes.push("sq-locked");
      }

      const mv = legalMap.get(`${r},${c}`);
      if (mv) {
        classes.push(mv.isCapture ? "sq-capture" : "sq-legal");
        btn.addEventListener("click", () => handleSquareClick(r, c));
      }

      btn.className = classes.join(" ");
      btn.setAttribute("aria-label", `Ô ${toSquareName(r, c)}`);

      // Coordinate hints on outer edges
      if (c === 0) {
        const rankEl = document.createElement("span");
        rankEl.className = "sq-coord sq-coord-rank";
        rankEl.textContent = String(BOARD_SIZE - r);
        btn.appendChild(rankEl);
      }
      if (r === BOARD_SIZE - 1) {
        const fileEl = document.createElement("span");
        fileEl.className = "sq-coord sq-coord-file";
        fileEl.textContent = FILES[c];
        btn.appendChild(fileEl);
      }

      // Render locked X
      if (isLocked) {
        const xEl = document.createElement("span");
        xEl.className = "x-mark";
        xEl.textContent = "✕";
        btn.appendChild(xEl);
      }

      // Render knights
      if (p1.r === r && p1.c === c) {
        const token = document.createElement("div");
        token.className = `knight-token knight-p1 ${
          state.turn === PLAYER_1 && state.winner === null ? "knight-active" : ""
        }`;
        token.innerHTML = `<span class="knight-glyph">♘</span><span class="knight-tag">P1</span>`;
        btn.appendChild(token);
      } else if (p2.r === r && p2.c === c) {
        const token = document.createElement("div");
        token.className = `knight-token knight-p2 ${
          state.turn === PLAYER_2 && state.winner === null ? "knight-active" : ""
        }`;
        token.innerHTML = `<span class="knight-glyph">♞</span><span class="knight-tag">${
          mode === "bot" ? "BOT" : "P2"
        }</span>`;
        btn.appendChild(token);
      }

      frag.appendChild(btn);
    }
  }

  dom.chessBoard.replaceChildren(frag);
}

function renderSidebar() {
  const p1 = state.knights[PLAYER_1];
  const p2 = state.knights[PLAYER_2];

  dom.p1Pos.textContent = toSquareName(p1.r, p1.c);
  dom.p2Pos.textContent = toSquareName(p2.r, p2.c);

  dom.p1Card.classList.toggle("border-gold", state.turn === PLAYER_1 && state.winner === null);
  dom.p1Card.classList.toggle("border-dark-outline-variant", !(state.turn === PLAYER_1 && state.winner === null));
  dom.p2Card.classList.toggle("border-dark-tertiary", state.turn === PLAYER_2 && state.winner === null);
  dom.p2Card.classList.toggle("border-dark-outline-variant", !(state.turn === PLAYER_2 && state.winner === null));

  dom.statMoves.textContent = String(state.moves.length);
  dom.statLocked.textContent = String(state.lockedCount);
  dom.statOpen.textContent = String(BOARD_SIZE * BOARD_SIZE - state.lockedCount);

  if (state.moves.length === 0) {
    dom.moveHistory.innerHTML = `<p class="text-dark-on-surface-variant text-center py-6">Chưa có nước đi nào.</p>`;
    return;
  }

  const rows = state.moves
    .slice()
    .reverse()
    .map((m) => {
      const label = m.player === PLAYER_1 ? "P1" : mode === "bot" ? "BOT" : "P2";
      const badgeCls =
        m.player === PLAYER_1
          ? "text-gold bg-gold-container/60 border-gold/40"
          : "text-dark-tertiary bg-tai/20 border-tai/40";
      const captureTag = m.isCapture
        ? `<span class="ml-auto px-1.5 py-0.5 rounded bg-tai/30 text-dark-error text-[10px] font-bold">ĂN QUÂN</span>`
        : "";
      return `
        <div class="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-dark-surface-container-low border border-dark-outline-variant/50">
          <span class="text-dark-on-surface-variant w-6">#${m.ply}</span>
          <span class="px-1.5 py-0.5 rounded border text-[10px] font-bold ${badgeCls}">${label}</span>
          <span class="text-dark-on-surface font-semibold">${m.notation}</span>
          ${captureTag}
        </div>
      `;
    })
    .join("");

  dom.moveHistory.innerHTML = rows;
}

function render() {
  renderStatus();
  renderBoard();
  renderSidebar();
}

function openRules() {
  dom.rulesModal.hidden = false;
}

function closeRules() {
  dom.rulesModal.hidden = true;
}

dom.modePvpBtn.addEventListener("click", () => setMode("pvp"));
dom.modeOnlineBtn.addEventListener("click", enterOnlineMode);
dom.modeBotBtn.addEventListener("click", () => setMode("bot"));
dom.difficultySelect.addEventListener("change", () => resetGame());
dom.restartBtn.addEventListener("click", resetGame);
dom.overlayRestartBtn.addEventListener("click", resetGame);

dom.rulesBtn.addEventListener("click", openRules);
dom.closeRulesBtn.addEventListener("click", closeRules);
dom.confirmRulesBtn.addEventListener("click", closeRules);
dom.rulesModal.addEventListener("click", (e) => {
  if (e.target === dom.rulesModal) closeRules();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !dom.rulesModal.hidden) closeRules();
});

function init() {
  initAuthBar().catch(() => {});
  if (online.autoJoinFromUrl()) {
    activateOnlineModeUI();
    render();
  } else {
    setMode("bot");
  }
}

init();
