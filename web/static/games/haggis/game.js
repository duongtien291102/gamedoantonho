import { mountCardTable } from "/shared/card-table-motion.js";
import { formatCoins, logout, requireSession } from "/shared/api.js";
import { renderCardHtml } from "/shared/card-ui.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  classifyPlay,
  createMatchState,
  passTurn,
  playCards,
  setPlayerBet,
  startNextRound,
} from "./engine.js";
import { chooseBotBet, chooseBotMove } from "./ai.js";

mountCardTable({
  hand: "#myHandRow, #myWildRow", table: "#trickArea", opponents: "#oppFaceDownRow, #oppWildRow",
  multi: true,
  offer(card, over, up) {
    if (!up || state.phase !== "playing" || !canHumanInteract()) return;
    return { label: "Đánh bài", run() {
      if (!card.classList.contains("card-svg-selected")) {
        selectedIds.clear();
        card.closest("button").click();
      }
      playBtn.click();
    } };
  },
});

const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");

const modeBotBtn = document.getElementById("modeBotBtn");
const modePvpBtn = document.getElementById("modePvpBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const resetBtn = document.getElementById("resetBtn");
const rulesBtn = document.getElementById("rulesBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const turnDotEl = document.getElementById("turnDot");
const turnTitleEl = document.getElementById("turnTitle");
const turnSubtitleEl = document.getElementById("turnSubtitle");
const roundBadgeEl = document.getElementById("roundBadge");
const scoreBadgeEl = document.getElementById("scoreBadge");

const oppNameLabelEl = document.getElementById("oppNameLabel");
const oppCardCountEl = document.getElementById("oppCardCount");
const oppBetBadgeEl = document.getElementById("oppBetBadge");
const oppFaceDownRowEl = document.getElementById("oppFaceDownRow");
const oppWildRowEl = document.getElementById("oppWildRow");

const haggisInfoEl = document.getElementById("haggisInfo");
const trickTypeBadgeEl = document.getElementById("trickTypeBadge");
const betPanelEl = document.getElementById("betPanel");
const betPromptTitleEl = document.getElementById("betPromptTitle");
const passVeilEl = document.getElementById("passVeil");
const passVeilTitleEl = document.getElementById("passVeilTitle");
const revealTurnBtn = document.getElementById("revealTurnBtn");
const summaryPanelEl = document.getElementById("summaryPanel");
const summaryTitleEl = document.getElementById("summaryTitle");
const summaryBodyEl = document.getElementById("summaryBody");
const nextRoundBtn = document.getElementById("nextRoundBtn");
const trickAreaEl = document.getElementById("trickArea");

const myNameLabelEl = document.getElementById("myNameLabel");
const myCardCountEl = document.getElementById("myCardCount");
const myBetBadgeEl = document.getElementById("myBetBadge");
const myWildRowEl = document.getElementById("myWildRow");
const myHandRowEl = document.getElementById("myHandRow");
const selectionInfoEl = document.getElementById("selectionInfo");
const clearBtn = document.getElementById("clearBtn");
const passBtn = document.getElementById("passBtn");
const playBtn = document.getElementById("playBtn");
const historyListEl = document.getElementById("historyList");

if (logoutBtn) logoutBtn.addEventListener("click", () => logout());

let gameMode = "bot"; // "bot" | "pvp" | "online"
let state = createMatchState("bot");
let selectedIds = new Set();
let botTimer = null;

function clearBotTimer() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "haggis",
  anchorEl: modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    clearBotTimer();
    gameMode = "online";
    selectedIds.clear();
    if (!room.state) {
      state = createMatchState("pvp", online.getFirstSeat());
      state.passMaskPending = false;
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged, phaseChanged }) {
    if (room.state && versionChanged) {
      state = room.state;
      selectedIds.clear();
      renderAll();
      if (room.phase === "playing" && state.phase === "match_over" && state.matchWinner) {
        online.reportFinish(state.matchWinner);
      }
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createMatchState("pvp", online.getFirstSeat());
      state.passMaskPending = false;
      selectedIds.clear();
      renderAll();
      online.pushState(state);
    } else if (phaseChanged && room.phase === "setup" && !room.state) {
      state = createMatchState("pvp", online.getFirstSeat());
      state.passMaskPending = false;
      selectedIds.clear();
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    selectedIds.clear();
    if (gameMode === "online") {
      resetGame("bot");
    }
  },
});

function getViewerNum() {
  if (isOnlineMode()) return online.getSeat() || 1;
  if (state.mode === "bot") return 1;
  return state.currentPlayer;
}

function getPlayerName(pNum) {
  if (isOnlineMode()) {
    const seat = online.getSeat();
    return pNum === seat ? `Bạn (P${pNum})` : `Đối thủ (P${pNum})`;
  }
  if (state.mode === "bot") return pNum === 1 ? "Bạn" : "Bot";
  return `Người chơi ${pNum}`;
}

function canHumanInteract() {
  if (isOnlineMode()) {
    if (!online.isReady()) return false;
    const seat = online.getSeat();
    if (state.phase === "bet") return state.bets[seat - 1] === null;
    if (state.phase === "playing") return state.currentPlayer === seat;
    return false;
  }
  if (state.mode === "bot") {
    if (state.phase === "bet") return state.bets[0] === null;
    if (state.phase === "playing") return state.currentPlayer === 1;
    return false;
  }
  if (state.passMaskPending) return false;
  return state.phase === "bet" || state.phase === "playing";
}

async function syncOnlineIfNeeded() {
  if (isOnlineMode() && online.isReady()) {
    await online.pushState(state);
    if (state.phase === "match_over" && state.matchWinner && online.isReady()) {
      await online.reportFinish(state.matchWinner);
    }
  }
}

function scheduleBotIfNeeded() {
  clearBotTimer();
  if (isOnlineMode() || state.mode !== "bot") return;

  if (state.phase === "bet" && state.bets[1] === null) {
    botTimer = setTimeout(() => {
      const bet = chooseBotBet(state, 2);
      setPlayerBet(state, 2, bet);
      renderAll();
    }, 450);
    return;
  }

  if (state.phase === "playing" && state.currentPlayer === 2) {
    botTimer = setTimeout(() => {
      const move = chooseBotMove(state, 2);
      if (move.action === "play") {
        playCards(state, 2, move.cardIds);
      } else {
        passTurn(state, 2);
      }
      renderAll();
    }, 750);
  }
}

function renderCardButton(card, opts = {}) {
  const wrap = document.createElement("button");
  wrap.type = "button";
  wrap.className = "bg-transparent border-0 p-0 text-left focus:outline-none";
  wrap.disabled = Boolean(opts.disabled);
  wrap.innerHTML = renderCardHtml(card, opts);
  if (!opts.disabled && opts.onClick) {
    wrap.addEventListener("click", opts.onClick);
  }
  return wrap;
}

function renderAll() {
  const viewer = getViewerNum();
  const opp = viewer === 1 ? 2 : 1;
  const vIdx = viewer - 1;
  const oIdx = opp - 1;

  modeBotBtn.classList.toggle("active", gameMode === "bot");
  modePvpBtn.classList.toggle("active", gameMode === "pvp");
  modeOnlineBtn.classList.toggle("active", gameMode === "online");

  roundBadgeEl.textContent = `Ván ${state.round} • Mục tiêu 150đ`;
  scoreBadgeEl.textContent = `${getPlayerName(1)}: ${state.scores[0]}đ — ${getPlayerName(2)}: ${state.scores[1]}đ`;

  // Banner status
  if (state.phase === "round_over" || state.phase === "match_over") {
    turnDotEl.className = "w-3 h-3 rounded-full bg-emerald-400";
    const w = state.matchWinner || state.roundWinner;
    turnTitleEl.textContent =
      state.phase === "match_over"
        ? `🏆 ${getPlayerName(w)} THẮNG CHUNG CUỘC!`
        : `🎉 ${getPlayerName(w)} về nhất Ván ${state.round}!`;
    turnSubtitleEl.textContent = state.roundSummary
      ? `Ăn +${state.roundSummary.cardPoints}đ bài thừa + ${state.roundSummary.betBonus}đ cược = +${state.roundSummary.totalEarned}đ.`
      : "";
  } else if (isOnlineMode() && !online.isReady()) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    turnTitleEl.textContent = "Đang chờ đủ 2 người chơi Online...";
    turnSubtitleEl.textContent = "Tạo mã, nhập mã hoặc ghép ngẫu nhiên để bắt đầu.";
  } else if (state.phase === "bet") {
    turnDotEl.className = "w-3 h-3 rounded-full bg-gold animate-pulse";
    turnTitleEl.textContent = `Ván ${state.round}: Đặt cược đầu ván`;
    turnSubtitleEl.textContent =
      state.bets[vIdx] === null
        ? "Chọn mức cược thưởng (+0 / +15 / +30) nếu bạn tự tin về nhất."
        : "Đang chờ đối thủ chốt cược...";
  } else {
    const activeTurn = canHumanInteract();
    turnDotEl.className = activeTurn
      ? "w-3 h-3 rounded-full bg-emerald-400 animate-pulse"
      : "w-3 h-3 rounded-full bg-amber-400";
    turnTitleEl.textContent = `Lượt của ${getPlayerName(state.currentPlayer)}`;
    turnSubtitleEl.textContent = state.trickCombo
      ? `Cần đánh bộ mạnh hơn [${state.trickCombo.label}] hoặc Bom, hoặc Bỏ lượt.`
      : "Đang nắm cái — Tự do đánh Lẻ, Đôi, Sám, Sảnh hoặc Bom.";
  }

  // Opponent zone
  oppNameLabelEl.textContent = getPlayerName(opp);
  oppCardCountEl.textContent = `${state.hands[oIdx].length} lá`;
  oppBetBadgeEl.textContent =
    state.bets[oIdx] === null ? "Cược: Chưa chốt" : `Cược: +${state.bets[oIdx]}`;

  oppFaceDownRowEl.innerHTML = "";
  const showOppFaceUp = state.phase === "round_over" || state.phase === "match_over";
  state.hands[oIdx].forEach((c) => {
    const div = document.createElement("div");
    div.innerHTML = renderCardHtml(c, { size: "sm", faceDown: !showOppFaceUp });
    oppFaceDownRowEl.appendChild(div.firstElementChild);
  });

  oppWildRowEl.innerHTML = "";
  state.wilds[oIdx].forEach((w) => {
    const div = document.createElement("div");
    div.innerHTML = renderCardHtml(w, { size: "sm", badge: "WILD" });
    oppWildRowEl.appendChild(div.firstElementChild);
  });

  // Haggis & center panels
  haggisInfoEl.textContent = `🎒 Haggis úp: ${state.haggis.length} lá`;
  trickTypeBadgeEl.textContent = state.trickCombo
    ? `Trên bàn: ${state.trickCombo.label}`
    : "Chưa có bài trên bàn (Nắm cái)";

  const showVeil =
    !isOnlineMode() &&
    state.mode === "pvp" &&
    state.passMaskPending &&
    (state.phase === "bet" || state.phase === "playing");
  passVeilEl.hidden = !showVeil;
  if (showVeil) {
    passVeilTitleEl.textContent = `Chuyền máy cho ${getPlayerName(state.currentPlayer)}`;
  }

  const showBet =
    !showVeil &&
    state.phase === "bet" &&
    state.bets[vIdx] === null &&
    (!isOnlineMode() || online.isReady());
  betPanelEl.hidden = !showBet;
  if (showBet) {
    betPromptTitleEl.textContent = `${getPlayerName(viewer)} — Đặt cược Ván ${state.round}`;
  }

  const showSummary = state.phase === "round_over" || state.phase === "match_over";
  summaryPanelEl.hidden = !showSummary;
  if (showSummary && state.roundSummary) {
    const s = state.roundSummary;
    summaryTitleEl.textContent =
      state.phase === "match_over"
        ? `🏆 ${getPlayerName(state.matchWinner)} VÔ ĐỊCH (${state.scores[state.matchWinner - 1]}đ)!`
        : `🎉 ${getPlayerName(s.winner)} thắng Ván ${state.round}`;
    summaryBodyEl.innerHTML = `
      ${getPlayerName(s.loser)} còn <strong>${s.remainingCards} lá</strong> (tổng <strong>+${s.cardPoints}đ</strong>).<br/>
      Thưởng cược của ${getPlayerName(s.winner)}: <strong>+${s.betBonus}đ</strong> → Tổng cộng <strong class="text-gold">+${s.totalEarned}đ</strong>.<br/>
      Điểm hiện tại: <strong>${getPlayerName(1)} ${state.scores[0]}đ</strong> vs <strong>${getPlayerName(2)} ${state.scores[1]}đ</strong>
    `;
    nextRoundBtn.textContent = state.phase === "match_over" ? "Chơi trận mới" : "Ván tiếp theo";
  }

  // Trick area
  trickAreaEl.hidden = showBet || showVeil || showSummary;
  trickAreaEl.innerHTML = "";
  if (state.trickPlays.length === 0) {
    trickAreaEl.innerHTML =
      '<span class="text-xs text-dark-on-surface-variant italic">Lượt tự do — Chọn bất kỳ bộ hợp lệ để mở vòng.</span>';
  } else {
    const latest = state.trickPlays[state.trickPlays.length - 1];
    const tag = document.createElement("div");
    tag.className = "w-full text-center text-xs font-bold text-gold mb-1";
    tag.textContent = `${getPlayerName(latest.player)} vừa đánh: ${latest.combo.label}`;
    trickAreaEl.appendChild(tag);
    latest.cards.forEach((c) => {
      const div = document.createElement("div");
      div.innerHTML = renderCardHtml(c, { size: "md", badge: c.wild ? "WILD" : "" });
      trickAreaEl.appendChild(div.firstElementChild);
    });
  }

  // My hand & wilds
  myNameLabelEl.textContent = `Bài của ${getPlayerName(viewer)}`;
  myCardCountEl.textContent = `${state.hands[vIdx].length} lá`;
  myBetBadgeEl.textContent =
    state.bets[vIdx] === null ? "Cược: Chưa chốt" : `Cược: +${state.bets[vIdx]}`;

  const interactive = canHumanInteract() && !showVeil;
  myHandRowEl.innerHTML = "";
  myWildRowEl.innerHTML = "";

  const toggleSelect = (id) => {
    if (!interactive) return;
    if (selectedIds.has(id)) selectedIds.delete(id);
    else selectedIds.add(id);
    renderAll();
  };

  if (showVeil) {
    state.hands[vIdx].forEach((c) => {
      myHandRowEl.appendChild(renderCardButton(c, { size: "md", faceDown: true, disabled: true }));
    });
    state.wilds[vIdx].forEach((w) => {
      myWildRowEl.appendChild(renderCardButton(w, { size: "sm", faceDown: true, disabled: true }));
    });
  } else {
    state.hands[vIdx].forEach((c) => {
      myHandRowEl.appendChild(
        renderCardButton(c, {
          size: "md",
          selected: selectedIds.has(c.id),
          disabled: !interactive,
          onClick: () => toggleSelect(c.id),
        })
      );
    });
    state.wilds[vIdx].forEach((w) => {
      myWildRowEl.appendChild(
        renderCardButton(w, {
          size: "sm",
          badge: "WILD",
          selected: selectedIds.has(w.id),
          disabled: !interactive,
          onClick: () => toggleSelect(w.id),
        })
      );
    });
  }

  // Selection validation
  const allMyCards = [...state.hands[vIdx], ...state.wilds[vIdx]];
  const chosenCards = allMyCards.filter((c) => selectedIds.has(c.id));
  const validCombo = chosenCards.length > 0 ? classifyPlay(chosenCards, state.trickCombo) : null;

  clearBtn.disabled = !interactive || chosenCards.length === 0;
  passBtn.disabled = !interactive || state.phase !== "playing" || !state.trickCombo;
  playBtn.disabled = !interactive || state.phase !== "playing" || !validCombo;

  if (chosenCards.length === 0) {
    selectionInfoEl.textContent = "Chạm để chọn bộ, vuốt lên để đánh. Có thể chọn cả lá WILD.";
    selectionInfoEl.className = "text-xs font-medium text-dark-on-surface-variant";
  } else if (validCombo) {
    selectionInfoEl.textContent = `Hợp lệ: ${validCombo.label}`;
    selectionInfoEl.className = "text-xs font-bold text-dark-secondary";
  } else {
    selectionInfoEl.textContent = state.trickCombo
      ? `Bộ chọn chưa hợp lệ hoặc chưa mạnh hơn [${state.trickCombo.label}].`
      : "Tổ hợp bài không hợp lệ.";
    selectionInfoEl.className = "text-xs font-semibold text-dark-error";
  }

  // History
  historyListEl.innerHTML = state.history
    .slice(0, 40)
    .map(
      (h) => `
      <div class="px-3 py-2 rounded-xl bg-dark-surface-container border border-gold/15">
        <span class="font-mono text-[10px] text-gold font-bold mr-1.5">[V${h.round}]</span>
        <span class="text-dark-on-surface">${h.text}</span>
      </div>`
    )
    .join("");
}

function resetGame(nextMode = gameMode) {
  clearBotTimer();
  gameMode = nextMode;
  selectedIds.clear();
  state = createMatchState(nextMode === "online" ? "pvp" : nextMode);
  if (isOnlineMode()) {
    state.passMaskPending = false;
  }
  renderAll();
  syncOnlineIfNeeded();
  scheduleBotIfNeeded();
}

// Event listeners
document.querySelectorAll(".bet-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const betVal = Number(btn.dataset.bet);
    const pNum = getViewerNum();
    if (setPlayerBet(state, pNum, betVal)) {
      renderAll();
      syncOnlineIfNeeded();
      scheduleBotIfNeeded();
    }
  });
});

revealTurnBtn.addEventListener("click", () => {
  state.passMaskPending = false;
  renderAll();
});

clearBtn.addEventListener("click", () => {
  selectedIds.clear();
  renderAll();
});

playBtn.addEventListener("click", () => {
  const pNum = getViewerNum();
  const combo = playCards(state, pNum, Array.from(selectedIds));
  if (combo) {
    selectedIds.clear();
    renderAll();
    syncOnlineIfNeeded();
    scheduleBotIfNeeded();
  }
});

passBtn.addEventListener("click", () => {
  const pNum = getViewerNum();
  if (passTurn(state, pNum)) {
    selectedIds.clear();
    renderAll();
    syncOnlineIfNeeded();
    scheduleBotIfNeeded();
  }
});

nextRoundBtn.addEventListener("click", () => {
  if (state.phase === "match_over") {
    if (online.isActive()) {
      const room = online.getRoom();
      if (room && (room.phase === "playing" || room.phase === "finished")) {
        online.requestRematch();
      }
      return;
    }
    resetGame(gameMode);
    return;
  }
  startNextRound(state);
  selectedIds.clear();
  renderAll();
  syncOnlineIfNeeded();
  scheduleBotIfNeeded();
});

modeBotBtn.addEventListener("click", () => {
  online.hide();
  resetGame("bot");
});

modePvpBtn.addEventListener("click", () => {
  online.hide();
  resetGame("pvp");
});

modeOnlineBtn.addEventListener("click", () => {
  clearBotTimer();
  gameMode = "online";
  selectedIds.clear();
  state = createMatchState("pvp");
  state.passMaskPending = false;
  online.show();
  renderAll();
});

resetBtn.addEventListener("click", () => {
  if (online.isActive()) {
    const room = online.getRoom();
    if (room && (room.phase === "playing" || room.phase === "finished")) {
      online.requestRematch();
    }
    return;
  }
  resetGame(gameMode);
});

rulesBtn.addEventListener("click", () => (rulesModal.hidden = false));
closeRulesBtn.addEventListener("click", () => (rulesModal.hidden = true));
closeRulesFooterBtn.addEventListener("click", () => (rulesModal.hidden = true));
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) rulesModal.hidden = true;
});

async function init() {
  if (online.autoJoinFromUrl()) {
    gameMode = "online";
  }
  renderAll();
  scheduleBotIfNeeded();
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (userNameEl) userNameEl.textContent = me.username;
    if (balanceEl) balanceEl.textContent = formatCoins(me.balance);
    if (adminLinkEl) adminLinkEl.hidden = me.role !== "admin";
  } catch {
    // Allow local UI rendering
  }
}

init();
