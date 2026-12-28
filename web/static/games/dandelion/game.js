import { formatCoins, logout, requireSession } from "/shared/api.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  CELL_EMPTY,
  CELL_FLOWER,
  CELL_SEED,
  DIRECTION_MAP,
  DIRECTIONS,
  GRID_SIZE,
  MAX_ROUNDS,
  PHASE_DANDELION,
  PHASE_OVER,
  PHASE_WIND,
  WINNER_DANDELION,
  blowWind,
  countCells,
  createInitialState,
  formatCoord,
  plantFlower,
  previewWindSpread,
} from "./engine.js";
import { pickDandelionMove, pickWindMove } from "./ai.js";

const COMPASS_SLOTS = [
  "NW", "N", "NE",
  "W", null, "E",
  "SW", "S", "SE",
];

const els = {
  balance: document.getElementById("balance"),
  adminLink: document.getElementById("adminLink"),
  userName: document.getElementById("userName"),
  logoutBtn: document.getElementById("logoutBtn"),

  modePvpBtn: document.getElementById("modePvpBtn"),
  modeOnlineBtn: document.getElementById("modeOnlineBtn"),
  modeBotBtn: document.getElementById("modeBotBtn"),
  botSideWrap: document.getElementById("botSideWrap"),
  sideDandelionBtn: document.getElementById("sideDandelionBtn"),
  sideWindBtn: document.getElementById("sideWindBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  restartBtn: document.getElementById("restartBtn"),
  bannerRestartBtn: document.getElementById("bannerRestartBtn"),

  roundBadge: document.getElementById("roundBadge"),
  statsBadge: document.getElementById("statsBadge"),
  turnBadge: document.getElementById("turnBadge"),
  coverageText: document.getElementById("coverageText"),
  coverageBar: document.getElementById("coverageBar"),

  resultBanner: document.getElementById("resultBanner"),
  resultIcon: document.getElementById("resultIcon"),
  resultTitle: document.getElementById("resultTitle"),
  resultDesc: document.getElementById("resultDesc"),

  boardGrid: document.getElementById("boardGrid"),
  boardHint: document.getElementById("boardHint"),
  compassGrid: document.getElementById("compassGrid"),
  compassUnusedBadge: document.getElementById("compassUnusedBadge"),
  windPreviewInfo: document.getElementById("windPreviewInfo"),
  historyList: document.getElementById("historyList"),

  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  confirmRulesBtn: document.getElementById("confirmRulesBtn"),
};

let state = createInitialState();
let mode = "pvp"; // "pvp" | "bot" | "online"
let humanSide = "dandelion"; // "dandelion" | "wind" (when mode === "bot")
let hoveredWindDir = null;
let botTimer = null;

function serializeState(s) {
  return {
    grid: s.grid.map((row) => [...row]),
    round: s.round,
    phase: s.phase,
    dandelionSeat: s.dandelionSeat ?? 1,
    usedDirections: [...s.usedDirections],
    winner: s.winner,
    history: s.history.map((h) => ({ ...h })),
    lastPlanted: s.lastPlanted ? { ...s.lastPlanted } : null,
    lastWindDir: s.lastWindDir,
    lastSeeds: s.lastSeeds.map((item) => ({ ...item })),
  };
}

function deserializeState(raw) {
  const base = createInitialState(raw?.dandelionSeat ?? 1);
  return {
    grid: Array.isArray(raw?.grid) ? raw.grid.map((row) => [...row]) : base.grid,
    round: raw?.round ?? base.round,
    phase: raw?.phase ?? base.phase,
    dandelionSeat: raw?.dandelionSeat ?? 1,
    usedDirections: Array.isArray(raw?.usedDirections) ? [...raw.usedDirections] : [],
    winner: raw?.winner ?? null,
    history: Array.isArray(raw?.history) ? raw.history.map((h) => ({ ...h })) : [],
    lastPlanted: raw?.lastPlanted ? { ...raw.lastPlanted } : null,
    lastWindDir: raw?.lastWindDir ?? null,
    lastSeeds: Array.isArray(raw?.lastSeeds) ? raw.lastSeeds.map((item) => ({ ...item })) : [],
  };
}

function activateOnlineModeUI() {
  clearBotTimer();
  mode = "online";
  els.modeOnlineBtn.classList.add("active");
  els.modePvpBtn.classList.remove("active");
  els.modeBotBtn.classList.remove("active");
  els.botSideWrap.hidden = true;
}

const online = createOnlineRoom({
  gameId: "dandelion",
  anchorEl: els.modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    activateOnlineModeUI();
    if (!room.state) {
      hoveredWindDir = null;
      state = createInitialState();
      render();
    }
  },
  onRoomUpdate(room, seat, { versionChanged }) {
    if (room.state && versionChanged) {
      state = deserializeState(room.state);
      hoveredWindDir = null;
      render();
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createInitialState(online.getFirstSeat());
      hoveredWindDir = null;
      render();
      online.pushState(serializeState(state));
    } else if (!room.state && room.phase === "setup") {
      state = createInitialState(online.getFirstSeat());
      hoveredWindDir = null;
      render();
    } else {
      render();
    }
  },
  onExitOnline() {
    if (mode === "online") {
      mode = "pvp";
      online.hide();
      els.modePvpBtn.classList.add("active");
      els.modeBotBtn.classList.remove("active");
      els.modeOnlineBtn.classList.remove("active");
      els.botSideWrap.hidden = true;
      resetGame();
    }
  },
});

function isBotTurn() {
  if (mode !== "bot" || state.phase === PHASE_OVER) return false;
  return state.phase !== humanSide;
}

function getDandelionSeat() {
  return state.dandelionSeat ?? 1;
}

function getWindSeat() {
  return getDandelionSeat() === 1 ? 2 : 1;
}

function canLocalAct(targetPhase) {
  if (state.phase !== targetPhase || state.winner) return false;
  if (online.isActive()) {
    if (!online.isReady()) return false;
    const expectedSeat = targetPhase === PHASE_DANDELION ? getDandelionSeat() : getWindSeat();
    return online.getSeat() === expectedSeat;
  }
  return !isBotTurn();
}

function clearBotTimer() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function scheduleBotIfNeeded() {
  clearBotTimer();
  if (!isBotTurn()) return;

  botTimer = setTimeout(() => {
    botTimer = null;
    if (!isBotTurn()) return;

    if (state.phase === PHASE_DANDELION) {
      const move = pickDandelionMove(state);
      if (move) applyPlantFlower(move.r, move.c, { fromBot: true });
    } else if (state.phase === PHASE_WIND) {
      const dirId = pickWindMove(state);
      if (dirId) applyBlowWind(dirId, { fromBot: true });
    }
  }, 480);
}

async function applyPlantFlower(r, c, { fromBot = false } = {}) {
  if (!fromBot && online.isActive()) {
    if (!online.isReady() || online.getSeat() !== getDandelionSeat()) return;
  }
  try {
    const res = plantFlower(state, r, c);
    state = res.nextState;
    hoveredWindDir = null;
    render();
    if (online.isActive()) {
      await online.pushState(serializeState(state));
      if (state.winner && online.isReady()) {
        const winnerSeat = state.winner === WINNER_DANDELION ? getDandelionSeat() : getWindSeat();
        await online.reportFinish(winnerSeat);
      }
    } else {
      scheduleBotIfNeeded();
    }
  } catch (err) {
    els.boardHint.textContent = err.message;
  }
}

async function applyBlowWind(dirId, { fromBot = false } = {}) {
  if (!fromBot && online.isActive()) {
    if (!online.isReady() || online.getSeat() !== getWindSeat()) return;
  }
  try {
    const res = blowWind(state, dirId);
    state = res.nextState;
    hoveredWindDir = null;
    render();
    if (online.isActive()) {
      await online.pushState(serializeState(state));
      if (state.winner && online.isReady()) {
        const winnerSeat = state.winner === WINNER_DANDELION ? getDandelionSeat() : getWindSeat();
        await online.reportFinish(winnerSeat);
      }
    } else {
      scheduleBotIfNeeded();
    }
  } catch (err) {
    els.boardHint.textContent = err.message;
  }
}

function resetGame() {
  if (online.isActive()) {
    online.requestRematch();
    return;
  }
  clearBotTimer();
  hoveredWindDir = null;
  state = createInitialState();
  render();
  scheduleBotIfNeeded();
}

function renderHeaderStatus() {
  const stats = countCells(state.grid);
  els.roundBadge.textContent = `Vòng ${state.round} / ${MAX_ROUNDS}`;
  els.statsBadge.textContent = `${stats.flowers} hoa · ${stats.seeds} hạt`;
  els.coverageText.textContent = `${stats.covered} / ${stats.total} ô (trống ${stats.empty})`;
  els.coverageBar.style.width = `${Math.round((stats.covered / stats.total) * 100)}%`;

  if (online.isActive() && !online.isReady()) {
    els.turnBadge.className =
      "px-4 py-1.5 rounded-full bg-gold-container/70 border border-gold/60 text-xs sm:text-sm font-extrabold text-on-gold-container inline-flex items-center gap-1.5";
    els.turnBadge.textContent = "⏳ Đang chờ người chơi thứ 2 vào phòng...";
    els.boardHint.textContent = "Hãy tạo phòng, ghép ngẫu nhiên hoặc chia sẻ mã phòng cho bạn bè.";
  } else if (state.phase === PHASE_DANDELION) {
    const dSeat = getDandelionSeat();
    const suffix = online.isActive()
      ? online.getSeat() === dSeat
        ? " (Lượt của bạn)"
        : " (Đợi đối thủ...)"
      : isBotTurn()
        ? " (Bot đang nghĩ...)"
        : "";
    els.turnBadge.className =
      "px-4 py-1.5 rounded-full bg-gold-container/80 border border-gold/70 text-xs sm:text-sm font-extrabold text-on-gold-container inline-flex items-center gap-1.5";
    els.turnBadge.textContent = `🌼 Lượt Bồ Công Anh: Trồng 1 hoa${suffix}`;
    els.boardHint.textContent = online.isActive()
      ? online.getSeat() === dSeat
        ? "Chọn 1 ô trống trên bàn 6×6 để trồng hoa (*)."
        : `Đang chờ Người chơi ${dSeat} (Bồ Công Anh) trồng hoa...`
      : isBotTurn()
        ? "Bot Bồ Công Anh đang chọn vị trí trồng hoa..."
        : "Chọn 1 ô trống trên bàn 6×6 để trồng hoa (*).";
  } else if (state.phase === PHASE_WIND) {
    const wSeat = getWindSeat();
    const suffix = online.isActive()
      ? online.getSeat() === wSeat
        ? " (Lượt của bạn)"
        : " (Đợi đối thủ...)"
      : isBotTurn()
        ? " (Bot đang nghĩ...)"
        : "";
    els.turnBadge.className =
      "px-4 py-1.5 rounded-full bg-sky-950/80 border border-sky-400/60 text-xs sm:text-sm font-extrabold text-sky-200 inline-flex items-center gap-1.5";
    els.turnBadge.textContent = `💨 Lượt Gió: Chọn 1 hướng la bàn${suffix}`;
    els.boardHint.textContent = online.isActive()
      ? online.getSeat() === wSeat
        ? "Di chuột và bấm vào 1 hướng chưa dùng trên la bàn để thổi hạt."
        : `Đang chờ Người chơi ${wSeat} (Gió) chọn hướng thổi...`
      : isBotTurn()
        ? "Bot Gió đang chọn hướng thổi..."
        : "Di chuột và bấm vào 1 hướng chưa dùng trên la bàn để thổi hạt.";
  } else {
    els.turnBadge.className =
      "px-4 py-1.5 rounded-full bg-emerald-950/80 border border-emerald-400/60 text-xs sm:text-sm font-extrabold text-emerald-200 inline-flex items-center gap-1.5";
    els.turnBadge.textContent = "🏁 Ván đấu kết thúc";
    els.boardHint.textContent = "Bấm «Chơi lại» để bắt đầu ván mới.";
  }

  if (state.winner) {
    els.resultBanner.hidden = false;
    if (state.winner === WINNER_DANDELION) {
      els.resultBanner.className =
        "rounded-2xl p-3.5 border border-amber-400/70 bg-amber-500/15 flex flex-wrap items-center justify-between gap-3";
      els.resultIcon.textContent = "🌼";
      els.resultTitle.textContent = "BỒ CÔNG ANH CHIẾN THẮNG!";
      els.resultDesc.textContent = `Toàn bộ 36/36 ô đã được phủ kín ở vòng ${state.round}.`;
    } else {
      els.resultBanner.className =
        "rounded-2xl p-3.5 border border-sky-400/70 bg-sky-500/15 flex flex-wrap items-center justify-between gap-3";
      els.resultIcon.textContent = "💨";
      els.resultTitle.textContent = "GIÓ CHIẾN THẮNG!";
      els.resultDesc.textContent = `Sau 7 vòng vẫn còn ${stats.empty} ô trống trên bàn.`;
    }
  } else {
    els.resultBanner.hidden = true;
  }
}

function renderBoard() {
  const previewList =
    state.phase === PHASE_WIND && hoveredWindDir
      ? previewWindSpread(state.grid, hoveredWindDir)
      : [];
  const previewSet = new Set(previewList.map((p) => `${p.r},${p.c}`));
  const seedDistMap = new Map(
    state.lastSeeds.map((s) => [`${s.r},${s.c}`, s.dist])
  );
  const canHumanPlant = canLocalAct(PHASE_DANDELION);

  const frag = document.createDocumentFragment();
  for (let r = 0; r < GRID_SIZE; r++) {
    const rowLbl = document.createElement("div");
    rowLbl.className = "row-label";
    rowLbl.textContent = String(r + 1);
    frag.appendChild(rowLbl);

    for (let c = 0; c < GRID_SIZE; c++) {
      const val = state.grid[r][c];
      const key = `${r},${c}`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cell-btn";
      btn.setAttribute("aria-label", `Ô ${formatCoord(r, c)}`);

      if (val === CELL_FLOWER) {
        btn.classList.add("is-flower");
        if (
          state.lastPlanted &&
          state.lastPlanted.r === r &&
          state.lastPlanted.c === c &&
          state.lastSeeds.length === 0
        ) {
          btn.classList.add("newly-planted");
        }
        const span = document.createElement("span");
        span.className = "cell-token text-lg sm:text-xl leading-none";
        span.textContent = "🌼";
        btn.appendChild(span);
        btn.disabled = true;
      } else if (val === CELL_SEED) {
        btn.classList.add("is-seed");
        if (seedDistMap.has(key)) {
          btn.classList.add("newly-seeded");
          btn.style.setProperty("--seed-dist", String(seedDistMap.get(key)));
        }
        const span = document.createElement("span");
        span.className = "cell-token text-emerald-300 font-extrabold text-base sm:text-lg leading-none";
        span.textContent = "✦";
        btn.appendChild(span);
        btn.disabled = true;
      } else {
        // Empty cell
        if (previewSet.has(key)) {
          btn.classList.add("preview-seed");
          const plus = document.createElement("span");
          plus.className = "text-sky-300 font-mono font-bold text-sm";
          plus.textContent = "+";
          btn.appendChild(plus);
        }
        if (canHumanPlant) {
          btn.classList.add("can-plant");
          btn.addEventListener("click", () => applyPlantFlower(r, c));
        } else {
          btn.disabled = true;
        }
      }

      frag.appendChild(btn);
    }
  }

  els.boardGrid.replaceChildren(frag);
}

function renderCompass() {
  const usedSet = new Set(state.usedDirections);
  const unusedCount = DIRECTIONS.length - usedSet.size;
  els.compassUnusedBadge.textContent = `Còn ${unusedCount} hướng`;

  const canHumanWind = canLocalAct(PHASE_WIND);
  const frag = document.createDocumentFragment();

  for (const slot of COMPASS_SLOTS) {
    if (!slot) {
      const center = document.createElement("div");
      center.className = "compass-center";
      center.innerHTML = `
        <span class="text-base leading-none">${state.phase === PHASE_WIND ? "💨" : "🧭"}</span>
        <span class="font-mono text-[10px] font-bold text-gold mt-0.5">V${state.round}/${MAX_ROUNDS}</span>
      `;
      frag.appendChild(center);
      continue;
    }

    const dir = DIRECTION_MAP[slot];
    const isUsed = usedSet.has(slot);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "compass-btn";
    btn.title = `${dir.label} (${dir.short})`;

    const previewCount =
      !isUsed && state.phase === PHASE_WIND
        ? previewWindSpread(state.grid, slot).length
        : null;

    if (isUsed) {
      btn.classList.add("used");
      if (state.lastWindDir === slot) btn.classList.add("last-wind");
      btn.disabled = true;
    } else if (canHumanWind) {
      btn.classList.add("available");
    } else {
      btn.disabled = true;
    }

    const arrow = document.createElement("span");
    arrow.className = "material-symbols-outlined text-[20px] leading-none";
    arrow.textContent = "north";
    arrow.style.transform = `rotate(${dir.angle}deg)`;

    const label = document.createElement("span");
    label.className = "font-mono text-[11px] font-bold";
    label.textContent = dir.short;

    btn.appendChild(arrow);
    btn.appendChild(label);

    if (previewCount !== null && !isUsed) {
      const pill = document.createElement("span");
      pill.className = "compass-preview-pill";
      pill.textContent = `+${previewCount}`;
      btn.appendChild(pill);
    }

    if (canHumanWind && !isUsed) {
      btn.addEventListener("mouseenter", () => {
        hoveredWindDir = slot;
        els.windPreviewInfo.textContent = `Hướng ${dir.label}: phát tán +${previewCount} hạt mới`;
        renderBoard();
      });
      btn.addEventListener("mouseleave", () => {
        if (hoveredWindDir === slot) {
          hoveredWindDir = null;
          els.windPreviewInfo.textContent = "Di chuột vào hướng gió để xem trước hạt bay";
          renderBoard();
        }
      });
      btn.addEventListener("click", () => applyBlowWind(slot));
    }

    frag.appendChild(btn);
  }

  if (state.phase !== PHASE_WIND) {
    els.windPreviewInfo.textContent =
      state.phase === PHASE_DANDELION
        ? "Đợi Bồ Công Anh trồng hoa trước khi Gió thổi"
        : "Trận đấu đã kết thúc";
  }

  els.compassGrid.replaceChildren(frag);
}

function renderHistory() {
  if (state.history.length === 0) {
    els.historyList.innerHTML =
      '<p class="text-dark-on-surface-variant italic">Chưa có nước đi nào. Bồ Công Anh đi trước!</p>';
    return;
  }

  const frag = document.createDocumentFragment();
  for (let i = state.history.length - 1; i >= 0; i--) {
    const item = state.history[i];
    const row = document.createElement("div");
    row.className =
      "p-2.5 rounded-xl bg-dark-surface-container border border-dark-outline-variant flex items-center justify-between gap-2";

    const windLabel = item.windDir
      ? `💨 ${DIRECTION_MAP[item.windDir].label} (+${item.seedsAdded} hạt)`
      : "🌼 Phủ kín bàn!";

    row.innerHTML = `
      <div class="space-y-0.5">
        <div class="font-mono font-bold text-gold">Vòng ${item.round}</div>
        <div class="text-dark-on-surface">
          🌼 <span class="font-mono font-bold">${item.flower ? item.flower.coord : "--"}</span>
          <span class="text-dark-outline mx-1">→</span>
          <span class="text-sky-300">${windLabel}</span>
        </div>
      </div>
      <span class="px-2 py-0.5 rounded-full bg-felt border border-emerald-400/40 font-mono text-[11px] text-emerald-200">
        ${item.coveredAfter}/36
      </span>
    `;
    frag.appendChild(row);
  }
  els.historyList.replaceChildren(frag);
}

function render() {
  renderHeaderStatus();
  renderBoard();
  renderCompass();
  renderHistory();
}

function bindEvents() {
  els.modePvpBtn.addEventListener("click", () => {
    mode = "pvp";
    online.hide();
    els.modePvpBtn.classList.add("active");
    els.modeBotBtn.classList.remove("active");
    els.modeOnlineBtn.classList.remove("active");
    els.botSideWrap.hidden = true;
    resetGame();
  });

  els.modeOnlineBtn.addEventListener("click", () => {
    activateOnlineModeUI();
    hoveredWindDir = null;
    state = createInitialState();
    online.show();
    render();
  });

  els.modeBotBtn.addEventListener("click", () => {
    mode = "bot";
    online.hide();
    els.modeBotBtn.classList.add("active");
    els.modePvpBtn.classList.remove("active");
    els.modeOnlineBtn.classList.remove("active");
    els.botSideWrap.hidden = false;
    resetGame();
  });

  els.sideDandelionBtn.addEventListener("click", () => {
    humanSide = "dandelion";
    els.sideDandelionBtn.classList.add("active");
    els.sideWindBtn.classList.remove("active");
    resetGame();
  });

  els.sideWindBtn.addEventListener("click", () => {
    humanSide = "wind";
    els.sideWindBtn.classList.add("active");
    els.sideDandelionBtn.classList.remove("active");
    resetGame();
  });

  els.restartBtn.addEventListener("click", resetGame);
  els.bannerRestartBtn.addEventListener("click", resetGame);

  const openRules = () => {
    els.rulesModal.hidden = false;
  };
  const closeRules = () => {
    els.rulesModal.hidden = true;
  };
  els.rulesBtn.addEventListener("click", openRules);
  els.closeRulesBtn.addEventListener("click", closeRules);
  els.confirmRulesBtn.addEventListener("click", closeRules);
  els.rulesModal.addEventListener("click", (e) => {
    if (e.target === els.rulesModal) closeRules();
  });
}

async function initAuthBar() {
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
    console.warn("Không thể tải thông tin phiên:", err);
  }
}

function init() {
  bindEvents();
  render();
  if (online.autoJoinFromUrl()) {
    activateOnlineModeUI();
    render();
  }
  initAuthBar();
}

init();
