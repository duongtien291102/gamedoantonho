import { formatCoins, logout, requireSession } from "/shared/api.js";
import { renderDominoHtml } from "/shared/domino-ui.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  advanceAfterReveal,
  createInitialState,
  flipRightmostTile,
  getLineEnds,
  handPips,
  placeRevealedTile,
} from "./engine.js";
import { chooseBotEnd } from "./ai.js";

const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");

const modeBotBtn = document.getElementById("modeBotBtn");
const modePvpBtn = document.getElementById("modePvpBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const playerCountGroup = document.getElementById("playerCountGroup");
const countBtns = Array.from(document.querySelectorAll(".count-pill"));

const resetBtn = document.getElementById("resetBtn");
const rulesBtn = document.getElementById("rulesBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const turnDotEl = document.getElementById("turnDot");
const turnTitleEl = document.getElementById("turnTitle");
const turnSubtitleEl = document.getElementById("turnSubtitle");
const endsBadgeEl = document.getElementById("endsBadge");
const lineCountEl = document.getElementById("lineCount");
const cycleBadgeEl = document.getElementById("cycleBadge");
const dominoLineAreaEl = document.getElementById("dominoLineArea");
const revealPreviewEl = document.getElementById("revealPreview");
const flipBtn = document.getElementById("flipBtn");
const chooseLeftBtn = document.getElementById("chooseLeftBtn");
const chooseRightBtn = document.getElementById("chooseRightBtn");
const playersRowsContainerEl = document.getElementById("playersRowsContainer");
const turnCountBadgeEl = document.getElementById("turnCountBadge");
const moveHistoryListEl = document.getElementById("moveHistoryList");

if (logoutBtn) logoutBtn.addEventListener("click", () => logout());

let gameMode = "bot"; // "bot" | "pvp" | "online"
let playerCount = 2;
let state = createInitialState("bot", 2);
let animTimer = null;
let botTimer = null;

function clearTimers() {
  if (animTimer) {
    clearTimeout(animTimer);
    animTimer = null;
  }
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "blind-hughie",
  anchorEl: modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    clearTimers();
    gameMode = "online";
    playerCount = 2;
    if (!room.state) {
      state = createInitialState("pvp", 2);
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged, phaseChanged }) {
    if (room.state && versionChanged) {
      clearTimers();
      state = room.state;
      renderAll();
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      clearTimers();
      state = createInitialState("pvp", 2, online.getFirstSeat() - 1);
      renderAll();
      online.pushState(state);
    } else if (phaseChanged && room.phase === "setup" && !room.state) {
      clearTimers();
      state = createInitialState("pvp", 2);
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    clearTimers();
    if (gameMode === "online") {
      state = createInitialState("pvp", playerCount);
      renderAll();
    }
  },
});

function playerLabel(playerId) {
  if (isOnlineMode()) {
    const seat = online.getSeat();
    if (seat) {
      return playerId === seat ? `Bạn (P${playerId})` : `Đối thủ (P${playerId})`;
    }
    return `Người chơi ${playerId}`;
  }
  if (state.mode === "bot") {
    return playerId === 1 ? "Bạn" : `Bot ${playerId - 1}`;
  }
  return `Người chơi ${playerId}`;
}

function isMyTurn() {
  if (state.phase === "finished") return false;
  if (isOnlineMode()) {
    if (!online.isReady()) return false;
    return state.players[state.currentPlayerIndex]?.id === online.getSeat();
  }
  const active = state.players[state.currentPlayerIndex];
  if (!active || active.isBot) return false;
  return true;
}

async function pushOnlineIfActive() {
  if (online.isActive() && online.isReady()) {
    await online.pushState(state);
    if (state.phase === "finished" && online.getRoom()?.phase === "playing") {
      const winnerSeat = state.winnerIds.length === 1 ? state.winnerIds[0] : 0;
      await online.reportFinish(winnerSeat);
    }
  }
}

function handleFlipClick() {
  if (!isMyTurn() || state.phase !== "await_flip") return;

  state = flipRightmostTile(state);
  renderAll();
  pushOnlineIfActive();

  // Pause briefly so player sees the flipped tile before auto-placing or rejecting
  animTimer = setTimeout(() => {
    animTimer = null;
    if (state.phase !== "revealing") return;
    state = advanceAfterReveal(state);
    renderAll();
    pushOnlineIfActive();
    maybeTriggerBotTurn();
  }, 750);
}

function handleChooseEnd(side) {
  if (!isMyTurn() || state.phase !== "choose_end") return;
  state = placeRevealedTile(state, side);
  renderAll();
  pushOnlineIfActive();
  maybeTriggerBotTurn();
}

function maybeTriggerBotTurn() {
  if (isOnlineMode() || state.mode !== "bot" || state.phase === "finished") return;
  const active = state.players[state.currentPlayerIndex];
  if (!active || !active.isBot) return;

  if (state.phase === "await_flip") {
    botTimer = setTimeout(() => {
      botTimer = null;
      if (state.phase !== "await_flip") return;
      state = flipRightmostTile(state);
      renderAll();

      animTimer = setTimeout(() => {
        animTimer = null;
        if (state.phase !== "revealing") return;
        state = advanceAfterReveal(state);
        renderAll();

        if (state.phase === "choose_end") {
          botTimer = setTimeout(() => {
            botTimer = null;
            if (state.phase !== "choose_end") return;
            const side = chooseBotEnd(state);
            state = placeRevealedTile(state, side);
            renderAll();
            maybeTriggerBotTurn();
          }, 550);
        } else {
          maybeTriggerBotTurn();
        }
      }, 720);
    }, 520);
  }
}

function renderStatus() {
  modeBotBtn.classList.toggle("active", gameMode === "bot");
  modePvpBtn.classList.toggle("active", gameMode === "pvp");
  modeOnlineBtn.classList.toggle("active", gameMode === "online");

  playerCountGroup.hidden = gameMode === "online";
  countBtns.forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.count) === playerCount);
  });

  const { left, right } = getLineEnds(state);
  endsBadgeEl.textContent =
    left === null ? "Bàn trống" : `Hai đầu: [${left}] ⋯ [${right}]`;

  lineCountEl.textContent = String(state.line.length);

  const maxRemaining = Math.max(...state.players.map((p) => p.hand.length), 0);
  if (state.consecutiveMisses > 0 && state.phase !== "finished") {
    cycleBadgeEl.textContent = `Chuỗi trượt liên tiếp: ${state.consecutiveMisses} (Tối đa ${maxRemaining} vòng mỗi người)`;
  } else {
    cycleBadgeEl.textContent = "";
  }

  const active = state.players[state.currentPlayerIndex];

  if (isOnlineMode() && !online.isReady()) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse shrink-0";
    turnTitleEl.textContent = "Đang chờ đủ 2 người chơi...";
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-gold truncate";
    turnSubtitleEl.textContent = "Ghép ngẫu nhiên, tạo mã hoặc nhập mã phòng để bắt đầu.";
    return;
  }

  if (state.phase === "finished") {
    const winners = state.winnerIds.map((id) => playerLabel(id));
    const humanWon = isOnlineMode()
      ? state.winnerIds.includes(online.getSeat())
      : state.mode === "bot"
        ? state.winnerIds.includes(1)
        : true;

    turnDotEl.className = `w-3 h-3 rounded-full shrink-0 ${humanWon ? "bg-gold" : "bg-tai"}`;
    turnTitleEl.textContent =
      winners.length > 1
        ? `HÒA ĐIỂM: ${winners.join(" & ").toUpperCase()}`
        : `${winners[0].toUpperCase()} THẮNG!`;
    turnTitleEl.className = `font-display font-extrabold text-sm sm:text-base truncate ${
      !humanWon ? "text-dark-tertiary" : "text-gold"
    }`;
    turnSubtitleEl.textContent =
      state.winReason === "empty_hand"
        ? "Đã đánh hết toàn bộ quân Domino trên hàng!"
        : "Tất cả người chơi bế tắc hết vòng — phân thắng bại bằng tổng chấm thấp nhất.";
    return;
  }

  const actor = playerLabel(active.id);
  const canAct = isMyTurn();

  if (active.isBot) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-ping shrink-0";
    turnTitleEl.textContent = `Lượt của ${actor}...`;
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-amber-300 truncate";
    turnSubtitleEl.textContent =
      state.phase === "revealing" || state.phase === "choose_end"
        ? `${actor} vừa lật quân [${state.revealedTile?.a}|${state.revealedTile?.b}]...`
        : `${actor} đang lật quân bên phải cùng.`;
  } else if (isOnlineMode()) {
    turnDotEl.className = `w-3 h-3 rounded-full shrink-0 ${canAct ? "bg-emerald-400" : "bg-sky-400"} animate-pulse`;
    turnTitleEl.textContent = canAct ? "Lượt của bạn" : "Lượt của đối thủ";
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-gold truncate";
    turnSubtitleEl.textContent = !canAct
      ? "Vui lòng chờ đối thủ thực hiện nước đi."
      : state.phase === "choose_end"
        ? "Quân vừa lật khớp cả hai đầu — hãy chọn đầu trái hoặc đầu phải!"
        : state.line.length === 0
          ? "Bấm quân úp bên phải cùng để lật mở bàn."
          : "Bấm quân úp bên phải cùng để lật và kiểm tra khớp đầu.";
  } else {
    turnDotEl.className = `w-3 h-3 rounded-full shrink-0 ${active.id === 1 ? "bg-emerald-400" : "bg-sky-400"} animate-pulse`;
    turnTitleEl.textContent = `Lượt của ${actor}`;
    turnTitleEl.className = "font-display font-extrabold text-sm sm:text-base text-gold truncate";
    turnSubtitleEl.textContent =
      state.phase === "choose_end"
        ? "Quân vừa lật khớp cả hai đầu — hãy chọn đầu trái hoặc đầu phải!"
        : state.line.length === 0
          ? "Bấm quân úp bên phải cùng để lật mở bàn."
          : "Bấm quân úp bên phải cùng để lật và kiểm tra khớp đầu.";
  }
}

function renderLine() {
  if (state.line.length === 0) {
    dominoLineAreaEl.innerHTML = `
      <div class="text-xs sm:text-sm text-emerald-100/75 italic text-center px-3">
        Chưa có quân nào trên bàn — người đi đầu sẽ lật quân bên phải để đặt vào giữa.
      </div>
    `;
    return;
  }

  const canChooseEnd = isMyTurn() && state.phase === "choose_end";
  const { left, right } = getLineEnds(state);
  const lastPlayedId =
    state.lastEvent?.type === "play" ? state.lastEvent.tile?.id : null;

  const chunks = [];
  if (canChooseEnd) {
    chunks.push(
      `<button type="button" data-end="left" class="end-drop-btn">+ Đầu trái (${left})</button>`
    );
  }

  state.line.forEach((tile) => {
    const isDouble = tile.a === tile.b;
    const isRecent = tile.id === lastPlayedId;
    chunks.push(
      renderDominoHtml(tile, {
        orientation: isDouble ? "vertical" : "horizontal",
        size: 24,
        highlight: isRecent,
      })
    );
  });

  if (canChooseEnd) {
    chunks.push(
      `<button type="button" data-end="right" class="end-drop-btn">+ Đầu phải (${right})</button>`
    );
  }

  dominoLineAreaEl.innerHTML = chunks.join("");

  if (canChooseEnd) {
    dominoLineAreaEl.querySelectorAll(".end-drop-btn").forEach((btn) => {
      btn.addEventListener("click", () => handleChooseEnd(btn.dataset.end));
    });
  }
}

function renderActionBar() {
  const canAct = isMyTurn();
  const showFlip = canAct && state.phase === "await_flip";
  const showChoose = canAct && state.phase === "choose_end";

  flipBtn.hidden = !showFlip;
  chooseLeftBtn.hidden = !showChoose;
  chooseRightBtn.hidden = !showChoose;

  const { left, right } = getLineEnds(state);
  if (showChoose) {
    chooseLeftBtn.innerHTML = `<span class="material-symbols-outlined text-[17px]">arrow_back</span> Nối đầu trái (${left})`;
    chooseRightBtn.innerHTML = `Nối đầu phải (${right}) <span class="material-symbols-outlined text-[17px]">arrow_forward</span>`;
  }

  if (state.revealedTile && (state.phase === "revealing" || state.phase === "choose_end")) {
    const t = state.revealedTile;
    const { canLeft, canRight } = state.matchInfo || {};
    let msg = "";
    if (state.line.length === 0) {
      msg = `Đang đặt <strong>[${t.a}|${t.b}]</strong> vào giữa bàn...`;
    } else if (canLeft && canRight) {
      msg = `Quân <strong>[${t.a}|${t.b}]</strong> khớp cả hai đầu (${left} &amp; ${right})! Hãy chọn đầu nối.`;
    } else if (canLeft || canRight) {
      msg = `Quân <strong>[${t.a}|${t.b}]</strong> khớp đầu <strong>${canLeft ? `trái (${left})` : `phải (${right})`}</strong>!`;
    } else {
      msg = `Quân <strong>[${t.a}|${t.b}]</strong> không khớp (${left} / ${right}) — úp lại &amp; đẩy về đầu trái!`;
    }

    revealPreviewEl.innerHTML = `
      <div class="shrink-0">${renderDominoHtml(t, { orientation: "horizontal", size: 22, highlight: true })}</div>
      <div class="text-xs sm:text-sm text-dark-on-surface">${msg}</div>
    `;
    return;
  }

  if (state.lastEvent) {
    const ev = state.lastEvent;
    const actor = playerLabel(ev.playerId);
    const badge =
      ev.type === "play"
        ? `<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold text-[11px]">Khớp</span>`
        : `<span class="px-2 py-0.5 rounded bg-tai/20 text-dark-error font-bold text-[11px]">Trượt</span>`;
    revealPreviewEl.innerHTML = `
      ${badge}
      <span class="text-xs text-dark-on-surface-variant"><strong class="text-dark-on-surface">${actor}</strong> ${ev.text}.</span>
    `;
    return;
  }

  revealPreviewEl.innerHTML = `
    <span class="text-xs text-dark-on-surface-variant">Bấm quân úp bên phải cùng của người đang đến lượt để lật.</span>
  `;
}

function renderPlayerRows() {
  const canHumanFlip = isMyTurn() && state.phase === "await_flip";
  const isFinished = state.phase === "finished";

  playersRowsContainerEl.innerHTML = "";

  state.players.forEach((player, idx) => {
    const isActive = !isFinished && idx === state.currentPlayerIndex;
    const isWinner = isFinished && state.winnerIds.includes(player.id);
    const card = document.createElement("div");
    card.className = [
      "player-row-card vip-card p-3.5 space-y-2.5",
      isActive ? "active-turn" : "",
      isWinner ? "winner-card" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const pipsText = isFinished ? ` • ${handPips(player.hand)} chấm` : "";
    const statusBadge = isWinner
      ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/25 text-emerald-300 border border-emerald-400/50">THẮNG</span>`
      : isActive
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gold/25 text-gold border border-gold/50">ĐANG LƯỢT</span>`
        : "";

    const header = document.createElement("div");
    header.className = "flex items-center justify-between gap-2";
    header.innerHTML = `
      <div class="flex items-center gap-2 min-w-0">
        <span class="font-display font-bold text-xs sm:text-sm text-dark-on-surface truncate">${playerLabel(player.id)}</span>
        ${statusBadge}
      </div>
      <span class="font-mono text-[11px] font-bold text-gold shrink-0">${player.hand.length} quân${pipsText}</span>
    `;
    card.appendChild(header);

    const rowWrap = document.createElement("div");
    rowWrap.className = "flex items-center gap-1.5 flex-wrap min-h-[58px] px-2.5 py-2 rounded-xl bg-dark-surface-container-low border border-gold/15";

    if (player.hand.length === 0) {
      rowWrap.innerHTML = `<span class="text-xs text-emerald-300 font-semibold">Đã đánh hết toàn bộ quân!</span>`;
    } else {
      player.hand.forEach((tile, tIdx) => {
        const isRightmost = tIdx === player.hand.length - 1;
        const showRevealedRightmost =
          isActive &&
          isRightmost &&
          (state.phase === "revealing" || state.phase === "choose_end");
        const faceDown = !isFinished && !showRevealedRightmost;
        const clickable = isActive && isRightmost && canHumanFlip;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = [
          "blind-tile-btn",
          clickable ? "rightmost-active" : "",
        ]
          .filter(Boolean)
          .join(" ");
        btn.disabled = !clickable;
        btn.title = clickable
          ? "Bấm để lật quân bên phải cùng"
          : isRightmost
            ? "Đầu phải (quân sẽ lật tiếp theo)"
            : "Quân úp";

        btn.innerHTML = renderDominoHtml(tile, {
          orientation: "vertical",
          faceDown,
          size: 20,
          playable: clickable,
          highlight: showRevealedRightmost,
        });

        if (clickable) {
          btn.addEventListener("click", handleFlipClick);
        }
        rowWrap.appendChild(btn);
      });
    }
    card.appendChild(rowWrap);

    const footer = document.createElement("div");
    footer.className = "flex items-center justify-between text-[10px] font-mono text-dark-on-surface-variant";
    footer.innerHTML = `
      <span>← Đầu trái (Đẩy về)</span>
      <span>Đầu phải (Lật) →</span>
    `;
    card.appendChild(footer);

    playersRowsContainerEl.appendChild(card);
  });
}

function renderHistory() {
  turnCountBadgeEl.textContent = `${state.turnCount} lượt`;
  if (state.moveHistory.length === 0) {
    moveHistoryListEl.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có nước đi nào.</div>`;
    return;
  }

  moveHistoryListEl.innerHTML = state.moveHistory
    .map((m) => {
      const actor = playerLabel(m.playerId);
      const badgeClass =
        m.type === "play"
          ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/40"
          : "bg-rose-500/20 text-rose-300 border-rose-400/40";
      return `
        <div class="px-3 py-2 rounded-xl bg-dark-surface-container-low border border-gold/15 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-mono text-[11px] text-dark-on-surface-variant">#${m.turn}</span>
            <span class="px-2 py-0.5 rounded-full border text-[11px] font-bold ${badgeClass}">${actor}</span>
            <span class="text-dark-on-surface truncate">${m.text}</span>
          </div>
          <span class="font-mono text-[11px] text-dark-on-surface-variant shrink-0">còn ${m.remainingAfter}</span>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderStatus();
  renderLine();
  renderActionBar();
  renderPlayerRows();
  renderHistory();
}

function resetGame(newMode = gameMode, newCount = playerCount) {
  clearTimers();
  gameMode = newMode;
  playerCount = newMode === "online" ? 2 : newCount;
  const engineMode = newMode === "online" ? "pvp" : newMode;
  state = createInitialState(engineMode, playerCount);
  renderAll();
  if (online.isActive() && online.isReady()) {
    online.pushState(state);
  } else {
    maybeTriggerBotTurn();
  }
}

// Event listeners
modeBotBtn.addEventListener("click", () => {
  online.hide();
  resetGame("bot", playerCount);
});
modePvpBtn.addEventListener("click", () => {
  online.hide();
  resetGame("pvp", playerCount);
});
modeOnlineBtn.addEventListener("click", () => {
  clearTimers();
  gameMode = "online";
  playerCount = 2;
  state = createInitialState("pvp", 2);
  online.show();
  renderAll();
});

countBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const count = Number(btn.dataset.count) || 2;
    resetGame(gameMode === "online" ? "bot" : gameMode, count);
  });
});

resetBtn.addEventListener("click", () => {
  if (online.isActive()) {
    online.requestRematch();
    return;
  }
  resetGame(gameMode, playerCount);
});
flipBtn.addEventListener("click", handleFlipClick);
chooseLeftBtn.addEventListener("click", () => handleChooseEnd("left"));
chooseRightBtn.addEventListener("click", () => handleChooseEnd("right"));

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
    playerCount = 2;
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
