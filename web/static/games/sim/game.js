import { formatCoins, logout, requireSession } from "/shared/api.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  ALL_EDGES,
  EMPTY,
  PLAYER_1,
  PLAYER_2,
  SimEngine,
  VERTEX_COUNT,
  getEdgeIndex,
  getSafeMoves,
} from "./engine.js";
import { chooseBestMove } from "./ai.js";

const CENTER = 220;
const RADIUS = 158;

/** @type {Array<{ x: number, y: number }>} */
const VERTICES = Array.from({ length: VERTEX_COUNT }, (_, i) => {
  const angle = -Math.PI / 2 + (i * 2 * Math.PI) / VERTEX_COUNT;
  return {
    x: Math.round((CENTER + RADIUS * Math.cos(angle)) * 100) / 100,
    y: Math.round((CENTER + RADIUS * Math.sin(angle)) * 100) / 100,
  };
});

const SVG_NS = "http://www.w3.org/2000/svg";

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

const state = {
  engine: new SimEngine(),
  mode: "pvp", // "pvp" | "bot"
  difficulty: "hard", // "normal" | "hard"
  selectedVertex: null,
  hoveredVertex: null,
  isBotThinking: false,
  scores: { [PLAYER_1]: 0, [PLAYER_2]: 0 },
  botTimerId: null,
};

const dom = {
  balance: document.getElementById("balance"),
  userName: document.getElementById("userName"),
  adminLink: document.getElementById("adminLink"),
  logoutBtn: document.getElementById("logoutBtn"),

  modePvpBtn: document.getElementById("modePvpBtn"),
  modeOnlineBtn: document.getElementById("modeOnlineBtn"),
  modeBotBtn: document.getElementById("modeBotBtn"),
  difficultyWrap: document.getElementById("difficultyWrap"),
  diffButtons: Array.from(document.querySelectorAll("[data-diff]")),
  resetBtn: document.getElementById("resetBtn"),
  rulesBtn: document.getElementById("rulesBtn"),

  statusBanner: document.getElementById("statusBanner"),
  turnIndicator: document.getElementById("turnIndicator"),
  statusTitle: document.getElementById("statusTitle"),
  statusSub: document.getElementById("statusSub"),
  moveCounter: document.getElementById("moveCounter"),

  losingFillLayer: document.getElementById("losingFillLayer"),
  guideLayer: document.getElementById("guideLayer"),
  previewLayer: document.getElementById("previewLayer"),
  edgeLayer: document.getElementById("edgeLayer"),
  hitLayer: document.getElementById("hitLayer"),
  vertexLayer: document.getElementById("vertexLayer"),

  p2LegendName: document.getElementById("p2LegendName"),
  p1Card: document.getElementById("p1Card"),
  p2Card: document.getElementById("p2Card"),
  p2CardLabel: document.getElementById("p2CardLabel"),
  p1Score: document.getElementById("p1Score"),
  p2Score: document.getElementById("p2Score"),
  p1SafeCount: document.getElementById("p1SafeCount"),
  p2SafeCount: document.getElementById("p2SafeCount"),
  moveHistoryList: document.getElementById("moveHistoryList"),

  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  confirmRulesBtn: document.getElementById("confirmRulesBtn"),
};

function serializeOnlineState() {
  return {
    edges: [...state.engine.edges],
    currentPlayer: state.engine.currentPlayer,
    moveHistory: state.engine.moveHistory.map((m) => ({ ...m })),
    isGameOver: state.engine.isGameOver,
    winner: state.engine.winner,
    loser: state.engine.loser,
    losingTriangle: state.engine.losingTriangle
      ? {
          vertices: [...state.engine.losingTriangle.vertices],
          edges: [...state.engine.losingTriangle.edges],
        }
      : null,
    scores: {
      [PLAYER_1]: state.scores[PLAYER_1],
      [PLAYER_2]: state.scores[PLAYER_2],
    },
  };
}

function restoreOnlineState(remote) {
  if (!remote) return;
  state.engine.edges = Array.isArray(remote.edges)
    ? [...remote.edges]
    : new Array(ALL_EDGES.length).fill(EMPTY);
  state.engine.currentPlayer = remote.currentPlayer ?? PLAYER_1;
  state.engine.moveHistory = Array.isArray(remote.moveHistory)
    ? remote.moveHistory.map((m) => ({ ...m }))
    : [];
  state.engine.isGameOver = Boolean(remote.isGameOver);
  state.engine.winner = remote.winner ?? null;
  state.engine.loser = remote.loser ?? null;
  state.engine.losingTriangle = remote.losingTriangle ?? null;
  if (remote.scores) {
    state.scores = {
      [PLAYER_1]: remote.scores[PLAYER_1] ?? 0,
      [PLAYER_2]: remote.scores[PLAYER_2] ?? 0,
    };
  }
  state.selectedVertex = null;
}

const online = createOnlineRoom({
  gameId: "sim",
  anchorEl: dom.modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(seat, room) {
    setOnlineModeUI();
    if (!room?.state) {
      state.scores = { [PLAYER_1]: 0, [PLAYER_2]: 0 };
      resetGame();
    }
  },
  onRoomUpdate(room, seat, { versionChanged }) {
    if (room.state && versionChanged) {
      restoreOnlineState(room.state);
      renderAll();
      if (online.isActive() && room.phase === "playing" && state.engine.isGameOver) {
        online.reportFinish(state.engine.winner || 0);
      }
    } else if (online.isActive() && room.phase === "playing" && !room.state) {
      state.selectedVertex = null;
      state.engine.reset();
      state.engine.currentPlayer = online.getFirstSeat();
      renderAll();
      if (seat === 1) {
        online.pushState(serializeOnlineState());
      }
    } else {
      if (!room.state && room.phase === "setup" && (state.engine.moveHistory.length > 0 || state.engine.isGameOver)) {
        state.selectedVertex = null;
        state.engine.reset();
      }
      renderAll();
    }
  },
  onExitOnline() {
    if (state.mode !== "online") return;
    state.scores = { [PLAYER_1]: 0, [PLAYER_2]: 0 };
    resetGame();
  },
});

function playerLabel(player) {
  if (online.isActive() || state.mode === "online") {
    const seat = online.getSeat();
    const base = player === PLAYER_1 ? "Người chơi 1" : "Người chơi 2";
    return seat === player ? `${base} (Bạn)` : base;
  }
  if (player === PLAYER_1) return "Người chơi 1";
  return state.mode === "bot" ? "Bot AI" : "Người chơi 2";
}

function canHumanInteract() {
  if (state.engine.isGameOver || state.isBotThinking) return false;
  if (online.isActive()) {
    if (!online.isReady()) return false;
    return state.engine.currentPlayer === online.getSeat();
  }
  if (state.mode === "bot" && state.engine.currentPlayer === PLAYER_2) return false;
  return true;
}

function buildBoardLayers() {
  dom.guideLayer.innerHTML = "";
  dom.hitLayer.innerHTML = "";
  dom.vertexLayer.innerHTML = "";

  // 15 edges: guide line + wide hit target
  ALL_EDGES.forEach(([u, v], idx) => {
    const p1 = VERTICES[u];
    const p2 = VERTICES[v];

    const guideGroup = createSvgEl("g", { class: "sim-edge-group", "data-edge-idx": idx });
    const guideLine = createSvgEl("line", {
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      class: "sim-guide-line is-available",
      "data-guide-idx": idx,
    });
    guideGroup.appendChild(guideLine);

    const hitLine = createSvgEl("line", {
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      class: "sim-edge-hit",
      "data-hit-idx": idx,
    });
    hitLine.addEventListener("click", () => onEdgeClick(idx));
    guideGroup.appendChild(hitLine);
    dom.hitLayer.appendChild(guideGroup);
  });

  // 6 vertices
  VERTICES.forEach((pt, idx) => {
    const g = createSvgEl("g", {
      class: "sim-vertex-group",
      "data-vertex-idx": idx,
    });

    const ring = createSvgEl("circle", {
      cx: pt.x,
      cy: pt.y,
      r: 22,
      class: "sim-vertex-ring",
    });
    const dot = createSvgEl("circle", {
      cx: pt.x,
      cy: pt.y,
      r: 15,
      class: "sim-vertex-dot",
    });
    const label = createSvgEl("text", {
      x: pt.x,
      y: pt.y,
      class: "sim-vertex-label",
    });
    label.textContent = String(idx + 1);

    g.appendChild(ring);
    g.appendChild(dot);
    g.appendChild(label);

    g.addEventListener("click", () => onVertexClick(idx));
    g.addEventListener("mouseenter", () => {
      state.hoveredVertex = idx;
      renderPreview();
    });
    g.addEventListener("mouseleave", () => {
      if (state.hoveredVertex === idx) {
        state.hoveredVertex = null;
        renderPreview();
      }
    });

    dom.vertexLayer.appendChild(g);
  });
}

function renderPreview() {
  dom.previewLayer.innerHTML = "";
  if (!canHumanInteract()) return;
  if (state.selectedVertex === null || state.hoveredVertex === null) return;
  if (state.selectedVertex === state.hoveredVertex) return;

  const edgeIdx = getEdgeIndex(state.selectedVertex, state.hoveredVertex);
  if (edgeIdx < 0 || state.engine.edges[edgeIdx] !== EMPTY) return;

  const p1 = VERTICES[state.selectedVertex];
  const p2 = VERTICES[state.hoveredVertex];
  const previewClass =
    state.engine.currentPlayer === PLAYER_1 ? "sim-edge-preview-p1" : "sim-edge-preview-p2";

  dom.previewLayer.appendChild(
    createSvgEl("line", {
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      class: previewClass,
    })
  );
}

function renderBoard() {
  const { edges, isGameOver, losingTriangle } = state.engine;
  const losingEdgesSet = new Set(losingTriangle ? losingTriangle.edges : []);
  const losingVertsSet = new Set(losingTriangle ? losingTriangle.vertices : []);

  // Losing triangle polygon fill
  dom.losingFillLayer.innerHTML = "";
  if (losingTriangle) {
    const pts = losingTriangle.vertices.map((v) => `${VERTICES[v].x},${VERTICES[v].y}`).join(" ");
    dom.losingFillLayer.appendChild(
      createSvgEl("polygon", {
        points: pts,
        class: "sim-losing-fill",
      })
    );
  }

  // Drawn edges
  dom.edgeLayer.innerHTML = "";
  const interactive = canHumanInteract();

  ALL_EDGES.forEach(([u, v], idx) => {
    const owner = edges[idx];
    const guideEl = dom.hitLayer.querySelector(`[data-guide-idx="${idx}"]`);
    const hitEl = dom.hitLayer.querySelector(`[data-hit-idx="${idx}"]`);

    if (guideEl) {
      guideEl.classList.toggle("is-available", owner === EMPTY && interactive);
      guideEl.style.opacity = owner === EMPTY ? "1" : "0";
    }
    if (hitEl) {
      hitEl.classList.toggle("is-disabled", owner !== EMPTY || !interactive);
    }

    if (owner !== EMPTY) {
      const p1 = VERTICES[u];
      const p2 = VERTICES[v];
      let cls = owner === PLAYER_1 ? "sim-edge-p1" : "sim-edge-p2";
      if (losingEdgesSet.has(idx)) {
        cls += " sim-edge-losing";
      }
      dom.edgeLayer.appendChild(
        createSvgEl("line", {
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          class: cls,
        })
      );
    }
  });

  // Vertices state
  for (let i = 0; i < VERTEX_COUNT; i++) {
    const vGroup = dom.vertexLayer.querySelector(`[data-vertex-idx="${i}"]`);
    if (!vGroup) continue;
    vGroup.classList.toggle("is-selected", state.selectedVertex === i && interactive);
    vGroup.classList.toggle("is-losing", isGameOver && losingVertsSet.has(i));
    vGroup.classList.toggle("is-disabled", !interactive);
  }

  renderPreview();
}

function renderStatusAndSidebar() {
  const { currentPlayer, isGameOver, winner, loser, losingTriangle, moveHistory, edges } =
    state.engine;

  dom.moveCounter.textContent = String(moveHistory.length);
  dom.p1Score.textContent = String(state.scores[PLAYER_1]);
  dom.p2Score.textContent = String(state.scores[PLAYER_2]);

  const p2Name = state.mode === "bot" ? "Bot AI" : "Người chơi 2";
  dom.p2LegendName.textContent = `${p2Name}:`;
  dom.p2CardLabel.textContent = p2Name;

  dom.p1SafeCount.textContent = String(getSafeMoves(edges, PLAYER_1).length);
  dom.p2SafeCount.textContent = String(getSafeMoves(edges, PLAYER_2).length);

  if (isGameOver) {
    const triText = losingTriangle.vertices.map((v) => v + 1).join(" – ");
    dom.turnIndicator.className = "w-3 h-3 rounded-full bg-rose-400";
    dom.statusTitle.className = "font-display font-bold text-sm sm:text-base text-rose-300";
    dom.statusTitle.textContent = `${playerLabel(winner)} THẮNG! (${playerLabel(loser)} tạo tam giác ${triText})`;
    dom.statusSub.textContent = "Bấm \"Chơi lại\" để bắt đầu ván mới.";
    dom.p1Card.classList.toggle("border-amber-400/70", winner === PLAYER_1);
    dom.p2Card.classList.toggle("border-teal-400/70", winner === PLAYER_2);
  } else if (online.isActive() && !online.isReady()) {
    dom.turnIndicator.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    dom.statusTitle.className = "font-display font-bold text-sm sm:text-base text-gold";
    dom.statusTitle.textContent = "Đang chờ đối thủ vào phòng...";
    dom.statusSub.textContent = "Chọn ghép ngẫu nhiên, tạo mã hoặc nhập mã phòng để bắt đầu.";
    dom.p1Card.classList.remove("border-amber-400/70");
    dom.p2Card.classList.remove("border-teal-400/70");
  } else if (state.isBotThinking) {
    dom.turnIndicator.className = "w-3 h-3 rounded-full bg-teal-400 animate-pulse";
    dom.statusTitle.className = "font-display font-bold text-sm sm:text-base text-teal-300";
    dom.statusTitle.textContent = "Bot AI đang tính nước đi...";
    dom.statusSub.textContent = "Bot đang tìm cách né tam giác cùng màu.";
  } else if (online.isActive() && currentPlayer !== online.getSeat()) {
    const isP1 = currentPlayer === PLAYER_1;
    dom.turnIndicator.className = `w-3 h-3 rounded-full ${isP1 ? "bg-amber-400" : "bg-teal-400"}`;
    dom.statusTitle.className = `font-display font-bold text-sm sm:text-base ${isP1 ? "text-amber-400" : "text-teal-300"}`;
    dom.statusTitle.textContent = `Lượt ${playerLabel(currentPlayer)}`;
    dom.statusSub.textContent = "Đang chờ đối thủ nối cạnh tiếp theo...";
    dom.p1Card.classList.toggle("border-amber-400/70", isP1);
    dom.p2Card.classList.toggle("border-teal-400/70", !isP1);
  } else if (currentPlayer === PLAYER_1) {
    dom.turnIndicator.className = "w-3 h-3 rounded-full bg-amber-400";
    dom.statusTitle.className = "font-display font-bold text-sm sm:text-base text-amber-400";
    dom.statusTitle.textContent = "Lượt Người chơi 1 (Nét liền vàng)";
    dom.statusSub.textContent =
      state.selectedVertex !== null
        ? `Đã chọn chấm ${state.selectedVertex + 1} — hãy chọn chấm thứ 2 để nối.`
        : "Chọn 2 chấm bất kỳ hoặc bấm trực tiếp vào đường nối mờ.";
    dom.p1Card.classList.add("border-amber-400/70");
    dom.p2Card.classList.remove("border-teal-400/70");
  } else {
    dom.turnIndicator.className = "w-3 h-3 rounded-full bg-teal-400";
    dom.statusTitle.className = "font-display font-bold text-sm sm:text-base text-teal-300";
    dom.statusTitle.textContent = `Lượt ${p2Name} (Nét đứt ngọc)`;
    dom.statusSub.textContent =
      state.selectedVertex !== null
        ? `Đã chọn chấm ${state.selectedVertex + 1} — hãy chọn chấm thứ 2 để nối.`
        : "Chọn 2 chấm bất kỳ hoặc bấm trực tiếp vào đường nối mờ.";
    dom.p2Card.classList.add("border-teal-400/70");
    dom.p1Card.classList.remove("border-amber-400/70");
  }

  // Move History
  if (moveHistory.length === 0) {
    dom.moveHistoryList.innerHTML =
      '<div class="text-dark-on-surface-variant italic py-4 text-center">Chưa có nước đi nào. Hãy bắt đầu!</div>';
  } else {
    dom.moveHistoryList.innerHTML = moveHistory
      .map((m, idx) => {
        const isLast = idx === moveHistory.length - 1;
        const isLosingMove = isGameOver && isLast;
        const colorCls = m.player === PLAYER_1 ? "text-amber-400" : "text-teal-300";
        const badge = isLosingMove
          ? '<span class="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-400/40 text-[10px] font-bold">THUA</span>'
          : "";
        return `
          <div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-dark-surface-container border ${isLosingMove ? "border-rose-400/60" : "border-gold/15"}">
            <div class="flex items-center gap-2">
              <span class="font-mono text-dark-on-surface-variant">#${idx + 1}</span>
              <span class="font-bold ${colorCls}">${playerLabel(m.player)}</span>
            </div>
            <div class="flex items-center gap-2">
              ${badge}
              <span class="font-mono font-bold text-dark-on-surface">${m.u + 1} — ${m.v + 1}</span>
            </div>
          </div>
        `;
      })
      .reverse()
      .join("");
  }
}

function renderAll() {
  renderBoard();
  renderStatusAndSidebar();
}

async function commitMoveByEdge(edgeIdx) {
  const res = state.engine.makeMoveByEdge(edgeIdx);
  if (!res.ok) return;

  state.selectedVertex = null;
  if (res.isGameOver && res.winner) {
    state.scores[res.winner] += 1;
  }

  renderAll();

  if (online.isActive()) {
    if (online.isReady()) {
      await online.pushState(serializeOnlineState());
      if (res.isGameOver) {
        await online.reportFinish(res.winner || 0);
      }
    }
    return;
  }

  if (!res.isGameOver && state.mode === "bot" && state.engine.currentPlayer === PLAYER_2) {
    scheduleBotTurn();
  }
}

function scheduleBotTurn() {
  if (state.botTimerId !== null) {
    clearTimeout(state.botTimerId);
  }
  state.isBotThinking = true;
  renderAll();

  state.botTimerId = setTimeout(() => {
    state.botTimerId = null;
    if (state.engine.isGameOver || state.mode !== "bot") {
      state.isBotThinking = false;
      renderAll();
      return;
    }
    const bestEdge = chooseBestMove(state.engine.edges, PLAYER_2, state.difficulty);
    state.isBotThinking = false;
    if (bestEdge >= 0) {
      commitMoveByEdge(bestEdge);
    } else {
      renderAll();
    }
  }, 320);
}

function onEdgeClick(edgeIdx) {
  if (!canHumanInteract()) return;
  if (state.engine.edges[edgeIdx] !== EMPTY) return;
  commitMoveByEdge(edgeIdx);
}

function onVertexClick(vertexIdx) {
  if (!canHumanInteract()) return;

  if (state.selectedVertex === null) {
    state.selectedVertex = vertexIdx;
    renderAll();
    return;
  }

  if (state.selectedVertex === vertexIdx) {
    state.selectedVertex = null;
    renderAll();
    return;
  }

  const edgeIdx = getEdgeIndex(state.selectedVertex, vertexIdx);
  if (edgeIdx >= 0 && state.engine.edges[edgeIdx] === EMPTY) {
    commitMoveByEdge(edgeIdx);
  } else {
    // Edge already occupied: switch selection to the newly clicked vertex
    state.selectedVertex = vertexIdx;
    renderAll();
  }
}

function resetGame({ pushOnline = false } = {}) {
  if (pushOnline && online.isActive()) {
    online.requestRematch();
    return;
  }
  if (state.botTimerId !== null) {
    clearTimeout(state.botTimerId);
    state.botTimerId = null;
  }
  state.isBotThinking = false;
  state.selectedVertex = null;
  state.engine.reset();
  renderAll();
  if (pushOnline && online.isActive() && online.isReady()) {
    online.pushState(serializeOnlineState());
  }
}

function setOnlineModeUI() {
  if (state.botTimerId !== null) {
    clearTimeout(state.botTimerId);
    state.botTimerId = null;
  }
  state.isBotThinking = false;
  state.mode = "online";
  dom.modePvpBtn.classList.remove("is-active");
  dom.modeBotBtn.classList.remove("is-active");
  dom.modeOnlineBtn.classList.add("active", "is-active");
  dom.difficultyWrap.classList.add("hidden");
  dom.difficultyWrap.classList.remove("flex");
}

function setMode(mode) {
  if (mode === "online") {
    if (state.mode === "online" && online.isActive()) return;
    setOnlineModeUI();
    state.scores = { [PLAYER_1]: 0, [PLAYER_2]: 0 };
    online.show();
    resetGame();
    return;
  }
  online.hide();
  dom.modeOnlineBtn.classList.remove("active", "is-active");
  if (state.mode === mode) return;
  state.mode = mode;
  state.scores = { [PLAYER_1]: 0, [PLAYER_2]: 0 };

  dom.modePvpBtn.classList.toggle("is-active", mode === "pvp");
  dom.modeBotBtn.classList.toggle("is-active", mode === "bot");
  dom.difficultyWrap.classList.toggle("hidden", mode !== "bot");
  dom.difficultyWrap.classList.toggle("flex", mode === "bot");

  resetGame();
}

function setDifficulty(diff) {
  state.difficulty = diff;
  dom.diffButtons.forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.diff === diff);
  });
}

function openRulesModal() {
  dom.rulesModal.hidden = false;
}

function closeRulesModal() {
  dom.rulesModal.hidden = true;
}

function bindEvents() {
  dom.modePvpBtn.addEventListener("click", () => setMode("pvp"));
  dom.modeOnlineBtn.addEventListener("click", () => setMode("online"));
  dom.modeBotBtn.addEventListener("click", () => setMode("bot"));
  dom.diffButtons.forEach((btn) => {
    btn.addEventListener("click", () => setDifficulty(btn.dataset.diff));
  });

  dom.resetBtn.addEventListener("click", () => resetGame({ pushOnline: true }));
  dom.rulesBtn.addEventListener("click", openRulesModal);
  dom.closeRulesBtn.addEventListener("click", closeRulesModal);
  dom.confirmRulesBtn.addEventListener("click", closeRulesModal);
  dom.rulesModal.addEventListener("click", (e) => {
    if (e.target === dom.rulesModal) closeRulesModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !dom.rulesModal.hidden) {
      closeRulesModal();
    }
  });
}

async function initAuthBar() {
  const me = await requireSession("/login/");
  if (!me) return;
  if (dom.userName) dom.userName.textContent = me.username;
  if (dom.balance) dom.balance.textContent = formatCoins(me.balance);
  if (dom.adminLink) dom.adminLink.hidden = me.role !== "admin";
  if (dom.logoutBtn) {
    dom.logoutBtn.addEventListener("click", () => logout());
  }
}

function init() {
  buildBoardLayers();
  bindEvents();
  if (online.autoJoinFromUrl()) {
    setOnlineModeUI();
  }
  renderAll();
  initAuthBar().catch(() => {});
}

init();
