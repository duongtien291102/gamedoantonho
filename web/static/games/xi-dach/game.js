import { createDeck, renderCardHtml, shuffleCards } from "/shared/card-ui.js";
import { evalXiDach } from "/shared/card-rules.js";
import {
  animateEntrance,
  launchConfetti,
  playSfx,
  recordGameResult,
  showFxToast,
} from "/shared/game-fx.js";
import { mountVipShell } from "/shared/shell.js";

const START_CHIPS = 20000;
const BET_OPTIONS = [500, 1000, 2000, 5000];
const MAX_CARDS = 5;
const PLAYER_MIN_STAND = 16;
const DEALER_MIN_CHECK = 15;

const state = {
  role: "player", // "player" = Bạn làm Tụ con | "dealer" = Bạn làm Nhà Cái
  phase: "betting", // "betting" | "player-turn" | "bot-turn" | "dealer-turn" | "settled"
  bet: 1000,
  round: 0,
  deck: [],
  activeSeatId: null,
  stats: { win: 0, draw: 0, loss: 0 },
  logs: [],
  heroDeltaLast: 0,
  seats: [],
  timer: null,
};

function fmtNum(n) {
  return Number(n || 0).toLocaleString("vi-VN");
}

function fmtSigned(n) {
  const v = Number(n || 0);
  if (v > 0) return `+${fmtNum(v)}`;
  if (v < 0) return `−${fmtNum(Math.abs(v))}`;
  return "±0";
}

function clearTimers() {
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }
}

function delay(ms) {
  return new Promise((resolve) => {
    clearTimers();
    state.timer = setTimeout(() => {
      state.timer = null;
      resolve();
    }, ms);
  });
}

function buildSeats(preserveChips = false) {
  const prev = new Map(state.seats.map((s) => [s.id, s.chips]));
  const chipsOf = (id) => (preserveChips && prev.has(id) ? prev.get(id) : START_CHIPS);

  if (state.role === "player") {
    state.seats = [
      {
        id: "dealer",
        name: "Nhà Cái (Bot)",
        icon: "👑",
        isDealer: true,
        isHuman: false,
        chips: chipsOf("dealer"),
        cards: [],
        revealed: false,
        stood: false,
        settled: false,
        outcome: null,
        delta: 0,
        note: "",
      },
      {
        id: "left",
        name: "Minh Tú (Bot)",
        icon: "🤖",
        isDealer: false,
        isHuman: false,
        chips: chipsOf("left"),
        cards: [],
        revealed: false,
        stood: false,
        settled: false,
        outcome: null,
        delta: 0,
        note: "",
      },
      {
        id: "center",
        name: "Bạn",
        icon: "🌟",
        isDealer: false,
        isHuman: true,
        chips: chipsOf("center"),
        cards: [],
        revealed: true,
        stood: false,
        settled: false,
        outcome: null,
        delta: 0,
        note: "",
      },
      {
        id: "right",
        name: "Hoàng Nam (Bot)",
        icon: "🎭",
        isDealer: false,
        isHuman: false,
        chips: chipsOf("right"),
        cards: [],
        revealed: false,
        stood: false,
        settled: false,
        outcome: null,
        delta: 0,
        note: "",
      },
    ];
  } else {
    state.seats = [
      {
        id: "dealer",
        name: "Bạn (Nhà Cái)",
        icon: "👑",
        isDealer: true,
        isHuman: true,
        chips: chipsOf("dealer"),
        cards: [],
        revealed: true,
        stood: false,
        settled: false,
        outcome: null,
        delta: 0,
        note: "",
      },
      {
        id: "left",
        name: "Minh Tú (Bot)",
        icon: "🤖",
        isDealer: false,
        isHuman: false,
        chips: chipsOf("left"),
        cards: [],
        revealed: false,
        stood: false,
        settled: false,
        outcome: null,
        delta: 0,
        note: "",
      },
      {
        id: "center",
        name: "Lan Anh (Bot)",
        icon: "🦊",
        isDealer: false,
        isHuman: false,
        chips: chipsOf("center"),
        cards: [],
        revealed: false,
        stood: false,
        settled: false,
        outcome: null,
        delta: 0,
        note: "",
      },
      {
        id: "right",
        name: "Hoàng Nam (Bot)",
        icon: "🎭",
        isDealer: false,
        isHuman: false,
        chips: chipsOf("right"),
        cards: [],
        revealed: false,
        stood: false,
        settled: false,
        outcome: null,
        delta: 0,
        note: "",
      },
    ];
  }
}

function getSeat(id) {
  return state.seats.find((s) => s.id === id);
}

function getDealer() {
  return getSeat("dealer");
}

function getHuman() {
  return state.seats.find((s) => s.isHuman);
}

function getPlayerSeats() {
  return state.seats.filter((s) => !s.isDealer);
}

function addLog(text, tone = "info") {
  state.logs.unshift({
    round: state.round,
    text,
    tone,
    time: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
  });
  if (state.logs.length > 40) state.logs.pop();
}

function drawCard() {
  if (state.deck.length === 0) {
    state.deck = shuffleCards(createDeck());
  }
  return state.deck.pop();
}

function isSpecialCode(code) {
  return code === "xi-ban" || code === "xi-dach" || code === "ngu-linh";
}

function handMultiplier(evalResult) {
  if (!evalResult) return 1;
  if (evalResult.code === "xi-ban" || evalResult.code === "xi-dach" || evalResult.code === "ngu-linh") {
    return 2;
  }
  return 1;
}

/**
 * Compare a player hand vs dealer hand following exact VN Xì Dách ranking:
 * Xì Bàn > Xì Dách > Ngũ Linh (5 lá ≤ 21, điểm nhỏ hơn thắng) > 16–21 điểm > Non (<16) > Quắc (>21)
 */
function comparePlayerToDealer(playerCards, dealerCards) {
  const p = evalXiDach(playerCards);
  const d = evalXiDach(dealerCards);

  // Both bust (Quắc) -> Push (Hòa)
  if (p.code === "quac" && d.code === "quac") {
    return { result: "push", mult: 0, reason: "Cả hai cùng Quắc — Hòa", p, d };
  }
  if (p.code === "quac") {
    return { result: "loss", mult: handMultiplier(d), reason: `Bạn/Tụ Quắc (${p.points})`, p, d };
  }
  if (d.code === "quac") {
    return { result: "win", mult: handMultiplier(p), reason: `Nhà Cái Quắc (${d.points})`, p, d };
  }

  if (p.rank > d.rank) {
    return { result: "win", mult: handMultiplier(p), reason: `${p.name} thắng ${d.name}`, p, d };
  }
  if (p.rank < d.rank) {
    return { result: "loss", mult: handMultiplier(d), reason: `${d.name} thắng ${p.name}`, p, d };
  }
  return { result: "push", mult: 0, reason: `Hòa (${p.name})`, p, d };
}

function settleSeatAgainstDealer(seat, dealer) {
  if (seat.settled || seat.isDealer) return;
  const cmp = comparePlayerToDealer(seat.cards, dealer.cards);
  seat.revealed = true;
  seat.settled = true;
  seat.stood = true;
  seat.outcome = cmp.result;
  seat.note = cmp.reason;

  const stake = state.bet * cmp.mult;
  if (cmp.result === "win") {
    seat.delta = stake;
    seat.chips += stake;
    dealer.delta -= stake;
    dealer.chips -= stake;
  } else if (cmp.result === "loss") {
    seat.delta = -stake;
    seat.chips -= stake;
    dealer.delta += stake;
    dealer.chips += stake;
  } else {
    seat.delta = 0;
  }

  if (state.role === "player") {
    if (seat.isHuman) {
      addLog(
        `Ván #${state.round}: Bạn (${cmp.p.name}) vs Nhà Cái (${cmp.d.name}) → ${
          cmp.result === "win" ? `THẮNG +${fmtNum(stake)}` : cmp.result === "loss" ? `THUA −${fmtNum(stake)}` : "HÒA"
        }`,
        cmp.result
      );
    } else {
      addLog(
        `${seat.name} (${cmp.p.name}): ${
          cmp.result === "win" ? `Thắng +${fmtNum(stake)}` : cmp.result === "loss" ? `Thua −${fmtNum(stake)}` : "Hòa"
        }`,
        cmp.result
      );
    }
  } else {
    // Human is dealer: opposite perspective in log
    const dealerRes = cmp.result === "win" ? "loss" : cmp.result === "loss" ? "win" : "push";
    addLog(
      `Xét ${seat.name} (${cmp.p.name}) vs Bạn (${cmp.d.name}) → Nhà Cái ${
        dealerRes === "win" ? `THẮNG +${fmtNum(stake)}` : dealerRes === "loss" ? `THUA −${fmtNum(stake)}` : "HÒA"
      }`,
      dealerRes
    );
  }
}

function finalizeRound() {
  state.phase = "settled";
  state.activeSeatId = null;

  const hero = getHuman();
  const delta = hero ? hero.delta : 0;
  state.heroDeltaLast = delta;

  if (delta > 0) {
    state.stats.win++;
    playSfx("win");
    launchConfetti({ count: 70, duration: 2200 });
    showFxToast(`Thắng +${fmtNum(delta)} phỉnh!`, "emerald");
    recordGameResult("xi-dach", "win", delta);
  } else if (delta < 0) {
    state.stats.loss++;
    playSfx("lose");
    showFxToast(`Thua −${fmtNum(Math.abs(delta))} phỉnh`, "rose");
    recordGameResult("xi-dach", "loss", delta);
  } else {
    state.stats.draw++;
    playSfx("score");
    showFxToast("Ván bài hòa phỉnh!", "gold");
    recordGameResult("xi-dach", "draw", 0);
  }

  render();
}

function botShouldDraw(cards, isDealer = false) {
  const n = cards.length;
  if (n >= MAX_CARDS) return false;
  const ev = evalXiDach(cards);
  if (ev.code === "xi-ban" || ev.code === "xi-dach" || ev.code === "ngu-linh" || ev.code === "quac") {
    return false;
  }

  if (isDealer) {
    if (ev.points < DEALER_MIN_CHECK) return true;
    // Dealer smart draw: consider staying at 17+, sometimes draw at 15-16
    if (ev.points === 15) return Math.random() < 0.72;
    if (ev.points === 16) return Math.random() < 0.42;
    if (ev.points === 17 && n === 2) return Math.random() < 0.14;
    return false;
  }

  // Player bot: must reach >= 16 to stand
  if (ev.points < PLAYER_MIN_STAND) return true;
  if (n === 4 && ev.points <= 17) return true; // chase Ngũ Linh!
  if (ev.points === 16) return Math.random() < 0.35;
  if (ev.points === 17) return Math.random() < 0.15;
  return false;
}

async function runBotPlayerTurn(seat) {
  state.activeSeatId = seat.id;
  render();
  await delay(420);

  while (botShouldDraw(seat.cards, false)) {
    seat.cards.push(drawCard());
    playSfx("place");
    render();
    const ev = evalXiDach(seat.cards);
    if (ev.code === "ngu-linh" || ev.code === "quac") {
      break;
    }
    await delay(500);
  }

  seat.stood = true;
  render();
}

async function runDealerBotSequence() {
  state.phase = "dealer-turn";
  const dealer = getDealer();
  state.activeSeatId = dealer.id;
  dealer.revealed = true;
  render();
  playSfx("click");
  await delay(520);

  while (botShouldDraw(dealer.cards, true)) {
    dealer.cards.push(drawCard());
    playSfx("place");
    render();
    const ev = evalXiDach(dealer.cards);
    if (ev.code === "ngu-linh" || ev.code === "quac") {
      break;
    }
    await delay(560);
  }
  dealer.stood = true;

  // Reveal & settle each un-settled player seat step by step
  for (const seat of getPlayerSeats()) {
    if (seat.settled) continue;
    state.activeSeatId = seat.id;
    settleSeatAgainstDealer(seat, dealer);
    playSfx(seat.outcome === "win" ? "score" : seat.outcome === "loss" ? "capture" : "click");
    render();
    await delay(420);
  }

  finalizeRound();
}

async function startHand() {
  clearTimers();
  const hero = getHuman();
  if (hero && hero.chips < state.bet) {
    showFxToast("Không đủ phỉnh — tự đặt lại 20.000 phỉnh!", "gold");
    for (const s of state.seats) s.chips = START_CHIPS;
    addLog("Đã nạp lại phỉnh bàn ảo 20.000 cho các ghế.", "info");
  }

  state.round++;
  state.heroDeltaLast = 0;
  state.deck = shuffleCards(createDeck());
  state.activeSeatId = null;

  for (const s of state.seats) {
    s.cards = [drawCard(), drawCard()];
    s.revealed = s.isHuman;
    s.stood = false;
    s.settled = false;
    s.outcome = null;
    s.delta = 0;
    s.note = "";
  }

  playSfx("roll");
  addLog(`--- Bắt đầu Ván #${state.round} (Cược: ${fmtNum(state.bet)}) ---`, "info");
  state.phase = "player-turn";
  render();

  animateEntrance(".card-row .playing-card", { y: -14, stagger: 0.04, duration: 0.3 });

  const dealer = getDealer();
  const dEval = evalXiDach(dealer.cards);

  // Instant check: Dealer Xì Bàn / Xì Dách!
  if (dEval.code === "xi-ban" || dEval.code === "xi-dach") {
    dealer.revealed = true;
    showFxToast(`Nhà Cái có ${dEval.name}!`, dEval.code === "xi-ban" ? "gold" : "rose");
    await delay(480);
    for (const seat of getPlayerSeats()) {
      settleSeatAgainstDealer(seat, dealer);
    }
    finalizeRound();
    return;
  }

  // Instant check: Any player Xì Bàn / Xì Dách
  for (const seat of getPlayerSeats()) {
    const ev = evalXiDach(seat.cards);
    if (ev.code === "xi-ban" || ev.code === "xi-dach") {
      seat.revealed = true;
      seat.stood = true;
      if (seat.isHuman) {
        showFxToast(`Bạn có ${ev.name}!`, "gold");
        playSfx("win");
      }
      if (state.role === "dealer") {
        settleSeatAgainstDealer(seat, dealer);
      }
    }
  }

  if (state.role === "player") {
    const human = getHuman();
    if (human.stood) {
      await runOtherBotsThenDealer();
    } else {
      state.activeSeatId = human.id;
      render();
    }
  } else {
    // Human is dealer: bots draw first!
    state.phase = "bot-turn";
    render();
    for (const seat of getPlayerSeats()) {
      if (!seat.stood && !seat.settled) {
        await runBotPlayerTurn(seat);
      }
    }
    state.phase = "dealer-turn";
    state.activeSeatId = dealer.id;
    render();
  }
}

async function runOtherBotsThenDealer() {
  state.phase = "bot-turn";
  const others = getPlayerSeats().filter((s) => !s.isHuman && !s.stood && !s.settled);
  for (const seat of others) {
    await runBotPlayerTurn(seat);
  }
  await runDealerBotSequence();
}

async function handleHit() {
  const hero = getHuman();
  if (!hero) return;
  if (state.role === "player" && state.phase !== "player-turn") return;
  if (state.role === "dealer" && state.phase !== "dealer-turn") return;
  if (hero.cards.length >= MAX_CARDS) return;

  hero.cards.push(drawCard());
  playSfx("place");
  const ev = evalXiDach(hero.cards);
  render();

  if (ev.code === "ngu-linh") {
    showFxToast(`Ngũ Linh (${ev.points} điểm)!`, "emerald");
    playSfx("score");
    hero.stood = true;
    if (state.role === "player") await runOtherBotsThenDealer();
    else render();
    return;
  }

  if (ev.code === "quac") {
    showFxToast(`Quắc (${ev.points} điểm)!`, "rose");
    playSfx("lose");
    hero.stood = true;
    if (state.role === "player") {
      await runOtherBotsThenDealer();
    } else {
      // Dealer bust: reveal and settle all remaining players
      handleSettleAll();
    }
    return;
  }

  if (hero.cards.length >= MAX_CARDS) {
    hero.stood = true;
    if (state.role === "player") await runOtherBotsThenDealer();
    else render();
  }
}

async function handleStand() {
  const hero = getHuman();
  if (!hero) return;
  const ev = evalXiDach(hero.cards);
  if (state.role === "player") {
    if (state.phase !== "player-turn") return;
    if (ev.points < PLAYER_MIN_STAND && ev.code !== "quac") {
      showFxToast(`Cần tối thiểu ${PLAYER_MIN_STAND} điểm để dằn bài!`, "gold");
      playSfx("alert");
      return;
    }
    hero.stood = true;
    playSfx("click");
    await runOtherBotsThenDealer();
  } else {
    if (state.phase !== "dealer-turn") return;
    if (ev.points < DEALER_MIN_CHECK && ev.code !== "quac") {
      showFxToast(`Nhà Cái cần tối thiểu ${DEALER_MIN_CHECK} điểm để xét bài!`, "gold");
      playSfx("alert");
      return;
    }
    handleSettleAll();
  }
}

function handleSettleOne(seatId) {
  if (state.role !== "dealer" || state.phase !== "dealer-turn") return;
  const dealer = getDealer();
  const dEval = evalXiDach(dealer.cards);
  if (dEval.points < DEALER_MIN_CHECK && dEval.code !== "quac") {
    showFxToast(`Nhà Cái cần tối thiểu ${DEALER_MIN_CHECK} điểm để xét bài!`, "gold");
    playSfx("alert");
    return;
  }
  const seat = getSeat(seatId);
  if (!seat || seat.settled || seat.isDealer) return;

  settleSeatAgainstDealer(seat, dealer);
  playSfx(seat.outcome === "loss" ? "score" : seat.outcome === "win" ? "capture" : "click");
  const remaining = getPlayerSeats().filter((s) => !s.settled);
  if (remaining.length === 0) {
    finalizeRound();
  } else {
    render();
  }
}

function handleSettleAll() {
  if (state.role !== "dealer" || state.phase !== "dealer-turn") return;
  const dealer = getDealer();
  const dEval = evalXiDach(dealer.cards);
  if (dEval.points < DEALER_MIN_CHECK && dEval.code !== "quac") {
    showFxToast(`Nhà Cái cần tối thiểu ${DEALER_MIN_CHECK} điểm để xét bài!`, "gold");
    playSfx("alert");
    return;
  }
  for (const seat of getPlayerSeats()) {
    if (!seat.settled) settleSeatAgainstDealer(seat, dealer);
  }
  finalizeRound();
}

function handBadgeClass(code) {
  if (code === "xi-ban" || code === "xi-dach") return "hand-badge-special";
  if (code === "ngu-linh") return "hand-badge-ngulinh";
  if (code === "quac") return "hand-badge-quac";
  if (code === "non") return "hand-badge-non";
  return "hand-badge-normal";
}

function outcomeBadgeHtml(seat) {
  if (!seat.settled || !seat.outcome) return "";
  if (seat.isDealer) return "";
  const cls =
    seat.outcome === "win"
      ? "outcome-win"
      : seat.outcome === "loss"
      ? "outcome-loss"
      : "outcome-push";
  const label =
    seat.outcome === "win"
      ? `Thắng ${fmtSigned(seat.delta)}`
      : seat.outcome === "loss"
      ? `Thua ${fmtSigned(seat.delta)}`
      : "Hòa ±0";
  return `<span class="outcome-badge ${cls}">${label}</span>`;
}

function renderSeat(seat) {
  const host = document.getElementById(`seat-${seat.id}`);
  if (!host) return;

  const isActive = state.activeSeatId === seat.id;
  host.className = "seat-card rounded-2xl p-3.5 sm:p-4";
  if (seat.isDealer) host.classList.add("seat-dealer");
  if (seat.isHuman) host.classList.add("seat-hero");
  if (isActive && state.phase !== "settled") host.classList.add("seat-active");
  if (seat.settled && !seat.isDealer) {
    if (seat.outcome === "win") host.classList.add("seat-win");
    else if (seat.outcome === "loss") host.classList.add("seat-loss");
    else if (seat.outcome === "push") host.classList.add("seat-push");
  }

  const showFace = seat.revealed || state.phase === "settled";
  const ev = seat.cards.length ? evalXiDach(seat.cards) : null;
  const handBadge =
    showFace && ev
      ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${handBadgeClass(ev.code)}">${ev.name}</span>`
      : seat.cards.length
      ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-black/40 border border-gold/25 text-dark-on-surface-variant">${seat.cards.length} lá úp</span>`
      : "";

  const statusTag =
    !seat.settled && seat.stood && seat.cards.length
      ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 border border-amber-400/40 text-amber-200">Dằn bài</span>`
      : "";

  const dealerSettleBtn =
    state.role === "dealer" &&
    state.phase === "dealer-turn" &&
    !seat.isDealer &&
    !seat.settled
      ? `<button data-settle-id="${seat.id}" type="button" class="mt-1 w-full py-1.5 rounded-lg text-xs font-extrabold bg-rose-600/90 hover:bg-rose-500 text-white border border-rose-300/60 transition">Xét bài tụ này</button>`
      : "";

  const dealerDeltaBadge =
    seat.isDealer && state.phase === "settled"
      ? `<span class="outcome-badge ${
          seat.delta > 0 ? "outcome-win" : seat.delta < 0 ? "outcome-loss" : "outcome-push"
        }">${seat.delta > 0 ? `Thu ${fmtSigned(seat.delta)}` : seat.delta < 0 ? `Trả ${fmtSigned(seat.delta)}` : "Hòa ±0"}</span>`
      : "";

  const cardSize = seat.isHuman || seat.isDealer ? "md" : "sm";
  const cardsHtml = seat.cards.length
    ? seat.cards
        .map((c) => renderCardHtml(c, { size: cardSize, faceDown: !showFace, playable: showFace && seat.isHuman }))
        .join("")
    : `<div class="text-[11px] text-dark-on-surface-variant/70 italic py-6">Chưa chia bài</div>`;

  const tightCls = seat.cards.length >= 4 && !seat.isDealer ? "card-row-tight" : "";

  host.innerHTML = `
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <div class="font-display font-extrabold text-xs sm:text-sm ${seat.isHuman ? "text-emerald-300" : seat.isDealer ? "text-gold" : "text-dark-on-surface"} truncate flex items-center gap-1.5">
          <span>${seat.icon}</span>
          <span>${seat.name}</span>
        </div>
        <div class="font-mono text-[11px] font-bold text-gold/90 mt-0.5">${fmtNum(seat.chips)} phỉnh</div>
      </div>
      <div class="flex items-center gap-1 flex-wrap justify-end shrink-0">
        ${statusTag}
        ${handBadge}
      </div>
    </div>

    <div class="card-row ${tightCls} pt-5 pb-3 px-2 gap-1.5">
      ${cardsHtml}
    </div>

    <div class="flex items-center justify-between gap-2 min-h-[22px]">
      ${seat.isDealer ? dealerDeltaBadge : outcomeBadgeHtml(seat)}
      ${seat.note ? `<span class="text-[10px] text-dark-on-surface-variant truncate">${seat.note}</span>` : ""}
    </div>
    ${dealerSettleBtn}
  `;

  const btn = host.querySelector("[data-settle-id]");
  if (btn) {
    btn.addEventListener("click", () => handleSettleOne(seat.id));
  }
}

function renderLogs() {
  const host = document.getElementById("logsList");
  const countEl = document.getElementById("logCount");
  if (!host) return;
  if (countEl) countEl.textContent = `${state.logs.length} dòng`;

  if (state.logs.length === 0) {
    host.innerHTML = `<div class="text-dark-on-surface-variant text-center py-6">Chưa có ván nào. Chọn mức cược và nhấn Chia bài!</div>`;
    return;
  }

  host.innerHTML = state.logs
    .map((entry) => {
      const color =
        entry.tone === "win"
          ? "border-emerald-400/35 bg-emerald-950/35 text-emerald-200"
          : entry.tone === "loss"
          ? "border-rose-400/35 bg-rose-950/35 text-rose-200"
          : entry.tone === "push"
          ? "border-amber-400/35 bg-amber-950/35 text-amber-200"
          : "border-gold/20 bg-dark-surface-container/70 text-dark-on-surface-variant";
      return `
        <div class="px-2.5 py-2 rounded-xl border ${color} flex items-start justify-between gap-2">
          <span class="leading-snug">${entry.text}</span>
          <span class="font-mono text-[10px] opacity-65 shrink-0">${entry.time}</span>
        </div>
      `;
    })
    .join("");
}

function render() {
  for (const s of state.seats) renderSeat(s);
  renderLogs();

  const hero = getHuman();
  const dealer = getDealer();
  const heroChipsEl = document.getElementById("heroChipsBig");
  const heroDeltaEl = document.getElementById("heroDeltaBig");
  if (heroChipsEl && hero) heroChipsEl.textContent = fmtNum(hero.chips);
  if (heroDeltaEl) {
    heroDeltaEl.textContent = fmtSigned(state.heroDeltaLast);
    heroDeltaEl.className = `font-mono text-xs font-bold ${
      state.heroDeltaLast > 0
        ? "text-emerald-300"
        : state.heroDeltaLast < 0
        ? "text-rose-300"
        : "text-dark-on-surface-variant"
    }`;
  }

  document.getElementById("statWin").textContent = String(state.stats.win);
  document.getElementById("statDraw").textContent = String(state.stats.draw);
  document.getElementById("statLoss").textContent = String(state.stats.loss);
  document.getElementById("roundBadge").textContent = `Ván #${state.round}`;
  document.getElementById("deckBadge").textContent = `Bộ bài: ${state.deck.length || 52}`;
  document.getElementById("betBadge").textContent = `Cược: ${fmtNum(state.bet)}`;
  document.getElementById("potLabel").textContent = `Mức cược bàn: ${fmtNum(state.bet)} phỉnh`;

  const roleBadge = document.getElementById("roleBadge");
  if (roleBadge) {
    roleBadge.textContent = state.role === "player" ? "Tụ con" : "Nhà Cái";
    roleBadge.className =
      state.role === "player"
        ? "px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
        : "px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-500/20 text-amber-300 border border-amber-400/40";
  }

  document.getElementById("rolePlayerBtn").classList.toggle("active", state.role === "player");
  document.getElementById("roleDealerBtn").classList.toggle("active", state.role === "dealer");

  const betControls = document.getElementById("betControls");
  const playControls = document.getElementById("playControls");
  const dealBtn = document.getElementById("dealBtn");
  const hitBtn = document.getElementById("hitBtn");
  const standBtn = document.getElementById("standBtn");
  const settleAllBtn = document.getElementById("settleAllBtn");
  const playHint = document.getElementById("playHint");

  const statusTitle = document.getElementById("statusTitle");
  const statusSubtitle = document.getElementById("statusSubtitle");
  const statusDot = document.getElementById("statusDot");
  const phaseChip = document.getElementById("phaseChip");

  const showBet = state.phase === "betting" || state.phase === "settled";
  betControls.hidden = !showBet;
  playControls.hidden = showBet;

  document.querySelectorAll("[data-bet]").forEach((btn) => {
    const val = Number(btn.dataset.bet);
    btn.classList.toggle("active", val === state.bet);
    btn.disabled = !showBet;
  });

  if (state.phase === "betting") {
    dealBtn.innerHTML = `<span class="material-symbols-outlined text-[18px]">style</span><span>Chia bài</span>`;
    statusTitle.textContent = "Chọn mức cược để chia bài";
    statusSubtitle.textContent =
      state.role === "player"
        ? "Bạn đóng vai Tụ con đấu với Nhà Cái Bot & 2 Bot cùng bàn."
        : "Bạn đóng vai Nhà Cái xét bài 3 Bot tụ con.";
    statusDot.className = "w-3 h-3 rounded-full bg-gold shrink-0";
    phaseChip.textContent = "Chờ đặt cược";
  } else if (state.phase === "settled") {
    dealBtn.innerHTML = `<span class="material-symbols-outlined text-[18px]">replay</span><span>Chơi lại</span>`;
    statusTitle.textContent =
      state.heroDeltaLast > 0
        ? `Chiến thắng! ${fmtSigned(state.heroDeltaLast)} phỉnh`
        : state.heroDeltaLast < 0
        ? `Thua ván #${state.round} (${fmtSigned(state.heroDeltaLast)} phỉnh)`
        : `Hòa ván #${state.round}!`;
    statusSubtitle.textContent = "Nhấn Chơi lại hoặc đổi mức cược để tiếp tục ván mới.";
    statusDot.className = `w-3 h-3 rounded-full shrink-0 ${
      state.heroDeltaLast > 0 ? "bg-emerald-400" : state.heroDeltaLast < 0 ? "bg-rose-400" : "bg-amber-300"
    }`;
    phaseChip.textContent = "Đã xét bài";
  } else if (state.phase === "player-turn") {
    const ev = hero ? evalXiDach(hero.cards) : null;
    const canStand = ev && (ev.points >= PLAYER_MIN_STAND || ev.code === "quac");
    hitBtn.hidden = false;
    standBtn.hidden = false;
    settleAllBtn.hidden = true;
    hitBtn.disabled = !hero || hero.cards.length >= MAX_CARDS;
    standBtn.disabled = !canStand;
    playHint.textContent = canStand
      ? `Bạn đang có ${ev.name}. Có thể Dằn bài hoặc Rút thêm (tối đa 5 lá).`
      : `Bạn đang có ${ev ? ev.name : "--"} — cần rút thêm để đủ 16 điểm!`;
    statusTitle.textContent = "Lượt của bạn";
    statusSubtitle.textContent = "Xì Bàn > Xì Dách > Ngũ Linh > 16–21 điểm > Non > Quắc.";
    statusDot.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse shrink-0";
    phaseChip.textContent = "Lượt tụ con";
  } else if (state.phase === "bot-turn") {
    hitBtn.hidden = true;
    standBtn.hidden = true;
    settleAllBtn.hidden = true;
    playHint.textContent = "Các Bot tụ con đang quyết định rút bài...";
    statusTitle.textContent = "Lượt Bot tụ con";
    statusSubtitle.textContent = "Chờ các tụ con rút xong rồi Nhà Cái xét bài.";
    statusDot.className = "w-3 h-3 rounded-full bg-sky-400 animate-pulse shrink-0";
    phaseChip.textContent = "Bot đang rút";
  } else if (state.phase === "dealer-turn") {
    if (state.role === "dealer") {
      const ev = evalXiDach(dealer.cards);
      const canSettle = ev.points >= DEALER_MIN_CHECK || ev.code === "quac";
      hitBtn.hidden = false;
      standBtn.hidden = true;
      settleAllBtn.hidden = false;
      hitBtn.disabled = dealer.cards.length >= MAX_CARDS || ev.code === "quac" || ev.code === "ngu-linh";
      settleAllBtn.disabled = !canSettle;
      playHint.textContent = canSettle
        ? `Nhà Cái đủ tuổi (${ev.name}) — bấm "Xét bài tụ này" hoặc "Xét tất cả"!`
        : `Nhà Cái có ${ev.name} — rút thêm để đủ 15 điểm mới được xét bài.`;
      statusTitle.textContent = "Lượt Nhà Cái (Bạn)";
      statusSubtitle.textContent = "Rút bài hoặc Xét bài từng tụ / tất cả tụ.";
      statusDot.className = "w-3 h-3 rounded-full bg-amber-300 animate-pulse shrink-0";
      phaseChip.textContent = "Xét bài";
    } else {
      hitBtn.hidden = true;
      standBtn.hidden = true;
      settleAllBtn.hidden = true;
      playHint.textContent = "Nhà Cái Bot đang rút bài & xét từng tụ...";
      statusTitle.textContent = "Nhà Cái đang xét bài";
      statusSubtitle.textContent = "Lật bài lần lượt để tính thưởng/phạt từng tụ.";
      statusDot.className = "w-3 h-3 rounded-full bg-amber-300 animate-pulse shrink-0";
      phaseChip.textContent = "Nhà Cái xét";
    }
  }
}

function bindEvents() {
  document.querySelectorAll("[data-bet]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = Number(btn.dataset.bet);
      if (!BET_OPTIONS.includes(val)) return;
      state.bet = val;
      playSfx("click");
      render();
    });
  });

  document.getElementById("dealBtn").addEventListener("click", () => {
    startHand();
  });
  document.getElementById("hitBtn").addEventListener("click", () => {
    handleHit();
  });
  document.getElementById("standBtn").addEventListener("click", () => {
    handleStand();
  });
  document.getElementById("settleAllBtn").addEventListener("click", () => {
    handleSettleAll();
  });

  document.getElementById("rolePlayerBtn").addEventListener("click", () => {
    if (state.role === "player") return;
    clearTimers();
    state.role = "player";
    state.phase = "betting";
    state.activeSeatId = null;
    state.heroDeltaLast = 0;
    buildSeats(false);
    playSfx("click");
    addLog("Chuyển sang chế độ Bạn làm Tụ con.", "info");
    render();
  });

  document.getElementById("roleDealerBtn").addEventListener("click", () => {
    if (state.role === "dealer") return;
    clearTimers();
    state.role = "dealer";
    state.phase = "betting";
    state.activeSeatId = null;
    state.heroDeltaLast = 0;
    buildSeats(false);
    playSfx("click");
    addLog("Chuyển sang chế độ Bạn làm Nhà Cái (xét bài từng tụ / tất cả).", "info");
    render();
  });

  document.getElementById("newMatchBtn").addEventListener("click", () => {
    clearTimers();
    state.phase = "betting";
    state.activeSeatId = null;
    state.heroDeltaLast = 0;
    state.stats = { win: 0, draw: 0, loss: 0 };
    state.round = 0;
    state.logs = [];
    buildSeats(false);
    playSfx("click");
    showFxToast("Đã đặt lại phỉnh 20.000!", "gold");
    render();
  });

  const modal = document.getElementById("rulesModal");
  const openModal = () => {
    modal.hidden = false;
    playSfx("click");
  };
  const closeModal = () => {
    modal.hidden = true;
  };
  document.getElementById("rulesBtn").addEventListener("click", openModal);
  document.getElementById("closeRulesBtn").addEventListener("click", closeModal);
  document.getElementById("closeRulesFooterBtn").addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
}

async function init() {
  buildSeats(false);
  bindEvents();
  render();
  try {
    await mountVipShell("");
  } catch (_) {}
}

init();
