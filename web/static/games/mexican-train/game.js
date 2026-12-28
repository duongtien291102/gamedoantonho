import { formatCoins, logout, requireSession } from "/shared/api.js";
import { renderDominoHtml } from "/shared/domino-ui.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  applyDrawTile,
  applyPassTurn,
  applyPlayTile,
  canDraw,
  canPass,
  createInitialState,
  getLegalMoves,
  getLegalTrainKeys,
  pipTotal,
  trainKeyForPlayer,
} from "./engine.js";
import { chooseBotAction } from "./ai.js";

const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");

const modeBotBtn = document.getElementById("modeBotBtn");
const modePvpBtn = document.getElementById("modePvpBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const playerCountGroup = document.getElementById("playerCountGroup");
const pcountBtns = Array.from(document.querySelectorAll(".pcount-pill"));
const resetBtn = document.getElementById("resetBtn");
const rulesBtn = document.getElementById("rulesBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const turnDotEl = document.getElementById("turnDot");
const turnTitleEl = document.getElementById("turnTitle");
const turnSubtitleEl = document.getElementById("turnSubtitle");
const pendingDoubleBadgeEl = document.getElementById("pendingDoubleBadge");
const boneyardCountEl = document.getElementById("boneyardCount");
const playersStripEl = document.getElementById("playersStrip");
const hubTileContainerEl = document.getElementById("hubTileContainer");
const boardHintBadgeEl = document.getElementById("boardHintBadge");
const trainsListEl = document.getElementById("trainsList");

const handOwnerTitleEl = document.getElementById("handOwnerTitle");
const handStatsBadgeEl = document.getElementById("handStatsBadge");
const togglePrivacyBtn = document.getElementById("togglePrivacyBtn");
const drawBtn = document.getElementById("drawBtn");
const passBtn = document.getElementById("passBtn");
const privacyVeilEl = document.getElementById("privacyVeil");
const privacyPlayerNameEl = document.getElementById("privacyPlayerName");
const revealHandBtn = document.getElementById("revealHandBtn");
const playerHandEl = document.getElementById("playerHand");
const selectionHintEl = document.getElementById("selectionHint");

const resultCardEl = document.getElementById("resultCard");
const resultBodyEl = document.getElementById("resultBody");
const turnCountBadgeEl = document.getElementById("turnCountBadge");
const moveHistoryListEl = document.getElementById("moveHistoryList");

if (logoutBtn) logoutBtn.addEventListener("click", () => logout());

let gameMode = "bot"; // "bot" | "pvp" | "online"
let numPlayers = 2;
let state = createInitialState(gameMode, numPlayers);
let selectedTileId = null;
let botThinking = false;
let botTimer = null;
let privacyEnabled = true;
let handRevealedForPlayer = null;

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "mexican-train",
  anchorEl: modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    stopBot();
    gameMode = "online";
    numPlayers = 2;
    selectedTileId = null;
    if (!room.state) {
      state = createInitialState("pvp", 2);
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged, phaseChanged }) {
    if (room.state && versionChanged) {
      state = room.state;
      selectedTileId = null;
      renderAll();
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createInitialState("pvp", 2, online.getFirstSeat() - 1);
      selectedTileId = null;
      renderAll();
      online.pushState(state);
    } else if (phaseChanged && room.phase === "setup" && !room.state) {
      state = createInitialState("pvp", 2);
      selectedTileId = null;
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    selectedTileId = null;
    if (gameMode === "online") {
      state = createInitialState("pvp", numPlayers);
      renderAll();
    }
  },
});

function stopBot() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  botThinking = false;
}

function playerLabel(playerIndex) {
  if (isOnlineMode()) {
    const seatIdx = (online.getSeat() || 1) - 1;
    if (online.getSeat()) {
      return playerIndex === seatIdx ? `Bạn (P${playerIndex + 1})` : `Đối thủ (P${playerIndex + 1})`;
    }
    return `Người chơi ${playerIndex + 1}`;
  }
  if (state.mode === "bot") {
    return playerIndex === 0 ? "Bạn" : `Bot ${playerIndex + 1}`;
  }
  return `Người chơi ${playerIndex + 1}`;
}

function trainLabel(trainKey) {
  if (trainKey === "mexican") return "Tàu Chung Mexico";
  const idx = Number(trainKey.slice(1));
  return `Tàu của ${playerLabel(idx)}`;
}

function getViewedPlayerIndex() {
  if (isOnlineMode()) {
    return Math.max(0, (online.getSeat() || 1) - 1);
  }
  if (state.mode === "bot") {
    return 0;
  }
  return state.currentPlayer;
}

function isHumanTurn() {
  if (state.winner !== null || botThinking) return false;
  if (isOnlineMode()) {
    if (!online.isReady()) return false;
    return state.currentPlayer === online.getSeat() - 1;
  }
  if (state.mode === "bot" && state.currentPlayer !== 0) return false;
  return true;
}

function renderModeControls() {
  modeBotBtn.classList.toggle("active", gameMode === "bot");
  modePvpBtn.classList.toggle("active", gameMode === "pvp");
  modeOnlineBtn.classList.toggle("active", gameMode === "online");

  playerCountGroup.hidden = gameMode === "online";
  pcountBtns.forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.pcount) === numPlayers);
  });

  togglePrivacyBtn.hidden = gameMode !== "pvp";
  togglePrivacyBtn.textContent = `Che bài giữa lượt: ${privacyEnabled ? "BẬT" : "TẮT"}`;
}

function renderBanner() {
  boneyardCountEl.textContent = String(state.boneyard.length);

  if (state.pendingDouble && state.winner === null) {
    pendingDoubleBadgeEl.hidden = false;
    pendingDoubleBadgeEl.textContent = `⚠️ Cần phủ Đôi [${state.pendingDouble.value}|${state.pendingDouble.value}] trên ${trainLabel(state.pendingDouble.trainKey)}`;
  } else {
    pendingDoubleBadgeEl.hidden = true;
  }

  if (isOnlineMode() && !online.isReady()) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse shrink-0";
    turnTitleEl.textContent = "Đang chờ đủ 2 người chơi...";
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-gold truncate";
    turnSubtitleEl.textContent = "Ghép ngẫu nhiên, tạo phòng hoặc nhập mã phòng để bắt đầu.";
    return;
  }

  if (state.winner !== null) {
    const winners = state.winner.winners;
    const winNames = winners.map((i) => playerLabel(i)).join(" & ");
    const humanSeat = isOnlineMode() ? online.getSeat() - 1 : 0;
    const isPersonalWin =
      (state.mode === "bot" || isOnlineMode()) && winners.includes(humanSeat);

    turnDotEl.className = `w-3 h-3 rounded-full shrink-0 ${isPersonalWin || state.mode === "pvp" ? "bg-gold" : "bg-tai"}`;
    turnTitleEl.textContent =
      winners.length > 1
        ? `HÒA ĐIỂM THẤP NHẤT: ${winNames.toUpperCase()}!`
        : `${winNames.toUpperCase()} THẮNG!`;
    turnTitleEl.className = `font-display font-extrabold text-sm sm:text-base truncate ${
      !isPersonalWin && (state.mode === "bot" || isOnlineMode()) ? "text-dark-tertiary" : "text-gold"
    }`;
    turnSubtitleEl.textContent =
      state.winner.reason === "empty"
        ? "Đã đánh hết toàn bộ quân bài trên tay!"
        : "Kho bốc cạn và tất cả đều bí nước — thắng bằng tổng chấm thấp nhất.";
    return;
  }

  if (botThinking) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-ping shrink-0";
    turnTitleEl.textContent = `${playerLabel(state.currentPlayer)} đang suy nghĩ...`;
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-amber-300 truncate";
    turnSubtitleEl.textContent = state.pendingDouble
      ? `Đang tìm quân ${state.pendingDouble.value} để phủ Đôi.`
      : "Đang chọn đoàn tàu tối ưu.";
    return;
  }

  const actor = playerLabel(state.currentPlayer);
  const myTurn = isHumanTurn();
  turnDotEl.className = `w-3 h-3 rounded-full shrink-0 ${myTurn ? "bg-emerald-400" : "bg-sky-400"} animate-pulse`;
  turnTitleEl.textContent =
    state.mode === "bot" && state.currentPlayer === 0
      ? "Lượt của bạn"
      : isOnlineMode()
        ? myTurn
          ? "Lượt của bạn"
          : "Lượt của đối thủ"
        : `Lượt của ${actor}`;
  turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-gold truncate";

  if (!myTurn && isOnlineMode()) {
    turnSubtitleEl.textContent = "Vui lòng chờ đối thủ thực hiện nước đi.";
  } else if (state.extraDoublePlay && state.pendingDouble) {
    turnSubtitleEl.textContent = `Bạn vừa đánh Đôi [${state.pendingDouble.value}|${state.pendingDouble.value}]! Hãy đánh thêm 1 quân phủ Đôi hoặc bốc/mở tàu nếu không có.`;
  } else if (state.pendingDouble) {
    turnSubtitleEl.textContent = `Bắt buộc đánh quân có mặt ${state.pendingDouble.value} để phủ Đôi trên ${trainLabel(state.pendingDouble.trainKey)}.`;
  } else if (state.hasDrawn) {
    turnSubtitleEl.textContent = "Đã bốc 1 quân từ kho. Hãy đánh quân vừa bốc hoặc bấm Mở tàu & Bỏ lượt.";
  } else {
    turnSubtitleEl.textContent = "Chọn quân trên tay rồi bấm vào đoàn tàu hợp lệ để nối.";
  }
}

function renderPlayersStrip() {
  playersStripEl.className = `grid gap-2.5 ${
    state.numPlayers === 2
      ? "grid-cols-2"
      : state.numPlayers === 3
        ? "grid-cols-1 sm:grid-cols-3"
        : "grid-cols-2 sm:grid-cols-4"
  }`;

  playersStripEl.innerHTML = state.hands
    .map((hand, idx) => {
      const isTurn = state.winner === null && state.currentPlayer === idx;
      const train = state.trains[trainKeyForPlayer(idx)];
      const pips = pipTotal(hand);
      const showPips =
        state.winner !== null ||
        idx === getViewedPlayerIndex() && (state.mode !== "pvp" || !privacyEnabled || handRevealedForPlayer === idx);
      const isWinner = state.winner?.winners?.includes(idx);

      return `
        <div class="vip-card p-3 transition ${
          isWinner
            ? "border-gold bg-gold-container/25"
            : isTurn
              ? "border-emerald-400/80 bg-emerald-500/10"
              : "border-gold/25"
        }">
          <div class="flex items-center justify-between gap-2">
            <span class="font-display font-extrabold text-xs sm:text-sm ${isTurn ? "text-emerald-300" : "text-gold"} truncate">
              ${playerLabel(idx)}
            </span>
            ${
              train?.isOpen
                ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-bold text-amber-200 shrink-0">🪙 Mở</span>`
                : `<span class="px-1.5 py-0.5 rounded bg-dark-surface-container text-[10px] font-semibold text-dark-on-surface-variant shrink-0">🔒 Kín</span>`
            }
          </div>
          <div class="mt-1.5 flex items-center justify-between text-[11px] font-mono text-dark-on-surface-variant">
            <span>Còn <strong class="text-dark-on-surface">${hand.length}</strong> quân</span>
            <span>${showPips ? `${pips} điểm` : "•••"}</span>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderTrainsBoard() {
  hubTileContainerEl.innerHTML = renderDominoHtml({ a: 6, b: 6 }, { orientation: "vertical", size: 22, highlight: true });

  const canAct = isHumanTurn();
  const viewedIdx = getViewedPlayerIndex();
  const hand = state.hands[viewedIdx] || [];
  const selectedTile = hand.find((t) => t.id === selectedTileId) || null;
  const legalMoves = canAct ? getLegalMoves(state, state.currentPlayer) : [];
  const legalTrainKeys = canAct ? getLegalTrainKeys(state, state.currentPlayer) : [];

  const targetKeysForSelected = selectedTile
    ? legalMoves.filter((m) => m.tile.id === selectedTile.id).map((m) => m.trainKey)
    : [];

  if (state.winner !== null) {
    boardHintBadgeEl.textContent = "Ván đấu đã kết thúc";
  } else if (selectedTile && canAct) {
    boardHintBadgeEl.textContent =
      targetKeysForSelected.length > 0
        ? `Quân [${selectedTile.a}|${selectedTile.b}] nối được ${targetKeysForSelected.length} đoàn tàu`
        : `Quân [${selectedTile.a}|${selectedTile.b}] không nối được tàu nào`;
  } else if (canAct) {
    boardHintBadgeEl.textContent =
      legalMoves.length > 0 ? "Chọn quân trên tay để đặt lên tàu" : "Không có nước đi — hãy bốc quân hoặc mở tàu";
  } else {
    boardHintBadgeEl.textContent = "Đang chờ lượt...";
  }

  const orderedKeys = ["mexican"];
  for (let i = 0; i < state.numPlayers; i++) {
    orderedKeys.push(trainKeyForPlayer(i));
  }

  trainsListEl.innerHTML = "";

  for (const key of orderedKeys) {
    const train = state.trains[key];
    const isMexican = key === "mexican";
    const isOwn = !isMexican && train.owner === state.currentPlayer;
    const isDoubleTarget = state.pendingDouble?.trainKey === key;
    const isTarget = canAct && targetKeysForSelected.includes(key);
    const isGenerallyAllowed = canAct && legalTrainKeys.includes(key);

    const lane = document.createElement("div");
    lane.className = [
      "train-lane rounded-xl p-3 space-y-2",
      isMexican ? "train-mexican" : "",
      isDoubleTarget ? "train-double-lock" : "",
      isTarget ? "train-target" : "",
    ]
      .filter(Boolean)
      .join(" ");

    let statusPill = "";
    if (isMexican) {
      statusPill = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/40">Tàu Chung</span>`;
    } else if (train.isOpen) {
      statusPill = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/50">🪙 Đang mở</span>`;
    } else if (isOwn) {
      statusPill = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">Tàu của bạn</span>`;
    } else {
      statusPill = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-dark-surface-container text-dark-on-surface-variant border border-gold/15">🔒 Tàu riêng</span>`;
    }

    const headerHtml = `
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="font-display font-bold text-xs sm:text-sm ${isMexican ? "text-gold" : "text-on-felt"}">
            ${isMexican ? "🚂 Tàu Chung Mexico" : `🚃 ${trainLabel(key)}`}
          </span>
          ${statusPill}
          ${
            isDoubleTarget
              ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-tai/30 text-amber-200 border border-amber-400/60">⚠️ Cần phủ Đôi ${state.pendingDouble.value}</span>`
              : ""
          }
        </div>
        <div class="flex items-center gap-2">
          <span class="px-2.5 py-0.5 rounded-full bg-felt-deep border border-gold/30 font-mono text-[11px] font-bold text-gold">
            Cần mặt: ${train.openEnd}
          </span>
          ${
            isTarget
              ? `<span class="px-2.5 py-1 rounded-lg bg-emerald-500 text-[#022c22] font-bold text-[11px] shadow">Đặt vào đây</span>`
              : isGenerallyAllowed && !selectedTile
                ? `<span class="text-[10px] text-emerald-300/80 font-semibold">Có thể nối</span>`
                : ""
          }
        </div>
      </div>
    `;

    const tilesHtml =
      train.tiles.length === 0
        ? `<div class="text-[11px] text-on-felt/55 italic py-2 px-1">Chưa có toa nào — bắt đầu từ [6]</div>`
        : train.tiles
            .map((t, idx) =>
              renderDominoHtml(t, {
                orientation: t.isDouble ? "vertical" : "horizontal",
                size: 20,
                highlight: idx === train.tiles.length - 1 && isDoubleTarget,
              })
            )
            .join("");

    lane.innerHTML = `
      ${headerHtml}
      <div class="train-track">${tilesHtml}</div>
    `;

    if (isTarget && selectedTile) {
      lane.addEventListener("click", () => handlePlayOnTrain(selectedTile.id, key));
    }

    trainsListEl.appendChild(lane);
  }
}

function renderHandAndActions() {
  const viewedIdx = getViewedPlayerIndex();
  const hand = state.hands[viewedIdx] || [];
  const canAct = isHumanTurn();
  const legalMoves = canAct ? getLegalMoves(state, state.currentPlayer) : [];
  const playableIds = new Set(legalMoves.map((m) => m.tile.id));

  handOwnerTitleEl.textContent =
    state.mode === "pvp" && !isOnlineMode()
      ? `Bài trên tay — ${playerLabel(viewedIdx)}`
      : "Bài của bạn";
  handStatsBadgeEl.textContent = `${hand.length} quân · ${pipTotal(hand)} điểm`;

  const needVeil =
    state.mode === "pvp" &&
    !isOnlineMode() &&
    privacyEnabled &&
    state.winner === null &&
    handRevealedForPlayer !== viewedIdx;

  privacyVeilEl.hidden = !needVeil;
  playerHandEl.hidden = needVeil;
  privacyPlayerNameEl.textContent = playerLabel(viewedIdx);

  drawBtn.disabled = !canAct || !canDraw(state);
  passBtn.disabled = !canAct || !canPass(state);

  if (needVeil) {
    selectionHintEl.textContent = `Bấm "Hiện bài của tôi" để xem bài của ${playerLabel(viewedIdx)}.`;
    return;
  }

  if (selectedTileId !== null && !playableIds.has(selectedTileId)) {
    selectedTileId = null;
  }

  playerHandEl.innerHTML = "";
  if (hand.length === 0) {
    playerHandEl.innerHTML = `<div class="text-xs text-emerald-300 font-semibold">Đã hết bài trên tay!</div>`;
  } else {
    hand.forEach((tile) => {
      const isPlayable = canAct && playableIds.has(tile.id);
      const isSelected = selectedTileId === tile.id;
      const isJustDrawn = state.drawnTileId === tile.id;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "hand-tile-btn";
      btn.disabled = !isPlayable;
      btn.innerHTML = renderDominoHtml(tile, {
        orientation: "vertical",
        size: 26,
        selected: isSelected,
        playable: isPlayable && !isSelected,
        highlight: isJustDrawn && !isSelected,
        disabled: canAct && !isPlayable,
      });

      if (isPlayable) {
        btn.addEventListener("click", () => {
          selectedTileId = selectedTileId === tile.id ? null : tile.id;
          renderAll();
        });
      }

      playerHandEl.appendChild(btn);
    });
  }

  if (state.winner !== null) {
    selectionHintEl.textContent = "Ván đấu đã kết thúc. Bấm Chơi lại để bắt đầu ván mới.";
  } else if (!canAct) {
    selectionHintEl.textContent = isOnlineMode() && !online.isReady()
      ? "Đang chờ người chơi thứ 2 vào phòng."
      : "Đang chờ lượt đối thủ.";
  } else if (selectedTileId !== null) {
    const t = hand.find((x) => x.id === selectedTileId);
    const targets = legalMoves.filter((m) => m.tile.id === selectedTileId).map((m) => trainLabel(m.trainKey));
    selectionHintEl.innerHTML = `Đang chọn <strong class="text-gold">[${t.a}|${t.b}]</strong> → bấm vào đoàn tàu được tô sáng (<strong class="text-emerald-300">${targets.join(", ")}</strong>).`;
  } else if (legalMoves.length > 0) {
    selectionHintEl.textContent = `Có ${playableIds.size} quân đánh được (viền xanh). Bấm chọn 1 quân rồi chọn đoàn tàu.`;
  } else if (canDraw(state)) {
    selectionHintEl.textContent = "Không có quân nào khớp! Hãy bấm Bốc 1 quân từ kho.";
  } else if (canPass(state)) {
    selectionHintEl.textContent = "Vẫn không có quân hợp lệ. Bấm Mở tàu & Bỏ lượt (gắn xu mở tàu riêng).";
  }
}

function renderResultAndHistory() {
  if (state.winner) {
    resultCardEl.hidden = false;
    const rows = state.winner.scores
      .map((score, idx) => {
        const isWin = state.winner.winners.includes(idx);
        return `
          <div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg ${isWin ? "bg-gold/20 border border-gold/50 text-gold font-bold" : "bg-dark-surface-container text-dark-on-surface-variant"}">
            <span>${isWin ? "🏆 " : ""}${playerLabel(idx)}</span>
            <span class="font-mono">${state.hands[idx].length} quân · ${score} điểm</span>
          </div>
        `;
      })
      .join("");
    resultBodyEl.innerHTML = rows;
  } else {
    resultCardEl.hidden = true;
  }

  turnCountBadgeEl.textContent = `${state.turnCount} lượt`;
  if (state.moveHistory.length === 0) {
    moveHistoryListEl.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có nước đi nào.</div>`;
    return;
  }

  moveHistoryListEl.innerHTML = state.moveHistory
    .map((m) => {
      const actor = playerLabel(m.player);
      let detail = "";
      if (m.type === "play") {
        detail = `đặt <strong>[${m.tile.a}|${m.tile.b}]</strong> → ${trainLabel(m.trainKey)}`;
        if (m.wasDouble) detail += ` <span class="text-gold font-bold">(Đôi +1 lượt)</span>`;
        if (m.closedOwnCoin) detail += ` <span class="text-emerald-300">(Đóng xu)</span>`;
      } else if (m.type === "draw") {
        detail = `bốc 1 quân từ kho (còn ${m.remainingBoneyard})`;
      } else {
        detail = `gắn 🪙 mở tàu &amp; bỏ lượt`;
      }

      return `
        <div class="px-3 py-2 rounded-xl bg-dark-surface-container-low border border-gold/15 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <span class="font-mono text-[11px] text-dark-on-surface-variant mr-1.5">#${m.turn}</span>
            <strong class="text-gold">${actor}</strong>
            <span class="text-dark-on-surface"> ${detail}</span>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderModeControls();
  renderBanner();
  renderPlayersStrip();
  renderTrainsBoard();
  renderHandAndActions();
  renderResultAndHistory();
}

async function afterLocalMove() {
  renderAll();
  if (online.isActive()) {
    await online.pushState(state);
    if (state.winner !== null && online.getRoom()?.phase === "playing") {
      const winners = state.winner.winners || [];
      const winnerSeat = winners.length === 1 ? winners[0] + 1 : 0;
      await online.reportFinish(winnerSeat);
    }
  } else {
    maybeTriggerBotTurn();
  }
}

function handlePlayOnTrain(tileId, trainKey) {
  if (!isHumanTurn()) return;
  const next = applyPlayTile(state, tileId, trainKey);
  if (next === state) return;
  state = next;
  selectedTileId = null;
  if (state.mode === "pvp" && !isOnlineMode()) {
    // Keep hand hidden only when turn actually changed to another player
    if (state.currentPlayer !== handRevealedForPlayer) {
      handRevealedForPlayer = null;
    }
  }
  afterLocalMove();
}

function handleDraw() {
  if (!isHumanTurn() || !canDraw(state)) return;
  state = applyDrawTile(state);
  selectedTileId = state.drawnTileId;
  afterLocalMove();
}

function handlePass() {
  if (!isHumanTurn() || !canPass(state)) return;
  state = applyPassTurn(state);
  selectedTileId = null;
  if (state.mode === "pvp" && !isOnlineMode()) {
    handRevealedForPlayer = null;
  }
  afterLocalMove();
}

function maybeTriggerBotTurn() {
  if (state.mode !== "bot" || state.winner !== null || state.currentPlayer === 0) {
    return;
  }
  botThinking = true;
  renderAll();

  botTimer = setTimeout(() => {
    botTimer = null;
    if (state.winner !== null) {
      botThinking = false;
      renderAll();
      return;
    }

    const action = chooseBotAction(state);
    if (action?.type === "play") {
      state = applyPlayTile(state, action.tileId, action.trainKey);
    } else if (action?.type === "draw") {
      state = applyDrawTile(state);
    } else if (action?.type === "pass") {
      state = applyPassTurn(state);
    }

    botThinking = false;
    renderAll();

    if (state.winner === null && state.currentPlayer !== 0) {
      maybeTriggerBotTurn();
    }
  }, 550);
}

function resetGame(nextMode = gameMode, nextPlayers = numPlayers) {
  stopBot();
  gameMode = nextMode;
  numPlayers = nextMode === "online" ? 2 : nextPlayers;
  selectedTileId = null;
  handRevealedForPlayer = null;
  const engineMode = nextMode === "online" ? "pvp" : nextMode;
  state = createInitialState(engineMode, numPlayers);
  renderAll();
  if (online.isActive() && online.isReady()) {
    online.pushState(state);
  }
}

modeBotBtn.addEventListener("click", () => {
  online.hide();
  resetGame("bot", numPlayers);
});

modePvpBtn.addEventListener("click", () => {
  online.hide();
  resetGame("pvp", numPlayers);
});

modeOnlineBtn.addEventListener("click", () => {
  stopBot();
  gameMode = "online";
  numPlayers = 2;
  selectedTileId = null;
  state = createInitialState("pvp", 2);
  online.show();
  renderAll();
});

pcountBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const count = Number(btn.dataset.pcount);
    if (gameMode === "online") return;
    resetGame(gameMode, count);
  });
});

togglePrivacyBtn.addEventListener("click", () => {
  privacyEnabled = !privacyEnabled;
  if (!privacyEnabled) handRevealedForPlayer = state.currentPlayer;
  renderAll();
});

revealHandBtn.addEventListener("click", () => {
  handRevealedForPlayer = state.currentPlayer;
  renderAll();
});

drawBtn.addEventListener("click", handleDraw);
passBtn.addEventListener("click", handlePass);
resetBtn.addEventListener("click", () => {
  if (online.isActive()) {
    online.requestRematch();
    return;
  }
  resetGame(gameMode, numPlayers);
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
    numPlayers = 2;
    state = createInitialState("pvp", 2);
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
