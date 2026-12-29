import { createDeck, renderCardHtml, shuffleCards } from "/shared/card-ui.js";
import {
  animateEntrance,
  launchConfetti,
  playSfx,
  recordGameResult,
  showFxToast,
} from "/shared/game-fx.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";
import {
  ANTE,
  BOT_PROFILES,
  RAISE_AMOUNTS,
  STARTING_CHIPS,
  XITO_RANKS,
  compareHands,
  distributeSidePots,
  evalXiToHand,
} from "./rules.js";
import { chooseBotAction } from "./ai.js";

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

  streetPills: () => Array.from(document.querySelectorAll("#streetStepper [data-street]")),
  botSeatsGrid: document.getElementById("botSeatsGrid"),
  tablePotValue: document.getElementById("tablePotValue"),
  currentBetBadge: document.getElementById("currentBetBadge"),
  statusHeadline: document.getElementById("statusHeadline"),
  statusSubtext: document.getElementById("statusSubtext"),

  humanSeatPanel: document.getElementById("humanSeatPanel"),
  humanSeatName: document.getElementById("humanSeatName"),
  humanLeadBadge: document.getElementById("humanLeadBadge"),
  humanStatusBadge: document.getElementById("humanStatusBadge"),
  humanSeatChips: document.getElementById("humanSeatChips"),
  humanSeatBet: document.getElementById("humanSeatBet"),
  humanStreetBet: document.getElementById("humanStreetBet"),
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

  rankingRows: () => Array.from(document.querySelectorAll("#rankingGuideList [data-rank-tier]")),
  roundLogList: document.getElementById("roundLogList"),
  logCountBadge: document.getElementById("logCountBadge"),
};

const state = {
  aiDifficulty: "medium", // easy | medium | hard
  phase: "idle", // idle | betting | dealing | showdown
  streetCards: 0, // 2, 3, 4, 5
  handNumber: 0,
  leadIdx: -1, // player with highest visible hand this street
  turnIdx: -1,
  highestStreetBet: 0,
  needsAction: new Set(),
  deck: [],
  players: [],
  winnerIds: new Set(),
  humanName: "Bạn",
  stats: { win: 0, loss: 0, draw: 0 },
  logs: [],
  botTimer: null,
  dealTimer: null,
  statusHeadline: "Sẵn sàng chia bài",
  statusSubtext: "Mỗi ván góp sàn 500 xu bàn, chia 1 lá tẩy + 1 lá ngửa.",
};

function formatXu(n) {
  return Number(n || 0).toLocaleString("vi-VN");
}

function clearTimers() {
  if (state.botTimer) {
    clearTimeout(state.botTimer);
    state.botTimer = null;
  }
  if (state.dealTimer) {
    clearTimeout(state.dealTimer);
    state.dealTimer = null;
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
      bet: 0, // total hand contribution (for side-pots)
      streetBet: 0, // current betting street contribution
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
      streetBet: 0,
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

function activeNonFoldedPlayers() {
  return state.players.filter((p) => !p.folded);
}

function activeActingPlayers() {
  return state.players.filter((p) => !p.folded && !p.allIn);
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
  if (state.logs.length > 80) state.logs.length = 80;
}

function setStatus(headline, subtext = "") {
  state.statusHeadline = headline;
  state.statusSubtext = subtext;
}

function createXiToDeck() {
  return shuffleCards(createDeck({ ranks: XITO_RANKS }));
}

function findHighestVisiblePlayer() {
  const candidates = activeNonFoldedPlayers();
  if (candidates.length === 0) return -1;

  let best = candidates[0];
  let bestEval = evalXiToHand(best.hand.slice(1));

  for (let i = 1; i < candidates.length; i++) {
    const p = candidates[i];
    const ev = evalXiToHand(p.hand.slice(1));
    if (compareHands(ev, bestEval) > 0) {
      best = p;
      bestEval = ev;
    }
  }
  return best.id;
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

function resetSession() {
  clearTimers();
  state.handNumber = 0;
  state.streetCards = 0;
  state.leadIdx = -1;
  state.turnIdx = -1;
  state.stats = { win: 0, loss: 0, draw: 0 };
  state.logs = [];
  state.winnerIds.clear();
  initPlayers();
  addLog(`Đặt lại bàn mới: mỗi người có ${formatXu(STARTING_CHIPS)} xu bàn.`, "info");
  startNewHand();
}

function startNewHand() {
  clearTimers();

  const human = state.players[0];
  if (human.chips < ANTE) {
    state.phase = "showdown";
    setStatus("Bạn đã hết xu bàn!", "Bấm \"Nạp lại 20.000 xu bàn\" để tiếp tục chơi.");
    render();
    return;
  }

  for (const p of state.players) {
    if (!p.isHuman && p.chips < ANTE) {
      p.chips = STARTING_CHIPS;
      addLog(`${p.name} nạp lại ${formatXu(STARTING_CHIPS)} xu bàn để tiếp tục.`, "info");
    }
  }

  state.handNumber += 1;
  state.streetCards = 2;
  state.phase = "betting";
  state.winnerIds.clear();
  state.highestStreetBet = 0;
  state.needsAction = new Set();
  state.deck = createXiToDeck();

  for (const p of state.players) {
    p.hand = [state.deck.pop(), state.deck.pop()]; // [0] hole card, [1] face-up card
    p.folded = false;
    p.allIn = false;
    p.lastDelta = 0;
    const antePaid = Math.min(p.chips, ANTE);
    p.chips -= antePaid;
    p.bet = antePaid;
    p.streetBet = 0;
    if (p.chips === 0) {
      p.allIn = true;
      p.statusText = "Tất tay sàn";
      p.statusKind = "allin";
    } else {
      p.statusText = "Đã góp sàn";
      p.statusKind = "wait";
    }
  }

  playSfx("place");
  addLog(
    `--- Ván #${state.handNumber}: Góp sàn ${formatXu(ANTE)} xu • Chia 1 lá tẩy + 1 lá ngửa ---`,
    "info"
  );

  beginStreetBetting(true);
  animateEntrance("#humanCardsRow .playing-card", { y: 18, stagger: 0.08, duration: 0.32 });
  animateEntrance("#botSeatsGrid .playing-card", { y: 10, stagger: 0.025, duration: 0.25 });
}

function beginStreetBetting(isFirstStreet = false) {
  state.highestStreetBet = 0;
  state.needsAction = new Set();

  for (const p of state.players) {
    p.streetBet = 0;
    if (!p.folded && !p.allIn) {
      state.needsAction.add(p.id);
      if (!isFirstStreet) {
        p.statusText = "Chờ lượt";
        p.statusKind = "wait";
      }
    }
  }

  state.leadIdx = findHighestVisiblePlayer();
  const leader = state.players[state.leadIdx];
  const leaderVis = leader ? evalXiToHand(leader.hand.slice(1)) : null;

  if (leader && leaderVis) {
    const roundNo = state.streetCards - 1;
    addLog(
      `Vòng ${roundNo}/4 (${state.streetCards} lá): ${leader.name} có bài ngửa cao nhất (${leaderVis.name}) — hành động trước.`,
      "info"
    );
  }

  const acting = activeActingPlayers();
  if (acting.length <= 1 && state.streetCards < 5) {
    // Auto-runout remaining face-up cards when <= 1 player can still bet
    advanceToNextStreet();
    return;
  }
  if (acting.length === 0) {
    resolveShowdown();
    return;
  }

  // First actor is leader if eligible, else next eligible clockwise
  if (leader && !leader.folded && !leader.allIn) {
    state.turnIdx = leader.id;
  } else {
    state.turnIdx = findNextActor(state.leadIdx);
  }

  if (state.turnIdx === -1) {
    advanceToNextStreet();
    return;
  }

  state.phase = "betting";
  const current = state.players[state.turnIdx];
  setStatus(
    current.isHuman ? `Vòng ${state.streetCards - 1}/4 • Lượt của bạn` : `Vòng ${state.streetCards - 1}/4 • Lượt ${current.name}`,
    `Bài ngửa mạnh nhất: ${leader ? leader.name : "--"} (${leaderVis ? leaderVis.name : "--"})`
  );
  render();

  if (!current.isHuman) {
    scheduleBotTurn(current);
  }
}

function advanceToNextStreet() {
  clearTimers();
  const alive = activeNonFoldedPlayers();
  if (alive.length <= 1) {
    if (alive.length === 1) resolveFoldWin(alive[0]);
    return;
  }

  if (state.streetCards >= 5) {
    resolveShowdown();
    return;
  }

  state.phase = "dealing";
  state.streetCards += 1;

  for (const p of alive) {
    if (state.deck.length > 0) {
      p.hand.push(state.deck.pop());
    }
  }

  playSfx("place");
  setStatus(
    `Chia lá thứ ${state.streetCards}...`,
    `Đang chuẩn bị Vòng ${state.streetCards - 1}/4`
  );
  render();
  animateEntrance("#humanCardsRow .playing-card:last-child", { y: -14, duration: 0.28 });

  const autoRunout = activeActingPlayers().length <= 1;
  state.dealTimer = setTimeout(() => {
    state.dealTimer = null;
    if (autoRunout) {
      advanceToNextStreet();
    } else {
      beginStreetBetting(false);
    }
  }, autoRunout ? 750 : 420);
}

function performAction(playerIdx, action, raiseAdd = 0) {
  if (state.phase !== "betting") return;
  const player = state.players[playerIdx];
  if (!player || player.folded || player.allIn) return;

  const toCall = Math.max(0, state.highestStreetBet - player.streetBet);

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
    player.streetBet += pay;
    if (player.chips === 0 && pay > 0) {
      player.allIn = true;
      player.statusText = "Tất tay";
      player.statusKind = "allin";
      playSfx("capture");
      addLog(`${player.name} theo tất tay (${formatXu(pay)} xu).`, "raise");
    } else if (pay === 0) {
      player.statusText = "Nhường";
      player.statusKind = "call";
      playSfx("click");
      addLog(`${player.name} nhường (Check).`, "info");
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
    const desiredTotal = state.highestStreetBet + raiseAdd;
    const maxTotal = player.streetBet + player.chips;
    const newStreetTotal = Math.min(desiredTotal, maxTotal);
    const pay = newStreetTotal - player.streetBet;
    const actualRaise = Math.max(0, newStreetTotal - state.highestStreetBet);

    player.chips -= pay;
    player.bet += pay;
    player.streetBet = newStreetTotal;

    if (newStreetTotal > state.highestStreetBet) {
      state.highestStreetBet = newStreetTotal;
      for (const other of state.players) {
        if (other.id !== player.id && !other.folded && !other.allIn) {
          state.needsAction.add(other.id);
        }
      }
    }

    if (player.chips === 0) {
      player.allIn = true;
      player.statusText = "Tất tay!";
      player.statusKind = "allin";
      playSfx("capture");
      addLog(`${player.name} tất tay ${formatXu(pay)} xu (tổng ván ${formatXu(player.bet)})!`, "raise");
    } else {
      player.statusText = `Tố +${formatXu(actualRaise)}`;
      player.statusKind = "raise";
      playSfx("score");
      addLog(`${player.name} tố +${formatXu(actualRaise)} xu (cược vòng ${formatXu(player.streetBet)}).`, "raise");
    }
    state.needsAction.delete(player.id);
  } else if (action === "allin") {
    const pay = player.chips;
    const newStreetTotal = player.streetBet + pay;
    player.chips = 0;
    player.bet += pay;
    player.streetBet = newStreetTotal;
    player.allIn = true;

    if (newStreetTotal > state.highestStreetBet) {
      state.highestStreetBet = newStreetTotal;
      for (const other of state.players) {
        if (other.id !== player.id && !other.folded && !other.allIn) {
          state.needsAction.add(other.id);
        }
      }
    }

    player.statusText = "Tất tay!";
    player.statusKind = "allin";
    playSfx("capture");
    addLog(`${player.name} TẤT TAY thêm ${formatXu(pay)} xu (tổng ván ${formatXu(player.bet)})!`, "raise");
    state.needsAction.delete(player.id);
  }

  // Only one player left? Immediate win without showdown
  const alive = activeNonFoldedPlayers();
  if (alive.length === 1) {
    resolveFoldWin(alive[0]);
    return;
  }

  // Betting round complete? Move to next street or showdown
  if (state.needsAction.size === 0) {
    advanceToNextStreet();
    return;
  }

  const nextIdx = findNextActor(playerIdx);
  if (nextIdx === -1) {
    advanceToNextStreet();
    return;
  }

  state.turnIdx = nextIdx;
  const nextPlayer = state.players[nextIdx];
  setStatus(
    nextPlayer.isHuman
      ? `Vòng ${state.streetCards - 1}/4 • Lượt của bạn`
      : `Vòng ${state.streetCards - 1}/4 • Lượt ${nextPlayer.name}`,
    `Tổng gà ${formatXu(totalPot())} xu • Cược vòng ${formatXu(state.highestStreetBet)} xu`
  );
  render();

  if (!nextPlayer.isHuman) {
    scheduleBotTurn(nextPlayer);
  }
}

function scheduleBotTurn(bot) {
  clearTimers();
  bot.statusText = "Đang nghĩ...";
  bot.statusKind = "think";
  render();

  const delay = 620 + Math.floor(Math.random() * 460);
  state.botTimer = setTimeout(() => {
    state.botTimer = null;
    if (state.phase !== "betting" || state.turnIdx !== bot.id) return;
    const decision = chooseBotAction(bot, {
      players: state.players,
      highestStreetBet: state.highestStreetBet,
      pot: totalPot(),
      streetCards: state.streetCards,
      aiDifficulty: state.aiDifficulty,
    });
    performAction(bot.id, decision.action, decision.raiseAdd || 0);
  }, delay);
}

function resolveFoldWin(winner) {
  clearTimers();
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
  addLog(`${winner.name} thắng ván #${state.handNumber} (mọi đối thủ úp bài), nhận ${formatXu(pot)} xu!`, "win");
  setStatus(
    winner.isHuman ? `Bạn thắng ${formatXu(pot)} xu!` : `${winner.name} thắng ${formatXu(pot)} xu`,
    "Mọi đối thủ đã úp bài — không cần lật bài tẩy."
  );

  if (winner.isHuman) {
    state.stats.win += 1;
    playSfx("win");
    launchConfetti({ count: 80 });
    showFxToast(`🏆 Thắng trọn gà +${formatXu(pot)} xu!`, "emerald");
    recordGameResult("xi-to", "win", Math.max(0, human.lastDelta));
  } else {
    state.stats.loss += 1;
    playSfx("lose");
    showFxToast(`${winner.name} gom gà ${formatXu(pot)} xu`, "rose");
    recordGameResult("xi-to", "loss", human.lastDelta);
  }

  render();
}

function resolveShowdown() {
  clearTimers();
  state.phase = "showdown";
  state.turnIdx = -1;

  const { winnings, potWinners } = distributeSidePots(state.players);
  state.winnerIds = potWinners;

  const winnerNames = [];
  for (const p of state.players) {
    const won = winnings.get(p.id) || 0;
    p.chips += won;
    p.lastDelta = won - p.bet;

    if (potWinners.has(p.id)) {
      const ev = evalXiToHand(p.hand);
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
    launchConfetti({ count: 100 });
    const ev = evalXiToHand(human.hand);
    showFxToast(`🏆 ${ev.name}! Bạn thắng +${formatXu(humanWon)} xu`, "gold");
    setStatus(`Bạn thắng gà ${formatXu(humanWon)} xu!`, `Bài của bạn: ${ev.name}`);
    recordGameResult("xi-to", "win", Math.max(0, human.lastDelta));
  } else if (potWinners.has(0) && potWinners.size > 1) {
    state.stats.draw += 1;
    playSfx("score");
    showFxToast(`Chia gà! Bạn nhận +${formatXu(humanWon)} xu`, "emerald");
    setStatus(`Chia gà: nhận ${formatXu(humanWon)} xu`, winnerNames.join(" • "));
    recordGameResult("xi-to", "draw", Math.max(0, human.lastDelta));
  } else {
    state.stats.loss += 1;
    playSfx("lose");
    showFxToast(`Bạn thua ván #${state.handNumber} (${formatXu(human.lastDelta)} xu)`, "rose");
    setStatus(`Thắng cuộc: ${winnerNames.join(", ")}`, `Tổng gà ${formatXu(pot)} xu`);
    recordGameResult("xi-to", "loss", human.lastDelta);
  }

  render();
  animateEntrance("#botSeatsGrid .playing-card", { y: 10, stagger: 0.03, duration: 0.28 });
}

function renderStreetStepper() {
  els.streetPills().forEach((pill) => {
    const s = Number(pill.dataset.street);
    pill.classList.remove("active", "done");
    if (state.phase === "showdown") {
      if (s === 6) pill.classList.add("active");
      else if (s <= state.streetCards) pill.classList.add("done");
    } else if (state.streetCards > 0) {
      if (s === state.streetCards) pill.classList.add("active");
      else if (s < state.streetCards) pill.classList.add("done");
    }
  });
}

function renderBotSeats() {
  const bots = state.players.slice(1);
  els.botSeatsGrid.innerHTML = bots
    .map((bot) => {
      const isTurn = state.phase === "betting" && state.turnIdx === bot.id;
      const isWinner = state.phase === "showdown" && state.winnerIds.has(bot.id);
      const isLead = state.phase === "betting" && state.leadIdx === bot.id && !bot.folded;
      const revealHole = state.phase === "showdown" && !bot.folded && bot.hand.length >= 2;

      const seatCls = [
        "seat-panel rounded-2xl p-3 flex flex-col gap-1",
        isTurn ? "active-turn" : "",
        bot.folded ? "folded-seat" : "",
        isWinner ? "winner-card" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const cardsHtml =
        bot.hand.length > 0
          ? bot.hand
              .map((c, idx) =>
                renderCardHtml(c, {
                  size: "sm",
                  faceDown: idx === 0 && !revealHole,
                  playable: revealHole || idx > 0,
                  badge: idx === 0 && revealHole ? "TẨY" : "",
                })
              )
              .join("")
          : Array.from({ length: 2 })
              .map(() => renderCardHtml(null, { size: "sm", faceDown: true }))
              .join("");

      let badgeHtml = `<span class="hand-badge hand-tier-0">${bot.folded ? "Đã úp" : "--"}</span>`;
      if (revealHole) {
        const ev = evalXiToHand(bot.hand);
        badgeHtml = `<span class="hand-badge hand-tier-${ev.tier}">${escapeHtml(ev.name)}</span>`;
      } else if (!bot.folded && bot.hand.length >= 2) {
        const vis = evalXiToHand(bot.hand.slice(1));
        badgeHtml = `<span class="hand-badge hand-tier-${vis.tier}">Ngửa: ${escapeHtml(vis.name)}</span>`;
      }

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
                  ${isLead ? `<span class="lead-chip" title="Bài ngửa cao nhất — đi trước">1ST</span>` : ""}
                </div>
                <div class="font-mono text-[11px] text-gold font-bold">${formatXu(bot.chips)} xu</div>
              </div>
            </div>
            <span class="status-pill status-${bot.statusKind}">${escapeHtml(bot.statusText)}</span>
          </div>

          <div class="bot-cards-row pt-5 pb-3 min-h-[104px]">
            ${cardsHtml}
          </div>

          <div class="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
            <span class="font-mono text-[11px] text-emerald-200/85">Góp: ${formatXu(bot.bet)}</span>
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
  const isLead = state.phase === "betting" && state.leadIdx === 0 && !human.folded;

  els.humanSeatPanel.classList.toggle("active-turn", isTurn);
  els.humanSeatPanel.classList.toggle("folded-seat", human.folded);
  els.humanSeatPanel.classList.toggle("winner-card", isWinner);

  els.humanSeatName.textContent = human.name;
  els.humanLeadBadge.hidden = !isLead;
  els.humanStatusBadge.textContent = human.statusText;
  els.humanStatusBadge.className = `status-pill status-${human.statusKind}`;
  els.humanSeatChips.textContent = `${formatXu(human.chips)} xu`;
  els.humanSeatBet.textContent = `Tổng cược: ${formatXu(human.bet)}`;
  els.humanStreetBet.textContent = `Vòng này: ${formatXu(human.streetBet)}`;

  let activeTier = 0;
  if (human.hand.length > 0) {
    const ev = evalXiToHand(human.hand);
    activeTier = human.folded ? 0 : ev.tier;
    els.humanHandBadge.textContent = human.folded ? `${ev.name} (đã úp)` : ev.name;
    els.humanHandBadge.className = `hand-badge hand-tier-${activeTier}`;
    els.humanCardsRow.innerHTML = human.hand
      .map((c, idx) =>
        renderCardHtml(c, {
          size: "lg",
          faceDown: false,
          playable: !human.folded,
          disabled: human.folded,
          badge: idx === 0 ? "TẨY" : "",
        })
      )
      .join("");
  } else {
    els.humanHandBadge.textContent = "--";
    els.humanHandBadge.className = "hand-badge hand-tier-0";
    els.humanCardsRow.innerHTML = Array.from({ length: 2 })
      .map(() => renderCardHtml(null, { size: "lg", faceDown: true }))
      .join("");
  }

  // Highlight player's current tier inside the quick ranking sidebar
  els.rankingRows().forEach((row) => {
    const tier = Number(row.dataset.rankTier);
    row.classList.toggle("active-tier", activeTier > 0 && tier === activeTier);
  });
}

function renderActions() {
  const human = state.players[0];
  const isHumanTurn =
    state.phase === "betting" && state.turnIdx === 0 && !human.folded && !human.allIn;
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

  const toCall = Math.max(0, state.highestStreetBet - human.streetBet);

  els.foldBtn.disabled = !isHumanTurn;
  els.callBtn.disabled = !isHumanTurn;
  els.allInBtn.disabled = !isHumanTurn || human.chips <= 0;

  if (toCall === 0) {
    els.callBtnLabel.textContent = "Nhường (0)";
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
        ? `Cần bỏ thêm ${formatXu(toCall)} xu để theo mức cược vòng ${formatXu(state.highestStreetBet)} xu.`
        : `Chưa có ai tố trong vòng này. Bạn có thể Nhường hoặc Tố để gây áp lực!`;
  } else if (state.phase === "dealing") {
    els.actionHintText.textContent = `Đang chia lá bài thứ ${state.streetCards}...`;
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
  const roundLabel = state.streetCards >= 2 ? `V${state.streetCards - 1}/4 • ` : "";
  els.handNumberStat.textContent = `${roundLabel}Ván #${state.handNumber}`;
  els.recordStat.textContent = `${state.stats.win}T • ${state.stats.loss}B • ${state.stats.draw}H`;

  els.tablePotValue.textContent = `${formatXu(pot)} xu`;
  els.currentBetBadge.textContent = `Cược vòng: ${formatXu(state.highestStreetBet)}`;
  els.statusHeadline.textContent = state.statusHeadline;
  els.statusSubtext.textContent = state.statusSubtext;

  renderStreetStepper();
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
