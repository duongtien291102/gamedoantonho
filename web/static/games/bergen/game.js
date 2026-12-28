import { formatCoins, logout, requireSession } from "/shared/api.js";
import { renderDominoHtml } from "/shared/domino-ui.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  TARGET_SCORE,
  applyDrawTile,
  applyPassTurn,
  applyPlayMove,
  computeBergenScore,
  createInitialState,
  getBoardEnds,
  getLegalSidesForTile,
  hasAnyLegalMove,
  startNextRound,
} from "./engine.js";
import { chooseBotMove } from "./ai.js";

const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");

const modeBotBtn = document.getElementById("modeBotBtn");
const modePvpBtn = document.getElementById("modePvpBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const playerCountGroup = document.getElementById("playerCountGroup");
const countBtns = Array.from(playerCountGroup.querySelectorAll(".count-pill"));
const rulesBtn = document.getElementById("rulesBtn");
const resetBtn = document.getElementById("resetBtn");

const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const turnDotEl = document.getElementById("turnDot");
const turnTitleEl = document.getElementById("turnTitle");
const turnSubtitleEl = document.getElementById("turnSubtitle");
const roundNumberEl = document.getElementById("roundNumber");
const boneyardCountEl = document.getElementById("boneyardCount");

const leftEndBadgeEl = document.getElementById("leftEndBadge");
const rightEndBadgeEl = document.getElementById("rightEndBadge");
const endMatchBadgeEl = document.getElementById("endMatchBadge");
const dominoChainEl = document.getElementById("dominoChain");

const roundResultBarEl = document.getElementById("roundResultBar");
const roundResultTitleEl = document.getElementById("roundResultTitle");
const roundResultDescEl = document.getElementById("roundResultDesc");
const nextRoundBtn = document.getElementById("nextRoundBtn");
const nextRoundLabelEl = document.getElementById("nextRoundLabel");

const handOwnerTitleEl = document.getElementById("handOwnerTitle");
const handCountBadgeEl = document.getElementById("handCountBadge");
const privacyToggleWrap = document.getElementById("privacyToggleWrap");
const privacyToggle = document.getElementById("privacyToggle");
const privacyCurtainEl = document.getElementById("privacyCurtain");
const privacyPromptTextEl = document.getElementById("privacyPromptText");
const revealHandBtn = document.getElementById("revealHandBtn");

const playLeftBtn = document.getElementById("playLeftBtn");
const playLeftLabelEl = document.getElementById("playLeftLabel");
const playRightBtn = document.getElementById("playRightBtn");
const playRightLabelEl = document.getElementById("playRightLabel");
const drawBtn = document.getElementById("drawBtn");
const drawBtnLabelEl = document.getElementById("drawBtnLabel");
const passBtn = document.getElementById("passBtn");

const playerHandEl = document.getElementById("playerHand");
const handHintEl = document.getElementById("handHint");
const scoreboardListEl = document.getElementById("scoreboardList");
const turnCountBadgeEl = document.getElementById("turnCountBadge");
const moveHistoryListEl = document.getElementById("moveHistoryList");

if (logoutBtn) logoutBtn.addEventListener("click", () => logout());

let gameMode = "bot"; // "bot" | "pvp" | "online"
let selectedPlayerCount = 2;
let state = createInitialState("bot", 2);
let selectedTileIndex = null;
let botThinking = false;
let botTimer = null;
let revealedPlayerForTurn = null;

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "bergen",
  anchorEl: modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    clearBotTimer();
    gameMode = "online";
    selectedTileIndex = null;
    if (!room.state) {
      state = createInitialState("pvp", 2);
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged, phaseChanged }) {
    if (room.state && versionChanged) {
      state = room.state;
      selectedTileIndex = null;
      renderAll();
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createInitialState("pvp", 2, online.getFirstSeat() - 1);
      selectedTileIndex = null;
      renderAll();
      online.pushState(state);
    } else if (phaseChanged && room.phase === "setup" && !room.state) {
      state = createInitialState("pvp", 2);
      selectedTileIndex = null;
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    selectedTileIndex = null;
    if (gameMode === "online") {
      gameMode = "bot";
      state = createInitialState("bot", selectedPlayerCount);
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

function playerName(idx) {
  if (isOnlineMode()) {
    const seat = online.getSeat();
    if (seat) {
      return idx === seat - 1 ? `Bạn (P${idx + 1})` : `Đối thủ (P${idx + 1})`;
    }
    return `Người chơi ${idx + 1}`;
  }
  if (state.mode === "bot") {
    return idx === 0 ? "Bạn" : `Bot ${idx}`;
  }
  return `Người chơi ${idx + 1}`;
}

function getViewingPlayerIndex() {
  if (isOnlineMode()) {
    const seat = online.getSeat();
    return seat ? seat - 1 : 0;
  }
  if (state.mode === "bot") {
    return 0;
  }
  return state.currentPlayer;
}

function canHumanInteract() {
  if (state.phase !== "playing" || botThinking) return false;
  if (isOnlineMode()) {
    if (!online.isReady()) return false;
    return state.currentPlayer === online.getSeat() - 1;
  }
  if (state.mode === "bot" && state.currentPlayer !== 0) return false;
  if (state.mode === "pvp" && privacyToggle.checked && revealedPlayerForTurn !== state.currentPlayer) {
    return false;
  }
  return true;
}

async function commitNewState(nextState) {
  state = nextState;
  selectedTileIndex = null;
  if (state.mode === "pvp" && !isOnlineMode()) {
    if (revealedPlayerForTurn !== state.currentPlayer) {
      revealedPlayerForTurn = null;
    }
  }
  renderAll();
  if (isOnlineMode()) {
    await online.pushState(state);
    if (state.phase === "match_over" && online.getRoom()?.phase === "playing") {
      const winnerSeat = state.matchWinner !== null ? state.matchWinner + 1 : 0;
      await online.reportFinish(winnerSeat);
    }
  } else {
    maybeScheduleBotTurn();
  }
}

function maybeScheduleBotTurn() {
  if (
    isOnlineMode() ||
    state.mode !== "bot" ||
    state.phase !== "playing" ||
    state.currentPlayer === 0
  ) {
    return;
  }
  clearBotTimer();
  botThinking = true;
  renderStatus();

  botTimer = setTimeout(() => {
    botTimer = null;
    if (state.phase !== "playing" || state.currentPlayer === 0) {
      botThinking = false;
      renderAll();
      return;
    }

    const move = chooseBotMove(state);
    if (move) {
      state = applyPlayMove(state, move.tileIndex, move.side);
      botThinking = false;
      renderAll();
      maybeScheduleBotTurn();
      return;
    }

    if (state.boneyard.length > 0) {
      state = applyDrawTile(state);
      botThinking = false;
      renderAll();
      maybeScheduleBotTurn();
      return;
    }

    state = applyPassTurn(state);
    botThinking = false;
    renderAll();
    maybeScheduleBotTurn();
  }, 560);
}

function handlePlay(tileIndex, side) {
  if (!canHumanInteract()) return;
  const prevPlayer = state.currentPlayer;
  const next = applyPlayMove(state, tileIndex, side);
  if (next === state) return;
  if (next.currentPlayer !== prevPlayer) {
    revealedPlayerForTurn = null;
  }
  commitNewState(next);
}

function handleTileClick(tileIndex) {
  if (!canHumanInteract()) return;
  const viewerIdx = getViewingPlayerIndex();
  const tile = state.hands[viewerIdx]?.[tileIndex];
  if (!tile) return;

  const legalSides = getLegalSidesForTile(state.board, tile);
  if (legalSides.length === 0) return;

  if (selectedTileIndex === tileIndex) {
    if (legalSides.length === 1) {
      handlePlay(tileIndex, legalSides[0]);
      return;
    }
    selectedTileIndex = null;
    renderAll();
    return;
  }

  selectedTileIndex = tileIndex;
  renderAll();
}

function renderModeControls() {
  modeBotBtn.classList.toggle("active", gameMode === "bot");
  modePvpBtn.classList.toggle("active", gameMode === "pvp");
  modeOnlineBtn.classList.toggle("active", gameMode === "online");

  playerCountGroup.hidden = isOnlineMode();
  countBtns.forEach((btn) => {
    const count = Number(btn.dataset.count);
    btn.classList.toggle("active", count === selectedPlayerCount);
  });

  privacyToggleWrap.hidden = isOnlineMode() || state.mode !== "pvp";
}

function formatScoreEvent(ev) {
  if (!ev) return "";
  const parts = [];
  if (ev.playPoints > 0) {
    parts.push(`+${ev.playPoints}đ trùng đầu ${ev.matchedPip}${ev.hasDouble ? " (có đôi)" : ""}`);
  }
  if (ev.emptyBonus > 0) {
    parts.push(`+${ev.emptyBonus}đ hết bài`);
  }
  return `Vừa rồi ${playerName(ev.player)} ghi tổng +${ev.points} điểm (${parts.join(", ")})!`;
}

function renderStatus() {
  roundNumberEl.textContent = String(state.round);
  boneyardCountEl.textContent = String(state.boneyard.length);

  if (isOnlineMode() && !online.isReady()) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse shrink-0";
    turnTitleEl.textContent = "Đang chờ đủ 2 người chơi...";
    turnSubtitleEl.textContent = "Ghép ngẫu nhiên, tạo phòng hoặc nhập mã phòng để bắt đầu.";
    return;
  }

  if (state.phase === "match_over") {
    const winner = state.matchWinner;
    const isSelf = isOnlineMode()
      ? winner === online.getSeat() - 1
      : state.mode === "bot"
        ? winner === 0
        : true;
    turnDotEl.className = `w-3 h-3 rounded-full ${isSelf ? "bg-gold" : "bg-tai"} shrink-0`;
    turnTitleEl.textContent = `${playerName(winner).toUpperCase()} THẮNG TRẬN (${state.scores[winner]} ĐIỂM)!`;
    turnSubtitleEl.textContent = `Đã cán mốc ${TARGET_SCORE} điểm. Bấm Chơi lại để mở trận mới.`;
    return;
  }

  if (state.phase === "round_over") {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 shrink-0";
    turnTitleEl.textContent = `Kết thúc Ván ${state.round}`;
    turnSubtitleEl.textContent =
      state.roundEndReason === "empty"
        ? `${playerName(state.roundWinner)} hết bài (+2đ thưởng).`
        : "Tất cả người chơi đều bị kẹt (Nọc hết bài).";
    return;
  }

  if (botThinking) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-ping shrink-0";
    turnTitleEl.textContent = `${playerName(state.currentPlayer)} đang suy nghĩ...`;
    turnSubtitleEl.textContent = "Bot đang tìm nước nối trùng đầu đuôi.";
    return;
  }

  const actor = playerName(state.currentPlayer);
  const scoreNote = state.lastScoreEvent
    ? formatScoreEvent(state.lastScoreEvent)
    : "So khớp 2 đầu giống nhau để ghi +2 điểm (+3 nếu có quân đôi ở đầu).";

  if (isOnlineMode()) {
    const myTurn = state.currentPlayer === online.getSeat() - 1;
    turnDotEl.className = `w-3 h-3 rounded-full ${myTurn ? "bg-emerald-400" : "bg-sky-400"} animate-pulse shrink-0`;
    turnTitleEl.textContent = myTurn ? `Ván ${state.round} — Lượt của bạn` : `Ván ${state.round} — Lượt của đối thủ`;
    turnSubtitleEl.textContent = myTurn ? scoreNote : "Vui lòng chờ đối thủ đi quân.";
    return;
  }

  turnDotEl.className = `w-3 h-3 rounded-full ${state.currentPlayer === 0 ? "bg-emerald-400" : "bg-sky-400"} animate-pulse shrink-0`;
  turnTitleEl.textContent =
    state.mode === "bot" && state.currentPlayer === 0
      ? `Ván ${state.round} — Lượt của bạn`
      : `Ván ${state.round} — Lượt của ${actor}`;
  turnSubtitleEl.textContent = scoreNote;
}

function renderBoard() {
  const ends = getBoardEnds(state.board);
  const scoreInfo = computeBergenScore(state.board);

  if (state.board.length === 0) {
    leftEndBadgeEl.textContent = "--";
    rightEndBadgeEl.textContent = "--";
    endMatchBadgeEl.textContent = "Chưa có quân";
    endMatchBadgeEl.className =
      "font-mono font-extrabold text-xs px-2.5 py-0.5 rounded-full bg-dark-surface-container border border-gold/35 text-dark-on-surface-variant";
  } else {
    leftEndBadgeEl.textContent = ends.leftIsDouble
      ? `${ends.leftPip} (Đôi)`
      : String(ends.leftPip);
    rightEndBadgeEl.textContent = ends.rightIsDouble
      ? `${ends.rightPip} (Đôi)`
      : String(ends.rightPip);

    if (scoreInfo.matched) {
      endMatchBadgeEl.textContent = `Trùng ${scoreInfo.leftPip} (+${scoreInfo.points}đ${scoreInfo.hasDouble ? " • Có đôi" : ""})`;
      endMatchBadgeEl.className =
        "font-mono font-extrabold text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400 text-emerald-300";
    } else {
      endMatchBadgeEl.textContent = `${ends.leftPip} ≠ ${ends.rightPip}`;
      endMatchBadgeEl.className =
        "font-mono font-extrabold text-xs px-2.5 py-0.5 rounded-full bg-dark-surface-container border border-gold/35 text-white";
    }
  }

  const interactive = canHumanInteract();
  const viewerIdx = getViewingPlayerIndex();
  const selectedTile =
    selectedTileIndex !== null ? state.hands[viewerIdx]?.[selectedTileIndex] : null;
  const selectedSides =
    interactive && selectedTile ? getLegalSidesForTile(state.board, selectedTile) : [];

  dominoChainEl.innerHTML = "";

  if (state.board.length === 0) {
    if (selectedSides.includes("first")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "end-slot-btn px-5 py-4 rounded-xl text-xs font-bold inline-flex items-center gap-2";
      btn.innerHTML = `<span class="material-symbols-outlined text-[18px]">add_circle</span> Đặt quân đầu tiên [${selectedTile.a}|${selectedTile.b}]`;
      btn.addEventListener("click", () => handlePlay(selectedTileIndex, "first"));
      dominoChainEl.appendChild(btn);
    } else {
      dominoChainEl.innerHTML = `
        <div class="px-5 py-4 rounded-xl border border-dashed border-gold/35 text-xs text-dark-on-surface-variant text-center">
          Bàn đang trống — chọn 1 quân Domino ở tay để khai cuộc.
        </div>
      `;
    }
  } else {
    if (selectedSides.includes("left")) {
      const leftBtn = document.createElement("button");
      leftBtn.type = "button";
      leftBtn.className = "end-slot-btn px-3 py-3 rounded-xl text-xs font-bold shrink-0 inline-flex flex-col items-center gap-0.5";
      leftBtn.innerHTML = `<span class="material-symbols-outlined text-[16px]">arrow_back</span><span>Đặt Trái (${ends.leftPip})</span>`;
      leftBtn.addEventListener("click", () => handlePlay(selectedTileIndex, "left"));
      dominoChainEl.appendChild(leftBtn);
    }

    state.board.forEach((tile, idx) => {
      const wrap = document.createElement("div");
      wrap.className = "shrink-0 flex items-center";
      const isOuter = idx === 0 || idx === state.board.length - 1;
      wrap.innerHTML = renderDominoHtml(
        { a: tile.leftPip, b: tile.rightPip },
        {
          orientation: tile.isDouble ? "vertical" : "horizontal",
          size: 24,
          highlight: isOuter && scoreInfo.matched,
        }
      );
      dominoChainEl.appendChild(wrap);
    });

    if (selectedSides.includes("right")) {
      const rightBtn = document.createElement("button");
      rightBtn.type = "button";
      rightBtn.className = "end-slot-btn px-3 py-3 rounded-xl text-xs font-bold shrink-0 inline-flex flex-col items-center gap-0.5";
      rightBtn.innerHTML = `<span class="material-symbols-outlined text-[16px]">arrow_forward</span><span>Đặt Phải (${ends.rightPip})</span>`;
      rightBtn.addEventListener("click", () => handlePlay(selectedTileIndex, "right"));
      dominoChainEl.appendChild(rightBtn);
    }
  }

  // Round/Match end banner inside felt
  if (state.phase === "round_over") {
    roundResultBarEl.hidden = false;
    roundResultTitleEl.textContent =
      state.roundEndReason === "empty"
        ? `Ván ${state.round} kết thúc — ${playerName(state.roundWinner)} hết bài (+2đ thưởng)!`
        : `Ván ${state.round} kết thúc — Cả bàn bị kẹt!`;
    roundResultDescEl.textContent = `Tổng điểm tạm dẫn: ${state.scores
      .map((s, i) => `${playerName(i)} (${s})`)
      .join(" • ")}.`;
    nextRoundBtn.hidden = false;
    nextRoundLabelEl.textContent = `Chia Ván ${state.round + 1}`;
  } else if (state.phase === "match_over") {
    roundResultBarEl.hidden = false;
    roundResultTitleEl.textContent = `🏆 ${playerName(state.matchWinner)} vô địch Bergen (${state.scores[state.matchWinner]} điểm)!`;
    roundResultDescEl.textContent = `Đạt mốc ${TARGET_SCORE} điểm sau ${state.round} ván.`;
    nextRoundBtn.hidden = true;
  } else {
    roundResultBarEl.hidden = true;
  }
}

function renderHand() {
  const viewerIdx = getViewingPlayerIndex();
  const hand = state.hands[viewerIdx] || [];
  handOwnerTitleEl.textContent =
    state.mode === "pvp" && !isOnlineMode()
      ? `Bài của ${playerName(viewerIdx)}`
      : "Bài của bạn";
  handCountBadgeEl.textContent = `${hand.length} quân`;

  const needCurtain =
    !isOnlineMode() &&
    state.mode === "pvp" &&
    state.phase === "playing" &&
    privacyToggle.checked &&
    revealedPlayerForTurn !== state.currentPlayer;

  privacyCurtainEl.hidden = !needCurtain;
  playerHandEl.hidden = needCurtain;
  if (needCurtain) {
    privacyPromptTextEl.textContent = `Lượt của ${playerName(state.currentPlayer)}`;
  }

  const interactive = canHumanInteract();
  const anyLegal = hasAnyLegalMove(state, viewerIdx);
  const selectedTile = selectedTileIndex !== null ? hand[selectedTileIndex] : null;
  const selectedSides =
    interactive && selectedTile ? getLegalSidesForTile(state.board, selectedTile) : [];
  const ends = getBoardEnds(state.board);

  if (interactive && selectedSides.includes("first")) {
    playLeftBtn.hidden = false;
    playLeftLabelEl.textContent = `Đặt [${selectedTile.a}|${selectedTile.b}]`;
    playLeftBtn.dataset.side = "first";
    playRightBtn.hidden = true;
  } else {
    playLeftBtn.hidden = !(interactive && selectedSides.includes("left"));
    if (!playLeftBtn.hidden) {
      playLeftLabelEl.textContent = `Đặt Trái (${ends.leftPip})`;
      playLeftBtn.dataset.side = "left";
    }
    playRightBtn.hidden = !(interactive && selectedSides.includes("right"));
    if (!playRightBtn.hidden) {
      playRightLabelEl.textContent = `Đặt Phải (${ends.rightPip})`;
      playRightBtn.dataset.side = "right";
    }
  }

  drawBtn.hidden = !(interactive && !anyLegal && state.boneyard.length > 0);
  drawBtnLabelEl.textContent = `Bốc bài (${state.boneyard.length})`;
  passBtn.hidden = !(interactive && !anyLegal && state.boneyard.length === 0);

  playerHandEl.innerHTML = "";
  hand.forEach((tile, idx) => {
    const legalSides = interactive ? getLegalSidesForTile(state.board, tile) : [];
    const isPlayable = interactive && legalSides.length > 0;
    const isSelected = interactive && selectedTileIndex === idx;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "p-0 border-0 bg-transparent focus:outline-none";
    btn.disabled = !isPlayable;
    btn.innerHTML = renderDominoHtml(tile, {
      orientation: "vertical",
      size: 26,
      selected: isSelected,
      playable: isPlayable && !isSelected,
      disabled: interactive && !isPlayable,
    });

    if (isPlayable) {
      btn.addEventListener("click", () => handleTileClick(idx));
    }
    playerHandEl.appendChild(btn);
  });

  if (state.phase !== "playing") {
    handHintEl.textContent = "Ván đấu đã tạm dừng.";
  } else if (isOnlineMode() && !online.isReady()) {
    handHintEl.textContent = "Chờ đủ 2 người chơi trong phòng để bắt đầu.";
  } else if (!interactive) {
    handHintEl.textContent = needCurtain
      ? "Bấm 'Hiện bài của tôi' để xem bài và thực hiện nước đi."
      : `Đang chờ ${playerName(state.currentPlayer)} đi quân...`;
  } else if (!anyLegal) {
    handHintEl.textContent =
      state.boneyard.length > 0
        ? "Không có quân nối được — bấm 'Bốc bài' từ Nọc."
        : "Không có quân nối được và Nọc đã hết — bấm 'Bỏ lượt'.";
  } else if (selectedTile) {
    handHintEl.textContent =
      selectedSides.length > 1
        ? `Quân [${selectedTile.a}|${selectedTile.b}] nối được cả 2 đầu — chọn Đặt Trái hoặc Đặt Phải.`
        : `Bấm nút Đặt hoặc bấm lại quân [${selectedTile.a}|${selectedTile.b}] để đánh.`;
  } else {
    handHintEl.textContent =
      "Chọn quân Domino sáng viền xanh trên tay để đánh.";
  }
}

function renderScoreboard() {
  const viewerIdx = getViewingPlayerIndex();
  scoreboardListEl.innerHTML = state.scores
    .map((score, idx) => {
      const isTurn = state.phase === "playing" && state.currentPlayer === idx;
      const pct = Math.min(100, Math.round((score / TARGET_SCORE) * 100));
      const tileCount = state.hands[idx]?.length || 0;
      const showBackIcons = idx !== viewerIdx && tileCount > 0;
      const miniBacks = showBackIcons
        ? Array.from({ length: Math.min(tileCount, 7) })
            .map(() => renderDominoHtml({ a: 0, b: 0 }, { faceDown: true, size: 12, extraClass: "rounded" }))
            .join("") +
          (tileCount > 7 ? `<span class="text-[10px] font-mono text-gold">+${tileCount - 7}</span>` : "")
        : "";

      return `
        <div class="player-score-card rounded-xl p-3 bg-dark-surface-container border border-gold/20 space-y-2 ${isTurn ? "active-turn" : ""}">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="font-display font-bold text-xs sm:text-sm text-dark-on-surface truncate">${playerName(idx)}</span>
              ${isTurn ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gold/20 text-gold border border-gold/40">LƯỢT NÀY</span>` : ""}
              ${state.matchWinner === idx ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/50">THẮNG</span>` : ""}
            </div>
            <div class="font-mono font-extrabold text-sm text-gold shrink-0">${score} <span class="text-[11px] text-dark-on-surface-variant">/ ${TARGET_SCORE}</span></div>
          </div>
          <div class="h-1.5 rounded-full bg-dark-surface-dim overflow-hidden">
            <div class="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all" style="width:${pct}%"></div>
          </div>
          <div class="flex items-center justify-between gap-2 text-[11px] text-dark-on-surface-variant">
            <span>Còn <strong class="text-dark-on-surface">${tileCount}</strong> quân</span>
            ${showBackIcons ? `<div class="flex items-center gap-0.5">${miniBacks}</div>` : `<span class="text-emerald-300/80 font-mono">Đang cầm bài</span>`}
          </div>
        </div>
      `;
    })
    .join("");
}

function renderHistory() {
  turnCountBadgeEl.textContent = `${state.turnCount} lượt`;
  if (state.moveHistory.length === 0) {
    moveHistoryListEl.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có nước đi nào.</div>`;
    return;
  }

  moveHistoryListEl.innerHTML = state.moveHistory
    .map((m) => {
      const actor = playerName(m.player);
      let actionHtml = "";
      if (m.type === "play") {
        const sideText = m.side === "left" ? "Trái" : m.side === "right" ? "Phải" : "Mở bàn";
        const ptsBadge =
          m.points > 0
            ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300 border border-emerald-400/50 font-mono font-bold text-[10px]">+${m.points}đ</span>`
            : `<span class="font-mono text-[10px] text-dark-on-surface-variant">${m.boardEnds}</span>`;
        actionHtml = `<span class="text-dark-on-surface truncate">đánh <strong class="font-mono text-gold">${m.tileText}</strong> (${sideText})</span> ${ptsBadge}`;
      } else if (m.type === "draw") {
        actionHtml = `<span class="text-sky-300">bốc 1 quân từ Nọc (còn ${m.boneyardLeft})</span>`;
      } else {
        actionHtml = `<span class="text-dark-error">bỏ lượt (không có quân hợp lệ)</span>`;
      }

      return `
        <div class="px-3 py-2 rounded-xl bg-dark-surface-container-low border border-gold/15 flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
            <span class="font-mono text-[10px] text-dark-on-surface-variant">#${m.turn}</span>
            <span class="px-2 py-0.5 rounded-full bg-dark-surface-container border border-gold/25 text-[10px] font-bold text-gold">${actor}</span>
            ${actionHtml}
          </div>
          <span class="font-mono text-[10px] text-dark-on-surface-variant shrink-0">V${m.round}</span>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderModeControls();
  renderStatus();
  renderBoard();
  renderHand();
  renderScoreboard();
  renderHistory();
}

function resetMatch(newMode = gameMode, newCount = selectedPlayerCount) {
  clearBotTimer();
  gameMode = newMode;
  selectedPlayerCount = newCount;
  selectedTileIndex = null;
  revealedPlayerForTurn = null;
  const engineMode = newMode === "online" ? "pvp" : newMode;
  const count = newMode === "online" ? 2 : newCount;
  state = createInitialState(engineMode, count);
  renderAll();
  if (isOnlineMode()) {
    if (online.isReady()) {
      online.pushState(state);
    }
  } else {
    maybeScheduleBotTurn();
  }
}

modeBotBtn.addEventListener("click", () => {
  online.hide();
  resetMatch("bot", selectedPlayerCount);
});

modePvpBtn.addEventListener("click", () => {
  online.hide();
  resetMatch("pvp", selectedPlayerCount);
});

modeOnlineBtn.addEventListener("click", () => {
  clearBotTimer();
  gameMode = "online";
  selectedTileIndex = null;
  state = createInitialState("pvp", 2);
  online.show();
  renderAll();
});

countBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const count = Number(btn.dataset.count);
    if (isOnlineMode()) return;
    resetMatch(gameMode, count);
  });
});

resetBtn.addEventListener("click", () => {
  if (online.isActive()) {
    online.requestRematch();
    return;
  }
  resetMatch(gameMode, selectedPlayerCount);
});

playLeftBtn.addEventListener("click", () => {
  if (selectedTileIndex === null) return;
  handlePlay(selectedTileIndex, playLeftBtn.dataset.side || "left");
});

playRightBtn.addEventListener("click", () => {
  if (selectedTileIndex === null) return;
  handlePlay(selectedTileIndex, playRightBtn.dataset.side || "right");
});

drawBtn.addEventListener("click", () => {
  if (!canHumanInteract()) return;
  const next = applyDrawTile(state);
  if (next !== state) {
    commitNewState(next);
  }
});

passBtn.addEventListener("click", () => {
  if (!canHumanInteract()) return;
  const next = applyPassTurn(state);
  if (next !== state) {
    revealedPlayerForTurn = null;
    commitNewState(next);
  }
});

nextRoundBtn.addEventListener("click", () => {
  if (state.phase !== "round_over") return;
  if (isOnlineMode() && !online.isReady()) return;
  const next = startNextRound(state);
  revealedPlayerForTurn = null;
  commitNewState(next);
});

revealHandBtn.addEventListener("click", () => {
  revealedPlayerForTurn = state.currentPlayer;
  renderAll();
});

privacyToggle.addEventListener("change", () => {
  if (!privacyToggle.checked) {
    revealedPlayerForTurn = state.currentPlayer;
  } else {
    revealedPlayerForTurn = null;
  }
  renderAll();
});

rulesBtn.addEventListener("click", () => {
  rulesModal.hidden = false;
});
closeRulesBtn.addEventListener("click", () => {
  rulesModal.hidden = true;
});
closeRulesFooterBtn.addEventListener("click", () => {
  rulesModal.hidden = true;
});
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) rulesModal.hidden = true;
});

async function init() {
  if (online.autoJoinFromUrl()) {
    gameMode = "online";
  }
  renderAll();
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (userNameEl) userNameEl.textContent = me.username;
    if (balanceEl) balanceEl.textContent = formatCoins(me.balance);
    if (adminLinkEl) adminLinkEl.hidden = me.role !== "admin";
  } catch {
    // Allow local UI rendering even if auth endpoint is unreachable
  }
}

init();
