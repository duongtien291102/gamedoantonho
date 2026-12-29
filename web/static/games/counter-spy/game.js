import { mountCardTable } from "/shared/card-table-motion.js";
import { formatCoins, logout, requireSession } from "/shared/api.js";
import { RANK_LABELS, SUITS, renderCardHtml } from "/shared/card-ui.js";
import { createOnlineRoom } from "/shared/online-room.js";
import { chooseBotAction } from "./ai.js";
import {
  ALL_COUNTER_SPY_CARDS,
  COUNTER_SPY_SUIT_GROUPS,
  applyAccusation,
  applyQuestion,
  cardDisplay,
  cardKey,
  createInitialState,
} from "./engine.js";

mountCardTable({
  hand: "#myHandRow, #clueSlots", table: "#spySlot", opponents: "#oppHandRow",
});

const els = {
  balance: document.getElementById("balance"),
  userName: document.getElementById("userName"),
  adminLink: document.getElementById("adminLink"),
  logoutBtn: document.getElementById("logoutBtn"),

  modeBotBtn: document.getElementById("modeBotBtn"),
  modePvpBtn: document.getElementById("modePvpBtn"),
  modeOnlineBtn: document.getElementById("modeOnlineBtn"),
  firstTurnBtn: document.getElementById("firstTurnBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  resetBtn: document.getElementById("resetBtn"),

  turnDot: document.getElementById("turnDot"),
  turnTitle: document.getElementById("turnTitle"),
  turnSubtitle: document.getElementById("turnSubtitle"),
  turnBadge: document.getElementById("turnBadge"),

  pvpCurtain: document.getElementById("pvpCurtain"),
  curtainTitle: document.getElementById("curtainTitle"),
  revealHandBtn: document.getElementById("revealHandBtn"),

  oppHandLabel: document.getElementById("oppHandLabel"),
  oppHandStatus: document.getElementById("oppHandStatus"),
  oppHandRow: document.getElementById("oppHandRow"),
  spySlot: document.getElementById("spySlot"),
  spySlotHint: document.getElementById("spySlotHint"),
  clueSlots: document.getElementById("clueSlots"),
  myHandLabel: document.getElementById("myHandLabel"),
  myHandHint: document.getElementById("myHandHint"),
  myHandRow: document.getElementById("myHandRow"),

  openAccuseBtn: document.getElementById("openAccuseBtn"),
  qtabBtns: Array.from(document.querySelectorAll(".qtab-btn")),
  qOptionsGrid: document.getElementById("qOptionsGrid"),
  qHintText: document.getElementById("qHintText"),

  notebookGrid: document.getElementById("notebookGrid"),
  clearNotesBtn: document.getElementById("clearNotesBtn"),
  logCountBadge: document.getElementById("logCountBadge"),
  logList: document.getElementById("logList"),

  accuseModal: document.getElementById("accuseModal"),
  closeAccuseBtn: document.getElementById("closeAccuseBtn"),
  cancelAccuseBtn: document.getElementById("cancelAccuseBtn"),
  accuseCardGrid: document.getElementById("accuseCardGrid"),
  accusePreview: document.getElementById("accusePreview"),
  confirmAccuseBtn: document.getElementById("confirmAccuseBtn"),

  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
};

if (els.logoutBtn) els.logoutBtn.addEventListener("click", () => logout());

let gameMode = "bot"; // "bot" | "pvp" | "online"
let botFirst = false;
let state = createInitialState("bot", false);
let activeQTab = "suit";
let botThinking = false;
let botTimer = null;
let selectedAccuseKey = null;

// Pass-and-play privacy curtain
let pvpNeedsReveal = false;
let lastPvpTurnPlayer = 1;

// Private deduction notes per match & viewer seat (never synced over online room)
let notesMatchId = state.matchId;
let localNotes = { 1: {}, 2: {} }; // cardKey -> "unknown" | "eliminated" | "suspect"

function ensureNotesMatch() {
  if (notesMatchId !== state.matchId) {
    notesMatchId = state.matchId;
    localNotes = { 1: {}, 2: {} };
  }
}

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "counter-spy",
  anchorEl: els.modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    clearBotTimer();
    gameMode = "online";
    pvpNeedsReveal = false;
    setModePill("online");
    if (!room.state) {
      state = createInitialState("pvp", false, online.getFirstSeat());
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged, phaseChanged }) {
    if (room.state && versionChanged) {
      state = room.state;
      renderAll();
      if (room.phase === "playing" && state.winner !== null) {
        online.reportFinish(state.winner);
      }
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createInitialState("pvp", false, online.getFirstSeat());
      renderAll();
      online.pushState(state);
    } else if (phaseChanged && room.phase === "setup" && !room.state) {
      state = createInitialState("pvp", false, online.getFirstSeat());
      selectedAccuseKey = null;
      els.accuseModal.hidden = true;
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    if (gameMode === "online") {
      state = createInitialState("pvp", false);
      renderAll();
    }
  },
});

function clearBotTimer() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  botThinking = false;
}

function setModePill(mode) {
  els.modeBotBtn.classList.toggle("active", mode === "bot");
  els.modePvpBtn.classList.toggle("active", mode === "pvp");
  els.modeOnlineBtn.classList.toggle("active", mode === "online");
}

function getViewerSeat() {
  if (isOnlineMode()) return online.getSeat() || 1;
  if (gameMode === "pvp") return state.currentPlayer;
  return 1;
}

function playerLabel(p) {
  if (isOnlineMode()) {
    const seat = online.getSeat();
    if (seat) return p === seat ? `Bạn (P${p})` : `Đối thủ (P${p})`;
    return `Người chơi ${p}`;
  }
  if (state.mode === "bot") {
    return p === 1 ? "Bạn" : "Bot";
  }
  return `Người chơi ${p}`;
}

function isHumanTurn() {
  if (state.winner !== null || botThinking) return false;
  if (gameMode === "pvp" && pvpNeedsReveal) return false;
  if (isOnlineMode()) {
    if (!online.isReady()) return false;
    return state.currentPlayer === online.getSeat();
  }
  if (state.mode === "bot" && state.currentPlayer === 2) return false;
  return true;
}

function getKnownKeysForViewer(viewer) {
  const known = new Set();
  for (const c of state.clueCards) known.add(cardKey(c));
  for (const c of state.hands[viewer] || []) known.add(cardKey(c));
  return known;
}

function renderBanner() {
  els.turnBadge.textContent = `Lượt ${state.turnCount}`;
  els.firstTurnBtn.hidden = gameMode !== "bot";
  els.firstTurnBtn.textContent = botFirst ? "Bot đi trước" : "Bạn đi trước";

  if (state.winner !== null) {
    const winName = playerLabel(state.winner);
    const spyText = cardDisplay(state.spyCard);
    els.turnDot.className = "w-3 h-3 rounded-full bg-gold";
    els.turnTitle.textContent = `${winName} CHIẾN THẮNG! (Gián điệp: ${spyText})`;
    if (state.winReason === "accuse_hit") {
      els.turnSubtitle.textContent = `${playerLabel(state.accusation.player)} buộc tội chính xác lá ${spyText}!`;
    } else {
      els.turnSubtitle.textContent = `${playerLabel(state.accusation.player)} đoán nhầm ${cardDisplay(state.accusation.card)} — Gián điệp thật là ${spyText}.`;
    }
    return;
  }

  if (isOnlineMode() && !online.isReady()) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    els.turnTitle.textContent = "Đang chờ đủ 2 người chơi Online...";
    els.turnSubtitle.textContent = "Tạo phòng, ghép ngẫu nhiên hoặc chia sẻ mã phòng để bắt đầu.";
    return;
  }

  if (botThinking) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    els.turnTitle.textContent = "Bot đang phân tích dữ liệu...";
    els.turnSubtitle.textContent = "Bot đang đối chiếu manh mối để hỏi hoặc buộc tội.";
    return;
  }

  if (gameMode === "pvp" && pvpNeedsReveal) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400";
    els.turnTitle.textContent = `Chờ ${playerLabel(state.currentPlayer)} nhận máy`;
    els.turnSubtitle.textContent = "Bấm 'Hiện bài' ở giữa bàn để xem bài và thực hiện lượt.";
    return;
  }

  const activeName = playerLabel(state.currentPlayer);
  const myTurn = isHumanTurn();
  els.turnDot.className = myTurn
    ? "w-3 h-3 rounded-full bg-emerald-400 animate-pulse"
    : "w-3 h-3 rounded-full bg-amber-400";
  els.turnTitle.textContent = myTurn ? `Lượt của ${activeName}` : `Đang chờ ${activeName}...`;
  els.turnSubtitle.textContent = myTurn
    ? "Đặt 1 câu hỏi suy luận hoặc bấm Buộc tội Gián điệp khi đã chắc chắn."
    : "Đối thủ đang suy nghĩ nước đi.";
}

function renderTable() {
  const viewer = getViewerSeat();
  const opp = viewer === 1 ? 2 : 1;
  const gameEnded = state.winner !== null;

  // Curtain in PvP
  if (gameMode === "pvp" && pvpNeedsReveal && !gameEnded) {
    els.pvpCurtain.hidden = false;
    els.curtainTitle.textContent = `Chuyển máy cho ${playerLabel(state.currentPlayer)}`;
  } else {
    els.pvpCurtain.hidden = true;
  }

  // Opponent Hand
  const oppCards = state.hands[opp] || [];
  els.oppHandLabel.textContent = `Bài ${playerLabel(opp)} (${oppCards.length} lá)`;
  els.oppHandStatus.textContent = gameEnded ? "Đã mở bài" : "Đang úp";
  els.oppHandRow.innerHTML = oppCards
    .map((c) => renderCardHtml(c, { size: "sm", faceDown: !gameEnded }))
    .join("");

  // Spy Card
  els.spySlot.innerHTML = renderCardHtml(state.spyCard, {
    size: "md",
    faceDown: !gameEnded,
    badge: gameEnded ? "SPY" : "",
  });
  els.spySlotHint.textContent = gameEnded ? cardDisplay(state.spyCard) : "Bí mật";

  // 2 Open Clues
  els.clueSlots.innerHTML = state.clueCards
    .map((c) => renderCardHtml(c, { size: "md" }))
    .join("");

  // Viewer Hand
  const myCards = state.hands[viewer] || [];
  els.myHandLabel.textContent = `Bài của ${playerLabel(viewer)} (${myCards.length} lá)`;
  els.myHandRow.innerHTML = myCards
    .map((c) => renderCardHtml(c, { size: "md" }))
    .join("");
}

function renderQuestionControls() {
  const canAct = isHumanTurn();
  els.openAccuseBtn.disabled = !canAct;

  els.qtabBtns.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.qtab === activeQTab);
  });

  const viewer = getViewerSeat();
  const alreadyAsked = new Set(
    state.logs
      .filter((l) => l.kind === "question" && l.asker === viewer)
      .map((l) => `${l.question.type}:${l.question.value}`)
  );

  els.qOptionsGrid.innerHTML = "";

  if (activeQTab === "suit") {
    els.qHintText.textContent = "Hỏi đối thủ có bao nhiêu lá thuộc chất bạn chọn.";
    for (const suit of ["heart", "diamond", "club", "spade"]) {
      const s = SUITS[suit];
      const asked = alreadyAsked.has(`suit:${suit}`);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.disabled = !canAct;
      btn.className = [
        "px-3.5 py-2 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5",
        asked
          ? "bg-dark-surface-dim border-dark-outline-variant text-dark-on-surface-variant opacity-70"
          : "bg-dark-surface-container border-gold/35 hover:border-gold text-dark-on-surface",
        "disabled:opacity-40 disabled:cursor-not-allowed",
      ].join(" ");
      btn.innerHTML = `<span style="color:${s.isRed ? "#f87171" : "#faf3eb"}" class="text-base leading-none">${s.symbol}</span><span>Chất ${s.name}</span>${asked ? '<span class="text-[10px] opacity-75">(Đã hỏi)</span>' : ""}`;
      btn.addEventListener("click", () => submitQuestion({ type: "suit", value: suit }));
      els.qOptionsGrid.appendChild(btn);
    }
  } else if (activeQTab === "rank") {
    els.qHintText.textContent = "Hỏi đối thủ có bao nhiêu lá mang giá trị số bạn chọn.";
    for (const rank of [1, 2, 3, 4, 5, 6, 7]) {
      const lbl = RANK_LABELS[rank];
      const asked = alreadyAsked.has(`rank:${rank}`);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.disabled = !canAct;
      btn.className = [
        "px-3.5 py-2 rounded-xl text-xs font-mono font-bold border transition inline-flex items-center gap-1",
        asked
          ? "bg-dark-surface-dim border-dark-outline-variant text-dark-on-surface-variant opacity-70"
          : "bg-dark-surface-container border-gold/35 hover:border-gold text-gold",
        "disabled:opacity-40 disabled:cursor-not-allowed",
      ].join(" ");
      btn.innerHTML = `<span>Số ${lbl}</span>${asked ? '<span class="text-[10px] font-sans opacity-75">(Đã hỏi)</span>' : ""}`;
      btn.addEventListener("click", () => submitQuestion({ type: "rank", value: rank }));
      els.qOptionsGrid.appendChild(btn);
    }
  } else {
    els.qHintText.textContent = "Hỏi cấu trúc dây liên tiếp (từ 2 lá liền số trở lên) trên tay đối thủ.";
    const runChoices = [
      { value: "suit", label: "Dây liên tiếp CÙNG CHẤT (vd ♥2–♥3)" },
      { value: "any", label: "Sảnh số liên tiếp BẤT KỲ CHẤT (vd A–2–3)" },
    ];
    for (const item of runChoices) {
      const asked = alreadyAsked.has(`run:${item.value}`);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.disabled = !canAct;
      btn.className = [
        "px-3.5 py-2 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5",
        asked
          ? "bg-dark-surface-dim border-dark-outline-variant text-dark-on-surface-variant opacity-70"
          : "bg-dark-surface-container border-gold/35 hover:border-gold text-dark-on-surface",
        "disabled:opacity-40 disabled:cursor-not-allowed",
      ].join(" ");
      btn.innerHTML = `<span>${item.label}</span>${asked ? '<span class="text-[10px] opacity-75">(Đã hỏi)</span>' : ""}`;
      btn.addEventListener("click", () => submitQuestion({ type: "run", value: item.value }));
      els.qOptionsGrid.appendChild(btn);
    }
  }
}

function renderNotebook() {
  ensureNotesMatch();
  const viewer = getViewerSeat();
  const viewerNotes = localNotes[viewer] || (localNotes[viewer] = {});
  const knownKeys = getKnownKeysForViewer(viewer);
  const spyKey = cardKey(state.spyCard);
  const gameEnded = state.winner !== null;

  els.notebookGrid.innerHTML = "";

  for (const group of COUNTER_SPY_SUIT_GROUPS) {
    const s = SUITS[group.suit];
    const row = document.createElement("div");
    row.className = "flex items-center gap-2";

    const suitTag = document.createElement("div");
    suitTag.className = "w-7 text-center font-bold text-base shrink-0";
    suitTag.style.color = s.isRed ? "#f87171" : "#faf3eb";
    suitTag.textContent = s.symbol;
    row.appendChild(suitTag);

    const cellsWrap = document.createElement("div");
    cellsWrap.className = "grid grid-cols-4 gap-1.5 flex-1";

    for (const rank of group.ranks) {
      const key = `${group.suit}:${rank}`;
      const label = `${RANK_LABELS[rank]}${s.symbol}`;
      const isKnown = knownKeys.has(key);
      const note = viewerNotes[key] || "unknown";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.disabled = isKnown;

      let extraCls = "";
      let tagText = "";
      if (gameEnded && key === spyKey) {
        extraCls = "spy-revealed";
        tagText = "SPY";
      } else if (isKnown) {
        extraCls = "known-card";
        const isClue = state.clueCards.some((c) => cardKey(c) === key);
        tagText = isClue ? "MỞ" : "TAY";
      } else if (note === "eliminated") {
        extraCls = "state-eliminated";
        tagText = "✕";
      } else if (note === "suspect") {
        extraCls = "state-suspect";
        tagText = "?";
      }

      btn.className = `nb-cell ${extraCls}`;
      btn.style.color = s.isRed ? "#fca5a5" : "#faf3eb";
      btn.innerHTML = `
        <span>${label}</span>
        ${tagText ? `<span class="block text-[9px] font-sans opacity-85">${tagText}</span>` : `<span class="block text-[9px] opacity-40">·</span>`}
      `;

      if (!isKnown) {
        btn.addEventListener("click", () => {
          const cur = viewerNotes[key] || "unknown";
          const next =
            cur === "unknown" ? "eliminated" : cur === "eliminated" ? "suspect" : "unknown";
          viewerNotes[key] = next;
          renderNotebook();
        });
      }

      cellsWrap.appendChild(btn);
    }

    row.appendChild(cellsWrap);
    els.notebookGrid.appendChild(row);
  }
}

function renderLogs() {
  const qCount = state.logs.filter((l) => l.kind === "question").length;
  els.logCountBadge.textContent = `${qCount} câu hỏi`;

  if (state.logs.length === 0) {
    els.logList.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có câu hỏi nào.</div>`;
    return;
  }

  els.logList.innerHTML = [...state.logs]
    .reverse()
    .map((entry) => {
      if (entry.kind === "accusation") {
        const badgeCls = entry.correct
          ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/50"
          : "bg-tai/20 text-dark-error border-tai/50";
        return `
          <div class="p-2.5 rounded-xl border ${badgeCls} space-y-0.5">
            <div class="flex items-center justify-between font-bold">
              <span>#${entry.turn} · ${playerLabel(entry.asker)} BUỘC TỘI</span>
              <span>${entry.correct ? "CHÍNH XÁC!" : "SAI RỒI!"}</span>
            </div>
            <div>Chỉ định lá <strong class="font-mono">${cardDisplay(entry.card)}</strong></div>
          </div>
        `;
      }

      return `
        <div class="p-2.5 rounded-xl bg-dark-surface-container border border-gold/20 space-y-1">
          <div class="flex items-center justify-between text-[11px] text-dark-on-surface-variant">
            <span class="font-bold text-gold">#${entry.turn} · ${playerLabel(entry.asker)} → ${playerLabel(entry.target)}</span>
          </div>
          <div class="text-dark-on-surface">${entry.promptText}</div>
          <div class="font-mono font-bold text-emerald-300">↳ ${entry.answer.text}</div>
        </div>
      `;
    })
    .join("");
}

function renderAccuseGrid() {
  const viewer = getViewerSeat();
  const knownKeys = getKnownKeysForViewer(viewer);
  els.accuseCardGrid.innerHTML = "";

  for (const group of COUNTER_SPY_SUIT_GROUPS) {
    const s = SUITS[group.suit];
    const row = document.createElement("div");
    row.className = "flex items-center gap-2";

    const suitTag = document.createElement("div");
    suitTag.className = "w-7 text-center font-bold text-lg shrink-0";
    suitTag.style.color = s.isRed ? "#f87171" : "#faf3eb";
    suitTag.textContent = s.symbol;
    row.appendChild(suitTag);

    const grid = document.createElement("div");
    grid.className = "grid grid-cols-4 gap-2 flex-1";

    for (const rank of group.ranks) {
      const key = `${group.suit}:${rank}`;
      const isKnown = knownKeys.has(key);
      const isSelected = selectedAccuseKey === key;
      const label = `${RANK_LABELS[rank]}${s.symbol}`;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.disabled = isKnown;
      btn.className = [
        "accuse-pick rounded-xl border px-2 py-2.5 font-mono font-extrabold text-sm text-center",
        isKnown
          ? "bg-dark-surface-dim border-dark-outline-variant opacity-35 cursor-not-allowed"
          : "bg-dark-surface-container border-gold/30 hover:border-gold cursor-pointer",
        isSelected ? "selected" : "",
      ].join(" ");
      btn.style.color = s.isRed ? "#fca5a5" : "#faf3eb";
      btn.innerHTML = `
        <div>${label}</div>
        <div class="text-[9px] font-sans opacity-70">${isKnown ? "Đã biết" : "Chọn"}</div>
      `;
      if (!isKnown) {
        btn.addEventListener("click", () => {
          selectedAccuseKey = key;
          renderAccusePreview();
          renderAccuseGrid();
        });
      }
      grid.appendChild(btn);
    }

    row.appendChild(grid);
    els.accuseCardGrid.appendChild(row);
  }
  renderAccusePreview();
}

function renderAccusePreview() {
  if (!selectedAccuseKey) {
    els.accusePreview.textContent = "Chưa chọn lá bài nào";
    els.confirmAccuseBtn.disabled = true;
    return;
  }
  const card = ALL_COUNTER_SPY_CARDS.find((c) => cardKey(c) === selectedAccuseKey);
  els.accusePreview.textContent = `Buộc tội: ${card ? cardDisplay(card) : selectedAccuseKey}`;
  els.confirmAccuseBtn.disabled = false;
}

function commitNextState(nextState) {
  state = nextState;
  if (gameMode === "pvp" && state.winner === null && state.currentPlayer !== lastPvpTurnPlayer) {
    lastPvpTurnPlayer = state.currentPlayer;
    pvpNeedsReveal = true;
  }
  renderAll();
  if (isOnlineMode() && online.isReady()) {
    const winner = state.winner;
    online.pushState(state).then(() => {
      if (winner !== null && online.isReady()) {
        online.reportFinish(winner);
      }
    });
  }
  maybeScheduleBot();
}

function submitQuestion(question) {
  if (!isHumanTurn()) return;
  commitNextState(applyQuestion(state, question));
}

function submitAccusation(key) {
  if (!isHumanTurn()) return;
  els.accuseModal.hidden = true;
  selectedAccuseKey = null;
  commitNextState(applyAccusation(state, key));
}

function maybeScheduleBot() {
  if (state.mode !== "bot" || state.winner !== null || state.currentPlayer !== 2) return;
  clearBotTimer();
  botThinking = true;
  renderBanner();
  renderQuestionControls();

  botTimer = setTimeout(() => {
    botTimer = null;
    botThinking = false;
    const action = chooseBotAction(state, 2);
    if (action.type === "accuse") {
      state = applyAccusation(state, action.cardKey);
    } else {
      state = applyQuestion(state, action.question);
    }
    renderAll();
  }, 650);
}

function resetGame(mode = gameMode, nextBotFirst = botFirst) {
  clearBotTimer();
  gameMode = mode;
  botFirst = nextBotFirst;
  setModePill(mode);

  const engineMode = mode === "online" ? "pvp" : mode;
  state = createInitialState(engineMode, botFirst);
  lastPvpTurnPlayer = state.currentPlayer;
  pvpNeedsReveal = mode === "pvp";
  selectedAccuseKey = null;
  els.accuseModal.hidden = true;

  renderAll();

  if (isOnlineMode() && online.isReady()) {
    online.pushState(state);
  }
  maybeScheduleBot();
}

function renderAll() {
  renderBanner();
  renderTable();
  renderQuestionControls();
  renderNotebook();
  renderLogs();
}

// Event Listeners
els.modeBotBtn.addEventListener("click", () => {
  online.hide();
  resetGame("bot", botFirst);
});

els.modePvpBtn.addEventListener("click", () => {
  online.hide();
  resetGame("pvp", botFirst);
});

els.modeOnlineBtn.addEventListener("click", () => {
  clearBotTimer();
  gameMode = "online";
  setModePill("online");
  pvpNeedsReveal = false;
  state = createInitialState("pvp", false);
  online.show();
  renderAll();
});

els.firstTurnBtn.addEventListener("click", () => {
  resetGame("bot", !botFirst);
});

els.resetBtn.addEventListener("click", () => {
  if (online.isActive()) {
    const room = online.getRoom();
    if (room && (room.phase === "playing" || room.phase === "finished")) {
      online.requestRematch();
    }
    return;
  }
  resetGame(gameMode, botFirst);
});

els.revealHandBtn.addEventListener("click", () => {
  pvpNeedsReveal = false;
  renderAll();
});

els.qtabBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    activeQTab = btn.dataset.qtab;
    renderQuestionControls();
  });
});

els.clearNotesBtn.addEventListener("click", () => {
  const viewer = getViewerSeat();
  localNotes[viewer] = {};
  renderNotebook();
});

els.openAccuseBtn.addEventListener("click", () => {
  if (!isHumanTurn()) return;
  selectedAccuseKey = null;
  renderAccuseGrid();
  els.accuseModal.hidden = false;
});

els.closeAccuseBtn.addEventListener("click", () => {
  els.accuseModal.hidden = true;
});
els.cancelAccuseBtn.addEventListener("click", () => {
  els.accuseModal.hidden = true;
});
els.accuseModal.addEventListener("click", (e) => {
  if (e.target === els.accuseModal) els.accuseModal.hidden = true;
});

els.confirmAccuseBtn.addEventListener("click", () => {
  if (selectedAccuseKey) submitAccusation(selectedAccuseKey);
});

els.rulesBtn.addEventListener("click", () => {
  els.rulesModal.hidden = false;
});
els.closeRulesBtn.addEventListener("click", () => {
  els.rulesModal.hidden = true;
});
els.closeRulesFooterBtn.addEventListener("click", () => {
  els.rulesModal.hidden = true;
});
els.rulesModal.addEventListener("click", (e) => {
  if (e.target === els.rulesModal) els.rulesModal.hidden = true;
});

async function init() {
  if (online.autoJoinFromUrl()) {
    gameMode = "online";
    setModePill("online");
    state = createInitialState("pvp", false);
  } else {
    maybeScheduleBot();
  }
  renderAll();
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (els.userName) els.userName.textContent = me.username;
    if (els.balance) els.balance.textContent = formatCoins(me.balance);
    if (els.adminLink) els.adminLink.hidden = me.role !== "admin";
  } catch {
    // Allow local play even if auth endpoint is unreachable
  }
}

init();
