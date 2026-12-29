import { createDeck, renderCardHtml, shuffleCards } from "/shared/card-ui.js";
import { compareTlCard } from "/shared/card-rules.js";
import {
  canBeat,
  cardText,
  comboLabel,
  detectCombo,
  findAllCombos,
  formatXu,
  getPlayableMoves,
  rankName,
  sortHand,
} from "./rules.js";
import { chooseBestMove, shouldBotCallSam } from "./ai.js";
import {
  animateEntrance,
  haptic,
  launchConfetti,
  playSfx,
  recordGameResult,
  showFxToast,
} from "/shared/game-fx.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";

const STARTING_CHIPS = 50000;
const POINT_UNIT = 500;
const SAM_TIMER_SECONDS = 10;

const RULE_MODES = {
  traditional: {
    id: "traditional",
    label: "Truyền thống",
    hint: "Mức lá: 500 xu/lá • Thối 2: +10 lá • Cóng: 15 lá",
    thoiTwoCards: 10,
    congCards: 15,
    samCards: 20,
    chopTwoImmediate: false,
  },
  "winner-takes-all": {
    id: "winner-takes-all",
    label: "Nhất ăn tất",
    hint: "Thắng trọn: 10 lá/người • Thối 2: +5 lá • Cóng: 15 lá",
    fixedLossCards: 10,
    thoiTwoCards: 5,
    congCards: 15,
    samCards: 20,
    chopTwoImmediate: false,
  },
  "count-cards": {
    id: "count-cards",
    label: "Đếm lá",
    hint: "Đếm sát lá: 500 xu/lá • Chặt 2 ăn nóng: +10 lá • Thối 2: +5 lá",
    thoiTwoCards: 5,
    congCards: 15,
    samCards: 20,
    chopTwoImmediate: true,
    chopTwoCards: 10,
  },
};

const BOT_PROFILES = [
  { id: 1, name: "Minh Anh", avatar: "🦊" },
  { id: 2, name: "Hoàng Nam", avatar: "🦅" },
  { id: 3, name: "Bảo Ngọc", avatar: "🐉" },
];

const els = {
  aiBtns: () => Array.from(document.querySelectorAll("[data-ai]")),
  ruleBtns: () => Array.from(document.querySelectorAll("[data-rule]")),
  activeRuleHint: document.getElementById("activeRuleHint"),
  rulesBtn: document.getElementById("rulesBtn"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
  resetBtn: document.getElementById("resetBtn"),

  humanChipsStat: document.getElementById("humanChipsStat"),
  turnStat: document.getElementById("turnStat"),
  handNumberStat: document.getElementById("handNumberStat"),
  recordStat: document.getElementById("recordStat"),

  botSeatsGrid: document.getElementById("botSeatsGrid"),
  tableComboBadge: document.getElementById("tableComboBadge"),
  samCallerBadge: document.getElementById("samCallerBadge"),
  centerCardsRow: document.getElementById("centerCardsRow"),
  statusHeadline: document.getElementById("statusHeadline"),
  statusSubtext: document.getElementById("statusSubtext"),

  samPhaseBar: document.getElementById("samPhaseBar"),
  samTimerText: document.getElementById("samTimerText"),
  samTimerFill: document.getElementById("samTimerFill"),
  callSamBtn: document.getElementById("callSamBtn"),
  skipSamBtn: document.getElementById("skipSamBtn"),

  humanSeatPanel: document.getElementById("humanSeatPanel"),
  humanSeatName: document.getElementById("humanSeatName"),
  humanCountBadge: document.getElementById("humanCountBadge"),
  humanOneCardBadge: document.getElementById("humanOneCardBadge"),
  humanStatusBadge: document.getElementById("humanStatusBadge"),
  selectedComboPreview: document.getElementById("selectedComboPreview"),
  humanCardsRow: document.getElementById("humanCardsRow"),

  dealBtn: document.getElementById("dealBtn"),
  hintBtn: document.getElementById("hintBtn"),
  playBtn: document.getElementById("playBtn"),
  passBtn: document.getElementById("passBtn"),
  clearSelBtn: document.getElementById("clearSelBtn"),

  roundResultPanel: document.getElementById("roundResultPanel"),
  roundResultTitle: document.getElementById("roundResultTitle"),
  roundResultBody: document.getElementById("roundResultBody"),
  nextRoundBtn: document.getElementById("nextRoundBtn"),

  roundLogList: document.getElementById("roundLogList"),
  logCountBadge: document.getElementById("logCountBadge"),
};

const state = {
  aiLevel: "medium",
  ruleMode: "traditional",
  phase: "idle", // idle | sam | playing | ended
  handNumber: 0,
  wins: 0,
  losses: 0,
  players: [],
  selectedIds: new Set(),
  turn: 0,
  leadPlayer: 0,
  lastWinner: 0,
  currentTrick: null, // { owner, cards, combo }
  trickHistory: [],
  showingFaceDown: false,
  passed: new Set(),
  samCaller: -1,
  samTimerId: null,
  samRemainingMs: 0,
  botTimerId: null,
  logs: [],
  roundDelta: [0, 0, 0, 0],
};

function addLog(text, kind = "") {
  state.logs.unshift({ text, kind, time: new Date().toLocaleTimeString("vi-VN", { hour12: false }) });
  if (state.logs.length > 60) state.logs.pop();
  renderLogs();
}

function clearTimers() {
  if (state.samTimerId) {
    clearInterval(state.samTimerId);
    state.samTimerId = null;
  }
  if (state.botTimerId) {
    clearTimeout(state.botTimerId);
    state.botTimerId = null;
  }
}

function initPlayers(humanName = "Bạn") {
  state.players = [
    { id: 0, name: humanName, avatar: "👑", isHuman: true, chips: STARTING_CHIPS, hand: [], playedCount: 0, oneCardWarned: false },
    ...BOT_PROFILES.map((b) => ({
      id: b.id,
      name: b.name,
      avatar: b.avatar,
      isHuman: false,
      chips: STARTING_CHIPS,
      hand: [],
      playedCount: 0,
      oneCardWarned: false,
    })),
  ];
}

function findNextActivePlayer(fromIdx) {
  for (let step = 1; step <= 4; step++) {
    const idx = (fromIdx + step) % 4;
    if (!state.passed.has(idx) && state.players[idx].hand.length > 0) {
      return idx;
    }
  }
  return fromIdx;
}

function findLowestCardPlayer() {
  let bestPlayer = 0;
  let bestCard = null;
  for (const p of state.players) {
    for (const c of p.hand) {
      if (!bestCard || compareTlCard(c, bestCard) < 0) {
        bestCard = c;
        bestPlayer = p.id;
      }
    }
  }
  return bestPlayer;
}

function startNewRound() {
  clearTimers();
  state.handNumber += 1;
  state.phase = "sam";
  state.selectedIds.clear();
  state.currentTrick = null;
  state.passed.clear();
  state.samCaller = -1;
  state.roundDelta = [0, 0, 0, 0];
  els.roundResultPanel.hidden = true;

  const deck = shuffleCards(createDeck());
  for (let i = 0; i < 4; i++) {
    const p = state.players[i];
    p.hand = sortHand(deck.slice(i * 10, i * 10 + 10));
    p.playedCount = 0;
    p.oneCardWarned = false;
  }

  playSfx("roll");
  addLog(`--- Bắt đầu Ván #${state.handNumber} (${RULE_MODES[state.ruleMode].label}) ---`, "sam");
  setStatus("Giai đoạn Báo Sâm", "Bạn có 10 giây để chọn Báo Sâm (Xin làng) hoặc Không báo.");
  startSamPhase();
  renderAll();
  animateEntrance("#humanCardsRow .playing-card", { y: 18, stagger: 0.03 });
}

function startSamPhase() {
  state.samRemainingMs = SAM_TIMER_SECONDS * 1000;
  els.samPhaseBar.hidden = false;
  updateSamTimerUI();

  state.samTimerId = setInterval(() => {
    state.samRemainingMs -= 100;
    if (state.samRemainingMs <= 0) {
      state.samRemainingMs = 0;
      finishSamPhase(false);
    }
    updateSamTimerUI();
  }, 100);
}

function updateSamTimerUI() {
  const secs = Math.ceil(state.samRemainingMs / 1000);
  els.samTimerText.textContent = `${secs}s`;
  els.samTimerFill.style.width = `${Math.max(0, (state.samRemainingMs / (SAM_TIMER_SECONDS * 1000)) * 100)}%`;
}

function finishSamPhase(humanCalled) {
  if (state.phase !== "sam") return;
  if (state.samTimerId) {
    clearInterval(state.samTimerId);
    state.samTimerId = null;
  }
  els.samPhaseBar.hidden = true;

  if (humanCalled) {
    state.samCaller = 0;
    addLog("🔥 Bạn đã BÁO SÂM (Xin làng)!", "sam");
    showFxToast("Bạn BÁO SÂM! Cố về hết 10 lá!", "gold");
    playSfx("score");
  } else {
    // Check if any bot calls Sâm
    for (let i = 1; i < 4; i++) {
      if (shouldBotCallSam(state.players[i].hand, state.aiLevel)) {
        state.samCaller = i;
        addLog(`🔥 ${state.players[i].name} đã BÁO SÂM (Xin làng)!`, "sam");
        showFxToast(`${state.players[i].name} BÁO SÂM! Hãy chặn!`, "rose");
        playSfx("alert");
        break;
      }
    }
  }

  state.phase = "playing";
  if (state.samCaller >= 0) {
    state.turn = state.samCaller;
    state.leadPlayer = state.samCaller;
    setStatus(
      `${state.players[state.samCaller].name} đang Báo Sâm`,
      "Nếu bị chặn bất kỳ lượt nào sẽ phải Đền Sâm!"
    );
  } else {
    const starter = state.handNumber === 1 ? findLowestCardPlayer() : state.lastWinner;
    state.turn = starter;
    state.leadPlayer = starter;
    setStatus(
      `Lượt của ${state.players[starter].name}`,
      starter === 0 ? "Hãy chọn bộ bài và bấm Đánh bài." : `${state.players[starter].name} được đi trước.`
    );
  }

  renderAll();
  if (!state.players[state.turn].isHuman) {
    scheduleBotTurn();
  }
}

function playCards(playerIdx, cards, combo) {
  const player = state.players[playerIdx];
  const prevTrick = state.currentTrick;

  // Check if a Sâm caller gets blocked!
  if (state.samCaller >= 0 && playerIdx !== state.samCaller && prevTrick && prevTrick.owner === state.samCaller) {
    removeCardsFromHand(player, cards);
    state.currentTrick = { owner: playerIdx, cards, combo };
    addLog(`💥 ${player.name} đã CHẶN SÂM của ${state.players[state.samCaller].name} bằng ${comboLabel(combo)}!`, "warn");
    showFxToast(`CHẶN SÂM! ${state.players[state.samCaller].name} ĐỀN SÂM!`, "emerald");
    playSfx("capture");
    endRoundDenSam(state.samCaller, playerIdx);
    return;
  }

  // Handle Chặt 2 immediate bonus in Đếm lá mode
  const cfg = RULE_MODES[state.ruleMode];
  if (prevTrick && combo.type === "quad" && prevTrick.combo.type === "single" && prevTrick.combo.rank === 2) {
    playSfx("capture");
    showFxToast(`${player.name} CHẶT 2 bằng Tứ quý!`, "gold");
    addLog(`💥 ${player.name} dùng ${comboLabel(combo)} chặt lá 2 của ${state.players[prevTrick.owner].name}!`, "warn");
    if (cfg.chopTwoImmediate) {
      const fine = cfg.chopTwoCards * POINT_UNIT;
      player.chips += fine;
      state.players[prevTrick.owner].chips -= fine;
      state.roundDelta[playerIdx] += fine;
      state.roundDelta[prevTrick.owner] -= fine;
      addLog(`⚡ Chặt 2 ăn nóng: ${player.name} +${formatXu(fine)} xu từ ${state.players[prevTrick.owner].name}.`, "win");
    }
  } else {
    playSfx("place");
  }

  removeCardsFromHand(player, cards);
  player.playedCount += cards.length;
  state.showingFaceDown = false;
  state.currentTrick = { owner: playerIdx, cards, combo };
  const rot = Math.round((Math.random() * 14 - 7) * 10) / 10;
  const dx = Math.round(Math.random() * 18 - 9);
  const dy = Math.round(Math.random() * 10 - 5);
  state.trickHistory.push({ cards, rot, dx, dy });
  state.selectedIds.clear();

  addLog(`${player.name} đánh ${comboLabel(combo)} (${cards.map(cardText).join(" ")})`);

  // Check Báo 1 lá warning
  if (player.hand.length === 1 && !player.oneCardWarned) {
    player.oneCardWarned = true;
    playSfx("alert");
    showFxToast(`⚠️ ${player.name} BÁO 1 LÁ!`, "rose");
    addLog(`⚠️ ${player.name} BÁO 1 LÁ!`, "warn");
  }

  // Check win
  if (player.hand.length === 0) {
    endRoundWinner(playerIdx);
    return;
  }

  advanceTurnAfterAction(playerIdx);
}

function removeCardsFromHand(player, cardsToRemove) {
  const rmIds = new Set(cardsToRemove.map((c) => c.id));
  player.hand = player.hand.filter((c) => !rmIds.has(c.id));
}

function passTurn(playerIdx) {
  const player = state.players[playerIdx];
  state.passed.add(playerIdx);
  addLog(`${player.name} bỏ lượt.`);
  playSfx("click");
  advanceTurnAfterAction(playerIdx);
}

function advanceTurnAfterAction(lastIdx) {
  const nextIdx = findNextActivePlayer(lastIdx);

  // If everyone else passed and control returns to trick owner -> new trick!
  if (state.currentTrick && nextIdx === state.currentTrick.owner) {
    const owner = state.currentTrick.owner;
    const hadTrick = state.trickHistory.length > 0;
    state.currentTrick = null;
    state.trickHistory = [];
    state.showingFaceDown = hadTrick;
    state.passed.clear();
    state.turn = owner;
    state.leadPlayer = owner;
    setStatus(
      `Vòng mới — ${state.players[owner].name} đi trước`,
      owner === 0 ? "Tất cả đã bỏ lượt. Úp bài, bắt đầu vòng mới." : `${state.players[owner].name} thắng vòng và đánh tiếp.`
    );
    if (hadTrick) {
      setTimeout(() => {
        if (state.showingFaceDown && !state.currentTrick) {
          state.showingFaceDown = false;
          renderCenter();
        }
      }, 950);
    }
  } else {
    state.turn = nextIdx;
    const p = state.players[nextIdx];
    setStatus(
      `Lượt của ${p.name}`,
      p.isHuman
        ? state.currentTrick
          ? `Chọn bài chặn ${comboLabel(state.currentTrick.combo)} hoặc Bỏ lượt.`
          : "Chọn bộ bài để đi trước."
        : "Đang suy nghĩ..."
    );
  }

  if (lastIdx === 0) {
    renderAll();
  } else {
    renderStats();
    renderBots();
    renderCenter();
    updateHumanSelectionUI();
  }
  if (state.phase === "playing" && !state.players[state.turn].isHuman) {
    scheduleBotTurn();
  }
}

function scheduleBotTurn() {
  if (state.botTimerId) clearTimeout(state.botTimerId);
  const delay = state.aiLevel === "easy" ? 550 : state.aiLevel === "medium" ? 750 : 880;
  state.botTimerId = setTimeout(() => {
    if (state.phase !== "playing") return;
    const idx = state.turn;
    if (state.players[idx].isHuman) return;

    const move = chooseBestMove(idx, state, findNextActivePlayer);
    if (move) {
      playCards(idx, move.cards, move.combo);
    } else if (state.currentTrick) {
      passTurn(idx);
    } else {
      // Fallback safeguard: play lowest single card
      const p = state.players[idx];
      const c = p.hand[0];
      playCards(idx, [c], detectCombo([c]));
    }
  }, delay);
}

function endRoundDenSam(callerIdx, blockerIdx) {
  clearTimers();
  state.phase = "ended";
  state.lastWinner = blockerIdx;
  const cfg = RULE_MODES[state.ruleMode];
  const penalty = cfg.samCards * 3 * POINT_UNIT;

  state.players[callerIdx].chips -= penalty;
  state.players[blockerIdx].chips += penalty;
  state.roundDelta[callerIdx] -= penalty;
  state.roundDelta[blockerIdx] += penalty;

  const humanWon = blockerIdx === 0;
  if (humanWon) {
    state.wins += 1;
    launchConfetti({ count: 95 });
    playSfx("win");
    recordGameResult("sam-loc", "win", penalty);
  } else {
    if (callerIdx === 0) {
      state.losses += 1;
      playSfx("lose");
      recordGameResult("sam-loc", "loss", -penalty);
    } else {
      playSfx("score");
    }
  }

  addLog(`🏁 ${state.players[callerIdx].name} ĐỀN SÂM ${formatXu(penalty)} xu cho ${state.players[blockerIdx].name}!`, "warn");
  showRoundSummary(`${state.players[blockerIdx].name} chặn Sâm thành công! (${state.players[callerIdx].name} Đền Sâm)`, blockerIdx);
  renderAll();
}

function endRoundWinner(winnerIdx) {
  clearTimers();
  state.phase = "ended";
  state.lastWinner = winnerIdx;
  const cfg = RULE_MODES[state.ruleMode];
  const isSamWin = state.samCaller === winnerIdx;

  let totalGain = 0;
  for (let i = 0; i < 4; i++) {
    if (i === winnerIdx) continue;
    const loser = state.players[i];
    let cardsOwed = 0;
    const notes = [];

    if (isSamWin) {
      cardsOwed = cfg.samCards;
      notes.push("Thắng Sâm");
    } else if (loser.playedCount === 0 && loser.hand.length === 10) {
      cardsOwed = cfg.congCards;
      notes.push("Cóng");
    } else if (cfg.fixedLossCards) {
      cardsOwed = cfg.fixedLossCards;
    } else {
      cardsOwed = loser.hand.length;
    }

    // Thối 2 penalty (applies if loser still holds any 2)
    const twosLeft = loser.hand.filter((c) => c.rank === 2).length;
    if (twosLeft > 0 && !isSamWin) {
      cardsOwed += twosLeft * cfg.thoiTwoCards;
      notes.push(`Thối ${twosLeft} con 2`);
    }

    const amount = cardsOwed * POINT_UNIT;
    loser.chips -= amount;
    state.roundDelta[i] -= amount;
    totalGain += amount;

    const noteStr = notes.length ? ` (${notes.join(", ")})` : "";
    addLog(`${loser.name} còn ${loser.hand.length} lá${noteStr}: -${formatXu(amount)} xu.`);
  }

  state.players[winnerIdx].chips += totalGain;
  state.roundDelta[winnerIdx] += totalGain;

  if (winnerIdx === 0) {
    state.wins += 1;
    launchConfetti({ count: isSamWin ? 130 : 85 });
    playSfx("win");
    recordGameResult("sam-loc", "win", totalGain);
    showFxToast(isSamWin ? "🏆 THẮNG SÂM! XUẤT SẮC!" : "🏆 BẠN ĐÃ VỀ NHẤT!", "gold");
  } else {
    state.losses += 1;
    playSfx("lose");
    recordGameResult("sam-loc", "loss", state.roundDelta[0]);
  }

  const title = isSamWin
    ? `🔥 ${state.players[winnerIdx].name} THẮNG SÂM (Xin làng)!`
    : `🏆 ${state.players[winnerIdx].name} về nhất!`;
  addLog(`${title} (+${formatXu(totalGain)} xu)`, "win");
  showRoundSummary(title, winnerIdx);
  renderAll();
}

function showRoundSummary(title, winnerIdx) {
  els.roundResultPanel.hidden = false;
  els.roundResultTitle.textContent = title;
  els.roundResultBody.innerHTML = state.players
    .map((p) => {
      const d = state.roundDelta[p.id];
      const deltaCls = d > 0 ? "text-emerald-300" : d < 0 ? "text-rose-300" : "text-dark-on-surface-variant";
      const sign = d > 0 ? "+" : "";
      const cardsLeftText = p.hand.length === 0 ? "Hết bài" : `${p.hand.length} lá`;
      return `
        <div class="rounded-xl px-3 py-2 bg-black/35 border ${p.id === winnerIdx ? "border-emerald-400/60" : "border-gold/25"} flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span>${p.avatar}</span>
            <span class="font-bold text-dark-on-surface truncate">${escapeHtml(p.name)}</span>
            <span class="text-[10px] text-dark-on-surface-variant font-mono">${cardsLeftText}</span>
          </div>
          <span class="font-mono font-extrabold ${deltaCls}">${sign}${formatXu(d)} xu</span>
        </div>
      `;
    })
    .join("");
}

function setStatus(headline, subtext) {
  els.statusHeadline.textContent = headline;
  els.statusSubtext.textContent = subtext;
}

function renderStats() {
  const me = state.players[0];
  els.humanChipsStat.textContent = formatXu(me.chips);
  els.handNumberStat.textContent = `Ván #${state.handNumber}`;
  els.recordStat.textContent = `${state.wins}T • ${state.losses}B`;
  els.activeRuleHint.textContent = RULE_MODES[state.ruleMode].hint;

  if (state.phase === "idle") {
    els.turnStat.textContent = "Sẵn sàng";
  } else if (state.phase === "sam") {
    els.turnStat.textContent = "Báo Sâm";
  } else if (state.phase === "ended") {
    els.turnStat.textContent = "Kết thúc";
  } else {
    els.turnStat.textContent = state.players[state.turn].name;
  }
}

function renderBots() {
  els.botSeatsGrid.innerHTML = state.players
    .slice(1)
    .map((bot) => {
      const isActive = state.phase === "playing" && state.turn === bot.id;
      const isPassed = state.passed.has(bot.id);
      const isWinner = state.phase === "ended" && bot.id === state.lastWinner;
      const oneCard = state.phase === "playing" && bot.hand.length === 1;
      const isSam = state.samCaller === bot.id;

      const cardBacks =
        state.phase === "ended"
          ? bot.hand
              .slice(0, 10)
              .map((c) => renderCardHtml(c, { size: "sm", extraClass: "scale-90 -ml-3 first:ml-0" }))
              .join("")
          : Array.from({ length: Math.min(bot.hand.length, 6) })
              .map(() => `<span class="inline-block w-5 h-7 rounded-[4px] bg-gradient-to-br from-emerald-800 to-emerald-950 border border-gold/45 -ml-2.5 first:ml-0 shadow"></span>`)
              .join("");

      const statusBadge = isSam
        ? `<span class="px-1.5 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/70 text-[10px] font-bold text-amber-200">BÁO SÂM</span>`
        : oneCard
        ? `<span class="one-card-badge px-1.5 py-0.5 rounded-full bg-rose-500/25 border border-rose-400 text-[10px] font-extrabold text-rose-200 animate-pulse">BÁO 1 LÁ!</span>`
        : isPassed
        ? `<span class="px-1.5 py-0.5 rounded-full bg-black/50 border border-white/20 text-[10px] text-dark-on-surface-variant">Bỏ lượt</span>`
        : "";

      return `
        <div class="seat-panel rounded-xl p-3 space-y-2 ${isActive ? "active-turn" : ""} ${isPassed ? "passed-seat" : ""} ${isWinner ? "winner-seat" : ""}">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <div class="w-8 h-8 rounded-full bg-dark-surface-container border border-gold/40 grid place-items-center text-base shrink-0">
                ${bot.avatar}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-display font-bold text-xs sm:text-sm text-gold truncate">${escapeHtml(bot.name)}</span>
                </div>
                <div class="text-[10px] font-mono text-gold">${formatXu(bot.chips)} xu</div>
              </div>
            </div>
            ${statusBadge}
          </div>
          <div class="flex items-center justify-between gap-2 pt-0.5">
            <span class="bot-mini-card"></span>
            <span class="font-mono font-extrabold text-xs text-dark-on-surface shrink-0">${bot.hand.length} lá</span>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderCenter() {
  els.samCallerBadge.hidden = state.samCaller < 0;
  if (state.samCaller >= 0) {
    els.samCallerBadge.textContent = `🔥 ${state.players[state.samCaller].name} BÁO SÂM`;
  }

  if (state.showingFaceDown) {
    els.tableComboBadge.textContent = "Úp bài — vòng mới";
    els.centerCardsRow.innerHTML = `<div class="trick-facedown-pile" title="Lượt đã kết thúc — úp bài">
      <img src="/assets/cards/BACK.svg" alt="" />
      <img src="/assets/cards/BACK.svg" alt="" />
      <img src="/assets/cards/BACK.svg" alt="" />
    </div>`;
    return;
  }

  if (!state.currentTrick) {
    els.tableComboBadge.textContent = "Chưa có bài trên bàn";
    els.centerCardsRow.innerHTML = `<div class="text-xs text-emerald-100/65 italic">${
      state.phase === "idle"
        ? 'Bấm "Chia bài" để bắt đầu ván Sâm Lốc mới.'
        : "Bàn đang trống — người đến lượt được đánh bộ bất kỳ."
    }</div>`;
    return;
  }

  const owner = state.players[state.currentTrick.owner];
  els.tableComboBadge.textContent = `${owner.name}: ${comboLabel(state.currentTrick.combo)}`;
  const layers = state.trickHistory.slice(-4);
  els.centerCardsRow.innerHTML = `<div class="trick-stack">${layers
    .map((entry, idx) => {
      const isTop = idx === layers.length - 1;
      const dim = isTop ? "" : "opacity: 0.72; filter: brightness(0.76);";
      const cardsHtml = entry.cards.map((c) => renderCardHtml(c, { size: "md" })).join("");
      return `<div class="trick-stack-layer ${isTop ? "is-top" : ""}" style="--toss-rot:${entry.rot}deg; transform:translate(${entry.dx}px, ${entry.dy}px) rotate(${entry.rot}deg); z-index:${idx + 1}; ${dim}">
        <div class="card-overlap justify-center">${cardsHtml}</div>
      </div>`;
    })
    .join("")}</div>`;
}

function updateHumanSelectionUI() {
  const me = state.players[0];
  const isMyTurn = state.phase === "playing" && state.turn === 0;
  const isWinner = state.phase === "ended" && state.lastWinner === 0;

  els.humanSeatPanel.classList.toggle("active-turn", isMyTurn);
  els.humanSeatPanel.classList.toggle("winner-seat", isWinner);
  els.humanSeatName.textContent = me.name;
  els.humanCountBadge.textContent = `${me.hand.length} lá`;
  els.humanOneCardBadge.hidden = !(state.phase === "playing" && me.hand.length === 1);

  els.humanStatusBadge.textContent =
    state.phase === "idle"
      ? "Chờ chia"
      : state.phase === "sam"
      ? "Chờ Báo Sâm"
      : state.phase === "ended"
      ? isWinner
        ? "Về nhất!"
        : "Kết thúc ván"
      : isMyTurn
      ? "Tới lượt bạn"
      : state.passed.has(0)
      ? "Đã bỏ lượt"
      : "Chờ lượt";

  els.humanCardsRow.querySelectorAll("[data-card-id]").forEach((node) => {
    const id = Number(node.getAttribute("data-card-id"));
    node.classList.toggle("card-svg-selected", state.selectedIds.has(id));
  });

  const selectedCards = me.hand.filter((c) => state.selectedIds.has(c.id));
  const selectedCombo = selectedCards.length ? detectCombo(selectedCards) : null;
  const canPlaySelected =
    isMyTurn && selectedCombo && canBeat(selectedCombo, state.currentTrick ? state.currentTrick.combo : null);

  if (selectedCards.length === 0) {
    els.selectedComboPreview.textContent = "Đã chọn: 0 lá";
    els.selectedComboPreview.className = "px-2.5 py-0.5 rounded-full bg-dark-surface-dim border border-gold/25 text-dark-on-surface-variant font-bold";
  } else if (selectedCombo) {
    els.selectedComboPreview.textContent = `${comboLabel(selectedCombo)}${canPlaySelected ? " ✓" : " (nhỏ hơn)"}`;
    els.selectedComboPreview.className = canPlaySelected
      ? "px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 font-bold"
      : "px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 font-bold";
  } else {
    els.selectedComboPreview.textContent = `Đã chọn ${selectedCards.length} lá (chưa hợp lệ)`;
    els.selectedComboPreview.className = "px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-200 font-bold";
  }

  const showPlayControls = state.phase === "playing";
  els.dealBtn.hidden = state.phase === "playing" || state.phase === "sam";
  els.dealBtn.querySelector("span:last-child").textContent = state.handNumber === 0 ? "Chia bài" : "Ván mới";
  els.hintBtn.hidden = !showPlayControls;
  els.playBtn.hidden = !showPlayControls;
  els.passBtn.hidden = !showPlayControls;
  els.clearSelBtn.hidden = !showPlayControls || selectedCards.length === 0;

  els.hintBtn.disabled = !isMyTurn;
  els.playBtn.disabled = !canPlaySelected;
  els.passBtn.disabled = !isMyTurn || !state.currentTrick;

  els.hintBtn.classList.toggle("opacity-45", els.hintBtn.disabled);
  els.playBtn.classList.toggle("opacity-45", els.playBtn.disabled);
  els.passBtn.classList.toggle("opacity-45", els.passBtn.disabled);
}

function renderHuman() {
  const me = state.players[0];
  const isMyTurn = state.phase === "playing" && state.turn === 0;

  els.humanCardsRow.innerHTML = me.hand
    .map((c) => {
      const selected = state.selectedIds.has(c.id);
      const html = renderCardHtml(c, {
        size: "lg",
        selected,
        playable: isMyTurn || state.phase === "playing" || state.phase === "sam",
      });
      return html.replace('class="playing-card', `data-card-id="${c.id}" class="playing-card`);
    })
    .join("");

  updateHumanSelectionUI();
}

function renderLogs() {
  els.logCountBadge.textContent = `${state.logs.length} dòng`;
  if (state.logs.length === 0) {
    els.roundLogList.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có diễn biến nào.</div>`;
    return;
  }
  els.roundLogList.innerHTML = state.logs
    .map(
      (l) => `
      <div class="log-entry ${l.kind} py-1 leading-relaxed text-dark-on-surface-variant">
        <span class="font-mono text-[10px] text-gold/70 mr-1">${l.time}</span>
        <span>${escapeHtml(l.text)}</span>
      </div>
    `
    )
    .join("");
}

function renderAll() {
  renderStats();
  renderBots();
  renderCenter();
  renderHuman();
}

function bindEvents() {
  // AI difficulty pills
  els.aiBtns().forEach((btn) => {
    btn.addEventListener("click", () => {
      state.aiLevel = btn.dataset.ai;
      els.aiBtns().forEach((b) => b.classList.toggle("active", b === btn));
      playSfx("click");
      showFxToast(`Độ khó Bot: ${btn.textContent}`, "gold");
    });
  });

  // Rule mode pills
  els.ruleBtns().forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.rule;
      if (!RULE_MODES[next]) return;
      state.ruleMode = next;
      els.ruleBtns().forEach((b) => b.classList.toggle("active", b === btn));
      playSfx("click");
      showFxToast(`Chế độ: ${RULE_MODES[next].label}`, "emerald");
      renderStats();
    });
  });

  // Rules modal
  const openRules = () => { els.rulesModal.hidden = false; };
  const closeRules = () => { els.rulesModal.hidden = true; };
  els.rulesBtn.addEventListener("click", openRules);
  els.closeRulesBtn.addEventListener("click", closeRules);
  els.closeRulesFooterBtn.addEventListener("click", closeRules);
  els.rulesModal.addEventListener("click", (e) => {
    if (e.target === els.rulesModal) closeRules();
  });

  // Reset / Play again
  els.resetBtn.addEventListener("click", () => {
    clearTimers();
    const myName = state.players[0]?.name || "Bạn";
    state.handNumber = 0;
    state.wins = 0;
    state.losses = 0;
    state.logs = [];
    initPlayers(myName);
    startNewRound();
  });

  els.dealBtn.addEventListener("click", () => startNewRound());
  els.nextRoundBtn.addEventListener("click", () => startNewRound());

  // Báo Sâm controls
  els.callSamBtn.addEventListener("click", () => finishSamPhase(true));
  els.skipSamBtn.addEventListener("click", () => finishSamPhase(false));

  // Hand card click + swipe-up-to-play gesture (zero flicker, no DOM rebuild)
  let dragCard = null;
  let dragStartY = 0;
  let dragMoved = false;

  els.humanCardsRow.addEventListener("pointerdown", (e) => {
    const cardEl = e.target.closest("[data-card-id]");
    if (!cardEl || e.button > 0) return;
    if (state.phase !== "playing" && state.phase !== "sam") return;
    dragCard = cardEl;
    dragStartY = e.clientY;
    dragMoved = false;
    cardEl.setPointerCapture?.(e.pointerId);
  });

  els.humanCardsRow.addEventListener("pointermove", (e) => {
    if (!dragCard) return;
    const dy = e.clientY - dragStartY;
    if (dy < -8) {
      dragMoved = true;
      dragCard.style.transition = "none";
      dragCard.style.transform = `translateY(${Math.max(dy, -90)}px)`;
      dragCard.style.zIndex = "60";
    }
  });

  const endCardDrag = (e) => {
    if (!dragCard) return;
    const cardEl = dragCard;
    const dy = e.clientY - dragStartY;
    dragCard = null;
    cardEl.style.transition = "";
    cardEl.style.transform = "";
    cardEl.style.zIndex = "";

    const id = Number(cardEl.dataset.cardId);
    if (dy <= -48 && state.phase === "playing" && state.turn === 0) {
      if (!state.selectedIds.has(id)) {
        state.selectedIds.clear();
        state.selectedIds.add(id);
      }
      updateHumanSelectionUI();
      els.playBtn.click();
      return;
    }
    if (!dragMoved && (state.phase === "playing" || state.phase === "sam")) {
      if (state.selectedIds.has(id)) state.selectedIds.delete(id);
      else state.selectedIds.add(id);
      haptic(10);
      updateHumanSelectionUI();
    }
  };

  els.humanCardsRow.addEventListener("pointerup", endCardDrag);
  els.humanCardsRow.addEventListener("pointercancel", endCardDrag);

  els.clearSelBtn.addEventListener("click", () => {
    state.selectedIds.clear();
    updateHumanSelectionUI();
  });

  // Hint button
  els.hintBtn.addEventListener("click", () => {
    if (state.phase !== "playing" || state.turn !== 0) return;
    const move = chooseBestMove(0, state, findNextActivePlayer);
    if (!move) {
      showFxToast("Không có bộ nào chặn được — hãy Bỏ lượt!", "rose");
      playSfx("alert");
      return;
    }
    state.selectedIds = new Set(move.cards.map((c) => c.id));
    showFxToast(`Gợi ý: ${comboLabel(move.combo)}`, "emerald");
    playSfx("score");
    renderHuman();
  });

  // Play button
  els.playBtn.addEventListener("click", () => {
    if (state.phase !== "playing" || state.turn !== 0) return;
    const me = state.players[0];
    const cards = me.hand.filter((c) => state.selectedIds.has(c.id));
    const combo = detectCombo(cards);
    if (!combo || !canBeat(combo, state.currentTrick ? state.currentTrick.combo : null)) {
      showFxToast("Bộ bài chưa hợp lệ hoặc nhỏ hơn bàn!", "rose");
      playSfx("alert");
      return;
    }
    playCards(0, cards, combo);
  });

  // Pass button
  els.passBtn.addEventListener("click", () => {
    if (state.phase !== "playing" || state.turn !== 0 || !state.currentTrick) return;
    passTurn(0);
  });
}

async function init() {
  const me = await mountVipShell("lobby");
  initPlayers(me?.username || "Bạn");
  bindEvents();
  renderAll();
  renderLogs();
}

init();

// ZingPlay round "Xếp" button toggles Rank Sort <-> Groups First
let samGroupSort = false;
document.addEventListener("hv:sort-hand", () => {
  const me = state.players[0];
  if (!me || !me.hand.length) return;
  samGroupSort = !samGroupSort;
  if (samGroupSort) {
    const counts = new Map();
    for (const c of me.hand) counts.set(c.rank, (counts.get(c.rank) || 0) + 1);
    me.hand = sortHand(me.hand).sort((a, b) => {
      const ca = counts.get(a.rank) || 0;
      const cb = counts.get(b.rank) || 0;
      if (ca !== cb) return cb - ca;
      return a.rank - b.rank;
    });
    window.showArenaCallout?.("Xếp theo Bộ");
  } else {
    me.hand = sortHand(me.hand);
    window.showArenaCallout?.("Xếp tăng dần");
  }
  playSfx("click");
  renderHuman();
});
