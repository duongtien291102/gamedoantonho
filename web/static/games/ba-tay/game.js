import { mountCardTable, throwToButton } from "/shared/card-table-motion.js";
import { mountVipShell, escapeHtml } from "/shared/shell.js";
import { createDeck, shuffleCards, renderCardHtml, SUITS } from "/shared/card-ui.js";
import { evalBaTay, VN_SUIT_ORDER, highRankValue } from "/shared/card-rules.js";
import {
  playSfx,
  launchConfetti,
  showFxToast,
  recordGameResult,
  animateEntrance,
  haptic,
} from "/shared/game-fx.js";

const resetDealMotion = mountCardTable({
  hand: "#playerCardsRow", opponents: "#opponentsGrid", deck: "#centerPotAmount",
  offer: throwToButton("Lật bài", "[data-card-idx]"),
});

const GAME_ID = "ba-tay";
const STORAGE_KEY = "hv_batay_state_v1";
const DEFAULT_CHIPS = 20000;
const BET_OPTIONS = [500, 1000, 2000, 5000];

const BOT_PROFILES = [
  { id: "bot-1", name: "Minh Khang", initial: "M", tone: "bg-emerald-500/20 border-emerald-400/50 text-emerald-200" },
  { id: "bot-2", name: "Bảo Ngọc", initial: "N", tone: "bg-rose-500/20 border-rose-400/50 text-rose-200" },
  { id: "bot-3", name: "Gia Huy", initial: "H", tone: "bg-sky-500/20 border-sky-400/50 text-sky-200" },
];

const state = {
  phase: "betting", // betting | reveal | resolving | result
  round: 1,
  bet: 1000,
  pot: 0,
  wins: 0,
  losses: 0,
  history: [],
  winnerId: null,
  squeezing: false,
  players: [
    { id: "you", name: "Bạn", isBot: false, initial: "B", tone: "bg-gold/20 border-gold/60 text-gold", chips: DEFAULT_CHIPS, wins: 0, cards: [], revealed: [false, false, false], eval: null },
    ...BOT_PROFILES.map((b) => ({
      ...b,
      isBot: true,
      chips: DEFAULT_CHIPS,
      wins: 0,
      cards: [],
      revealed: [false, false, false],
      eval: null,
    })),
  ],
};

const els = {
  tableChipsText: document.getElementById("tableChipsText"),
  roundNumber: document.getElementById("roundNumber"),
  potDisplay: document.getElementById("potDisplay"),
  centerPotAmount: document.getElementById("centerPotAmount"),
  centerHintText: document.getElementById("centerHintText"),
  winsCount: document.getElementById("winsCount"),
  lossesCount: document.getElementById("lossesCount"),
  statusDot: document.getElementById("statusDot"),
  statusTitle: document.getElementById("statusTitle"),
  statusSubtitle: document.getElementById("statusSubtitle"),
  opponentsGrid: document.getElementById("opponentsGrid"),
  winnerBanner: document.getElementById("winnerBanner"),
  winnerKicker: document.getElementById("winnerKicker"),
  winnerHeadline: document.getElementById("winnerHeadline"),
  winnerDetail: document.getElementById("winnerDetail"),
  tableCenterIdle: document.getElementById("tableCenterIdle"),
  playerSeat: document.getElementById("playerSeat"),
  playerSeatName: document.getElementById("playerSeatName"),
  playerBetBadge: document.getElementById("playerBetBadge"),
  playerSeatChips: document.getElementById("playerSeatChips"),
  playerHandBadge: document.getElementById("playerHandBadge"),
  playerCardsRow: document.getElementById("playerCardsRow"),
  squeezeTip: document.getElementById("squeezeTip"),
  bettingControls: document.getElementById("bettingControls"),
  revealControls: document.getElementById("revealControls"),
  resultControls: document.getElementById("resultControls"),
  revealedCount: document.getElementById("revealedCount"),
  nextBetText: document.getElementById("nextBetText"),
  refillChipsBtn: document.getElementById("refillChipsBtn"),
  dealBtn: document.getElementById("dealBtn"),
  peelBtn: document.getElementById("peelBtn"),
  revealAllBtn: document.getElementById("revealAllBtn"),
  playAgainBtn: document.getElementById("playAgainBtn"),
  changeBetBtn: document.getElementById("changeBetBtn"),
  resetMatchBtn: document.getElementById("resetMatchBtn"),
  playersStandings: document.getElementById("playersStandings"),
  roundHistoryList: document.getElementById("roundHistoryList"),
  historyCountBadge: document.getElementById("historyCountBadge"),
  rulesBtn: document.getElementById("rulesBtn"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
};

function fmt(n) {
  return Number(n || 0).toLocaleString("vi-VN");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (typeof saved.round === "number" && saved.round >= 1) state.round = saved.round;
    if (BET_OPTIONS.includes(saved.bet)) state.bet = saved.bet;
    if (typeof saved.wins === "number") state.wins = saved.wins;
    if (typeof saved.losses === "number") state.losses = saved.losses;
    if (Array.isArray(saved.history)) state.history = saved.history.slice(0, 20);
    if (saved.chips && typeof saved.chips === "object") {
      state.players.forEach((p) => {
        if (typeof saved.chips[p.id] === "number") p.chips = Math.max(0, saved.chips[p.id]);
      });
    }
    if (saved.playerWins && typeof saved.playerWins === "object") {
      state.players.forEach((p) => {
        if (typeof saved.playerWins[p.id] === "number") p.wins = saved.playerWins[p.id];
      });
    }
  } catch (_) {}
}

function persistState() {
  try {
    const chips = {};
    const playerWins = {};
    state.players.forEach((p) => {
      chips[p.id] = p.chips;
      playerWins[p.id] = p.wins;
    });
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        round: state.round,
        bet: state.bet,
        wins: state.wins,
        losses: state.losses,
        history: state.history.slice(0, 20),
        chips,
        playerWins,
      })
    );
  } catch (_) {}
}

function bestCardOf(cards) {
  if (!cards || cards.length === 0) return null;
  return [...cards].sort((a, b) => {
    const ds = (VN_SUIT_ORDER[b.suit] ?? 0) - (VN_SUIT_ORDER[a.suit] ?? 0);
    return ds !== 0 ? ds : highRankValue(b.rank) - highRankValue(a.rank);
  })[0];
}

function cardLabelText(card) {
  if (!card) return "";
  const s = SUITS[card.suit] || SUITS.spade;
  return `${card.label}${s.symbol}`;
}

function badgeClassForEval(ev) {
  if (!ev) return "border-gold/30 text-dark-on-surface-variant";
  if (ev.tier === 2) return "hand-badge-batay";
  if (ev.points === 10) return "hand-badge-ten";
  return "hand-badge-normal";
}

function setStatus(title, subtitle, dotClass = "bg-emerald-400") {
  els.statusTitle.textContent = title;
  els.statusSubtitle.textContent = subtitle;
  els.statusDot.className = `w-3 h-3 rounded-full shrink-0 ${dotClass}`;
}

function updateControlsVisibility() {
  els.bettingControls.hidden = state.phase !== "betting";
  els.revealControls.hidden = state.phase !== "reveal" && state.phase !== "resolving";
  els.resultControls.hidden = state.phase !== "result";
  els.squeezeTip.hidden = state.phase !== "reveal";

  const disableRevealBtns = state.phase !== "reveal" || state.squeezing;
  els.peelBtn.disabled = disableRevealBtns;
  els.revealAllBtn.disabled = disableRevealBtns;

  const you = state.players[0];
  const lowChips = you.chips < 500;
  els.refillChipsBtn.hidden = !lowChips;
  els.dealBtn.disabled = you.chips < state.bet;

  document.querySelectorAll(".bet-pill").forEach((btn) => {
    const val = Number(btn.dataset.bet);
    btn.classList.toggle("active", val === state.bet);
    btn.disabled = you.chips < val;
    btn.classList.toggle("opacity-40", you.chips < val);
  });
}

function renderOpponents() {
  const bots = state.players.filter((p) => p.isBot);
  els.opponentsGrid.innerHTML = bots
    .map((bot) => {
      const isWinner = state.phase === "result" && state.winnerId === bot.id;
      const revealedCount = bot.revealed.filter(Boolean).length;
      const allUp = revealedCount === 3 && bot.cards.length === 3;
      const ev = allUp ? bot.eval : null;

      let badgeHtml = `<span class="px-2.5 py-0.5 rounded-full bg-dark-surface-container border border-gold/25 font-mono text-[10px] text-dark-on-surface-variant">Chờ chia</span>`;
      if (bot.cards.length === 3) {
        if (allUp && ev) {
          badgeHtml = `<span class="px-2.5 py-0.5 rounded-full border font-mono text-[11px] font-extrabold ${badgeClassForEval(ev)}">${escapeHtml(ev.name)}</span>`;
        } else {
          badgeHtml = `<span class="px-2.5 py-0.5 rounded-full bg-dark-surface-container border border-emerald-400/30 font-mono text-[10px] text-emerald-200/80">Úp 3 lá</span>`;
        }
      }

      const cardsHtml =
        bot.cards.length === 3
          ? bot.cards
              .map((card, idx) =>
                renderCardHtml(card, {
                  size: "sm",
                  faceDown: !bot.revealed[idx],
                  extraClass: bot.revealed[idx] ? "card-just-flipped" : "",
                })
              )
              .join("")
          : Array.from({ length: 3 })
              .map(
                () =>
                  `<div class="w-[50px] h-[70px] rounded-md border border-dashed border-gold/25 bg-black/20"></div>`
              )
              .join("");

      return `
        <div class="bot-seat ${isWinner ? "is-winner" : ""} rounded-2xl p-3 flex flex-col gap-2" data-seat="${bot.id}">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <div class="w-7 h-7 rounded-full border grid place-items-center font-display font-extrabold text-xs shrink-0 ${bot.tone}">
                ${bot.initial}
              </div>
              <div class="min-w-0 leading-tight">
                <div class="font-display font-bold text-xs sm:text-sm truncate ${isWinner ? "text-gold" : "text-dark-on-surface"}">
                  ${escapeHtml(bot.name)}${isWinner ? " 👑" : ""}
                </div>
                <div class="font-mono text-[10px] text-dark-on-surface-variant">${fmt(bot.chips)} xu</div>
              </div>
            </div>
            ${badgeHtml}
          </div>
          <div class="ba-tay-card-row flex items-center justify-center gap-2 pt-5 pb-3 min-h-[104px]">
            ${cardsHtml}
          </div>
        </div>
      `;
    })
    .join("");
}

function renderPlayerSeat(flippedIndex = -1) {
  const you = state.players[0];
  const isWinner = state.phase === "result" && state.winnerId === you.id;
  els.playerSeat.classList.toggle("is-winner", isWinner);
  els.playerSeatName.textContent = isWinner ? `${you.name} 👑` : you.name;
  els.playerBetBadge.textContent = fmt(state.bet);
  els.playerSeatChips.textContent = `${fmt(you.chips)} xu bàn`;

  const revCount = you.revealed.filter(Boolean).length;
  els.revealedCount.textContent = String(revCount);

  if (you.cards.length === 0) {
    els.playerHandBadge.className =
      "px-3 py-1 rounded-full bg-dark-surface-container border border-gold/35 font-mono text-xs font-bold text-dark-on-surface-variant";
    els.playerHandBadge.textContent = "Chưa chia bài";
    els.playerCardsRow.innerHTML = `<div class="text-xs text-emerald-100/70">Chọn mức cược bên dưới rồi bấm <strong>Chia bài</strong>.</div>`;
    return;
  }

  if (revCount === 3 && you.eval) {
    const best = bestCardOf(you.cards);
    els.playerHandBadge.className = `px-3 py-1 rounded-full border font-mono text-xs font-extrabold ${badgeClassForEval(you.eval)}`;
    els.playerHandBadge.textContent = `${you.eval.name} · Cao nhất ${cardLabelText(best)}`;
  } else {
    els.playerHandBadge.className =
      "px-3 py-1 rounded-full bg-dark-surface-container border border-gold/35 font-mono text-xs font-bold text-amber-200";
    els.playerHandBadge.textContent = `Đã mở ${revCount}/3 lá`;
  }

  els.playerCardsRow.innerHTML = you.cards
    .map((card, idx) => {
      const faceDown = !you.revealed[idx];
      const canFlip = state.phase === "reveal" && faceDown && !state.squeezing;
      const flipAnim = idx === flippedIndex ? "card-just-flipped" : "";
      const cardHtml = renderCardHtml(card, {
        size: "lg",
        faceDown,
        playable: canFlip,
        extraClass: flipAnim,
      });
      return `
        <button type="button" class="player-card-btn" data-card-idx="${idx}" ${canFlip ? "" : "disabled"} aria-label="${faceDown ? `Nặn lá thứ ${idx + 1}` : `Lá ${cardLabelText(card)}`}">
          ${cardHtml}
        </button>
      `;
    })
    .join("");
}

function renderStandings() {
  const sorted = [...state.players].sort((a, b) => b.chips - a.chips);
  els.playersStandings.innerHTML = sorted
    .map((p, idx) => {
      const rankBadge = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
      const isYou = p.id === "you";
      return `
        <div class="p-2.5 rounded-xl border ${isYou ? "bg-gold/10 border-gold/45" : "bg-dark-surface-container border-dark-outline-variant"} flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-6 text-center text-sm shrink-0">${rankBadge}</span>
            <div class="min-w-0 leading-tight">
              <div class="text-xs font-bold truncate ${isYou ? "text-gold" : "text-dark-on-surface"}">${escapeHtml(p.name)}</div>
              <div class="text-[10px] text-dark-on-surface-variant font-mono">${p.wins} ván thắng</div>
            </div>
          </div>
          <div class="font-mono font-extrabold text-xs text-gold whitespace-nowrap">${fmt(p.chips)} xu</div>
        </div>
      `;
    })
    .join("");
}

function renderHistory() {
  els.historyCountBadge.textContent = `${state.history.length} ván`;
  if (state.history.length === 0) {
    els.roundHistoryList.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có ván đấu nào.</div>`;
    return;
  }

  els.roundHistoryList.innerHTML = state.history
    .map((h) => {
      const won = h.delta > 0;
      return `
        <div class="p-2.5 rounded-xl bg-dark-surface-container border ${won ? "border-emerald-400/35" : "border-rose-400/25"} space-y-1">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono font-bold text-[11px] text-gold">Ván #${h.round} · Cược ${fmt(h.bet)}</span>
            <span class="font-mono font-extrabold text-[11px] ${won ? "text-emerald-300" : "text-rose-300"}">
              ${won ? `+${fmt(h.delta)}` : fmt(h.delta)} xu
            </span>
          </div>
          <div class="text-[11px] text-dark-on-surface-variant leading-snug">
            Thắng: <strong class="text-dark-on-surface">${escapeHtml(h.winnerName)}</strong> (${escapeHtml(h.winnerHand)}) · Bạn: ${escapeHtml(h.yourHand)}
          </div>
        </div>
      `;
    })
    .join("");
}

function renderAll(flippedIndex = -1) {
  document.querySelector(".ba-tay-table").classList.toggle("awaiting-deal", state.phase === "betting");
  const you = state.players[0];
  els.tableChipsText.textContent = fmt(you.chips);
  els.roundNumber.textContent = String(state.round);
  els.potDisplay.textContent = fmt(state.pot);
  els.centerPotAmount.textContent = `${fmt(state.pot)} xu`;
  els.nextBetText.textContent = `${fmt(state.bet)} xu`;
  els.winsCount.textContent = String(state.wins);
  els.lossesCount.textContent = String(state.losses);

  renderOpponents();
  renderPlayerSeat(flippedIndex);
  renderStandings();
  renderHistory();
  updateControlsVisibility();
}

function resetCenterBanner() {
  els.winnerBanner.hidden = true;
  els.tableCenterIdle.hidden = false;
}

function dealNewRound() {
  const you = state.players[0];
  if (you.chips < state.bet) {
    showFxToast("Không đủ chip bàn! Hãy nạp thêm 20.000 xu bàn.", "rose");
    playSfx("alert");
    return;
  }

  // Ensure bots always have enough virtual chips to match the table
  state.players.forEach((p) => {
    if (p.isBot && p.chips < state.bet) {
      p.chips = DEFAULT_CHIPS;
    }
  });

  const deck = shuffleCards(createDeck());
  state.pot = 0;
  state.winnerId = null;
  state.squeezing = false;

  state.players.forEach((p) => {
    p.chips -= state.bet;
    state.pot += state.bet;
    p.cards = deck.splice(0, 3);
    p.revealed = [false, false, false];
    p.eval = evalBaTay(p.cards);
  });

  state.phase = "reveal";
  resetCenterBanner();
  setStatus(
    "Vuốt lên để lật từng lá hoặc bấm Lật tất cả",
    `Đã chia 3 lá úp cho 4 người. Pot hiện tại: ${fmt(state.pot)} xu.`,
    "bg-amber-400 animate-pulse"
  );

  renderAll();
  playSfx("place");
  haptic(14);
  resetDealMotion();
  persistState();
}

async function flipOnePlayerCard(index) {
  const you = state.players[0];
  if (state.phase !== "reveal" || state.squeezing) return;
  if (index < 0 || index > 2 || you.revealed[index]) return;

  state.squeezing = true;
  updateControlsVisibility();

  const btn = els.playerCardsRow.querySelector(`[data-card-idx="${index}"] .playing-card`);
  if (btn) {
    btn.classList.add("card-squeezing");
    playSfx("click");
    haptic(10);
    await sleep(280);
  }

  you.revealed[index] = true;
  state.squeezing = false;
  playSfx("place");
  renderAll(index);

  if (you.revealed.every(Boolean)) {
    await sleep(240);
    await resolveRound();
  }
}

async function revealAllPlayerCards() {
  const you = state.players[0];
  if (state.phase !== "reveal" || state.squeezing) return;

  state.squeezing = true;
  updateControlsVisibility();

  for (let i = 0; i < 3; i++) {
    if (!you.revealed[i]) {
      you.revealed[i] = true;
      playSfx("place");
      renderAll(i);
      await sleep(160);
    }
  }

  state.squeezing = false;
  await sleep(220);
  await resolveRound();
}

async function resolveRound() {
  state.phase = "resolving";
  setStatus("Đang lật bài đối thủ...", "Cùng hồi hộp so điểm với Minh Khang, Bảo Ngọc và Gia Huy!", "bg-gold animate-pulse");
  updateControlsVisibility();

  const bots = state.players.filter((p) => p.isBot);
  for (const bot of bots) {
    bot.revealed = [true, true, true];
    playSfx("score");
    renderOpponents();
    await sleep(340);
  }

  // Determine winner via evalBaTay().score (handles Ba Tây > 10 > 9..1, then ♥>♦>♣>♠, then high rank)
  const ranked = [...state.players].sort((a, b) => b.eval.score - a.eval.score);
  const winner = ranked[0];
  const you = state.players[0];

  winner.chips += state.pot;
  winner.wins += 1;
  state.winnerId = winner.id;
  state.phase = "result";

  const youWon = winner.id === you.id;
  const delta = youWon ? state.pot - state.bet : -state.bet;

  if (youWon) {
    state.wins += 1;
    playSfx("win");
    haptic([25, 40, 25]);
    launchConfetti({ count: 95 });
    recordGameResult(GAME_ID, "win", you.eval.score);
  } else {
    state.losses += 1;
    playSfx("lose");
    recordGameResult(GAME_ID, "loss", you.eval.score);
  }

  const winBest = bestCardOf(winner.cards);

  els.tableCenterIdle.hidden = true;
  els.winnerBanner.hidden = false;
  els.winnerKicker.textContent = youWon ? "Chiến thắng rực rỡ" : "Kết quả ván đấu";
  els.winnerHeadline.textContent = youWon
    ? `Bạn thắng +${fmt(delta)} xu`
    : `${winner.name} thắng`;
  els.winnerDetail.textContent = `${winner.eval.name} · Lá cao nhất ${cardLabelText(winBest)}`;

  state.history.unshift({
    round: state.round,
    bet: state.bet,
    winnerName: winner.name,
    winnerHand: winner.eval.name,
    yourHand: you.eval.name,
    delta,
  });
  state.history = state.history.slice(0, 20);
  state.round += 1;

  setStatus(
    youWon ? `Bạn thắng! +${fmt(delta)} xu bàn` : `${winner.name} chiến thắng ván này`,
    `Bấm Chơi lại ngay để bắt đầu ván mới.`,
    youWon ? "bg-emerald-400" : "bg-rose-400"
  );

  renderAll();
  persistState();
}

function bindEvents() {
  document.querySelectorAll(".bet-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.phase !== "betting") return;
      const val = Number(btn.dataset.bet);
      if (state.players[0].chips < val) return;
      state.bet = val;
      playSfx("click");
      renderAll();
      persistState();
    });
  });

  els.refillChipsBtn.addEventListener("click", () => {
    state.players[0].chips = DEFAULT_CHIPS;
    playSfx("score");
    showFxToast("Đã nạp lại 20.000 xu bàn ảo!", "emerald");
    renderAll();
    persistState();
  });

  els.dealBtn.addEventListener("click", () => dealNewRound());

  els.peelBtn.addEventListener("click", () => {
    const nextIdx = state.players[0].revealed.findIndex((r) => !r);
    if (nextIdx !== -1) flipOnePlayerCard(nextIdx);
  });

  els.revealAllBtn.addEventListener("click", () => revealAllPlayerCards());

  els.playerCardsRow.addEventListener("click", (e) => {
    const btn = e.target.closest(".player-card-btn");
    if (!btn || btn.disabled) return;
    const idx = Number(btn.dataset.cardIdx);
    flipOnePlayerCard(idx);
  });

  els.playAgainBtn.addEventListener("click", () => {
    if (state.players[0].chips < state.bet) {
      state.phase = "betting";
      resetCenterBanner();
      setStatus("Chọn mức cược phù hợp", "Chip bàn không đủ cho mức cược cũ.", "bg-amber-400");
      renderAll();
      return;
    }
    dealNewRound();
  });

  els.changeBetBtn.addEventListener("click", () => {
    state.phase = "betting";
    state.pot = 0;
    state.winnerId = null;
    state.players.forEach((p) => {
      p.cards = [];
      p.revealed = [false, false, false];
      p.eval = null;
    });
    resetCenterBanner();
    setStatus("Chọn mức cược & bắt đầu chia bài", "Điều chỉnh chip ảo rồi bấm Chia bài.", "bg-emerald-400 animate-pulse");
    renderAll();
  });

  els.resetMatchBtn.addEventListener("click", () => {
    if (state.phase === "resolving") return;
    if (state.phase === "reveal" || state.phase === "result") {
      if (state.players[0].chips < state.bet) {
        state.players[0].chips = DEFAULT_CHIPS;
        showFxToast("Đã tự động nạp lại 20.000 xu bàn!", "emerald");
      }
      dealNewRound();
    } else {
      state.phase = "betting";
      resetCenterBanner();
      renderAll();
    }
  });

  const openRules = () => {
    els.rulesModal.hidden = false;
    playSfx("click");
  };
  const closeRules = () => {
    els.rulesModal.hidden = true;
  };
  els.rulesBtn.addEventListener("click", openRules);
  els.closeRulesBtn.addEventListener("click", closeRules);
  els.closeRulesFooterBtn.addEventListener("click", closeRules);
  els.rulesModal.addEventListener("click", (e) => {
    if (e.target === els.rulesModal) closeRules();
  });
}

async function init() {
  loadSavedState();
  const me = await mountVipShell("lobby");
  if (me && me.username) {
    state.players[0].name = me.username;
    state.players[0].initial = String(me.username).trim().charAt(0).toUpperCase() || "B";
  }

  bindEvents();
  renderAll();
  animateEntrance(".vip-card, .felt-panel", { y: 12, duration: 0.32, stagger: 0.05 });
}

init();
