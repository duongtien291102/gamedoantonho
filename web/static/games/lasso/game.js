import { formatCoins, logout, requireSession } from "/shared/api.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  BOARD_SIZE,
  GRID_N,
  ORIGIN,
  R_LASSO,
  STEP,
  applyMove,
  createInitialState,
  getLegalStarts,
  getLegalTargets,
} from "./engine.js";
import { chooseBotMove } from "./ai.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const PLAYER_COLORS = {
  1: {
    stroke: "#EAB308",
    fill: "#EAB308",
    glow: "url(#glowGold)",
    badgeBg: "bg-gold-container/70 border-gold/60 text-on-gold-container",
    dotBg: "bg-[#EAB308]",
  },
  2: {
    stroke: "#34D399",
    fill: "#34D399",
    glow: "url(#glowEmerald)",
    badgeBg: "bg-felt border-emerald-400/60 text-emerald-200",
    dotBg: "bg-[#34D399]",
  },
};

// DOM Elements
const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");

const modePvpBtn = document.getElementById("modePvpBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const modeBotBtn = document.getElementById("modeBotBtn");
const botSettingsRow = document.getElementById("botSettingsRow");
const botEasyBtn = document.getElementById("botEasyBtn");
const botHardBtn = document.getElementById("botHardBtn");
const modeBadgeEl = document.getElementById("modeBadge");
const p2LegendLabelEl = document.getElementById("p2LegendLabel");

const turnBadgeEl = document.getElementById("turnBadge");
const turnDotEl = document.getElementById("turnDot");
const turnTextEl = document.getElementById("turnText");
const hintTextEl = document.getElementById("hintText");

const moveCountValEl = document.getElementById("moveCountVal");
const unusedCountValEl = document.getElementById("unusedCountVal");
const moveHistoryEl = document.getElementById("moveHistory");

const gridLabelsLayer = document.getElementById("gridLabelsLayer");
const movesLayer = document.getElementById("movesLayer");
const previewLayer = document.getElementById("previewLayer");
const dotsLayer = document.getElementById("dotsLayer");
const svgEl = document.getElementById("lassoBoard");

const winnerOverlay = document.getElementById("winnerOverlay");
const winnerTitleEl = document.getElementById("winnerTitle");
const winnerDescEl = document.getElementById("winnerDesc");
const playAgainOverlayBtn = document.getElementById("playAgainOverlayBtn");

const resetBtn = document.getElementById("resetBtn");
const rulesBtn = document.getElementById("rulesBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const confirmRulesBtn = document.getElementById("confirmRulesBtn");

// Game State
let state = createInitialState();
let gameMode = "bot"; // "pvp" | "bot" | "online"
let botDifficulty = "hard"; // "easy" | "hard"
let selectedStartId = null;
let legalStartIds = new Set();
let legalTargetsMap = new Map(); // endId -> move object
let hoveredTargetId = null;
let isBotThinking = false;
let botTimerId = null;
let draggingFromStart = false;

const online = createOnlineRoom({
  gameId: "lasso",
  anchorEl: modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(seat, room) {
    setOnlineModeUI();
    if (!room?.state) {
      resetGame();
    }
  },
  onRoomUpdate(room, seat, { versionChanged }) {
    if (room.state && versionChanged) {
      state = room.state;
      selectedStartId = null;
      hoveredTargetId = null;
      draggingFromStart = false;
      renderAll();
      if (online.isActive() && room.phase === "playing" && state.winner !== null) {
        online.reportFinish(state.winner);
      }
    } else if (online.isActive() && room.phase === "playing" && !room.state) {
      selectedStartId = null;
      hoveredTargetId = null;
      draggingFromStart = false;
      state = createInitialState();
      state.currentPlayer = online.getFirstSeat();
      renderAll();
      if (seat === 1) {
        online.pushState(state);
      }
    } else {
      if (!room.state && room.phase === "setup" && (state.moves.length > 0 || state.winner !== null)) {
        selectedStartId = null;
        hoveredTargetId = null;
        draggingFromStart = false;
        state = createInitialState();
      }
      renderAll();
    }
  },
  onExitOnline() {
    if (gameMode !== "online") return;
    resetGame();
  },
});

function svgElCreate(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function renderGridLabels() {
  gridLabelsLayer.innerHTML = "";
  const cols = ["A", "B", "C", "D", "E"];
  for (let i = 0; i < GRID_N; i++) {
    const x = ORIGIN + i * STEP;
    const y = ORIGIN + i * STEP;

    const colText = svgElCreate("text", {
      x,
      y: 28,
      "text-anchor": "middle",
      fill: "rgba(234,179,8,0.45)",
      "font-size": "11",
      "font-family": "JetBrains Mono, monospace",
      "font-weight": "700",
    });
    colText.textContent = cols[i];
    gridLabelsLayer.appendChild(colText);

    const rowText = svgElCreate("text", {
      x: 26,
      y: y + 4,
      "text-anchor": "middle",
      fill: "rgba(234,179,8,0.45)",
      "font-size": "11",
      "font-family": "JetBrains Mono, monospace",
      "font-weight": "700",
    });
    rowText.textContent = String(i + 1);
    gridLabelsLayer.appendChild(rowText);
  }
}

function playerLabel(player) {
  if (online.isActive() || gameMode === "online") {
    const seat = online.getSeat();
    const base = player === 1 ? "Người 1" : "Người 2";
    return seat === player ? `${base} (Bạn)` : base;
  }
  if (player === 1) return "Người 1";
  return gameMode === "bot" ? "Bot" : "Người 2";
}

function canLocalInteract() {
  if (state.winner !== null || isBotThinking) return false;
  if (online.isActive()) {
    if (!online.isReady()) return false;
    return state.currentPlayer === online.getSeat();
  }
  if (gameMode === "bot" && state.currentPlayer === 2) return false;
  return true;
}

function recomputeLegalCache() {
  if (state.winner !== null) {
    legalStartIds = new Set();
    legalTargetsMap = new Map();
    return;
  }
  legalStartIds = new Set(getLegalStarts(state));
  legalTargetsMap = new Map();
  if (selectedStartId !== null) {
    const targets = getLegalTargets(state, selectedStartId);
    for (const m of targets) {
      legalTargetsMap.set(m.endId, m);
    }
  }
}

function renderMoves() {
  movesLayer.innerHTML = "";
  state.moves.forEach((move, idx) => {
    const palette = PLAYER_COLORS[move.player];
    const isLatest = idx === state.moves.length - 1;

    const path = svgElCreate("path", {
      d: move.svgPath,
      stroke: palette.stroke,
      class: `lasso-path ${isLatest ? "lasso-animate" : ""}`,
      filter: palette.glow,
    });
    movesLayer.appendChild(path);

    const loop = svgElCreate("circle", {
      cx: move.lassoCenter.x,
      cy: move.lassoCenter.y,
      r: R_LASSO,
      stroke: palette.stroke,
      fill: palette.fill,
      class: `lasso-loop ${isLatest ? "lasso-animate" : ""}`,
      filter: palette.glow,
    });
    movesLayer.appendChild(loop);
  });
}

function renderPreview() {
  previewLayer.innerHTML = "";
  if (hoveredTargetId === null || selectedStartId === null) return;
  const move = legalTargetsMap.get(hoveredTargetId);
  if (!move) return;

  const palette = PLAYER_COLORS[state.currentPlayer];

  const path = svgElCreate("path", {
    d: move.svgPath,
    stroke: palette.stroke,
    "stroke-width": "3",
    "stroke-dasharray": "6 5",
    "stroke-linecap": "round",
    fill: "none",
    opacity: "0.85",
  });
  previewLayer.appendChild(path);

  const loop = svgElCreate("circle", {
    cx: move.lassoCenter.x,
    cy: move.lassoCenter.y,
    r: R_LASSO,
    stroke: palette.stroke,
    fill: palette.fill,
    "fill-opacity": "0.18",
    "stroke-width": "2.5",
    "stroke-dasharray": "5 4",
    opacity: "0.9",
  });
  previewLayer.appendChild(loop);
}

function renderDots() {
  dotsLayer.innerHTML = "";
  const isHumanTurn = canLocalInteract();

  for (const dot of state.dots) {
    const g = svgElCreate("g", {
      transform: `translate(${dot.x}, ${dot.y})`,
    });

    const isSelected = dot.id === selectedStartId;
    const isLegalTarget = selectedStartId !== null && legalTargetsMap.has(dot.id);
    const isLegalStart = selectedStartId === null && legalStartIds.has(dot.id);

    // Selected halo
    if (isSelected) {
      const selRing = svgElCreate("circle", {
        cx: 0,
        cy: 0,
        r: 15,
        fill: "none",
        stroke: PLAYER_COLORS[state.currentPlayer].stroke,
        "stroke-width": "2.5",
        "stroke-dasharray": "5 3",
        class: "dot-selected-ring",
      });
      g.appendChild(selRing);
    }

    // Legal target highlight ring
    if (isLegalTarget && isHumanTurn) {
      const targetRing = svgElCreate("circle", {
        cx: 0,
        cy: 0,
        r: 15,
        fill: "rgba(52, 211, 153, 0.16)",
        stroke: "#34D399",
        "stroke-width": "2",
        class: "dot-target-ring",
      });
      g.appendChild(targetRing);
    }

    // Used-once start indicator ring (1/2)
    if (!dot.lassoed && dot.startCount === 1) {
      const usedOnceRing = svgElCreate("circle", {
        cx: 0,
        cy: 0,
        r: 11,
        fill: "none",
        stroke: "rgba(251, 191, 36, 0.7)",
        "stroke-width": "1.5",
        "stroke-dasharray": "3 3",
      });
      g.appendChild(usedOnceRing);
    }

    // Core dot visual
    let dotFill = "#FAF3EB";
    let dotStroke = "rgba(234, 179, 8, 0.45)";
    let dotRadius = 6.5;

    if (dot.lassoed) {
      dotFill = "#94A3B8";
      dotStroke = "none";
      dotRadius = 5;
    } else if (dot.startCount >= 2) {
      dotFill = "#64748B";
      dotStroke = "rgba(148, 163, 184, 0.4)";
      dotRadius = 5.5;
    } else if (isSelected) {
      dotFill = PLAYER_COLORS[state.currentPlayer].stroke;
      dotStroke = "#FFFFFF";
      dotRadius = 8;
    } else if (isLegalTarget) {
      dotFill = "#34D399";
      dotStroke = "#ECFDF5";
      dotRadius = 7.5;
    } else if (isLegalStart && isHumanTurn) {
      dotFill = "#FAF3EB";
      dotStroke = "rgba(234, 179, 8, 0.85)";
      dotRadius = 7;
    }

    const core = svgElCreate("circle", {
      cx: 0,
      cy: 0,
      r: dotRadius,
      fill: dotFill,
      stroke: dotStroke,
      "stroke-width": "1.5",
    });
    g.appendChild(core);

    // Invisible hit area
    const canInteract =
      isHumanTurn && (isSelected || isLegalTarget || (selectedStartId === null && isLegalStart));
    const hit = svgElCreate("circle", {
      cx: 0,
      cy: 0,
      r: 22,
      fill: "transparent",
      class: `dot-hit ${canInteract ? "" : "disabled"}`,
      "data-dot-id": dot.id,
    });

    if (canInteract) {
      hit.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        handleDotPointerDown(dot.id);
      });
      hit.addEventListener("pointerenter", () => {
        if (isLegalTarget) {
          hoveredTargetId = dot.id;
          renderPreview();
        }
      });
      hit.addEventListener("pointerleave", () => {
        if (hoveredTargetId === dot.id) {
          hoveredTargetId = null;
          renderPreview();
        }
      });
    }

    g.appendChild(hit);
    dotsLayer.appendChild(g);
  }
}

function renderStatusAndHistory() {
  const unusedCount = state.dots.filter((d) => !d.lassoed && d.startCount === 0).length;
  moveCountValEl.textContent = String(state.moves.length);
  unusedCountValEl.textContent = `${unusedCount} / 25`;

  // Turn indicator
  const palette = PLAYER_COLORS[state.currentPlayer];
  turnBadgeEl.className = `px-4 py-1.5 rounded-full border font-display font-bold text-xs sm:text-sm inline-flex items-center gap-2 transition ${palette.badgeBg}`;
  turnDotEl.className = `w-2.5 h-2.5 rounded-full ${palette.dotBg}`;

  if (state.winner !== null) {
    const winName = playerLabel(state.winner);
    turnTextEl.textContent = `${winName} thắng!`;
    hintTextEl.textContent = `Ván đấu kết thúc sau ${state.moves.length} lượt.`;
    winnerTitleEl.textContent = `${winName} chiến thắng!`;
    winnerDescEl.textContent = `${playerLabel(state.winner === 1 ? 2 : 1)} không còn nước đi hợp lệ. ${winName} là người khoanh thòng lọng cuối cùng.`;
    winnerOverlay.hidden = false;
  } else {
    winnerOverlay.hidden = true;
    if (online.isActive() && !online.isReady()) {
      turnTextEl.textContent = "Đang chờ đối thủ...";
      hintTextEl.textContent = "Tạo phòng, ghép ngẫu nhiên hoặc nhập mã phòng để bắt đầu ván đấu online.";
    } else if (isBotThinking) {
      turnTextEl.textContent = "Bot đang suy nghĩ...";
      hintTextEl.textContent = "Vui lòng chờ Bot chọn đường nối và khoanh thòng lọng.";
    } else if (online.isActive() && state.currentPlayer !== online.getSeat()) {
      turnTextEl.textContent = `Lượt ${playerLabel(state.currentPlayer)}`;
      hintTextEl.textContent = "Đang chờ đối thủ thực hiện nước đi...";
    } else {
      turnTextEl.textContent = `Lượt ${playerLabel(state.currentPlayer)}`;
      if (selectedStartId === null) {
        hintTextEl.textContent = "Bước 1: Chọn chấm xuất phát (mỗi chấm tối đa 2 lần xuất phát).";
      } else {
        const startLabel = state.dots[selectedStartId].label;
        hintTextEl.textContent = `Bước 2: Chọn chấm đích màu xanh lá từ ${startLabel} để khoanh thòng lọng (hoặc bấm lại ${startLabel} để hủy).`;
      }
    }
  }

  // History list (latest first)
  if (state.moves.length === 0) {
    moveHistoryEl.innerHTML = `<div class="text-dark-on-surface-variant/70 italic">Chưa có nước đi nào.</div>`;
  } else {
    moveHistoryEl.innerHTML = [...state.moves]
      .reverse()
      .map((m, revIdx) => {
        const num = state.moves.length - revIdx;
        const sLabel = state.dots[m.startId].label;
        const eLabel = state.dots[m.endId].label;
        const colorCls = m.player === 1 ? "text-gold" : "text-dark-secondary";
        const pName = m.player === 1 ? "P1" : gameMode === "bot" ? "Bot" : "P2";
        return `
          <div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-dark-surface-container border border-gold/15">
            <span class="text-dark-on-surface-variant">#${num}</span>
            <span class="font-bold ${colorCls}">${pName}</span>
            <span class="text-dark-on-surface">${sLabel} → ⭕${eLabel}</span>
          </div>
        `;
      })
      .join("");
  }
}

function renderAll() {
  recomputeLegalCache();
  renderMoves();
  renderPreview();
  renderDots();
  renderStatusAndHistory();
}

async function commitMove(move) {
  selectedStartId = null;
  hoveredTargetId = null;
  draggingFromStart = false;
  state = applyMove(state, move);
  renderAll();

  if (online.isActive()) {
    if (online.isReady()) {
      await online.pushState(state);
      if (state.winner !== null) {
        await online.reportFinish(state.winner);
      }
    }
    return;
  }

  if (state.winner === null && gameMode === "bot" && state.currentPlayer === 2) {
    triggerBotTurn();
  }
}

function triggerBotTurn() {
  isBotThinking = true;
  renderAll();

  botTimerId = window.setTimeout(() => {
    botTimerId = null;
    const move = chooseBotMove(state, botDifficulty);
    isBotThinking = false;
    if (move) {
      commitMove(move);
    } else {
      renderAll();
    }
  }, 420);
}

function handleDotPointerDown(dotId) {
  if (!canLocalInteract()) return;

  if (selectedStartId === null) {
    if (legalStartIds.has(dotId)) {
      selectedStartId = dotId;
      draggingFromStart = true;
      renderAll();
    }
    return;
  }

  if (dotId === selectedStartId) {
    selectedStartId = null;
    hoveredTargetId = null;
    draggingFromStart = false;
    renderAll();
    return;
  }

  const move = legalTargetsMap.get(dotId);
  if (move) {
    commitMove(move);
  }
}

// Support drag-and-release onto a legal target dot
svgEl.addEventListener("pointerup", (e) => {
  if (!draggingFromStart || selectedStartId === null || !canLocalInteract()) {
    draggingFromStart = false;
    return;
  }

  const rect = svgEl.getBoundingClientRect();
  const sx = ((e.clientX - rect.left) / rect.width) * BOARD_SIZE;
  const sy = ((e.clientY - rect.top) / rect.height) * BOARD_SIZE;

  for (const [endId, move] of legalTargetsMap.entries()) {
    const dot = state.dots[endId];
    if (Math.hypot(sx - dot.x, sy - dot.y) <= 24) {
      commitMove(move);
      return;
    }
  }
  draggingFromStart = false;
});

function resetGame({ pushOnline = false } = {}) {
  if (pushOnline && online.isActive()) {
    online.requestRematch();
    return;
  }
  if (botTimerId !== null) {
    clearTimeout(botTimerId);
    botTimerId = null;
  }
  isBotThinking = false;
  selectedStartId = null;
  hoveredTargetId = null;
  draggingFromStart = false;
  state = createInitialState();
  renderAll();
  if (pushOnline && online.isActive() && online.isReady()) {
    online.pushState(state);
  }
}

function setOnlineModeUI() {
  if (botTimerId !== null) {
    clearTimeout(botTimerId);
    botTimerId = null;
  }
  isBotThinking = false;
  gameMode = "online";
  modePvpBtn.classList.remove("active");
  modeBotBtn.classList.remove("active");
  modeOnlineBtn.classList.add("active");
  botSettingsRow.hidden = true;
  modeBadgeEl.textContent = "2 Người Online";
  p2LegendLabelEl.textContent = "Người 2 (Ngọc)";
}

function setMode(mode) {
  if (mode === "online") {
    setOnlineModeUI();
    online.show();
    resetGame();
    return;
  }
  online.hide();
  modeOnlineBtn.classList.remove("active");
  gameMode = mode;
  modePvpBtn.classList.toggle("active", mode === "pvp");
  modeBotBtn.classList.toggle("active", mode === "bot");
  botSettingsRow.hidden = mode !== "bot";
  modeBadgeEl.textContent = mode === "bot" ? "Đấu với Bot" : "2 Người";
  p2LegendLabelEl.textContent = mode === "bot" ? "Bot (Ngọc)" : "Người 2 (Ngọc)";
  resetGame();
}

function setBotDifficulty(diff) {
  botDifficulty = diff;
  botEasyBtn.classList.toggle("active", diff === "easy");
  botHardBtn.classList.toggle("active", diff === "hard");
}

function openRulesModal() {
  rulesModal.hidden = false;
}

function closeRulesModal() {
  rulesModal.hidden = true;
}

// Wire Events
modePvpBtn.addEventListener("click", () => setMode("pvp"));
modeOnlineBtn.addEventListener("click", () => setMode("online"));
modeBotBtn.addEventListener("click", () => setMode("bot"));
botEasyBtn.addEventListener("click", () => setBotDifficulty("easy"));
botHardBtn.addEventListener("click", () => setBotDifficulty("hard"));
resetBtn.addEventListener("click", () => resetGame({ pushOnline: true }));
playAgainOverlayBtn.addEventListener("click", () => resetGame({ pushOnline: true }));

rulesBtn.addEventListener("click", openRulesModal);
closeRulesBtn.addEventListener("click", closeRulesModal);
confirmRulesBtn.addEventListener("click", closeRulesModal);
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) closeRulesModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !rulesModal.hidden) closeRulesModal();
});

if (logoutBtn) {
  logoutBtn.addEventListener("click", () => logout());
}

// Init
async function init() {
  renderGridLabels();
  if (online.autoJoinFromUrl()) {
    setOnlineModeUI();
  }
  renderAll();

  const me = await requireSession("/login/");
  if (!me) return;
  userNameEl.textContent = me.username;
  balanceEl.textContent = formatCoins(me.balance);
  if (adminLinkEl) {
    adminLinkEl.hidden = me.role !== "admin";
  }
}

init();
