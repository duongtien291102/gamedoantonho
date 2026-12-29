import { createDeck, renderCardHtml, shuffleCards } from "/shared/card-ui.js";
import { evalLieng } from "/shared/card-rules.js";
import {
  animateEntrance,
  launchConfetti,
  playSfx,
  recordGameResult,
  showFxToast,
} from "/shared/game-fx.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";

const STARTING_CHIPS = 20000;
const ANTE = 500;
const RAISE_AMOUNTS = [500, 1000, 2000];

const BOT_PROFILES = [
  { id: 1, name: "Hải Âu", avatar: "🦅", style: "balanced" },
  { id: 2, name: "Minh Khôi", avatar: "🦊", style: "bluffer" },
  { id: 3, name: "Ngọc Linh", avatar: "🐉", style: "tight" },
];

const els = {
  aiBtns: () => Array.from(document.querySelectorAll("[data-ai]")),
  rulesBtn: document.getElementById("rulesBtn"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
  resetSessionBtn: document.getElementById("resetSessionBtn"),

  humanChipsStat: document.getElementById("humanChipsStat"),
  potStat: document.getElementById("potStat"),
  handNumberStat: document.getElementById("handNumberStat"),
  recordStat: document.getElementById("recordStat"),

  botSeatsGrid: document.getElementById("botSeatsGrid"),
  tablePotValue: document.getElementById("tablePotValue"),
  currentBetBadge: document.getElementById("currentBetBadge"),
  statusHeadline: document.getElementById("statusHeadline"),
  statusSubtext: document.getElementById("statusSubtext"),

  humanSeatPanel: document.getElementById("humanSeatPanel"),
  humanSeatName: document.getElementById("humanSeatName"),
  humanDealerBadge: document.getElementById("humanDealerBadge"),
  humanStatusBadge: document.getElementById("humanStatusBadge"),
  humanSeatChips: document.getElementById("humanSeatChips"),
  humanSeatBet: document.getElementById("humanSeatBet"),
  humanHandBadge: document.getElementById("humanHandBadge"),
  humanCardsRow: document.getElementById("humanCardsRow"),

  playingActions: document.getElementById("playingActions"),
  foldBtn: document.getElementById("foldBtn"),
  callBtn: document.getElementById("callBtn"),
  callBtnLabel: document.getElementById("callBtnLabel"),
  raise500Btn: document.getElementById("raise500Btn"),
  raise1000Btn: document.getElementById("raise1000Btn"),
  raise2000Btn: document.getElementById("raise2000Btn"),
  allInBtn: document.getElementById("allInBtn"),
  allInBtnLabel: document.getElementById("allInBtnLabel"),
  actionHintText: document.getElementById("actionHintText"),

  roundEndActions: document.getElementById("roundEndActions"),
  nextHandBtn: document.getElementById("nextHandBtn"),
  nextHandBtnLabel: document.getElementById("nextHandBtnLabel"),
  restartAfterBustBtn: document.getElementById("restartAfterBustBtn"),

  roundLogList: document.getElementById("roundLogList"),
  logCountBadge: document.getElementById("logCountBadge"),
};

const state = {
  aiDifficulty: "medium", // easy | medium | hard
  phase: "idle", // idle | betting | showdown
  handNumber: 0,
  dealerIdx: 3, // rotates before hand 1 so player 0 starts as dealer or seat 1 acts first
  turnIdx: -1,
  highestBet: 0,
  needsAction: new Set(),
  players: [],
  winnerIds: new Set(),
  humanName: "Bạn",
  stats: { win: 0, loss: 0, draw: 0 },
  logs: [],
  botTimer: null,
  statusHeadline: "Sẵn sàng chia bài",
  statusSubtext: "Mỗi ván góp sàn 500 xu bàn.",
};

function formatXu(n) {
  return Number(n || 0).toLocaleString("vi-VN");
}

function clearBotTimer() {
  if (state.botTimer) {
    clearTimeout(state.botTimer);
    state.botTimer = null;
  }
}

function initPlayers() {
  state.players = [
    {
      id: 0,
      name: state.humanName,
      avatar: "",
      isHuman: true,
      chips: STARTING_CHIPS,
      bet: 0,
      folded: false,
      allIn: false,
      hand: [],
      statusText: "Chờ",
      statusKind: "wait",
      lastDelta: 0,
    },
    ...BOT_PROFILES.map((b) => ({
      id: b.id,
      name: b.name,
      avatar: b.avatar,
      style: b.style,
      isHuman: false,
      chips: STARTING_CHIPS,
      bet: 0,
      folded: false,
      allIn: false,
      hand: [],
      statusText: "Chờ",
      statusKind: "wait",
      lastDelta: 0,
    })),
  ];
}

function totalPot() {
  return state.players.reduce((sum, p) => sum + p.bet, 0);
}

function addLog(text, kind = "info") {
  state.logs.unshift({
    text,
    kind,
    hand: state.handNumber,
    time: new Date().toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
  });
  if (state.logs.length > 60) state.logs.length = 60;
}

function setStatus(headline, subtext = "") {
  state.statusHeadline = headline;
  state.statusSubtext = subtext;
}

function resetSession() {
  clearBotTimer();
  state.handNumber = 0;
  state.dealerIdx = 3;
  state.stats = { win: 0, loss: 0, draw: 0 };
  state.logs = [];
  state.winnerIds.clear();
  initPlayers();
  addLog(`Đặt lại bàn mới: mỗi người có ${formatXu(STARTING_CHIPS)} xu bàn.`, "info");
  startNewHand();
}

function startNewHand() {
  clearBotTimer();

  const human = state.players[0];
  if (human.chips < ANTE) {
    state.phase = "showdown";
    setStatus("Bạn đã hết xu bàn!", "Bấm \"Nạp lại 20.000 xu bàn\" để tiếp tục chơi.");
    render();
    return;
  }

  // Bots automatically rebuy if below ante so table always has 4 players
  for (const p of state.players) {
    if (!p.isHuman && p.chips < ANTE) {
      p.chips = STARTING_CHIPS;
      addLog(`${p.name} nạp lại ${formatXu(STARTING_CHIPS)} xu bàn để tiếp tục.`, "info");
    }
  }

  state.handNumber += 1;
  state.dealerIdx = (state.dealerIdx + 1) % state.players.length;
  state.phase = "betting";
  state.winnerIds.clear();
  state.highestBet = ANTE;
  state.needsAction = new Set();

  const deck = shuffleCards(createDeck());

  for (const p of state.players) {
    p.hand = [deck.pop(), deck.pop(), deck.pop()];
    p.folded = false;
    p.allIn = false;
    p.lastDelta = 0;
    const antePaid = Math.min(p.chips, ANTE);
    p.chips -= antePaid;
    p.bet = antePaid;
    if (p.chips === 0) {
      p.allIn = true;
      p.statusText = "Tất tay sàn";
      p.statusKind = "allin";
    } else {
      p.statusText = "Đã góp sàn";
      p.statusKind = "wait";
      state.needsAction.add(p.id);
    }
  }

  playSfx("place");
  addLog(
    `--- Ván #${state.handNumber}: Mọi người góp sàn ${formatXu(ANTE)} xu (Dealer: ${state.players[state.dealerIdx].name}) ---`,
    "info"
  );

  // If everyone somehow went all-in on the ante, resolve immediately
  if (state.needsAction.size === 0) {
    resolveShowdown();
    return;
  }

  // First actor is left of Dealer
  state.turnIdx = findNextActor(state.dealerIdx);
  const current = state.players[state.turnIdx];
  setStatus(
    current.isHuman ? "Lượt của bạn" : `Lượt của ${current.name}`,
    `Tổng gà ${formatXu(totalPot())} xu • Mức cược hiện tại ${formatXu(state.highestBet)} xu`
  );
  render();

  animateEntrance("#humanCardsRow .playing-card", { y: 18, stagger: 0.08, duration: 0.32 });
  animateEntrance("#botSeatsGrid .playing-card", { y: 10, stagger: 0.025, duration: 0.25 });

  if (!current.isHuman) {
    scheduleBotTurn(current);
  }
}

function findNextActor(fromIdx) {
  const n = state.players.length;
  for (let offset = 1; offset <= n; offset++) {
    const idx = (fromIdx + offset) % n;
    const p = state.players[idx];
    if (state.needsAction.has(p.id) && !p.folded && !p.allIn) {
      return idx;
    }
  }
  return -1;
}

function activeNonFoldedPlayers() {
  return state.players.filter((p) => !p.folded);
}

function performAction(playerIdx, action, raiseAdd = 0) {
  if (state.phase !== "betting") return;
  const player = state.players[playerIdx];
  if (!player || player.folded || player.allIn) return;

  const toCall = Math.max(0, state.highestBet - player.bet);

  if (action === "fold") {
    player.folded = true;
    player.statusText = "Úp bài";
    player.statusKind = "fold";
    state.needsAction.delete(player.id);
    playSfx("click");
    addLog(`${player.name} úp bài.`, "fold");
  } else if (action === "call") {
    const pay = Math.min(toCall, player.chips);
    player.chips -= pay;
    player.bet += pay;
    if (player.chips === 0 && pay > 0) {
      player.allIn = true;
      player.statusText = "Tất tay";
      player.statusKind = "allin";
      playSfx("capture");
      addLog(`${player.name} theo tất tay (${formatXu(pay)} xu).`, "raise");
    } else if (pay === 0) {
      player.statusText = "Xem bài";
      player.statusKind = "call";
      playSfx("click");
      addLog(`${player.name} xem bài (không tăng cược).`, "info");
    } else {
      player.statusText = `Theo ${formatXu(pay)}`;
      player.statusKind = "call";
      playSfx("place");
      addLog(`${player.name} theo ${formatXu(pay)} xu.`, "info");
    }
    state.needsAction.delete(player.id);
  } else if (action === "raise") {
    if (player.chips <= toCall) {
      performAction(playerIdx, "allin");
      return;
    }
    const desiredTotal = state.highestBet + raiseAdd;
    const maxTotal = player.bet + player.chips;
    const newTotal = Math.min(desiredTotal, maxTotal);
    const pay = newTotal - player.bet;
    const actualRaise = Math.max(0, newTotal - state.highestBet);

    player.chips -= pay;
    player.bet = newTotal;

    if (newTotal > state.highestBet) {
      state.highestBet = newTotal;
      for (const other of state.players) {
        if (other.id !== player.id && !other.folded && !other.allIn) {
          state.needsAction.add(other.id);
        }
      }
    }

    if (player.chips === 0) {
      player.allIn = true;
      player.statusText = `Tất tay`;
      player.statusKind = "allin";
      playSfx("capture");
      addLog(`${player.name} tất tay ${formatXu(player.bet)} xu!`, "raise");
    } else {
      player.statusText = `Tố +${formatXu(actualRaise)}`;
      player.statusKind = "raise";
      playSfx("score");
      addLog(`${player.name} tố thêm +${formatXu(actualRaise)} xu (tổng cược ${formatXu(player.bet)}).`, "raise");
    }
    state.needsAction.delete(player.id);
  } else if (action === "allin") {
    const pay = player.chips;
    const newTotal = player.bet + pay;
    player.chips = 0;
    player.bet = newTotal;
    player.allIn = true;

    if (newTotal > state.highestBet) {
      state.highestBet = newTotal;
      for (const other of state.players) {
        if (other.id !== player.id && !other.folded && !other.allIn) {
          state.needsAction.add(other.id);
        }
      }
    }
    player.statusText = "Tất tay!";
    player.statusKind = "allin";
    playSfx("capture");
    addLog(`${player.name} TẤT TAY tổng cược ${formatXu(player.bet)} xu!`, "raise");
    state.needsAction.delete(player.id);
  }

  // Check if only one player remains
  const alive = activeNonFoldedPlayers();
  if (alive.length === 1) {
    resolveFoldWin(alive[0]);
    return;
  }

  // Check if betting round is complete
  if (state.needsAction.size === 0) {
    resolveShowdown();
    return;
  }

  // Advance turn
  state.turnIdx = findNextActor(playerIdx);
  if (state.turnIdx === -1) {
    resolveShowdown();
    return;
  }

  const nextPlayer = state.players[state.turnIdx];
  setStatus(
    nextPlayer.isHuman ? "Lượt của bạn" : `Lượt của ${nextPlayer.name}`,
    `Tổng gà ${formatXu(totalPot())} xu • Mức cược hiện tại ${formatXu(state.highestBet)} xu`
  );
  render();

  if (!nextPlayer.isHuman) {
    scheduleBotTurn(nextPlayer);
  }
}

function scheduleBotTurn(bot) {
  clearBotTimer();
  bot.statusText = "Đang nghĩ...";
  bot.statusKind = "think";
  render();

  const delay = 620 + Math.floor(Math.random() * 480);
  state.botTimer = setTimeout(() => {
    state.botTimer = null;
    if (state.phase !== "betting") return;
    if (state.turnIdx !== bot.id) return;
    const decision = chooseBotAction(bot);
    performAction(bot.id, decision.action, decision.raiseAdd || 0);
  }, delay);
}

/**
 * Compute bot decision based on evalLieng hand strength, pot odds, and AI difficulty.
 */
function chooseBotAction(bot) {
  const ev = evalLieng(bot.hand);
  const toCall = Math.max(0, state.highestBet - bot.bet);
  const pot = totalPot();
  const potOdds = toCall > 0 ? toCall / Math.max(1, pot + toCall) : 0;

  // Normalized hand strength roughly 0..1
  let strength = 0;
  if (ev.tier === 4) {
    strength = 0.99; // Sáp
  } else if (ev.tier === 3) {
    strength = 0.9 + ((ev.key?.[1] ?? 3) / 14) * 0.08; // Liêng
  } else if (ev.tier === 2) {
    strength = 0.8 + ((ev.key?.[1] ?? 40) / 60) * 0.08; // Ảnh
  } else {
    const pts = ev.key?.[1] ?? 0;
    const highTie = ev.key?.[2] ?? 0;
    strength = (pts / 9) * 0.7 + (highTie / 60) * 0.08;
  }

  // Personality tweak
  const bluffBias =
    bot.style === "bluffer" ? 0.14 : bot.style === "tight" ? -0.05 : 0.03;

  const r = Math.random();

  // Can check for free?
  if (toCall === 0) {
    if (state.aiDifficulty === "easy") {
      if (strength >= 0.72 && r < 0.45) return { action: "raise", raiseAdd: 500 };
      return { action: "call" };
    }
    if (strength >= 0.88 && r < 0.8) {
      return { action: "raise", raiseAdd: r < 0.35 ? 2000 : 1000 };
    }
    if (strength >= 0.6 && r < 0.55) {
      return { action: "raise", raiseAdd: r < 0.2 ? 1000 : 500 };
    }
    if (r < 0.12 + bluffBias) {
      return { action: "raise", raiseAdd: 500 };
    }
    return { action: "call" };
  }

  // Facing a bet
  if (state.aiDifficulty === "easy") {
    if (bot.chips <= toCall) {
      return strength >= 0.28 || r < 0.45 ? { action: "allin" } : { action: "fold" };
    }
    if (strength < 0.22 && r < 0.45) return { action: "fold" };
    if (strength >= 0.78 && r < 0.5) return { action: "raise", raiseAdd: 500 };
    return { action: "call" };
  }

  if (state.aiDifficulty === "medium") {
    if (strength >= 0.9 && bot.chips > toCall) {
      return r < 0.35 ? { action: "allin" } : { action: "raise", raiseAdd: r < 0.65 ? 2000 : 1000 };
    }
    if (strength >= 0.75 && bot.chips > toCall && r < 0.45) {
      return { action: "raise", raiseAdd: 1000 };
    }
    if (strength + bluffBias * 0.6 < potOdds + 0.14 && toCall >= 1000) {
      return { action: "fold" };
    }
    if (strength < 0.25 && toCall >= 500 && r < 0.68) {
      return { action: "fold" };
    }
    if (bot.chips <= toCall) {
      return strength >= 0.5 ? { action: "allin" } : { action: "fold" };
    }
    return { action: "call" };
  }

  // Hard AI: respects pot odds, value-bets strong hands, folds trash, mixes bluffs
  if (strength >= 0.92) {
    if (bot.chips <= toCall) return { action: "allin" };
    if (r < 0.45) return { action: "allin" };
    return { action: "raise", raiseAdd: r < 0.7 ? 2000 : 1000 };
  }
  if (strength >= 0.78) {
    if (bot.chips <= toCall) return { action: "allin" };
    if (r < 0.55) return { action: "raise", raiseAdd: r < 0.25 ? 2000 : 1000 };
    return { action: "call" };
  }
  if (strength >= 0.55) {
    if (toCall >= 4000 && strength < 0.66 && r < 0.55) return { action: "fold" };
    if (bot.chips > toCall && toCall <= 1000 && r < 0.25) return { action: "raise", raiseAdd: 500 };
    return { action: "call" };
  }
  // Weak hand
  if (potOdds > 0.32 && r > bluffBias + 0.08) return { action: "fold" };
  if (toCall >= 1000 && r > bluffBias + 0.12) return { action: "fold" };
  if (toCall <= 500 && r < bluffBias + 0.18 && bot.chips > toCall) {
    return { action: "raise", raiseAdd: 500 };
  }
  if (strength < 0.28 && r < 0.72) return { action: "fold" };
  return bot.chips <= toCall ? { action: "fold" } : { action: "call" };
}

function distributeSidePots() {
  const contribs = state.players.map((p) => ({
    player: p,
    remaining: p.bet,
    eval: p.folded ? { score: -1, name: "Úp bài", tier: 0 } : evalLieng(p.hand),
  }));

  const winnings = new Map(state.players.map((p) => [p.id, 0]));
  const potWinners = new Set();

  while (true) {
    const active = contribs.filter((c) => c.remaining > 0);
    if (active.length === 0) break;

    const minLayer = Math.min(...active.map((c) => c.remaining));
    let layerPot = 0;
    const eligible = [];

    for (const c of active) {
      c.remaining -= minLayer;
      layerPot += minLayer;
      if (!c.player.folded) {
        eligible.push(c);
      }
    }

    if (eligible.length === 0) continue;

    let bestScore = -1;
    for (const e of eligible) {
      if (e.eval.score > bestScore) bestScore = e.eval.score;
    }
    const winners = eligible.filter((e) => e.eval.score === bestScore);
    const share = Math.floor(layerPot / winners.length);
    const remainder = layerPot % winners.length;

    winners.forEach((w, idx) => {
      const award = share + (idx === 0 ? remainder : 0);
      winnings.set(w.player.id, (winnings.get(w.player.id) || 0) + award);
      potWinners.add(w.player.id);
    });
  }

  return { winnings, potWinners };
}

function resolveFoldWin(winner) {
  clearBotTimer();
  const pot = totalPot();
  state.phase = "showdown";
  state.turnIdx = -1;
  state.winnerIds = new Set([winner.id]);

  for (const p of state.players) {
    p.lastDelta = p.id === winner.id ? pot - p.bet : -p.bet;
  }
  winner.chips += pot;
  winner.statusText = `Thắng +${formatXu(pot)}`;
  winner.statusKind = "win";

  const human = state.players[0];
  addLog(`${winner.name} thắng ván #${state.handNumber} (tất cả úp bài), nhận ${formatXu(pot)} xu!`, "win");
  setStatus(
    winner.isHuman ? `Bạn thắng ${formatXu(pot)} xu!` : `${winner.name} thắng ${formatXu(pot)} xu`,
    "Mọi đối thủ đã úp bài — không cần lật bài."
  );

  if (winner.isHuman) {
    state.stats.win += 1;
    playSfx("win");
    launchConfetti({ count: 75 });
    showFxToast(`🏆 Thắng trọn gà +${formatXu(pot)} xu!`, "emerald");
    recordGameResult("lieng", "win", Math.max(0, human.lastDelta));
  } else {
    state.stats.loss += 1;
    playSfx("lose");
    showFxToast(`${winner.name} gom gà ${formatXu(pot)} xu`, "rose");
    recordGameResult("lieng", "loss", human.lastDelta);
  }

  render();
}

function resolveShowdown() {
  clearBotTimer();
  state.phase = "showdown";
  state.turnIdx = -1;

  const { winnings, potWinners } = distributeSidePots();
  state.winnerIds = potWinners;

  const winnerNames = [];
  for (const p of state.players) {
    const won = winnings.get(p.id) || 0;
    p.chips += won;
    p.lastDelta = won - p.bet;

    if (potWinners.has(p.id)) {
      const ev = evalLieng(p.hand);
      p.statusText = `THẮNG +${formatXu(won)}`;
      p.statusKind = "win";
      winnerNames.push(`${p.name} (${ev.name})`);
    } else if (!p.folded) {
      p.statusText = "Thua bài";
      p.statusKind = "fold";
    }
  }

  const human = state.players[0];
  const humanWon = winnings.get(0) || 0;
  const pot = totalPot();

  addLog(
    `Lật bài ván #${state.handNumber}: ${winnerNames.join(", ")} thắng gà ${formatXu(pot)} xu!`,
    "win"
  );

  if (potWinners.has(0) && potWinners.size === 1) {
    state.stats.win += 1;
    playSfx("win");
    launchConfetti({ count: 95 });
    const ev = evalLieng(human.hand);
    showFxToast(`🏆 ${ev.name}! Bạn thắng +${formatXu(humanWon)} xu`, "gold");
    setStatus(`Bạn thắng gà ${formatXu(humanWon)} xu!`, `Bài của bạn: ${ev.name}`);
    recordGameResult("lieng", "win", Math.max(0, human.lastDelta));
  } else if (potWinners.has(0) && potWinners.size > 1) {
    state.stats.draw += 1;
    playSfx("score");
    showFxToast(`Hòa bài! Chia gà nhận +${formatXu(humanWon)} xu`, "emerald");
    setStatus(`Chia gà: nhận ${formatXu(humanWon)} xu`, winnerNames.join(" • "));
    recordGameResult("lieng", "draw", Math.max(0, human.lastDelta));
  } else {
    state.stats.loss += 1;
    playSfx("lose");
    showFxToast(`Bạn thua ván #${state.handNumber} (${formatXu(human.lastDelta)} xu)`, "rose");
    setStatus(`Thắng cuộc: ${winnerNames.join(", ")}`, `Tổng gà ${formatXu(pot)} xu`);
    recordGameResult("lieng", "loss", human.lastDelta);
  }

  render();
  animateEntrance("#botSeatsGrid .playing-card", { y: 12, stagger: 0.04, duration: 0.3 });
}

function renderBotSeats() {
  const bots = state.players.slice(1);
  els.botSeatsGrid.innerHTML = bots
    .map((bot) => {
      const isTurn = state.phase === "betting" && state.turnIdx === bot.id;
      const isWinner = state.phase === "showdown" && state.winnerIds.has(bot.id);
      const isDealer = state.handNumber > 0 && state.dealerIdx === bot.id;
      const revealCards = state.phase === "showdown" && !bot.folded && bot.hand.length === 3;
      const ev = revealCards ? evalLieng(bot.hand) : null;

      const seatCls = [
        "seat-panel rounded-2xl p-3 flex flex-col gap-1",
        isTurn ? "active-turn" : "",
        bot.folded ? "folded-seat" : "",
        isWinner ? "winner-card" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const cardsHtml =
        bot.hand.length === 3
          ? bot.hand
              .map((c) =>
                renderCardHtml(c, {
                  size: "sm",
                  faceDown: !revealCards,
                  playable: revealCards,
                })
              )
              .join("")
          : Array.from({ length: 3 })
              .map(() => renderCardHtml(null, { size: "sm", faceDown: true }))
              .join("");

      const badgeHtml = ev
        ? `<span class="hand-badge hand-tier-${ev.tier}">${escapeHtml(ev.name)}</span>`
        : `<span class="hand-badge hand-tier-0">${bot.folded ? "Đã úp" : "Úp bài"}</span>`;

      return `
        <div class="${seatCls}">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <div class="w-8 h-8 rounded-full bg-dark-surface-container border border-gold/45 grid place-items-center text-base shrink-0">
                ${bot.avatar}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-display font-bold text-xs sm:text-sm text-dark-on-surface truncate">${escapeHtml(bot.name)}</span>
                  ${isDealer ? `<span class="dealer-chip" title="Dealer">D</span>` : ""}
                </div>
                <div class="font-mono text-[11px] text-gold font-bold">${formatXu(bot.chips)} xu</div>
              </div>
            </div>
            <span class="status-pill status-${bot.statusKind}">${escapeHtml(bot.statusText)}</span>
          </div>

          <div class="bot-cards-row pt-5 pb-3 min-h-[104px]">
            ${cardsHtml}
          </div>

          <div class="flex items-center justify-between gap-2 pt-0.5">
            <span class="font-mono text-[11px] text-emerald-200/85">Cược: ${formatXu(bot.bet)}</span>
            ${badgeHtml}
          </div>
        </div>
      `;
    })
    .join("");
}

function renderHumanSeat() {
  const human = state.players[0];
  const isTurn = state.phase === "betting" && state.turnIdx === 0;
  const isWinner = state.phase === "showdown" && state.winnerIds.has(0);
  const isDealer = state.handNumber > 0 && state.dealerIdx === 0;

  els.humanSeatPanel.classList.toggle("active-turn", isTurn);
  els.humanSeatPanel.classList.toggle("folded-seat", human.folded);
  els.humanSeatPanel.classList.toggle("winner-card", isWinner);

  els.humanSeatName.textContent = human.name;
  els.humanDealerBadge.hidden = !isDealer;
  els.humanStatusBadge.textContent = human.statusText;
  els.humanStatusBadge.className = `status-pill status-${human.statusKind}`;
  els.humanSeatChips.textContent = `${formatXu(human.chips)} xu`;
  els.humanSeatBet.textContent = `Đã cược: ${formatXu(human.bet)}`;

  if (human.hand.length === 3) {
    const ev = evalLieng(human.hand);
    els.humanHandBadge.textContent = human.folded ? `${ev.name} (đã úp)` : ev.name;
    els.humanHandBadge.className = `hand-badge hand-tier-${human.folded ? 0 : ev.tier}`;
    els.humanCardsRow.innerHTML = human.hand
      .map((c) =>
        renderCardHtml(c, {
          size: "lg",
          faceDown: false,
          playable: !human.folded,
          disabled: human.folded,
        })
      )
      .join("");
  } else {
    els.humanHandBadge.textContent = "--";
    els.humanHandBadge.className = "hand-badge hand-tier-0";
    els.humanCardsRow.innerHTML = Array.from({ length: 3 })
      .map(() => renderCardHtml(null, { size: "lg", faceDown: true }))
      .join("");
  }
}

function renderActions() {
  const human = state.players[0];
  const isHumanTurn = state.phase === "betting" && state.turnIdx === 0 && !human.folded && !human.allIn;
  const isShowdown = state.phase === "showdown";

  els.playingActions.hidden = isShowdown;
  els.roundEndActions.hidden = !isShowdown;

  if (isShowdown) {
    const busted = human.chips < ANTE;
    els.nextHandBtn.hidden = busted;
    els.restartAfterBustBtn.hidden = !busted;
    els.nextHandBtnLabel.textContent = `Chơi ván #${state.handNumber + 1}`;
    return;
  }

  const toCall = Math.max(0, state.highestBet - human.bet);

  els.foldBtn.disabled = !isHumanTurn;
  els.callBtn.disabled = !isHumanTurn;
  els.allInBtn.disabled = !isHumanTurn || human.chips <= 0;

  if (toCall === 0) {
    els.callBtnLabel.textContent = "Xem (0)";
  } else if (human.chips <= toCall) {
    els.callBtnLabel.textContent = `Theo tất tay (${formatXu(human.chips)})`;
  } else {
    els.callBtnLabel.textContent = `Theo (${formatXu(toCall)})`;
  }

  els.allInBtnLabel.textContent = `Tất tay (${formatXu(human.chips)})`;

  const raiseBtns = [
    { btn: els.raise500Btn, amt: RAISE_AMOUNTS[0] },
    { btn: els.raise1000Btn, amt: RAISE_AMOUNTS[1] },
    { btn: els.raise2000Btn, amt: RAISE_AMOUNTS[2] },
  ];

  for (const { btn, amt } of raiseBtns) {
    btn.disabled = !isHumanTurn || human.chips <= toCall || human.chips < toCall + amt;
  }

  if (isHumanTurn) {
    els.actionHintText.textContent =
      toCall > 0
        ? `Cần bỏ thêm ${formatXu(toCall)} xu để theo mức cược ${formatXu(state.highestBet)} xu.`
        : `Chưa có ai tố thêm. Bạn có thể Xem miễn phí hoặc Tố để gây áp lực!`;
  } else if (state.phase === "betting" && state.turnIdx > 0) {
    els.actionHintText.textContent = `Đang chờ ${state.players[state.turnIdx]?.name || "Bot"} hành động...`;
  } else {
    els.actionHintText.textContent = "Chờ chia bài để bắt đầu lượt tố cược.";
  }
}

function renderLogs() {
  els.logCountBadge.textContent = `${state.logs.length} dòng`;
  if (state.logs.length === 0) {
    els.roundLogList.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có diễn biến nào.</div>`;
    return;
  }
  els.roundLogList.innerHTML = state.logs
    .map((entry) => {
      const cls =
        entry.kind === "win"
          ? "log-win"
          : entry.kind === "raise"
          ? "log-raise"
          : entry.kind === "fold"
          ? "log-fold"
          : "";
      return `
        <div class="log-entry ${cls} flex items-start justify-between gap-2">
          <span class="text-dark-on-surface leading-snug">${escapeHtml(entry.text)}</span>
          <span class="text-[10px] font-mono text-dark-on-surface-variant shrink-0">${entry.time}</span>
        </div>
      `;
    })
    .join("");
}

function render() {
  const human = state.players[0];
  const pot = totalPot();

  els.humanChipsStat.textContent = formatXu(human.chips);
  els.potStat.textContent = formatXu(pot);
  els.handNumberStat.textContent = `Ván #${state.handNumber}`;
  els.recordStat.textContent = `${state.stats.win}T • ${state.stats.loss}B • ${state.stats.draw}H`;

  els.tablePotValue.textContent = `${formatXu(pot)} xu`;
  els.currentBetBadge.textContent = `Cược: ${formatXu(state.highestBet)}`;
  els.statusHeadline.textContent = state.statusHeadline;
  els.statusSubtext.textContent = state.statusSubtext;

  renderBotSeats();
  renderHumanSeat();
  renderActions();
  renderLogs();
}

function bindEvents() {
  els.aiBtns().forEach((btn) => {
    btn.addEventListener("click", () => {
      state.aiDifficulty = btn.dataset.ai || "medium";
      els.aiBtns().forEach((b) => b.classList.toggle("active", b === btn));
      playSfx("click");
      const label =
        state.aiDifficulty === "easy" ? "Dễ" : state.aiDifficulty === "hard" ? "Khó" : "Vừa";
      showFxToast(`Độ khó Bot: ${label}`, "gold");
      addLog(`Đổi độ khó Bot sang: ${label}.`, "info");
      renderLogs();
    });
  });

  els.foldBtn.addEventListener("click", () => performAction(0, "fold"));
  els.callBtn.addEventListener("click", () => performAction(0, "call"));
  els.raise500Btn.addEventListener("click", () => performAction(0, "raise", 500));
  els.raise1000Btn.addEventListener("click", () => performAction(0, "raise", 1000));
  els.raise2000Btn.addEventListener("click", () => performAction(0, "raise", 2000));
  els.allInBtn.addEventListener("click", () => performAction(0, "allin"));

  els.nextHandBtn.addEventListener("click", () => {
    playSfx("click");
    startNewHand();
  });

  els.restartAfterBustBtn.addEventListener("click", () => {
    playSfx("click");
    resetSession();
  });

  els.resetSessionBtn.addEventListener("click", () => {
    playSfx("click");
    resetSession();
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

async function boot() {
  initPlayers();
  bindEvents();
  render();

  const me = await mountVipShell("lobby");
  if (me && me.username) {
    state.humanName = me.username;
    state.players[0].name = me.username;
  }
  startNewHand();
}

boot();
