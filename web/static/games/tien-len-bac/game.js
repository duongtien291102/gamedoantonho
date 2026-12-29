import { createDeck, renderCardHtml, shuffleCards } from "/shared/card-ui.js";
import { compareTlCard, sortTlCards } from "/shared/card-rules.js";
import {
  SUIT_NAME,
  SUIT_SYMBOL,
  canBeat,
  cardCode,
  cardsText,
  classifyCombo,
  colorLabel,
  comboDisplayName,
  explainsInvalidSelection,
  findLegalPlays,
  getAllValidCombos,
  isBlackSuit,
  isEndingWithTwo,
  suitKey,
} from "./rules.js";
import { pickBestMove } from "./ai.js";
import {
  animateEntrance,
  haptic,
  launchConfetti,
  playSfx,
  recordGameResult,
  showFxToast,
} from "/shared/game-fx.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";

const GAME_ID = "tien-len-bac";
const BOT_NAMES = ["Minh Quân", "Bích Ngọc", "Trường Giang"];
const state = {
  aiLevel: "medium",
  roundNumber: 0,
  wins: 0,
  losses: 0,
  players: [], // { id, name, isHuman, hand, passed, finished, thoi2 }
  turn: 0,
  currentTrick: null, // { owner, combo, cards }
  trickHistory: [], // array of { cards, rot, dx, dy } for stacked visual pile
  showingFaceDown: false,
  isFirstPlayOfRound: false,
  mustInclude3S: false,
  lastWinnerId: null,
  selectedIds: new Set(),
  logs: [],
  busy: false,
  roundOver: false,
  botTimer: null,
  humanName: "Bạn",
};

const dom = {};

function cacheDom() {
  const ids = [
    "roundNumberStat",
    "turnStat",
    "trickTypeStat",
    "recordStat",
    "botSeatsGrid",
    "statusHeadline",
    "statusSubtext",
    "reqIndicator",
    "reqIndicatorText",
    "trickCardsArea",
    "trickOwnerLabel",
    "activePlayersLabel",
    "humanSeatPanel",
    "humanSeatName",
    "humanTurnBadge",
    "humanCardCount",
    "selectionBadge",
    "clearSelectBtn",
    "humanHand",
    "hintBtn",
    "passBtn",
    "playBtn",
    "actionErrorText",
    "playingActions",
    "roundEndActions",
    "nextRoundBtn",
    "restartBtn",
    "rulesBtn",
    "rulesModal",
    "closeRulesBtn",
    "closeRulesFooterBtn",
    "logCountBadge",
    "roundLogList",
    "resultModal",
    "resultEmoji",
    "resultTitle",
    "resultSubtitle",
    "resultStandings",
    "closeResultBtn",
    "modalNextRoundBtn",
  ];
  for (const id of ids) dom[id] = document.getElementById(id);
}

/* ===========================
 * Logging & Rendering
 * =========================== */

function addLog(text, kind = "normal") {
  state.logs.unshift({ text, kind, time: new Date().toLocaleTimeString("vi-VN", { hour12: false }) });
  if (state.logs.length > 60) state.logs.pop();
  renderLogs();
}

function renderLogs() {
  dom.logCountBadge.textContent = `${state.logs.length} dòng`;
  if (state.logs.length === 0) {
    dom.roundLogList.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có diễn biến nào.</div>`;
    return;
  }
  dom.roundLogList.innerHTML = state.logs
    .map(
      (entry) => `
      <div class="log-entry log-${entry.kind}">
        <div class="flex items-start justify-between gap-2">
          <span class="text-dark-on-surface leading-snug">${escapeHtml(entry.text)}</span>
          <span class="font-mono text-[10px] text-dark-on-surface-variant shrink-0">${entry.time}</span>
        </div>
      </div>`
    )
    .join("");
}

function updateStatsStrip() {
  dom.roundNumberStat.textContent = `Ván #${state.roundNumber}`;
  const cur = state.players[state.turn];
  dom.turnStat.textContent = state.roundOver ? "Kết thúc" : cur ? cur.name : "--";
  dom.trickTypeStat.textContent = state.currentTrick ? comboDisplayName(state.currentTrick.combo) : "Trống";
  dom.recordStat.textContent = `${state.wins}T • ${state.losses}B`;
}

function renderRequiredIndicator() {
  const el = dom.reqIndicator;
  el.className = "req-badge";
  if (state.mustInclude3S) {
    el.classList.add("req-gold");
    dom.reqIndicatorText.textContent = "Bắt buộc đánh 3♠";
    return;
  }
  if (!state.currentTrick) {
    el.classList.add("req-free");
    dom.reqIndicatorText.textContent = "Đánh tự do";
    return;
  }
  const c = state.currentTrick.combo;
  if (c.type === "single") {
    if (c.isTwo) {
      el.classList.add("req-gold");
      dom.reqIndicatorText.textContent = `Cần 2 > ${SUIT_SYMBOL[c.suit]} hoặc Tứ quý`;
    } else if (isBlackSuit(c.suit)) {
      el.classList.add("req-black");
      dom.reqIndicatorText.textContent = `Cần chất ${SUIT_SYMBOL[c.suit]} ${SUIT_NAME[c.suit]} (hoặc 2)`;
    } else {
      el.classList.add("req-red");
      dom.reqIndicatorText.textContent = `Cần chất ${SUIT_SYMBOL[c.suit]} ${SUIT_NAME[c.suit]} (hoặc 2)`;
    }
    return;
  }
  if (c.type === "pair") {
    if (c.isBlack) {
      el.classList.add("req-black");
      dom.reqIndicatorText.textContent = "Cần Đôi ĐEN (♠♣) cao hơn";
    } else {
      el.classList.add("req-red");
      dom.reqIndicatorText.textContent = "Cần Đôi ĐỎ (♦♥) cao hơn";
    }
    return;
  }
  if (c.type === "triple") {
    el.classList.add("req-gold");
    dom.reqIndicatorText.textContent = `Cần Sám trùng chất (${c.suitsLabel})`;
    return;
  }
  if (c.type === "straight") {
    if (isBlackSuit(c.suit)) el.classList.add("req-black");
    else el.classList.add("req-red");
    dom.reqIndicatorText.textContent = `Cần Sảnh ${c.length} lá chất ${SUIT_SYMBOL[c.suit]}`;
    return;
  }
  if (c.type === "quad") {
    el.classList.add("req-gold");
    dom.reqIndicatorText.textContent = `Cần Tứ quý > ${c.topCard.label}`;
    return;
  }
  el.classList.add("req-free");
  dom.reqIndicatorText.textContent = "Đánh tự do";
}

function renderBotSeats() {
  const bots = state.players.slice(1);
  dom.botSeatsGrid.innerHTML = bots
    .map((bot) => {
      const isActive = !state.roundOver && state.turn === bot.id;
      const isWin = state.roundOver && bot.hand.length === 0;
      const cls = [
        "seat-panel rounded-xl p-2 sm:p-3 flex flex-col gap-1.5",
        isActive ? "active-turn" : "",
        bot.passed && !state.roundOver ? "passed-seat" : "",
        isWin ? "winner-seat" : "",
      ]
        .filter(Boolean)
        .join(" ");

      let badgeHtml = `<span class="status-pill status-wait">Chờ</span>`;
      if (isWin) badgeHtml = `<span class="status-pill status-win">Về nhất</span>`;
      else if (bot.thoi2) badgeHtml = `<span class="status-pill status-pass">Thối 2</span>`;
      else if (isActive) badgeHtml = `<span class="status-pill status-think">Đang nghĩ</span>`;
      else if (bot.passed) badgeHtml = `<span class="status-pill status-pass">Bỏ lượt</span>`;

      const showFace = state.roundOver && bot.hand.length > 0;
      const cardsPreview = showFace
        ? `<div class="card-overlap pt-1 pb-1 overflow-x-auto max-w-full">${bot.hand
            .slice(0, 6)
            .map((c) => renderCardHtml(c, { size: "sm" }))
            .join("")}${
            bot.hand.length > 6
              ? `<span class="ml-1 text-[10px] font-mono text-gold font-bold">+${bot.hand.length - 6}</span>`
              : ""
          }</div>`
        : `<div class="flex items-center gap-1.5 pt-0.5">
            ${renderCardHtml(null, { size: "sm", faceDown: true })}
            <span class="font-mono font-extrabold text-sm sm:text-base text-gold">${bot.hand.length}</span>
            <span class="text-[10px] text-dark-on-surface-variant">lá</span>
          </div>`;

      return `
        <div class="${cls}">
          <div class="flex items-center justify-between gap-1 flex-wrap">
            <span class="font-display font-extrabold text-[11px] sm:text-xs text-dark-on-surface truncate">${escapeHtml(bot.name)}</span>
            ${badgeHtml}
          </div>
          ${cardsPreview}
        </div>
      `;
    })
    .join("");
}

function renderTrickArea() {
  if (state.showingFaceDown) {
    dom.trickCardsArea.innerHTML = `<div class="trick-facedown-pile" title="Lượt đã kết thúc — úp bài">
      <img src="/assets/cards/BACK.svg" alt="" />
      <img src="/assets/cards/BACK.svg" alt="" />
      <img src="/assets/cards/BACK.svg" alt="" />
    </div>`;
    dom.trickOwnerLabel.textContent = "Đã úp bài — vòng mới sắp bắt đầu";
  } else if (!state.currentTrick) {
    dom.trickCardsArea.innerHTML = `<div class="text-xs text-emerald-100/55 border border-dashed border-gold/30 rounded-xl px-5 py-7 text-center">
      ${state.mustInclude3S ? "Lượt đầu tiên: cần đánh bộ có lá 3♠" : "Vòng mới — Đánh tự do"}
    </div>`;
    dom.trickOwnerLabel.textContent = "Người đánh gần nhất: --";
  } else {
    const owner = state.players[state.currentTrick.owner];
    const layers = state.trickHistory.slice(-4);
    const layersHtml = layers
      .map((entry, idx) => {
        const isTop = idx === layers.length - 1;
        const dim = isTop ? "" : "opacity: 0.72; filter: brightness(0.76);";
        const cardsHtml = entry.cards.map((c) => renderCardHtml(c, { size: "md" })).join("");
        return `<div class="trick-stack-layer ${isTop ? "is-top" : ""}" style="--toss-rot:${entry.rot}deg; transform:translate(${entry.dx}px, ${entry.dy}px) rotate(${entry.rot}deg); z-index:${idx + 1}; ${dim}">
          <div class="card-overlap justify-center">${cardsHtml}</div>
        </div>`;
      })
      .join("");
    dom.trickCardsArea.innerHTML = `<div class="trick-stack">${layersHtml}</div>`;
    dom.trickOwnerLabel.textContent = `Người đánh gần nhất: ${owner ? owner.name : "--"} (${comboDisplayName(state.currentTrick.combo)})`;
  }

  const activeCount = state.players.filter((p) => !p.passed && p.hand.length > 0).length;
  dom.activePlayersLabel.textContent = `Còn ${activeCount} người trong vòng`;
  renderRequiredIndicator();
}

function updateHumanSeatHeader() {
  const human = state.players[0];
  if (!human) return;
  const isMyTurn = !state.roundOver && state.turn === 0 && !state.busy;

  dom.humanSeatPanel.classList.toggle("active-turn", isMyTurn);
  dom.humanSeatPanel.classList.toggle("passed-seat", human.passed && !state.roundOver);
  dom.humanSeatPanel.classList.toggle("winner-seat", state.roundOver && human.hand.length === 0);

  dom.humanCardCount.textContent = `${human.hand.length} lá bài`;

  if (state.roundOver && human.hand.length === 0) {
    dom.humanTurnBadge.className = "status-pill status-win";
    dom.humanTurnBadge.textContent = "Về nhất!";
  } else if (human.thoi2) {
    dom.humanTurnBadge.className = "status-pill status-pass";
    dom.humanTurnBadge.textContent = "Thối 2";
  } else if (isMyTurn) {
    dom.humanTurnBadge.className = "status-pill status-think";
    dom.humanTurnBadge.textContent = "Lượt của bạn";
  } else if (human.passed) {
    dom.humanTurnBadge.className = "status-pill status-pass";
    dom.humanTurnBadge.textContent = "Đã bỏ lượt";
  } else {
    dom.humanTurnBadge.className = "status-pill status-wait";
    dom.humanTurnBadge.textContent = "Chờ";
  }
}

function updateSelectionUI() {
  const human = state.players[0];
  if (!human) return;

  dom.humanHand.querySelectorAll(".hand-card-slot").forEach((slot) => {
    const id = Number(slot.dataset.cardId);
    const cardEl = slot.querySelector(".playing-card");
    if (cardEl) {
      cardEl.classList.toggle("card-svg-selected", state.selectedIds.has(id));
    }
  });

  const selectedCards = human.hand.filter((c) => state.selectedIds.has(c.id));
  if (selectedCards.length === 0) {
    dom.selectionBadge.textContent = "Chưa chọn lá nào";
    dom.selectionBadge.className =
      "px-2.5 py-1 rounded-full bg-dark-surface-container border border-gold/30 text-[11px] font-bold text-dark-on-surface-variant";
  } else {
    const combo = classifyCombo(selectedCards);
    if (combo) {
      dom.selectionBadge.textContent = comboDisplayName(combo);
      dom.selectionBadge.className =
        "px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-[11px] font-bold text-emerald-300";
    } else {
      dom.selectionBadge.textContent = `${selectedCards.length} lá (chưa hợp lệ)`;
      dom.selectionBadge.className =
        "px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-400/50 text-[11px] font-bold text-rose-300";
    }
  }
  updateActionButtons();
}

function renderHumanHand() {
  const human = state.players[0];
  if (!human) return;
  updateHumanSeatHeader();

  dom.humanHand.innerHTML = human.hand
    .map((card) => {
      const selected = state.selectedIds.has(card.id);
      return `<div class="hand-card-slot" data-card-id="${card.id}">${renderCardHtml(card, {
        size: "lg",
        selected,
        playable: !state.roundOver,
      })}</div>`;
    })
    .join("");

  // Zero-flicker tap/click select + Swipe-Up-to-Play gesture
  dom.humanHand.querySelectorAll(".hand-card-slot").forEach((slot) => {
    let startY = 0;
    let dragging = false;
    let moved = false;
    const cardId = Number(slot.dataset.cardId);

    const onDown = (e) => {
      if (state.roundOver || e.button > 0) return;
      startY = e.clientY;
      dragging = true;
      moved = false;
      slot.setPointerCapture?.(e.pointerId);
    };

    const onMove = (e) => {
      if (!dragging) return;
      const dy = e.clientY - startY;
      if (dy < -8) {
        moved = true;
        slot.classList.add("is-dragging");
        const clamped = Math.max(dy, -90);
        slot.style.transform = `translateY(${clamped}px)`;
      }
    };

    const onUp = (e) => {
      if (!dragging) return;
      dragging = false;
      const dy = e.clientY - startY;
      slot.classList.remove("is-dragging");
      slot.style.transform = "";

      if (dy <= -48 && !state.roundOver && state.turn === 0 && !state.busy) {
        // Swipe UP >= 48px plays immediately (keeps multi-selection if this card is part of it)
        if (!state.selectedIds.has(cardId)) {
          state.selectedIds.clear();
          state.selectedIds.add(cardId);
        }
        updateSelectionUI();
        dom.playBtn.click();
        return;
      }

      if (!moved && !state.roundOver) {
        if (state.selectedIds.has(cardId)) state.selectedIds.delete(cardId);
        else state.selectedIds.add(cardId);
        haptic(8);
        dom.actionErrorText.textContent = "";
        dom.actionErrorText.className = "text-[11px] sm:text-xs text-center text-emerald-100/80 min-h-[18px]";
        updateSelectionUI();
      }
    };

    slot.addEventListener("pointerdown", onDown);
    slot.addEventListener("pointermove", onMove);
    slot.addEventListener("pointerup", onUp);
    slot.addEventListener("pointercancel", onUp);
  });

  updateSelectionUI();
}

function updateActionButtons() {
  const isMyTurn = !state.roundOver && state.turn === 0 && !state.busy;
  const hasSelection = state.selectedIds.size > 0;
  dom.clearSelectBtn.disabled = !hasSelection || state.roundOver;
  dom.hintBtn.disabled = !isMyTurn;
  dom.passBtn.disabled = !isMyTurn || !state.currentTrick;
  dom.playBtn.disabled = !isMyTurn || !hasSelection;
  dom.playingActions.hidden = state.roundOver;
  dom.roundEndActions.hidden = !state.roundOver;
}

function setActionError(msg, isWarning = true) {
  dom.actionErrorText.textContent = msg;
  dom.actionErrorText.className = isWarning
    ? "text-[11px] sm:text-xs text-center text-rose-300 font-bold min-h-[18px]"
    : "text-[11px] sm:text-xs text-center text-emerald-200 font-semibold min-h-[18px]";
}

function renderAll() {
  updateStatsStrip();
  renderBotSeats();
  renderTrickArea();
  renderHumanHand();
  updateActionButtons();
}

/* ===========================
 * Game Flow
 * =========================== */

function clearBotTimer() {
  if (state.botTimer) {
    clearTimeout(state.botTimer);
    state.botTimer = null;
  }
}

function startRound(isFullReset = false) {
  clearBotTimer();
  dom.resultModal.hidden = true;
  if (isFullReset) {
    state.roundNumber = 0;
    state.lastWinnerId = null;
    state.logs = [];
  }
  state.roundNumber += 1;
  state.roundOver = false;
  state.busy = false;
  state.currentTrick = null;
  state.trickHistory = [];
  state.showingFaceDown = false;
  state.selectedIds.clear();

  const deck = shuffleCards(createDeck());
  state.players = [
    { id: 0, name: state.humanName, isHuman: true, hand: [], passed: false, thoi2: false },
    { id: 1, name: BOT_NAMES[0], isHuman: false, hand: [], passed: false, thoi2: false },
    { id: 2, name: BOT_NAMES[1], isHuman: false, hand: [], passed: false, thoi2: false },
    { id: 3, name: BOT_NAMES[2], isHuman: false, hand: [], passed: false, thoi2: false },
  ];

  for (let i = 0; i < 52; i++) {
    state.players[i % 4].hand.push(deck[i]);
  }
  for (const p of state.players) {
    p.hand = sortTlCards(p.hand);
  }

  // Round 1 starts with 3♠
  if (state.roundNumber === 1 || state.lastWinnerId === null) {
    const holder = state.players.find((p) =>
      p.hand.some((c) => c.rank === 3 && c.suit === "spade")
    );
    state.turn = holder ? holder.id : 0;
    state.isFirstPlayOfRound = true;
    state.mustInclude3S = true;
    dom.statusHeadline.textContent = `Ván ${state.roundNumber} bắt đầu!`;
    dom.statusSubtext.textContent = `${state.players[state.turn].name} cầm 3♠ đi trước.`;
    addLog(`--- Ván #${state.roundNumber}: ${state.players[state.turn].name} cầm 3♠ đi trước ---`, "win");
  } else {
    state.turn = state.lastWinnerId;
    state.isFirstPlayOfRound = false;
    state.mustInclude3S = false;
    dom.statusHeadline.textContent = `Ván ${state.roundNumber} bắt đầu!`;
    dom.statusSubtext.textContent = `${state.players[state.turn].name} thắng ván trước nên đi trước tự do.`;
    addLog(`--- Ván #${state.roundNumber}: ${state.players[state.turn].name} đi trước tự do ---`, "win");
  }

  setActionError(
    state.turn === 0
      ? state.mustInclude3S
        ? "Bạn cầm 3♠! Hãy chọn bộ bài có chứa 3♠ để mở ván."
        : "Đến lượt bạn! Đánh tự do."
      : `Đang chờ ${state.players[state.turn].name} đi trước...`,
    false
  );

  renderAll();
  animateEntrance("#humanHand .playing-card", { y: 18, stagger: 0.025, duration: 0.3 });

  if (state.turn !== 0) scheduleBotTurn();
}

function nextActivePlayerFrom(startId) {
  for (let step = 1; step <= 4; step++) {
    const id = (startId + step) % 4;
    const p = state.players[id];
    if (p.hand.length > 0 && !p.passed) return id;
  }
  return startId;
}

function resetTrickTo(newLeaderId) {
  const hadTrick = state.trickHistory.length > 0;
  state.currentTrick = null;
  state.trickHistory = [];
  state.showingFaceDown = hadTrick;
  for (const p of state.players) p.passed = false;
  state.turn = newLeaderId;
  const leader = state.players[newLeaderId];
  dom.statusHeadline.textContent = `${leader.name} nắm cái (vòng mới)`;
  dom.statusSubtext.textContent = "Mọi người đã bỏ lượt — úp bài, bắt đầu vòng mới.";
  addLog(`Vòng mới: ${leader.name} đánh tự do.`, "normal");

  if (hadTrick) {
    setTimeout(() => {
      if (state.showingFaceDown && !state.currentTrick) {
        state.showingFaceDown = false;
        renderTrickArea();
      }
    }, 950);
  }

  // Deadlock guard: if leader literally only holds 2(s), declare thối 2
  if (leader.hand.length > 0 && leader.hand.every((c) => c.rank === 2)) {
    leader.thoi2 = true;
    showFxToast(`${leader.name} bị thối 2!`, "rose");
    addLog(`${leader.name} chỉ còn lá 2 — bị xử thua thối 2!`, "pass");
    endRound(pickNonThoiWinner(leader.id), `${leader.name} bị thối 2 (còn mỗi 2 cuối cùng)!`);
    return true;
  }
  return false;
}

function pickNonThoiWinner(excludedId) {
  const candidates = state.players
    .filter((p) => p.id !== excludedId)
    .sort((a, b) => a.hand.length - b.hand.length);
  return candidates[0];
}

function executePlay(playerId, combo) {
  const player = state.players[playerId];
  const prevTrick = state.currentTrick;
  const beatInfo = canBeat(combo, prevTrick ? prevTrick.combo : null);

  // Remove cards from hand
  const usedIds = new Set(combo.cards.map((c) => c.id));
  player.hand = player.hand.filter((c) => !usedIds.has(c.id));

  state.showingFaceDown = false;
  const rot = Math.round((Math.random() * 14 - 7) * 10) / 10;
  const dx = Math.round(Math.random() * 18 - 9);
  const dy = Math.round(Math.random() * 10 - 5);
  state.trickHistory.push({ cards: combo.cards, rot, dx, dy });

  state.currentTrick = {
    owner: playerId,
    combo,
    cards: combo.cards,
  };
  state.isFirstPlayOfRound = false;
  state.mustInclude3S = false;
  state.selectedIds.clear();

  if (beatInfo.isChop) {
    playSfx("capture");
    showFxToast(`CHẶT! ${player.name} đánh ${comboDisplayName(combo)}!`, "gold");
    addLog(`${player.name} CHẶT bằng ${comboDisplayName(combo)} (${cardsText(combo.cards)})!`, "chop");
  } else {
    playSfx("place");
    addLog(`${player.name} đánh ${comboDisplayName(combo)} (${cardsText(combo.cards)}).`, "play");
  }

  dom.statusHeadline.textContent = `${player.name} đánh ${comboDisplayName(combo)}`;
  dom.statusSubtext.textContent = `Còn ${player.hand.length} lá trên tay.`;

  // Check win
  if (player.hand.length === 0) {
    endRound(player, `${player.name} đã hết bài và về nhất!`);
    return;
  }

  // Advance turn
  const nextId = nextActivePlayerFrom(playerId);
  if (nextId === playerId) {
    // Everyone else already passed
    if (resetTrickTo(playerId)) return;
  } else {
    state.turn = nextId;
  }

  // Only re-render human hand when human ACTUALLY played cards (prevents flickering on bot turns)
  if (playerId === 0) {
    renderAll();
  } else {
    updateStatsStrip();
    renderBotSeats();
    renderTrickArea();
    updateHumanSeatHeader();
    updateActionButtons();
  }
  if (state.turn === 0) {
    setActionError("Đến lượt bạn!", false);
  } else {
    scheduleBotTurn();
  }
}

function executePass(playerId) {
  const player = state.players[playerId];
  player.passed = true;
  playSfx("click");
  addLog(`${player.name} bỏ lượt.`, "pass");

  const active = state.players.filter((p) => p.hand.length > 0 && !p.passed);
  if (active.length <= 1) {
    const newLeader = state.currentTrick ? state.currentTrick.owner : active[0]?.id ?? 0;
    if (resetTrickTo(newLeader)) return;
  } else {
    state.turn = nextActivePlayerFrom(playerId);
  }

  updateStatsStrip();
  renderBotSeats();
  renderTrickArea();
  updateHumanSeatHeader();
  updateActionButtons();
  if (state.turn === 0) {
    setActionError(state.currentTrick ? "Đến lượt bạn! Chọn bài chặn hoặc bỏ lượt." : "Vòng mới — Đánh tự do!", false);
  } else {
    scheduleBotTurn();
  }
}

function scheduleBotTurn() {
  clearBotTimer();
  const botId = state.turn;
  if (state.roundOver || botId === 0) return;
  state.busy = true;
  updateActionButtons();

  const delay = 620 + Math.floor(Math.random() * 520);
  state.botTimer = setTimeout(() => {
    state.botTimer = null;
    state.busy = false;
    if (state.roundOver || state.turn !== botId) return;

    const bot = state.players[botId];
    const target = state.currentTrick ? state.currentTrick.combo : null;
    const move = pickBestMove(bot.hand, target, state.mustInclude3S, state.aiLevel, state);

    if (!move) {
      if (!target) {
        // Forced lead when only 2s remain
        bot.thoi2 = true;
        showFxToast(`${bot.name} bị thối 2!`, "rose");
        addLog(`${bot.name} không thể đánh hợp lệ vì chỉ còn lá 2 — bị thối 2!`, "pass");
        endRound(pickNonThoiWinner(bot.id), `${bot.name} bị thối 2!`);
        return;
      }
      executePass(botId);
    } else {
      executePlay(botId, move);
    }
  }, delay);
}

function endRound(winner, reasonText) {
  clearBotTimer();
  state.roundOver = true;
  state.busy = false;
  state.lastWinnerId = winner.id;
  state.selectedIds.clear();

  const humanWon = winner.id === 0;
  if (humanWon) {
    state.wins += 1;
    playSfx("win");
    launchConfetti({ count: 95 });
    recordGameResult(GAME_ID, "win", 100);
  } else {
    state.losses += 1;
    playSfx("lose");
    recordGameResult(GAME_ID, "loss", 0);
  }

  dom.statusHeadline.textContent = humanWon ? "🏆 Bạn đã về nhất!" : `${winner.name} về nhất!`;
  dom.statusSubtext.textContent = reasonText;
  addLog(`KẾT THÚC VÁN #${state.roundNumber}: ${reasonText}`, "win");

  // Render modal standings
  const ranked = [...state.players].sort((a, b) => {
    if (a.id === winner.id) return -1;
    if (b.id === winner.id) return 1;
    if (a.thoi2 !== b.thoi2) return a.thoi2 ? 1 : -1;
    return a.hand.length - b.hand.length;
  });

  dom.resultEmoji.textContent = humanWon ? "🏆" : "🃏";
  dom.resultTitle.textContent = humanWon ? "CHIẾN THẮNG!" : "THUA VÁN NÀY";
  dom.resultSubtitle.textContent = reasonText;
  dom.resultStandings.innerHTML = ranked
    .map((p, idx) => {
      const twos = p.hand.filter((c) => c.rank === 2).length;
      const thoiBadge = p.thoi2 || (p.hand.length > 0 && twos > 0)
        ? `<span class="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-300 text-[10px] font-bold">Thối ${twos > 0 ? twos + " con 2" : "2"}</span>`
        : "";
      const highlight = idx === 0
        ? "bg-emerald-500/15 border-emerald-400/60 text-emerald-200"
        : "bg-dark-surface-container border-gold/25 text-dark-on-surface";
      return `
        <div class="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${highlight}">
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-mono font-extrabold text-gold">#${idx + 1}</span>
            <span class="font-display font-bold truncate">${escapeHtml(p.name)}</span>
            ${thoiBadge}
          </div>
          <span class="font-mono text-xs font-bold shrink-0">${p.hand.length === 0 ? "Hết bài" : `Còn ${p.hand.length} lá`}</span>
        </div>
      `;
    })
    .join("");

  renderAll();
  dom.resultModal.hidden = false;
}

/* ===========================
 * Human Actions
 * =========================== */

function handleHumanPlay() {
  if (state.roundOver || state.turn !== 0 || state.busy) return;
  const human = state.players[0];
  const selectedCards = human.hand.filter((c) => state.selectedIds.has(c.id));

  if (selectedCards.length === 0) {
    setActionError("Hãy chọn các lá bài muốn đánh.");
    return;
  }

  const combo = classifyCombo(selectedCards);
  if (!combo) {
    const msg = explainsInvalidSelection(selectedCards);
    setActionError(msg);
    playSfx("alert");
    showFxToast(msg, "rose");
    return;
  }

  // Must include 3♠ on round 1 opening
  if (state.mustInclude3S && !combo.cards.some((c) => c.rank === 3 && c.suit === "spade")) {
    const msg = "Lượt đầu tiên ván 1 bắt buộc phải có lá 3♠!";
    setActionError(msg);
    playSfx("alert");
    showFxToast(msg, "rose");
    return;
  }

  // Disallow ending the game with 2 as the very last card(s)
  if (isEndingWithTwo(human.hand, combo.cards)) {
    const msg = "Không được đánh 2 cuối cùng (thối 2)";
    setActionError(msg);
    playSfx("alert");
    showFxToast(msg, "rose");
    return;
  }

  // Check against current trick
  const target = state.currentTrick ? state.currentTrick.combo : null;
  const res = canBeat(combo, target);
  if (!res.ok) {
    setActionError(res.reason);
    playSfx("alert");
    return;
  }

  executePlay(0, combo);
}

function handleHumanPass() {
  if (state.roundOver || state.turn !== 0 || state.busy) return;
  if (!state.currentTrick) {
    setActionError("Đang là lượt đánh tự do, không thể bỏ lượt.");
    return;
  }
  state.selectedIds.clear();
  executePass(0);
}

function handleHint() {
  if (state.roundOver || state.turn !== 0 || state.busy) return;
  const human = state.players[0];
  const target = state.currentTrick ? state.currentTrick.combo : null;
  const suggestion = pickBestMove(human.hand, target, state.mustInclude3S, "hard", state);

  if (!suggestion) {
    state.selectedIds.clear();
    renderHumanHand();
    updateActionButtons();
    const msg = target
      ? "Không có bộ bài hợp lệ để chặn — bạn nên Bỏ lượt."
      : "Bạn chỉ còn lá 2 (thối 2).";
    setActionError(msg, true);
    showFxToast(msg, "rose");
    return;
  }

  state.selectedIds = new Set(suggestion.cards.map((c) => c.id));
  renderHumanHand();
  updateActionButtons();
  playSfx("click");
  const msg = `Gợi ý: ${comboDisplayName(suggestion)} (${cardsText(suggestion.cards)})`;
  setActionError(msg, false);
  showFxToast(msg, "emerald");
}

function bindEvents() {
  dom.playBtn.addEventListener("click", handleHumanPlay);
  dom.passBtn.addEventListener("click", handleHumanPass);
  dom.hintBtn.addEventListener("click", handleHint);
  dom.clearSelectBtn.addEventListener("click", () => {
    state.selectedIds.clear();
    renderHumanHand();
    updateActionButtons();
  });

  dom.restartBtn.addEventListener("click", () => startRound(true));
  dom.nextRoundBtn.addEventListener("click", () => startRound(false));
  dom.modalNextRoundBtn.addEventListener("click", () => startRound(false));
  dom.closeResultBtn.addEventListener("click", () => {
    dom.resultModal.hidden = true;
  });

  // AI difficulty selector
  document.querySelectorAll("[data-ai]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-ai]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.aiLevel = btn.dataset.ai;
      showFxToast(`Đã chuyển AI: ${btn.textContent}`, "gold");
      playSfx("click");
    });
  });

  // Rules modal
  const openRules = () => (dom.rulesModal.hidden = false);
  const closeRules = () => (dom.rulesModal.hidden = true);
  dom.rulesBtn.addEventListener("click", openRules);
  dom.closeRulesBtn.addEventListener("click", closeRules);
  dom.closeRulesFooterBtn.addEventListener("click", closeRules);
  dom.rulesModal.addEventListener("click", (e) => {
    if (e.target === dom.rulesModal) closeRules();
  });
  dom.resultModal.addEventListener("click", (e) => {
    if (e.target === dom.resultModal) dom.resultModal.hidden = true;
  });
}

async function init() {
  cacheDom();
  bindEvents();
  const me = await mountVipShell("lobby");
  if (me && me.username) {
    state.humanName = me.username;
    dom.humanSeatName.textContent = me.username;
  }
  startRound(true);
}

init();

// ZingPlay round "Xếp" button toggles Rank Sort <-> Groups First
let tlmbGroupSort = false;
document.addEventListener("hv:sort-hand", () => {
  const me = state.players[0];
  if (!me || !me.hand.length) return;
  tlmbGroupSort = !tlmbGroupSort;
  if (tlmbGroupSort) {
    const counts = new Map();
    for (const c of me.hand) counts.set(c.rank, (counts.get(c.rank) || 0) + 1);
    me.hand = sortTlCards(me.hand).sort((a, b) => {
      const ca = counts.get(a.rank) || 0;
      const cb = counts.get(b.rank) || 0;
      if (ca !== cb) return cb - ca;
      return compareTlCard(a, b);
    });
    window.showArenaCallout?.("Xếp theo Bộ");
  } else {
    me.hand = sortTlCards(me.hand);
    window.showArenaCallout?.("Xếp tăng dần");
  }
  playSfx("click");
  renderHumanHand();
});
