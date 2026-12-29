import { mountCardTable, throwToButton } from "/shared/card-table-motion.js";
import { formatCoins, logout, requireSession } from "/shared/api.js";
import { SUITS, renderCardHtml } from "/shared/card-ui.js";
import {
  SUIT_BID_VALUE,
  TOTAL_ROUNDS,
  computeBidTarget,
  createNinetyNineState,
  getPlayableCardIds,
  playTrickCard,
  startNextRound,
  submitBid,
} from "./engine.js";
import { chooseBotBid, chooseBotPlay } from "./ai.js";

mountCardTable({
  hand: "#myHandRow", table: "#trickCardsRow, #summaryGrid",
  playedFrom(card) {
    const player = card.closest("[data-trick-player]")?.dataset.trickPlayer;
    return playersStripEl.children[Number(player) - 1];
  },
  offer(card, over, up) {
    return throwToButton(state.phase === "bid" ? "Chọn lá dự đoán" : "Đánh bài")(card, over, up);
  },
});

const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");

const modeBotBtn = document.getElementById("modeBotBtn");
const modePvpBtn = document.getElementById("modePvpBtn");
const resetBtn = document.getElementById("resetBtn");
const rulesBtn = document.getElementById("rulesBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const turnDotEl = document.getElementById("turnDot");
const turnTitleEl = document.getElementById("turnTitle");
const turnSubtitleEl = document.getElementById("turnSubtitle");
const roundBadgeEl = document.getElementById("roundBadge");
const trumpBadgeEl = document.getElementById("trumpBadge");
const trickBadgeEl = document.getElementById("trickBadge");

const playersStripEl = document.getElementById("playersStrip");
const passVeilEl = document.getElementById("passVeil");
const passVeilTitleEl = document.getElementById("passVeilTitle");
const revealMaskBtn = document.getElementById("revealMaskBtn");

const summaryPanelEl = document.getElementById("summaryPanel");
const summaryTitleEl = document.getElementById("summaryTitle");
const summaryGridEl = document.getElementById("summaryGrid");
const nextRoundBtn = document.getElementById("nextRoundBtn");

const trickPanelEl = document.getElementById("trickPanel");
const trickPromptEl = document.getElementById("trickPrompt");
const trickCardsRowEl = document.getElementById("trickCardsRow");
const lastTrickNoteEl = document.getElementById("lastTrickNote");

const handSectionEl = document.getElementById("handSection");
const handOwnerLabelEl = document.getElementById("handOwnerLabel");
const handBidPreviewEl = document.getElementById("handBidPreview");
const myHandRowEl = document.getElementById("myHandRow");
const bidBarEl = document.getElementById("bidBar");
const bidFormulaTextEl = document.getElementById("bidFormulaText");
const clearBidBtn = document.getElementById("clearBidBtn");
const confirmBidBtn = document.getElementById("confirmBidBtn");
const logsListEl = document.getElementById("logsList");

if (logoutBtn) logoutBtn.addEventListener("click", () => logout());

let gameMode = "bot"; // "bot" | "pvp"
let state = createNinetyNineState("bot");
let selectedBidIds = new Set();
let revealedPvpPlayerId = 1;
let botTimer = null;

function clearBotTimer() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function getViewerId() {
  if (state.mode === "bot") return 1;
  return state.currentPlayerId;
}

function scheduleBotsIfNeeded() {
  clearBotTimer();
  if (state.mode !== "bot") return;

  if (state.phase === "bid") {
    const pendingBot = state.players.find(
      (p) => p.isBot && state.bidCards[p.id - 1] === null
    );
    if (pendingBot) {
      botTimer = setTimeout(() => {
        const ids = chooseBotBid(state, pendingBot.id);
        submitBid(state, pendingBot.id, ids);
        renderAll();
        scheduleBotsIfNeeded();
      }, 400);
    }
    return;
  }

  if (state.phase === "play") {
    const cur = state.players[state.currentPlayerId - 1];
    if (cur && cur.isBot) {
      botTimer = setTimeout(() => {
        const cardId = chooseBotPlay(state, cur.id);
        playTrickCard(state, cur.id, cardId);
        renderAll();
        scheduleBotsIfNeeded();
      }, 650);
    }
  }
}

function renderAll() {
  modeBotBtn.classList.toggle("active", gameMode === "bot");
  modePvpBtn.classList.toggle("active", gameMode === "pvp");

  const tInfo = SUITS[state.trump];
  roundBadgeEl.textContent = `Ván ${state.round}/${TOTAL_ROUNDS}`;
  trumpBadgeEl.textContent = `Chủ: ${tInfo.symbol} ${tInfo.name}`;
  trickBadgeEl.textContent = `Lượt: ${state.trickNumber}/9`;

  const viewerId = getViewerId();
  const viewerIdx = viewerId - 1;
  const curPlayer = state.players[state.currentPlayerId - 1];

  // Banner
  if (state.phase === "bid") {
    turnDotEl.className = "w-3 h-3 rounded-full bg-gold animate-pulse";
    turnTitleEl.textContent = `Ván ${state.round}/${TOTAL_ROUNDS} — Chọn 3 lá đặt cược`;
    turnSubtitleEl.textContent =
      state.mode === "bot"
        ? "Chọn 3 lá để ấn định mục tiêu số lượt ăn (♦=0, ♠=1, ♥=2, ♣=3)."
        : `${curPlayer.name} chọn 3 lá bí mật đặt cược.`;
  } else if (state.phase === "play") {
    const isHuman = !curPlayer.isBot;
    turnDotEl.className = isHuman
      ? "w-3 h-3 rounded-full bg-emerald-400 animate-pulse"
      : "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    turnTitleEl.textContent = `Lượt ${state.trickNumber}/9 — ${curPlayer.name} đánh bài`;
    turnSubtitleEl.textContent = state.leadSuit
      ? `Phải theo chất ${SUITS[state.leadSuit].symbol} ${SUITS[state.leadSuit].name} nếu có.`
      : `Đi đầu lượt — Chọn bất kỳ lá nào trong 9 lá trên tay.`;
  } else if (state.phase === "round_over") {
    turnDotEl.className = "w-3 h-3 rounded-full bg-emerald-400";
    turnTitleEl.textContent = `Kết thúc Ván ${state.round}/${TOTAL_ROUNDS}`;
    turnSubtitleEl.textContent = "Xem tổng kết điểm thưởng đoán trúng và sang ván tiếp theo.";
  } else {
    const sorted = [...state.players].sort((a, b) => b.totalScore - a.totalScore);
    turnDotEl.className = "w-3 h-3 rounded-full bg-emerald-400";
    turnTitleEl.textContent = `🏆 ${sorted[0].name} VÔ ĐỊCH (${sorted[0].totalScore} điểm)!`;
    turnSubtitleEl.textContent = "Đã hoàn thành cả 3 ván đấu.";
  }

  // Players strip
  playersStripEl.innerHTML = "";
  state.players.forEach((p, idx) => {
    const isCur =
      (state.phase === "play" || (state.phase === "bid" && state.mode === "pvp")) &&
      p.id === state.currentPlayerId;
    const bidLocked = state.bidCards[idx] !== null;
    const revealBid =
      state.phase === "round_over" ||
      state.phase === "match_over" ||
      (p.id === viewerId && bidLocked && !(state.mode === "pvp" && revealedPvpPlayerId !== viewerId));

    const bidText = !bidLocked
      ? "Chưa chốt"
      : revealBid
      ? `Cược: ${state.bidTargets[idx]} lượt`
      : "Cược: ? (Đã chốt)";

    const box = document.createElement("div");
    box.className = [
      "rounded-xl p-3 border transition space-y-1.5",
      isCur ? "border-gold bg-gold-container/25 shadow-md" : "border-gold/25 bg-black/25",
    ].join(" ");
    box.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="font-display font-bold text-xs sm:text-sm text-dark-on-surface">${p.name}</span>
        <span class="px-2 py-0.5 rounded-full bg-gold-container/70 border border-gold/40 font-mono text-[11px] font-bold text-gold">${p.totalScore} đ</span>
      </div>
      <div class="flex items-center justify-between text-[11px] font-mono text-dark-on-surface-variant">
        <span>Đã ăn: <strong class="text-dark-secondary">${state.tricksWon[idx]}</strong> lượt</span>
        <span class="text-gold">${bidText}</span>
      </div>
    `;
    playersStripEl.appendChild(box);
  });

  // Pass & Play Privacy Veil
  const needsVeil =
    state.mode === "pvp" &&
    (state.phase === "bid" || state.phase === "play") &&
    state.currentPlayerId !== revealedPvpPlayerId;

  passVeilEl.hidden = !needsVeil;
  if (needsVeil) {
    passVeilTitleEl.textContent = `Chuyền máy cho ${curPlayer.name}`;
  }

  // Round Summary vs Trick Area
  const isSummary = state.phase === "round_over" || state.phase === "match_over";
  summaryPanelEl.hidden = !isSummary;
  trickPanelEl.hidden = isSummary || needsVeil;

  if (isSummary && state.roundSummary) {
    const s = state.roundSummary;
    summaryTitleEl.textContent =
      state.phase === "match_over"
        ? `🏆 Tổng kết Ván ${s.round} & Kết quả Chung cuộc`
        : `Tổng kết Ván ${s.round}/${TOTAL_ROUNDS}`;
    summaryGridEl.innerHTML = s.breakdown
      .map(
        (b) => `
        <div class="rounded-xl p-3 bg-dark-surface-container border ${b.hit ? "border-emerald-400/70" : "border-gold/25"} space-y-2">
          <div class="flex items-center justify-between">
            <span class="font-display font-bold text-xs text-gold">${b.name}</span>
            <span class="font-mono text-xs font-bold ${b.hit ? "text-emerald-400" : "text-dark-on-surface-variant"}">
              ${b.hit ? `TRÚNG (+${b.bonus}đ)` : "Trượt"}
            </span>
          </div>
          <div class="text-[11px] font-mono text-dark-on-surface-variant">
            Cược: <strong>${b.bid}</strong> • Ăn: <strong>${b.tricks}</strong> → +<strong>${b.earned}đ</strong> (Tổng: <strong class="text-gold">${b.totalScore}đ</strong>)
          </div>
          <div class="flex items-center gap-1">
            ${b.bidCards.map((c) => renderCardHtml(c, { size: "sm" })).join("")}
          </div>
        </div>`
      )
      .join("");
    nextRoundBtn.textContent = state.phase === "match_over" ? "Chơi trận mới" : `Sang Ván ${state.round + 1}`;
  }

  // Active Trick cards
  if (!isSummary && !needsVeil) {
    if (state.phase === "bid") {
      trickPromptEl.textContent = "Giai đoạn đặt cược bí mật — Chọn 3 lá trên tay rồi bấm Chốt 3 lá cược.";
      trickCardsRowEl.innerHTML = "";
    } else {
      trickPromptEl.textContent = state.leadSuit
        ? `Lượt ${state.trickNumber}/9 — Chất dẫn: ${SUITS[state.leadSuit].symbol} ${SUITS[state.leadSuit].name}`
        : `Lượt ${state.trickNumber}/9 — ${curPlayer.name} đi đầu`;
      trickCardsRowEl.innerHTML = "";
      if (state.currentTrick.length === 0) {
        trickCardsRowEl.innerHTML =
          '<span class="text-xs text-dark-on-surface-variant italic">Chưa có lá nào trên bàn ở lượt này.</span>';
      } else {
        state.currentTrick.forEach((play) => {
          const wrap = document.createElement("div");
          wrap.dataset.trickPlayer = play.playerId;
          wrap.className = "flex flex-col items-center gap-1";
          wrap.innerHTML = `
            ${renderCardHtml(play.card, { size: "md" })}
            <span class="text-[11px] font-semibold text-gold">${state.players[play.playerId - 1].name}</span>
          `;
          trickCardsRowEl.appendChild(wrap);
        });
      }
    }

    if (state.lastTrick) {
      const winnerName = state.players[state.lastTrick.winnerId - 1].name;
      const cardsSummary = state.lastTrick.plays
        .map((p) => `${state.players[p.playerId - 1].name}: ${p.card.label}${SUITS[p.card.suit].symbol}`)
        .join(" | ");
      lastTrickNoteEl.textContent = `Lượt ${state.lastTrick.trickNumber} vừa xong (${cardsSummary}) → 🏆 ${winnerName} ăn!`;
    } else {
      lastTrickNoteEl.textContent = "";
    }
  }

  // Hand Section
  handSectionEl.hidden = needsVeil || isSummary;
  if (!needsVeil && !isSummary) {
    const viewer = state.players[viewerIdx];
    handOwnerLabelEl.textContent = `Bài của ${viewer.name} (${state.hands[viewerIdx].length} lá)`;

    if (state.bidCards[viewerIdx] !== null) {
      handBidPreviewEl.textContent = `Mục tiêu của bạn: ăn ${state.tricksWon[viewerIdx]} / ${state.bidTargets[viewerIdx]} lượt`;
    } else {
      const pickedCards = state.hands[viewerIdx].filter((c) => selectedBidIds.has(c.id));
      const previewSum = computeBidTarget(pickedCards);
      handBidPreviewEl.textContent =
        pickedCards.length > 0
          ? `Đang chọn ${pickedCards.length}/3 lá → Dự đoán: ${previewSum} lượt`
          : "Chưa đặt cược";
    }

    const canBid = state.phase === "bid" && state.bidCards[viewerIdx] === null && !viewer.isBot;
    const canPlay = state.phase === "play" && state.currentPlayerId === viewerId && !viewer.isBot;
    const playableIds = canPlay ? getPlayableCardIds(state, viewerId) : new Set();

    myHandRowEl.innerHTML = "";
    state.hands[viewerIdx].forEach((c) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "bg-transparent border-0 p-0 text-left focus:outline-none";

      if (canBid) {
        btn.innerHTML = renderCardHtml(c, {
          size: "md",
          selected: selectedBidIds.has(c.id),
          badge: `+${SUIT_BID_VALUE[c.suit]}`,
        });
        btn.addEventListener("click", () => {
          if (selectedBidIds.has(c.id)) selectedBidIds.delete(c.id);
          else if (selectedBidIds.size < 3) selectedBidIds.add(c.id);
          renderAll();
        });
      } else if (canPlay) {
        const isPlayable = playableIds.has(c.id);
        btn.disabled = !isPlayable;
        btn.innerHTML = renderCardHtml(c, {
          size: "md",
          playable: isPlayable,
          disabled: !isPlayable,
        });
        if (isPlayable) {
          btn.addEventListener("click", () => {
            if (playTrickCard(state, viewerId, c.id)) {
              renderAll();
              scheduleBotsIfNeeded();
            }
          });
        }
      } else {
        btn.disabled = true;
        btn.innerHTML = renderCardHtml(c, { size: "md", disabled: true });
      }

      myHandRowEl.appendChild(btn);
    });

    bidBarEl.hidden = !canBid;
    if (canBid) {
      const pickedCards = state.hands[viewerIdx].filter((c) => selectedBidIds.has(c.id));
      const sum = computeBidTarget(pickedCards);
      const parts = pickedCards.map((c) => `${SUITS[c.suit].symbol}=${SUIT_BID_VALUE[c.suit]}`).join(" + ");
      bidFormulaTextEl.textContent =
        pickedCards.length === 3
          ? `Mục tiêu: ${sum} lượt (${parts})`
          : `Chọn ${3 - pickedCards.length} lá nữa để chốt mức cược (0–9 lượt).`;
      clearBidBtn.disabled = pickedCards.length === 0;
      confirmBidBtn.disabled = pickedCards.length !== 3;
    }
  }

  // Logs
  logsListEl.innerHTML = state.logs
    .slice(0, 40)
    .map(
      (l) => `
      <div class="px-3 py-2 rounded-xl bg-dark-surface-container border border-gold/15">
        <span class="font-mono text-[10px] text-gold font-bold mr-1.5">[V${l.round}]</span>
        <span class="text-dark-on-surface">${l.text}</span>
      </div>`
    )
    .join("");
}

function resetGame(nextMode = gameMode) {
  clearBotTimer();
  gameMode = nextMode;
  selectedBidIds.clear();
  revealedPvpPlayerId = 1;
  state = createNinetyNineState(nextMode);
  renderAll();
  scheduleBotsIfNeeded();
}

clearBidBtn.addEventListener("click", () => {
  selectedBidIds.clear();
  renderAll();
});

confirmBidBtn.addEventListener("click", () => {
  const viewerId = getViewerId();
  if (submitBid(state, viewerId, Array.from(selectedBidIds))) {
    selectedBidIds.clear();
    renderAll();
    scheduleBotsIfNeeded();
  }
});

revealMaskBtn.addEventListener("click", () => {
  revealedPvpPlayerId = state.currentPlayerId;
  renderAll();
});

nextRoundBtn.addEventListener("click", () => {
  if (state.phase === "match_over") {
    resetGame(gameMode);
    return;
  }
  startNextRound(state);
  selectedBidIds.clear();
  revealedPvpPlayerId = state.currentPlayerId;
  renderAll();
  scheduleBotsIfNeeded();
});

modeBotBtn.addEventListener("click", () => resetGame("bot"));
modePvpBtn.addEventListener("click", () => resetGame("pvp"));
resetBtn.addEventListener("click", () => resetGame(gameMode));

rulesBtn.addEventListener("click", () => (rulesModal.hidden = false));
closeRulesBtn.addEventListener("click", () => (rulesModal.hidden = true));
closeRulesFooterBtn.addEventListener("click", () => (rulesModal.hidden = true));
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) rulesModal.hidden = true;
});

async function init() {
  renderAll();
  scheduleBotsIfNeeded();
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
