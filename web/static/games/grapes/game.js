import { formatCoins, logout, requireSession } from "/shared/api.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  GRAPE_NODES,
  GRAPE_RADIUS,
  applyAction,
  createInitialState,
  getLegalMoves,
} from "./engine.js";
import { chooseBotMove } from "./ai.js";

const SVG_NS = "http://www.w3.org/2000/svg";

// Header user bar elements
const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");
if (logoutBtn) logoutBtn.addEventListener("click", () => logout());

// Board & controls
const linksLayerEl = document.getElementById("linksLayer");
const grapesLayerEl = document.getElementById("grapesLayer");
const modePvpBtn = document.getElementById("modePvpBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const modeBotBtn = document.getElementById("modeBotBtn");
const restartBtn = document.getElementById("restartBtn");
const rulesBtn = document.getElementById("rulesBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const okRulesBtn = document.getElementById("okRulesBtn");

const turnDotEl = document.getElementById("turnDot");
const turnTextEl = document.getElementById("turnText");
const phaseBadgeEl = document.getElementById("phaseBadge");

const p1CardEl = document.getElementById("p1Card");
const p2CardEl = document.getElementById("p2Card");
const p2TagEl = document.getElementById("p2Tag");
const p2NameEl = document.getElementById("p2Name");
const p1PosTextEl = document.getElementById("p1PosText");
const p2PosTextEl = document.getElementById("p2PosText");
const p1MovesBadgeEl = document.getElementById("p1MovesBadge");
const p2MovesBadgeEl = document.getElementById("p2MovesBadge");

const statTotalEl = document.getElementById("statTotal");
const statEmptyEl = document.getElementById("statEmpty");
const statShadedEl = document.getElementById("statShaded");
const moveLogEl = document.getElementById("moveLog");

let state = createInitialState("pvp");
let botTimer = null;

function serializeState(s) {
  return {
    mode: s.mode,
    firstSeat: s.firstSeat ?? null,
    phase: s.phase,
    turn: s.turn,
    pos: { 1: s.pos[1], 2: s.pos[2] },
    shaded: Array.from(s.shaded),
    moves: { 1: s.moves[1], 2: s.moves[2] },
    winner: s.winner,
    loser: s.loser,
    history: s.history.slice(),
  };
}

function deserializeState(raw) {
  return {
    mode: raw?.mode || "pvp",
    firstSeat: raw?.firstSeat ?? null,
    phase: raw?.phase || "setup_p1",
    turn: raw?.turn ?? 1,
    pos: {
      1: raw?.pos?.[1] ?? raw?.pos?.["1"] ?? null,
      2: raw?.pos?.[2] ?? raw?.pos?.["2"] ?? null,
    },
    shaded: new Set(raw?.shaded || []),
    moves: {
      1: raw?.moves?.[1] ?? raw?.moves?.["1"] ?? 0,
      2: raw?.moves?.[2] ?? raw?.moves?.["2"] ?? 0,
    },
    winner: raw?.winner ?? null,
    loser: raw?.loser ?? null,
    history: Array.isArray(raw?.history) ? raw.history.slice() : [],
  };
}

function activateOnlineModeUI() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  modeOnlineBtn.classList.add("active");
  modePvpBtn.classList.remove("active");
  modeBotBtn.classList.remove("active");
}

const online = createOnlineRoom({
  gameId: "grapes",
  anchorEl: modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    activateOnlineModeUI();
    if (!room.state) {
      state = createInitialState("pvp");
      renderAll();
    }
  },
  onRoomUpdate(room, seat, { versionChanged }) {
    if (room.state && versionChanged) {
      state = deserializeState(room.state);
      renderAll();
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createInitialState("pvp", online.getFirstSeat());
      renderAll();
      online.pushState(serializeState(state));
    } else if (!room.state && room.phase === "setup") {
      state = createInitialState("pvp", online.getFirstSeat());
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    if (modeOnlineBtn.classList.contains("active")) {
      online.hide();
      modeOnlineBtn.classList.remove("active");
      resetGame("pvp");
    }
  },
});

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function renderLinks() {
  linksLayerEl.innerHTML = "";
  for (const node of GRAPE_NODES) {
    for (const nbId of node.neighbors) {
      if (nbId <= node.id) continue;
      const nb = GRAPE_NODES[nbId];
      linksLayerEl.appendChild(
        createSvgEl("line", {
          x1: node.x,
          y1: node.y,
          x2: nb.x,
          y2: nb.y,
          stroke: "rgba(192, 132, 252, 0.22)",
          "stroke-width": 2,
        })
      );
    }
  }
}

function isBotTurn() {
  return (
    state.mode === "bot" &&
    state.phase !== "gameover" &&
    state.turn === 2 &&
    (state.phase === "setup_p2" || state.phase === "play")
  );
}

function playerLabel(p) {
  if (p === 1) return "Người chơi 1";
  return state.mode === "bot" ? "Bot" : "Người chơi 2";
}

function renderBoard() {
  grapesLayerEl.innerHTML = "";
  const canAct =
    !isBotTurn() &&
    (!online.isActive() || (online.isReady() && state.turn === online.getSeat()));
  const legalSet = new Set(canAct ? getLegalMoves(state, state.turn) : []);

  for (const node of GRAPE_NODES) {
    const isP1 = state.pos[1] === node.id;
    const isP2 = state.pos[2] === node.id;
    const isShaded = state.shaded.has(node.id);
    const isLegal = legalSet.has(node.id);

    const g = createSvgEl("g", {
      class: [
        "grape-node",
        isLegal ? "clickable legal-target" : "",
        isP1 ? "p1-here" : "",
        isP2 ? "p2-here" : "",
      ]
        .filter(Boolean)
        .join(" "),
      "data-id": node.id,
      role: "button",
      "aria-label": `Quả nho ${node.label}`,
    });

    // Main grape circle
    const fill = isShaded ? "url(#grapeShadedGrad)" : "url(#grapeEmptyGrad)";
    g.appendChild(
      createSvgEl("circle", {
        cx: node.x,
        cy: node.y,
        r: GRAPE_RADIUS - 2,
        fill,
      })
    );

    // Shaded hatch overlay + X mark
    if (isShaded) {
      g.appendChild(
        createSvgEl("circle", {
          cx: node.x,
          cy: node.y,
          r: GRAPE_RADIUS - 2,
          fill: "url(#shadedHatch)",
        })
      );
      g.appendChild(
        createSvgEl("path", {
          d: `M ${node.x - 7} ${node.y - 7} L ${node.x + 7} ${node.y + 7} M ${node.x + 7} ${node.y - 7} L ${node.x - 7} ${node.y + 7}`,
          stroke: "rgba(244, 63, 94, 0.55)",
          "stroke-width": 2.4,
          "stroke-linecap": "round",
        })
      );
    } else {
      // Glossy highlight on unshaded grapes
      g.appendChild(
        createSvgEl("ellipse", {
          cx: node.x - 8,
          cy: node.y - 9,
          rx: 6.5,
          ry: 3.5,
          transform: `rotate(-25 ${node.x - 8} ${node.y - 9})`,
          fill: "rgba(255,255,255,0.28)",
          "pointer-events": "none",
        })
      );
    }

    // Ring for legal / P1 / P2
    g.appendChild(
      createSvgEl("circle", {
        class: "grape-ring",
        cx: node.x,
        cy: node.y,
        r: GRAPE_RADIUS - 2,
        fill: "none",
        stroke: isShaded ? "rgba(255,255,255,0.14)" : "rgba(216, 180, 254, 0.4)",
        "stroke-width": 1.6,
      })
    );

    // Node number or player badge
    if (isP1 || isP2) {
      const badgeColor = isP1 ? "#facc15" : "#34d399";
      const textColor = "#110a06";
      const label = isP1 ? "P1" : state.mode === "bot" ? "BOT" : "P2";
      g.appendChild(
        createSvgEl("circle", {
          cx: node.x,
          cy: node.y,
          r: 13,
          fill: badgeColor,
          stroke: "#110a06",
          "stroke-width": 2,
        })
      );
      const txt = createSvgEl("text", {
        x: node.x,
        y: node.y + 4,
        "text-anchor": "middle",
        fill: textColor,
        "font-family": "JetBrains Mono, monospace",
        "font-size": label.length > 2 ? "9.5" : "11",
        "font-weight": "800",
      });
      txt.textContent = label;
      g.appendChild(txt);
    } else if (!isShaded) {
      const txt = createSvgEl("text", {
        x: node.x,
        y: node.y + 4,
        "text-anchor": "middle",
        fill: isLegal ? "#ecfeff" : "rgba(250, 243, 235, 0.65)",
        "font-family": "JetBrains Mono, monospace",
        "font-size": "11",
        "font-weight": isLegal ? "800" : "600",
      });
      txt.textContent = node.label;
      g.appendChild(txt);
    }

    if (isLegal) {
      g.addEventListener("click", () => handleNodeClick(node.id));
    }

    grapesLayerEl.appendChild(g);
  }
}

function renderStatus() {
  // Mode buttons
  const isOnline = online.isActive();
  modePvpBtn.classList.toggle("active", !isOnline && state.mode === "pvp");
  modeBotBtn.classList.toggle("active", !isOnline && state.mode === "bot");
  modeOnlineBtn.classList.toggle("active", isOnline);
  p2TagEl.textContent = !isOnline && state.mode === "bot" ? "BOT" : "P2";
  p2NameEl.textContent = !isOnline && state.mode === "bot" ? "Bot (AI)" : "Người chơi 2";

  // Player cards
  const activeP1 = state.phase !== "gameover" && state.turn === 1;
  const activeP2 = state.phase !== "gameover" && state.turn === 2;
  p1CardEl.classList.toggle("active-turn", activeP1);
  p2CardEl.classList.toggle("active-turn", activeP2);

  p1PosTextEl.textContent =
    state.pos[1] !== null ? `Quả #${state.pos[1] + 1}` : "Chưa chọn vị trí";
  p2PosTextEl.textContent =
    state.pos[2] !== null ? `Quả #${state.pos[2] + 1}` : "Chưa chọn vị trí";
  p1MovesBadgeEl.textContent = `${state.moves[1]} nước`;
  p2MovesBadgeEl.textContent = `${state.moves[2]} nước`;

  // Stats
  const total = GRAPE_NODES.length;
  const shaded = state.shaded.size;
  const occupied = (state.pos[1] !== null ? 1 : 0) + (state.pos[2] !== null ? 1 : 0);
  statTotalEl.textContent = String(total);
  statShadedEl.textContent = String(shaded);
  statEmptyEl.textContent = String(total - shaded - occupied);

  // Turn banner
  if (online.isActive() && !online.isReady()) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-gold animate-pulse";
    turnTextEl.textContent = "Đang chờ người chơi thứ 2 vào phòng...";
    phaseBadgeEl.textContent = "CHỜ ĐỐI THỦ";
  } else if (state.phase === "setup_p1") {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    turnTextEl.textContent = online.isActive()
      ? online.getSeat() === 1
        ? "Chọn vị trí: Bạn (P1) chọn quả nho xuất phát"
        : "Chọn vị trí: Đợi Người chơi 1 chọn quả nho xuất phát..."
      : "Chọn vị trí: Người chơi 1 chọn quả nho xuất phát";
    phaseBadgeEl.textContent = "CHỌN VỊ TRÍ";
  } else if (state.phase === "setup_p2") {
    turnDotEl.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse";
    turnTextEl.textContent = online.isActive()
      ? online.getSeat() === 2
        ? "Chọn vị trí: Bạn (P2) chọn quả nho xuất phát"
        : "Chọn vị trí: Đợi Người chơi 2 chọn quả nho xuất phát..."
      : state.mode === "bot"
        ? "Bot đang chọn quả nho xuất phát..."
        : "Chọn vị trí: Người chơi 2 chọn quả nho xuất phát (P2 đi trước!)";
    phaseBadgeEl.textContent = "CHỌN VỊ TRÍ";
  } else if (state.phase === "play") {
    const isP1 = state.turn === 1;
    turnDotEl.className = `w-3 h-3 rounded-full ${isP1 ? "bg-amber-400" : "bg-emerald-400"} animate-pulse`;
    turnTextEl.textContent = online.isActive()
      ? state.turn === online.getSeat()
        ? "Lượt của bạn: chọn quả nho tiếp xúc còn trống"
        : `Đợi lượt của ${playerLabel(state.turn)}...`
      : state.mode === "bot" && state.turn === 2
        ? "Lượt của Bot — đang tính nước đi..."
        : `Lượt của ${playerLabel(state.turn)}: chọn quả nho tiếp xúc còn trống`;
    phaseBadgeEl.textContent = "ĐANG ĐẤU";
  } else {
    turnDotEl.className = "w-3 h-3 rounded-full bg-gold";
    turnTextEl.textContent = `🏆 ${playerLabel(state.winner)} CHIẾN THẮNG! (${playerLabel(state.loser)} hết đường đi)`;
    phaseBadgeEl.textContent = "KẾT THÚC";
  }

  // Move log
  if (state.history.length === 0) {
    moveLogEl.innerHTML = `<div class="text-dark-on-surface-variant">Chưa có nước đi nào.</div>`;
  } else {
    moveLogEl.innerHTML = state.history
      .slice()
      .reverse()
      .map((entry, idx) => {
        const num = state.history.length - idx;
        const color = entry.player === 1 ? "text-amber-300" : "text-emerald-300";
        const who = entry.player === 1 ? "P1" : state.mode === "bot" ? "BOT" : "P2";
        const desc =
          entry.type === "place"
            ? `đặt tại #${entry.to + 1}`
            : `#${entry.from + 1} → #${entry.to + 1} (tô kín #${entry.from + 1})`;
        return `<div class="flex items-center justify-between gap-2 px-2 py-1 rounded bg-dark-surface-container/70">
          <span class="${color} font-bold">${num}. ${who}</span>
          <span class="text-dark-on-surface">${desc}</span>
        </div>`;
      })
      .join("");
  }
}

function renderAll() {
  renderBoard();
  renderStatus();
}

function scheduleBotIfNeeded() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  if (!isBotTurn()) return;

  botTimer = setTimeout(() => {
    botTimer = null;
    const moveId = chooseBotMove(state, 2);
    if (moveId === null || moveId === undefined) return;
    const next = applyAction(state, moveId);
    if (next) {
      state = next;
      renderAll();
    }
  }, 420);
}

async function handleNodeClick(nodeId) {
  if (isBotTurn()) return;
  if (online.isActive()) {
    if (!online.isReady() || state.turn !== online.getSeat()) return;
  }
  const next = applyAction(state, nodeId);
  if (!next) return;
  state = next;
  renderAll();
  if (online.isActive()) {
    await online.pushState(serializeState(state));
    if (state.phase === "gameover" && state.winner && online.isReady()) {
      await online.reportFinish(state.winner);
    }
  } else {
    scheduleBotIfNeeded();
  }
}

function resetGame(newMode = state.mode) {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  state = createInitialState(newMode);
  renderAll();
}

// Event listeners
modePvpBtn.addEventListener("click", () => {
  modeOnlineBtn.classList.remove("active");
  online.hide();
  resetGame("pvp");
});
modeOnlineBtn.addEventListener("click", () => {
  activateOnlineModeUI();
  state = createInitialState("pvp");
  online.show();
  renderAll();
});
modeBotBtn.addEventListener("click", () => {
  modeOnlineBtn.classList.remove("active");
  online.hide();
  resetGame("bot");
});
restartBtn.addEventListener("click", () => {
  if (online.isActive()) {
    online.requestRematch();
    return;
  }
  resetGame(state.mode);
});

rulesBtn.addEventListener("click", () => {
  rulesModal.hidden = false;
});
closeRulesBtn.addEventListener("click", () => {
  rulesModal.hidden = true;
});
okRulesBtn.addEventListener("click", () => {
  rulesModal.hidden = true;
});
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) rulesModal.hidden = true;
});

async function init() {
  renderLinks();
  renderAll();
  if (online.autoJoinFromUrl()) {
    activateOnlineModeUI();
    renderAll();
  }
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (userNameEl) userNameEl.textContent = me.username;
    if (balanceEl) balanceEl.textContent = formatCoins(me.balance);
    if (adminLinkEl) adminLinkEl.hidden = me.role !== "admin";
  } catch (err) {
    console.warn("Không tải được phiên người dùng:", err);
  }
}

init();
