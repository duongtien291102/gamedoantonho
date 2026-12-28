import { formatCoins, logout, requireSession } from "/shared/api.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  applyBridge,
  createGameState,
  getAllValidBridges,
  getValidEnds,
  getValidMiddles,
  getValidStarts,
} from "./engine.js";
import { chooseBotMove } from "./ai.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const els = {
  balance: document.getElementById("balance"),
  adminLink: document.getElementById("adminLink"),
  userName: document.getElementById("userName"),
  logoutBtn: document.getElementById("logoutBtn"),

  modeBotBtn: document.getElementById("modeBotBtn"),
  modePvpBtn: document.getElementById("modePvpBtn"),
  modeOnlineBtn: document.getElementById("modeOnlineBtn"),
  difficultyWrap: document.getElementById("difficultyWrap"),
  diffEasyBtn: document.getElementById("diffEasyBtn"),
  diffHardBtn: document.getElementById("diffHardBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  resetBtn: document.getElementById("resetBtn"),

  p1Card: document.getElementById("p1Card"),
  p2Card: document.getElementById("p2Card"),
  p1Label: document.getElementById("p1Label"),
  p2Label: document.getElementById("p2Label"),
  p1Score: document.getElementById("p1Score"),
  p2Score: document.getElementById("p2Score"),

  stepBadge: document.getElementById("stepBadge"),
  cancelStepBtn: document.getElementById("cancelStepBtn"),
  turnPrompt: document.getElementById("turnPrompt"),
  mapStats: document.getElementById("mapStats"),
  turnCountBadge: document.getElementById("turnCountBadge"),
  moveLog: document.getElementById("moveLog"),

  layerRegions: document.getElementById("layerRegions"),
  layerLocks: document.getElementById("layerLocks"),
  layerBridges: document.getElementById("layerBridges"),
  layerPreview: document.getElementById("layerPreview"),
  layerLabels: document.getElementById("layerLabels"),

  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  confirmRulesBtn: document.getElementById("confirmRulesBtn"),

  gameOverModal: document.getElementById("gameOverModal"),
  winnerIcon: document.getElementById("winnerIcon"),
  winnerTitle: document.getElementById("winnerTitle"),
  winnerDesc: document.getElementById("winnerDesc"),
  finalP1Name: document.getElementById("finalP1Name"),
  finalP1Score: document.getElementById("finalP1Score"),
  finalP2Name: document.getElementById("finalP2Name"),
  finalP2Score: document.getElementById("finalP2Score"),
  inspectBoardBtn: document.getElementById("inspectBoardBtn"),
  playAgainModalBtn: document.getElementById("playAgainModalBtn"),
};

let state = createGameState({ mode: "bot", difficulty: "hard" });
let hoveredRegionId = null;
let botTimer = null;

const online = createOnlineRoom({
  gameId: "bridges",
  anchorEl: els.modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(seat, room) {
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
    hoveredRegionId = null;
    els.gameOverModal.hidden = true;
    if (!room?.state) {
      state = createGameState({ mode: "online", difficulty: state.difficulty });
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged }) {
    if (room.state && versionChanged) {
      state = room.state;
      hoveredRegionId = null;
      renderAll();
      if (state.gameOver) {
        showGameOverModal();
        if (online.isActive() && room.phase === "playing") {
          online.reportFinish(state.winner || 0);
        }
      } else {
        els.gameOverModal.hidden = true;
      }
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      hoveredRegionId = null;
      els.gameOverModal.hidden = true;
      state = createGameState({ mode: "online", difficulty: state.difficulty });
      state.currentPlayer = online.getFirstSeat();
      renderAll();
      online.pushState(state);
    } else {
      if (!room.state && (room.phase === "setup" || room.phase === "playing") && (state.bridges.length > 0 || state.gameOver)) {
        hoveredRegionId = null;
        els.gameOverModal.hidden = true;
        state = createGameState({ mode: "online", difficulty: state.difficulty });
      }
      renderAll();
    }
  },
  onExitOnline() {
    if (state.mode !== "online") return;
    hoveredRegionId = null;
    els.gameOverModal.hidden = true;
    state = createGameState({ mode: "online", difficulty: state.difficulty });
    renderAll();
  },
});

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function isBotTurn() {
  return !state.gameOver && state.mode === "bot" && state.currentPlayer === 2;
}

function canLocalInteract() {
  if (state.gameOver || isBotTurn()) return false;
  if (online.isActive()) {
    if (!online.isReady()) return false;
    return state.currentPlayer === online.getSeat();
  }
  return true;
}

function playerName(p) {
  if (online.isActive() || state.mode === "online") {
    const seat = online.getSeat();
    const base = p === 1 ? "Người chơi 1" : "Người chơi 2";
    return seat === p ? `${base} (Bạn)` : base;
  }
  if (p === 1) return state.mode === "bot" ? "Bạn (P1)" : "Người chơi 1";
  if (state.mode === "bot") return state.difficulty === "hard" ? "Bot (Khó)" : "Bot (Dễ)";
  return "Người chơi 2";
}

function getActiveHighlightSet() {
  if (!canLocalInteract()) return new Set();
  const sel = state.selected;
  if (sel.length === 0) return getValidStarts(state.regions);
  if (sel.length === 1) return getValidMiddles(state.regions, sel[0]);
  if (sel.length === 2) return getValidEnds(state.regions, sel[0], sel[1]);
  return new Set();
}

function drawBridgeGraphic(parent, pathIds, player, isPreview = false) {
  const pts = pathIds.map((id) => state.regions[id]);
  const d = `M ${pts[0].cx} ${pts[0].cy} L ${pts[1].cx} ${pts[1].cy} L ${pts[2].cx} ${pts[2].cy}`;
  const mainColor = player === 1 ? "#fbbf24" : "#34d399";
  const deckColor = player === 1 ? "#78350f" : "#064e3b";

  if (isPreview) {
    parent.appendChild(
      createSvgEl("path", {
        d,
        fill: "none",
        stroke: mainColor,
        "stroke-width": 6,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "stroke-dasharray": "8 6",
        opacity: 0.9,
      })
    );
    return;
  }

  const group = createSvgEl("g", { filter: "url(#bridgeShadow)" });
  // Outer bridge rails
  group.appendChild(
    createSvgEl("path", {
      d,
      fill: "none",
      stroke: mainColor,
      "stroke-width": 11,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    })
  );
  // Inner bridge deck
  group.appendChild(
    createSvgEl("path", {
      d,
      fill: "none",
      stroke: deckColor,
      "stroke-width": 5.5,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    })
  );

  // Anchor nodes at Start, Middle, End
  pts.forEach((pt, idx) => {
    group.appendChild(
      createSvgEl("circle", {
        cx: pt.cx,
        cy: pt.cy,
        r: idx === 1 ? 6.5 : 8,
        fill: mainColor,
        stroke: "#120b09",
        "stroke-width": 2,
      })
    );
  });

  parent.appendChild(group);
}

function renderMap() {
  els.layerRegions.innerHTML = "";
  els.layerLocks.innerHTML = "";
  els.layerBridges.innerHTML = "";
  els.layerPreview.innerHTML = "";
  els.layerLabels.innerHTML = "";

  const validSet = getActiveHighlightSet();
  const validStartsAll = state.selected.length === 0 ? validSet : getValidStarts(state.regions);

  for (const r of state.regions) {
    const ptsStr = r.polygon.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const poly = createSvgEl("polygon", { points: ptsStr, "data-id": r.id });

    const selIdx = state.selected.indexOf(r.id);
    const classes = ["region-poly"];

    if (r.owner === 1) {
      classes.push("locked-p1");
    } else if (r.owner === 2) {
      classes.push("locked-p2");
    } else if (selIdx >= 0) {
      classes.push(state.currentPlayer === 1 ? "selected-p1" : "selected-p2");
    } else if (state.selected.length > 0 && validSet.has(r.id)) {
      classes.push("valid-next");
    } else if (state.selected.length === 0 && validSet.has(r.id)) {
      classes.push("playable-start");
    } else if (state.selected.length === 0 && !validStartsAll.has(r.id)) {
      classes.push("dead-island");
    }

    poly.setAttribute("class", classes.join(" "));
    poly.addEventListener("click", () => handleRegionClick(r.id));
    poly.addEventListener("mouseenter", () => {
      if (hoveredRegionId !== r.id) {
        hoveredRegionId = r.id;
        renderPreview();
      }
    });
    poly.addEventListener("mouseleave", () => {
      if (hoveredRegionId === r.id) {
        hoveredRegionId = null;
        renderPreview();
      }
    });

    els.layerRegions.appendChild(poly);

    // Subtle hatch overlay for locked regions
    if (r.owner !== 0) {
      els.layerLocks.appendChild(
        createSvgEl("polygon", {
          points: ptsStr,
          fill: r.owner === 1 ? "url(#lockPatternP1)" : "url(#lockPatternP2)",
          "pointer-events": "none",
        })
      );
    }

    // Region label or step marker
    const labelText = selIdx >= 0 ? `B${selIdx + 1}` : `${r.id + 1}`;
    const label = createSvgEl("text", {
      x: r.cx,
      y: r.cy,
      class: [
        "region-label",
        selIdx >= 0 ? "is-selected" : "",
        r.owner !== 0 ? "is-locked" : "",
      ]
        .filter(Boolean)
        .join(" "),
    });
    label.textContent = labelText;
    els.layerLabels.appendChild(label);
  }

  // Built bridges
  for (const bridge of state.bridges) {
    drawBridgeGraphic(els.layerBridges, bridge.path, bridge.player, false);
  }

  renderPreview();
}

function renderPreview() {
  els.layerPreview.innerHTML = "";
  if (!canLocalInteract() || state.selected.length === 0) return;

  const validSet = getActiveHighlightSet();
  const previewPath = [...state.selected];
  if (hoveredRegionId !== null && validSet.has(hoveredRegionId)) {
    previewPath.push(hoveredRegionId);
  }

  if (previewPath.length >= 2) {
    drawBridgeGraphic(els.layerPreview, previewPath, state.currentPlayer, true);
  }

  // Highlight selected anchors
  for (const id of state.selected) {
    const pt = state.regions[id];
    els.layerPreview.appendChild(
      createSvgEl("circle", {
        cx: pt.cx,
        cy: pt.cy,
        r: 9,
        fill: state.currentPlayer === 1 ? "#fbbf24" : "#34d399",
        stroke: "#120b09",
        "stroke-width": 2,
        "pointer-events": "none",
      })
    );
  }
}

function renderHUD() {
  const isOnline = online.isActive();
  els.p1Label.textContent = playerName(1);
  els.p2Label.textContent = playerName(2);
  els.p1Score.textContent = String(state.scores[1]);
  els.p2Score.textContent = String(state.scores[2]);

  els.p1Card.classList.toggle("active", !state.gameOver && (!isOnline || online.isReady()) && state.currentPlayer === 1);
  els.p2Card.classList.toggle("active", !state.gameOver && (!isOnline || online.isReady()) && state.currentPlayer === 2);

  els.modeBotBtn.classList.toggle("active", !isOnline && state.mode === "bot");
  els.modePvpBtn.classList.toggle("active", !isOnline && state.mode === "pvp");
  els.modeOnlineBtn.classList.toggle("active", isOnline);
  els.difficultyWrap.hidden = isOnline || state.mode !== "bot";
  els.diffEasyBtn.classList.toggle("active", state.difficulty === "easy");
  els.diffHardBtn.classList.toggle("active", state.difficulty === "hard");

  const step = state.selected.length + 1;
  els.cancelStepBtn.hidden = state.selected.length === 0 || !canLocalInteract();

  if (state.gameOver) {
    els.stepBadge.textContent = "KẾT THÚC";
    els.turnPrompt.textContent = `${playerName(state.winner)} giành chiến thắng!`;
  } else if (isOnline && !online.isReady()) {
    els.stepBadge.textContent = "CHỜ ĐỐI THỦ";
    els.turnPrompt.textContent = "Tạo phòng, ghép ngẫu nhiên hoặc nhập mã phòng để bắt đầu bắc cầu.";
  } else if (isBotTurn()) {
    els.stepBadge.textContent = "LƯỢT BOT";
    els.turnPrompt.textContent = "Bot đang tính toán đường bắc cầu...";
  } else if (isOnline && state.currentPlayer !== online.getSeat()) {
    els.stepBadge.textContent = "LƯỢT ĐỐI THỦ";
    els.turnPrompt.textContent = `Đang chờ ${playerName(state.currentPlayer)} bắc cầu...`;
  } else {
    els.stepBadge.textContent = `BƯỚC ${step} / 3`;
    if (step === 1) {
      els.turnPrompt.textContent = `${playerName(state.currentPlayer)}: Chọn vùng xuất phát (A)`;
    } else if (step === 2) {
      els.turnPrompt.textContent = `Đã chọn #${state.selected[0] + 1} → Chọn vùng trung gian liền kề (B)`;
    } else {
      els.turnPrompt.textContent = `Cầu #${state.selected[0] + 1} → #${state.selected[1] + 1} → Chọn vùng đích (C)`;
    }
  }

  const freeCount = state.regions.filter((r) => r.owner === 0).length;
  const validBridges = getAllValidBridges(state.regions, true).length;
  els.mapStats.textContent = `Vùng trống: ${freeCount} / ${state.regions.length} · Cầu khả dụng: ${validBridges}`;
  els.turnCountBadge.textContent = `${state.bridges.length} lượt`;
}

function renderMoveLog() {
  if (state.bridges.length === 0) {
    els.moveLog.innerHTML = `<div class="text-dark-on-surface-variant text-center py-6">Chưa có cây cầu nào được xây. Hãy chọn 3 vùng liền kề để bắt đầu!</div>`;
    return;
  }

  els.moveLog.innerHTML = state.bridges
    .slice()
    .reverse()
    .map((b) => {
      const isP1 = b.player === 1;
      const badgeCls = isP1
        ? "bg-amber-500/20 text-amber-300 border-amber-400/40"
        : "bg-emerald-500/20 text-emerald-300 border-emerald-400/40";
      const pathText = b.path.map((id) => `#${id + 1}`).join(" → ");
      return `
        <div class="p-2.5 rounded-xl bg-dark-surface-container border border-gold/20 flex items-center justify-between gap-2">
          <span class="px-2 py-0.5 rounded-md border text-[11px] font-bold ${badgeCls}">
            L${b.turn} · ${isP1 ? "P1" : state.mode === "bot" ? "Bot" : "P2"}
          </span>
          <span class="font-mono font-bold text-dark-on-surface">${pathText}</span>
        </div>
      `;
    })
    .join("");
}

function showGameOverModal() {
  const p1Won = state.winner === 1;
  els.winnerIcon.textContent = state.mode === "bot" && !p1Won ? "🤖" : "🏆";
  els.winnerTitle.textContent = `${playerName(state.winner).toUpperCase()} THẮNG!`;
  els.winnerDesc.textContent = `${playerName(state.winner === 1 ? 2 : 1)} không còn bộ 3 vùng liền kề nào để bắc cầu.`;
  els.finalP1Name.textContent = playerName(1);
  els.finalP1Score.textContent = `${state.scores[1]} cầu`;
  els.finalP2Name.textContent = playerName(2);
  els.finalP2Score.textContent = `${state.scores[2]} cầu`;
  els.gameOverModal.hidden = false;
}

function renderAll() {
  renderHUD();
  renderMap();
  renderMoveLog();
}

async function handleRegionClick(regionId) {
  if (!canLocalInteract()) return;

  const sel = state.selected;
  // Allow clicking an already-selected node to step back
  const existingIdx = sel.indexOf(regionId);
  if (existingIdx !== -1) {
    state.selected = sel.slice(0, existingIdx);
    renderAll();
    return;
  }

  const validSet = getActiveHighlightSet();
  if (!validSet.has(regionId)) return;

  if (sel.length < 2) {
    state.selected.push(regionId);
    renderAll();
    return;
  }

  // Step 3: complete the bridge
  const [a, b] = sel;
  if (applyBridge(state, a, b, regionId)) {
    hoveredRegionId = null;
    renderAll();
    if (state.gameOver) {
      showGameOverModal();
    }
    if (online.isActive()) {
      if (online.isReady()) {
        await online.pushState(state);
        if (state.gameOver) {
          await online.reportFinish(state.winner || 0);
        }
      }
      return;
    }
    if (!state.gameOver && isBotTurn()) {
      scheduleBotTurn();
    }
  }
}

function scheduleBotTurn() {
  if (botTimer) clearTimeout(botTimer);
  botTimer = setTimeout(() => {
    botTimer = null;
    if (!isBotTurn()) return;
    const move = chooseBotMove(state);
    if (move) {
      applyBridge(state, move[0], move[1], move[2]);
    }
    renderAll();
    if (state.gameOver) {
      showGameOverModal();
    }
  }, 420);
}

function startNewGame({ mode = state.mode, difficulty = state.difficulty, pushOnline = false } = {}) {
  if (pushOnline && online.isActive()) {
    els.gameOverModal.hidden = true;
    online.requestRematch();
    return;
  }
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  hoveredRegionId = null;
  els.gameOverModal.hidden = true;
  state = createGameState({ mode, difficulty });
  renderAll();
  if (pushOnline && online.isActive() && online.isReady()) {
    online.pushState(state);
  }
}

function enterOnlineMode() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  hoveredRegionId = null;
  els.gameOverModal.hidden = true;
  state = createGameState({ mode: "online", difficulty: state.difficulty });
  online.show();
  renderAll();
}

// Event bindings
els.modeBotBtn.addEventListener("click", () => {
  online.hide();
  els.modeOnlineBtn.classList.remove("active");
  startNewGame({ mode: "bot" });
});
els.modePvpBtn.addEventListener("click", () => {
  online.hide();
  els.modeOnlineBtn.classList.remove("active");
  startNewGame({ mode: "pvp" });
});
els.modeOnlineBtn.addEventListener("click", () => enterOnlineMode());
els.diffEasyBtn.addEventListener("click", () => {
  online.hide();
  els.modeOnlineBtn.classList.remove("active");
  startNewGame({ mode: "bot", difficulty: "easy" });
});
els.diffHardBtn.addEventListener("click", () => {
  online.hide();
  els.modeOnlineBtn.classList.remove("active");
  startNewGame({ mode: "bot", difficulty: "hard" });
});
els.resetBtn.addEventListener("click", () => startNewGame({ pushOnline: true }));
els.playAgainModalBtn.addEventListener("click", () => startNewGame({ pushOnline: true }));
els.inspectBoardBtn.addEventListener("click", () => {
  els.gameOverModal.hidden = true;
});

els.cancelStepBtn.addEventListener("click", () => {
  if (!canLocalInteract()) return;
  state.selected = [];
  renderAll();
});

els.rulesBtn.addEventListener("click", () => {
  els.rulesModal.hidden = false;
});
els.closeRulesBtn.addEventListener("click", () => {
  els.rulesModal.hidden = true;
});
els.confirmRulesBtn.addEventListener("click", () => {
  els.rulesModal.hidden = true;
});
els.rulesModal.addEventListener("click", (e) => {
  if (e.target === els.rulesModal) els.rulesModal.hidden = true;
});

// Session & initial render
async function init() {
  if (online.autoJoinFromUrl()) {
    state.mode = "online";
  }
  renderAll();
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (els.userName) els.userName.textContent = me.username;
    if (els.balance) els.balance.textContent = formatCoins(me.balance);
    if (els.adminLink) els.adminLink.hidden = me.role !== "admin";
    if (els.logoutBtn) els.logoutBtn.addEventListener("click", () => logout());
  } catch (err) {
    console.error("Không thể tải phiên đăng nhập:", err);
  }
}

init();
