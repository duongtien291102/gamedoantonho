import { formatCoins } from "/shared/api.js";
import { createDeck, renderCardHtml, shuffleCards } from "/shared/card-ui.js";
import { highRankValue } from "/shared/card-rules.js";
import {
  animateEntrance,
  haptic,
  launchConfetti,
  playSfx,
  recordGameResult,
  showFxToast,
} from "/shared/game-fx.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";

const STARTING_CHIPS = 20000;
const SMALL_BLIND = 250;
const BIG_BLIND = 500;
const BOT_DELAY_MS = 650;
const AUTO_RUNOUT_MS = 850;
const MAX_LOGS = 80;

const STREET_LABELS = {
  idle: "Chờ chia",
  preflop: "Pre-flop",
  flop: "Flop",
  turn: "Turn",
  river: "River",
  showdown: "Showdown",
};

const RANK_TEXT = {
  14: "A",
  13: "K",
  12: "Q",
  11: "J",
  10: "10",
  9: "9",
  8: "8",
  7: "7",
  6: "6",
  5: "5",
  4: "4",
  3: "3",
  2: "2",
};

const HAND_NAMES = {
  10: "Sảnh Chúa",
  9: "Thùng Phá Sảnh",
  8: "Tứ Quý",
  7: "Cù Lũ",
  6: "Thùng",
  5: "Sảnh",
  4: "Sám Cô",
  3: "Hai Đôi",
  2: "Một Đôi",
  1: "Mậu Thầu",
};

const BOT_PROFILES = [
  { id: 1, name: "Minh Quân", avatar: "♠", color: "text-sky-300" },
  { id: 2, name: "Bảo Ngọc", avatar: "♥", color: "text-rose-300" },
  { id: 3, name: "Hoàng Long", avatar: "♦", color: "text-amber-300" },
];

const els = {
  botSeatsGrid: document.getElementById("botSeatsGrid"),
  humanSeatPanel: document.getElementById("humanSeatPanel"),
  humanSeatName: document.getElementById("humanSeatName"),
  humanRoleBadges: document.getElementById("humanRoleBadges"),
  humanStatusBadge: document.getElementById("humanStatusBadge"),
  humanSeatChips: document.getElementById("humanSeatChips"),
  humanSeatBet: document.getElementById("humanSeatBet"),
  humanTotalBet: document.getElementById("humanTotalBet"),
  humanHandBadge: document.getElementById("humanHandBadge"),
  humanCardsRow: document.getElementById("humanCardsRow"),
  communityCardsRow: document.getElementById("communityCardsRow"),
  sidePotsRow: document.getElementById("sidePotsRow"),
  streetBadge: document.getElementById("streetBadge"),
  humanChipsStat: document.getElementById("humanChipsStat"),
  potStat: document.getElementById("potStat"),
  handNumberStat: document.getElementById("handNumberStat"),
  recordStat: document.getElementById("recordStat"),
  tablePotValue: document.getElementById("tablePotValue"),
  currentBetBadge: document.getElementById("currentBetBadge"),
  statusHeadline: document.getElementById("statusHeadline"),
  statusSubtext: document.getElementById("statusSubtext"),
  playingActions: document.getElementById("playingActions"),
  roundEndActions: document.getElementById("roundEndActions"),
  foldBtn: document.getElementById("foldBtn"),
  callBtn: document.getElementById("callBtn"),
  callBtnLabel: document.getElementById("callBtnLabel"),
  raise500Btn: document.getElementById("raise500Btn"),
  raise1000Btn: document.getElementById("raise1000Btn"),
  raise2000Btn: document.getElementById("raise2000Btn"),
  raisePotBtn: document.getElementById("raisePotBtn"),
  allInBtn: document.getElementById("allInBtn"),
  allInBtnLabel: document.getElementById("allInBtnLabel"),
  actionHintText: document.getElementById("actionHintText"),
  nextHandBtn: document.getElementById("nextHandBtn"),
  nextHandBtnLabel: document.getElementById("nextHandBtnLabel"),
  restartAfterBustBtn: document.getElementById("restartAfterBustBtn"),
  resetSessionBtn: document.getElementById("resetSessionBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
  roundLogList: document.getElementById("roundLogList"),
  logCountBadge: document.getElementById("logCountBadge"),
  handRankGuide: document.getElementById("handRankGuide"),
};

const state = {
  aiLevel: "medium",
  players: [],
  deck: [],
  communityCards: [],
  street: "idle", // idle | preflop | flop | turn | river | showdown
  phase: "idle", // idle | playing | runout | ended
  dealerIndex: 0,
  sbIndex: -1,
  bbIndex: -1,
  turnIndex: -1,
  currentBet: 0,
  minRaise: BIG_BLIND,
  actedSeats: new Set(),
  handNumber: 0,
  stats: { win: 0, loss: 0, draw: 0 },
  logs: [],
  winnerIds: new Set(),
  highlightCardIds: new Set(),
  sidePots: [],
  revealAll: false,
  autoTimer: null,
  lastCommunityCount: 0,
};

function fmt(n) {
  return formatCoins(Math.max(0, Math.round(Number(n) || 0)));
}

function rLabel(v) {
  return RANK_TEXT[v] || String(v);
}

function totalPot() {
  return state.players.reduce((sum, p) => sum + p.totalCommitted, 0);
}

function clearTimers() {
  if (state.autoTimer) {
    clearTimeout(state.autoTimer);
    state.autoTimer = null;
  }
}

function initPlayers(humanName = "Bạn") {
  state.players = [
    {
      id: 0,
      name: humanName,
      isBot: false,
      avatar: "",
      chips: STARTING_CHIPS,
      cards: [],
      streetBet: 0,
      totalCommitted: 0,
      folded: false,
      allIn: false,
      busted: false,
      statusText: "Chờ",
      statusKind: "wait",
      evalResult: null,
    },
    ...BOT_PROFILES.map((b) => ({
      id: b.id,
      name: b.name,
      isBot: true,
      avatar: b.avatar,
      chips: STARTING_CHIPS,
      cards: [],
      streetBet: 0,
      totalCommitted: 0,
      folded: false,
      allIn: false,
      busted: false,
      statusText: "Chờ",
      statusKind: "wait",
      evalResult: null,
    })),
  ];
}

function addLog(text, kind = "normal") {
  state.logs.unshift({ text, kind, hand: state.handNumber });
  if (state.logs.length > MAX_LOGS) state.logs.pop();
  renderLogs();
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
          : entry.kind === "street"
          ? "log-street"
          : "";
      const tag = entry.hand > 0 ? `<span class="font-mono text-[10px] text-gold/80 mr-1.5">#${entry.hand}</span>` : "";
      return `<div class="log-entry ${cls}">${tag}<span class="text-dark-on-surface/90">${escapeHtml(entry.text)}</span></div>`;
    })
    .join("");
}

/* =========================================================================
   POKER HAND EVALUATOR (Exact Best 5 of 7 with Wheel A-2-3-4-5 support)
   ========================================================================= */

function findStraightHigh(vals) {
  const uniq = [...new Set(vals)].sort((a, b) => b - a);
  // Check normal 5-card straight
  for (let i = 0; i <= uniq.length - 5; i++) {
    let ok = true;
    for (let k = 1; k < 5; k++) {
      if (uniq[i] - k !== uniq[i + k]) {
        ok = false;
        break;
      }
    }
    if (ok) return uniq[i];
  }
  // Check Wheel A-2-3-4-5
  if (
    uniq.includes(14) &&
    uniq.includes(5) &&
    uniq.includes(4) &&
    uniq.includes(3) &&
    uniq.includes(2)
  ) {
    return 5;
  }
  return 0;
}

function compareKickers(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function compareEval(a, b) {
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  if (a.rank !== b.rank) return a.rank - b.rank;
  return compareKickers(a.kickers, b.kickers);
}

/**
 * Evaluate exactly 5 cards.
 */
function evalFive(cards) {
  const sorted = [...cards].sort((a, b) => highRankValue(b.rank) - highRankValue(a.rank));
  const vals = sorted.map((c) => highRankValue(c.rank));
  const suits = sorted.map((c) => c.suit);

  const isFlush = suits.every((s) => s === suits[0]);
  const straightHigh = findStraightHigh(vals);

  const countMap = new Map();
  for (const v of vals) {
    countMap.set(v, (countMap.get(v) || 0) + 1);
  }
  // Sort groups by count desc, then value desc
  const groups = [...countMap.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

  if (isFlush && straightHigh > 0) {
    if (straightHigh === 14) {
      return {
        rank: 10,
        kickers: [14],
        name: "Sảnh Chúa (Royal Flush)",
        shortName: "Sảnh Chúa!",
        bestCards: sorted,
      };
    }
    return {
      rank: 9,
      kickers: [straightHigh],
      name: `Thùng Phá Sảnh (${rLabel(straightHigh)} cao)`,
      shortName: `Thùng Phá Sảnh ${rLabel(straightHigh)}`,
      bestCards: sorted,
    };
  }

  if (groups[0][1] === 4) {
    const quad = groups[0][0];
    const kicker = groups[1][0];
    return {
      rank: 8,
      kickers: [quad, kicker],
      name: `Tứ Quý ${rLabel(quad)}`,
      shortName: `Tứ Quý ${rLabel(quad)}`,
      bestCards: sorted,
    };
  }

  if (groups[0][1] === 3 && groups[1][1] === 2) {
    const trip = groups[0][0];
    const pair = groups[1][0];
    return {
      rank: 7,
      kickers: [trip, pair],
      name: `Cù Lũ ${rLabel(trip)}-${rLabel(pair)}`,
      shortName: `Cù Lũ ${rLabel(trip)}-${rLabel(pair)}`,
      bestCards: sorted,
    };
  }

  if (isFlush) {
    return {
      rank: 6,
      kickers: vals,
      name: `Thùng (${rLabel(vals[0])} cao)`,
      shortName: `Thùng ${rLabel(vals[0])}`,
      bestCards: sorted,
    };
  }

  if (straightHigh > 0) {
    return {
      rank: 5,
      kickers: [straightHigh],
      name: straightHigh === 5 ? "Sảnh bánh xe (A-2-3-4-5)" : `Sảnh (${rLabel(straightHigh)} cao)`,
      shortName: straightHigh === 5 ? "Sảnh A-5" : `Sảnh ${rLabel(straightHigh)}`,
      bestCards: sorted,
    };
  }

  if (groups[0][1] === 3) {
    const trip = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      rank: 4,
      kickers: [trip, ...kickers],
      name: `Sám Cô ${rLabel(trip)}`,
      shortName: `Sám Cô ${rLabel(trip)}`,
      bestCards: sorted,
    };
  }

  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const hi = groups[0][0];
    const lo = groups[1][0];
    const kicker = groups[2][0];
    return {
      rank: 3,
      kickers: [hi, lo, kicker],
      name: `Hai Đôi ${rLabel(hi)} & ${rLabel(lo)}`,
      shortName: `Hai Đôi ${rLabel(hi)}-${rLabel(lo)}`,
      bestCards: sorted,
    };
  }

  if (groups[0][1] === 2) {
    const pair = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      rank: 2,
      kickers: [pair, ...kickers],
      name: `Đôi ${rLabel(pair)}`,
      shortName: `Đôi ${rLabel(pair)}`,
      bestCards: sorted,
    };
  }

  return {
    rank: 1,
    kickers: vals,
    name: `Mậu Thầu ${rLabel(vals[0])}`,
    shortName: `Bài cao ${rLabel(vals[0])}`,
    bestCards: sorted,
  };
}

/**
 * Evaluate best 5-card Poker hand from 2..7 cards.
 */
function evaluateBestHand(cards) {
  if (!cards || cards.length === 0) return null;
  if (cards.length < 5) {
    // Pre-flop (2 hole cards) quick live badge
    const sorted = [...cards].sort((a, b) => highRankValue(b.rank) - highRankValue(a.rank));
    const vals = sorted.map((c) => highRankValue(c.rank));
    if (sorted.length === 2 && vals[0] === vals[1]) {
      return {
        rank: 2,
        kickers: [vals[0]],
        name: `Đôi ${rLabel(vals[0])} (${rLabel(vals[0])}${rLabel(vals[1])})`,
        shortName: `Đôi ${rLabel(vals[0])}`,
        bestCards: sorted,
      };
    }
    const suited = sorted.length === 2 && sorted[0].suit === sorted[1].suit ? " đồng chất" : "";
    return {
      rank: 1,
      kickers: vals,
      name: `Mậu Thầu ${rLabel(vals[0])}${sorted[1] ? `-${rLabel(vals[1])}` : ""}${suited}`,
      shortName: `Bài cao ${rLabel(vals[0])}`,
      bestCards: sorted,
    };
  }

  let best = null;
  const n = cards.length;
  // Choose 5 out of n (for n=7, only C(7,5) = 21 combinations!)
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const candidate = evalFive([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || compareEval(candidate, best) > 0) {
              best = candidate;
            }
          }
        }
      }
    }
  }
  return best;
}

function handTierClass(rank) {
  if (rank >= 7) return "hand-tier-high";
  if (rank >= 5) return "hand-tier-strong";
  if (rank >= 3) return "hand-tier-mid";
  if (rank >= 2) return "hand-tier-low";
  return "";
}

/* =========================================================================
   SIDE-POT COMPUTATION
   ========================================================================= */

function computeSidePots() {
  const levels = [
    ...new Set(state.players.filter((p) => p.totalCommitted > 0).map((p) => p.totalCommitted)),
  ].sort((a, b) => a - b);

  const pots = [];
  let prev = 0;
  for (const level of levels) {
    const slice = level - prev;
    const contributors = state.players.filter((p) => p.totalCommitted >= level);
    const amount = slice * contributors.length;
    const eligible = contributors.filter((p) => !p.folded);
    if (amount > 0) {
      if (pots.length > 0 && sameEligible(pots[pots.length - 1].eligible, eligible)) {
        pots[pots.length - 1].amount += amount;
      } else {
        pots.push({ amount, eligible });
      }
    }
    prev = level;
  }
  return pots;
}

function sameEligible(a, b) {
  if (a.length !== b.length) return false;
  const setA = new Set(a.map((p) => p.id));
  return b.every((p) => setA.has(p.id));
}

/* =========================================================================
   TURN & ROUND FLOW HELPERS
   ========================================================================= */

function activeInSession() {
  return state.players.filter((p) => p.chips > 0);
}

function nonFoldedPlayers() {
  return state.players.filter((p) => !p.folded && !p.busted);
}

function canActPlayers() {
  return state.players.filter((p) => !p.folded && !p.allIn && !p.busted);
}

function nextIndexWhere(fromIdx, predicate) {
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIdx + step) % n;
    if (predicate(state.players[idx], idx)) return idx;
  }
  return -1;
}

function postBlind(player, amount, label) {
  const actual = Math.min(amount, player.chips);
  player.chips -= actual;
  player.streetBet += actual;
  player.totalCommitted += actual;
  if (player.chips === 0) {
    player.allIn = true;
    player.statusText = `${label} (Tất tay)`;
    player.statusKind = "allin";
  } else {
    player.statusText = `${label} ${fmt(actual)}`;
    player.statusKind = "raise";
  }
  addLog(`${player.name} đặt mù ${label} ${fmt(actual)} xu.`);
  return actual;
}

function startHand() {
  clearTimers();

  // Check bust status
  for (const p of state.players) {
    p.busted = p.chips <= 0;
  }
  const alive = activeInSession();
  if (alive.length < 2) {
    state.phase = "ended";
    state.street = "idle";
    els.statusHeadline.textContent = alive[0]?.id === 0 ? "Bạn đã vô địch bàn chơi!" : "Bạn đã hết xu bàn!";
    els.statusSubtext.textContent = "Bấm \"Nạp lại 20.000 xu bàn\" hoặc \"Chơi lại\" để chơi phiên mới.";
    renderAll();
    return;
  }

  state.handNumber += 1;
  state.deck = shuffleCards(createDeck());
  state.communityCards = [];
  state.lastCommunityCount = 0;
  state.street = "preflop";
  state.phase = "playing";
  state.winnerIds.clear();
  state.highlightCardIds.clear();
  state.sidePots = [];
  state.revealAll = false;
  state.actedSeats.clear();
  state.currentBet = 0;
  state.minRaise = BIG_BLIND;

  // Rotate dealer button among alive players
  if (state.handNumber === 1) {
    state.dealerIndex = 0;
    if (state.players[state.dealerIndex].busted) {
      state.dealerIndex = nextIndexWhere(0, (p) => !p.busted);
    }
  } else {
    state.dealerIndex = nextIndexWhere(state.dealerIndex, (p) => !p.busted);
  }

  for (const p of state.players) {
    p.cards = [];
    p.streetBet = 0;
    p.totalCommitted = 0;
    p.folded = p.busted;
    p.allIn = false;
    p.evalResult = null;
    p.statusText = p.busted ? "Hết xu" : "Chờ";
    p.statusKind = p.busted ? "fold" : "wait";
  }

  // Deal 2 hole cards to each alive player
  for (let r = 0; r < 2; r++) {
    for (const p of state.players) {
      if (!p.busted) p.cards.push(state.deck.pop());
    }
  }

  // Determine SB & BB positions (heads-up rule when 2 players remain)
  if (alive.length === 2) {
    state.sbIndex = state.dealerIndex;
    state.bbIndex = nextIndexWhere(state.dealerIndex, (p) => !p.busted);
  } else {
    state.sbIndex = nextIndexWhere(state.dealerIndex, (p) => !p.busted);
    state.bbIndex = nextIndexWhere(state.sbIndex, (p) => !p.busted);
  }

  addLog(`--- Ván #${state.handNumber} (Dealer: ${state.players[state.dealerIndex].name}) ---`, "street");

  const sbPosted = postBlind(state.players[state.sbIndex], SMALL_BLIND, "SB");
  const bbPosted = postBlind(state.players[state.bbIndex], BIG_BLIND, "BB");
  state.currentBet = Math.max(sbPosted, bbPosted);
  state.minRaise = BIG_BLIND;

  // Update human live eval
  const human = state.players[0];
  if (!human.folded) {
    human.evalResult = evaluateBestHand(human.cards);
  }

  playSfx("place");
  haptic(15);

  // First to act pre-flop
  const firstIdx =
    alive.length === 2
      ? state.dealerIndex
      : nextIndexWhere(state.bbIndex, (p) => !p.busted && !p.allIn);

  if (firstIdx === -1 || canActPlayers().length <= 1) {
    state.turnIndex = -1;
    els.statusHeadline.textContent = "Đều đã tất tay!";
    els.statusSubtext.textContent = "Tự động lật các lá chung còn lại…";
    renderAll();
    scheduleAutoRunout();
    return;
  }

  state.turnIndex = firstIdx;
  setTurnStatus();
  renderAll();
  animateEntrance("#humanCardsRow .playing-card", { y: 14, stagger: 0.08 });

  if (state.players[state.turnIndex].isBot) {
    scheduleBotAction();
  }
}

function setTurnStatus() {
  const actor = state.players[state.turnIndex];
  if (!actor) return;
  actor.statusText = actor.isBot ? "Đang nghĩ..." : "Lượt bạn";
  actor.statusKind = "think";
  const needCall = Math.max(0, state.currentBet - actor.streetBet);
  els.statusHeadline.textContent = actor.isBot ? `Lượt của ${actor.name}` : "Đến lượt của bạn!";
  els.statusSubtext.textContent =
    needCall > 0
      ? `Cần theo ${fmt(needCall)} xu hoặc tố thêm (Pot: ${fmt(totalPot())} xu).`
      : `Chưa có tố — bạn có thể Xem (Check) hoặc Tố.`;
}

function applyAction(player, action, targetBet = 0) {
  if (state.phase !== "playing") return;

  if (action === "fold") {
    player.folded = true;
    player.statusText = "Úp bài";
    player.statusKind = "fold";
    state.actedSeats.add(player.id);
    addLog(`${player.name} úp bài (Fold).`, "fold");
    playSfx("capture");
  } else if (action === "check") {
    player.statusText = "Xem (Check)";
    player.statusKind = "call";
    state.actedSeats.add(player.id);
    addLog(`${player.name} xem bài (Check).`);
    playSfx("click");
  } else if (action === "call") {
    const need = Math.max(0, state.currentBet - player.streetBet);
    const actual = Math.min(need, player.chips);
    player.chips -= actual;
    player.streetBet += actual;
    player.totalCommitted += actual;
    if (player.chips === 0) {
      player.allIn = true;
      player.statusText = `Theo Tất tay`;
      player.statusKind = "allin";
      addLog(`${player.name} theo tất tay (${fmt(actual)} xu).`, "raise");
    } else {
      player.statusText = `Theo ${fmt(actual)}`;
      player.statusKind = "call";
      addLog(`${player.name} theo ${fmt(actual)} xu.`);
    }
    state.actedSeats.add(player.id);
    playSfx("place");
  } else if (action === "raise" || action === "allin") {
    const desired = action === "allin" ? player.streetBet + player.chips : targetBet;
    const pay = Math.max(0, Math.min(desired - player.streetBet, player.chips));
    const newStreetBet = player.streetBet + pay;
    const raiseDelta = newStreetBet - state.currentBet;

    player.chips -= pay;
    player.streetBet = newStreetBet;
    player.totalCommitted += pay;

    if (player.chips === 0) {
      player.allIn = true;
    }

    if (newStreetBet > state.currentBet) {
      if (raiseDelta >= state.minRaise) {
        state.minRaise = raiseDelta;
      }
      state.currentBet = newStreetBet;
      // Re-open action for everyone else who can still act
      state.actedSeats = new Set([player.id]);
      if (player.allIn) {
        player.statusText = `Tất tay ${fmt(newStreetBet)}`;
        player.statusKind = "allin";
        addLog(`${player.name} TẤT TAY lên ${fmt(newStreetBet)} xu!`, "raise");
      } else {
        player.statusText = `Tố ${fmt(newStreetBet)}`;
        player.statusKind = "raise";
        addLog(`${player.name} tố lên ${fmt(newStreetBet)} xu (+${fmt(raiseDelta)}).`, "raise");
      }
      playSfx("score");
    } else {
      // Short all-in call that does not exceed currentBet
      state.actedSeats.add(player.id);
      player.statusText = player.allIn ? `Tất tay ${fmt(newStreetBet)}` : `Theo ${fmt(pay)}`;
      player.statusKind = player.allIn ? "allin" : "call";
      addLog(`${player.name} tất tay ${fmt(pay)} xu (chưa vượt mức tố).`, "raise");
      playSfx("place");
    }
  }

  haptic(12);
  advanceAfterAction();
}

function isBettingComplete() {
  const remaining = nonFoldedPlayers();
  if (remaining.length <= 1) return true;
  const active = canActPlayers();
  if (active.length === 0) return true;
  // Every active player must have acted AND matched currentBet
  return active.every((p) => state.actedSeats.has(p.id) && p.streetBet === state.currentBet);
}

function advanceAfterAction() {
  const remaining = nonFoldedPlayers();
  if (remaining.length === 1) {
    finishByFold(remaining[0]);
    return;
  }

  if (isBettingComplete()) {
    advanceStreet();
    return;
  }

  const nextIdx = nextIndexWhere(state.turnIndex, (p) => !p.folded && !p.allIn && !p.busted);
  if (nextIdx === -1) {
    advanceStreet();
    return;
  }

  state.turnIndex = nextIdx;
  setTurnStatus();
  renderAll();

  if (state.players[state.turnIndex].isBot) {
    scheduleBotAction();
  }
}

function resetStreetBets() {
  state.currentBet = 0;
  state.minRaise = BIG_BLIND;
  state.actedSeats.clear();
  for (const p of state.players) {
    p.streetBet = 0;
    if (!p.folded && !p.allIn && !p.busted) {
      p.statusText = "Chờ";
      p.statusKind = "wait";
    }
  }
}

function dealCommunity(count) {
  for (let i = 0; i < count; i++) {
    if (state.deck.length > 0 && state.communityCards.length < 5) {
      state.communityCards.push(state.deck.pop());
    }
  }
  const human = state.players[0];
  if (!human.folded) {
    human.evalResult = evaluateBestHand([...human.cards, ...state.communityCards]);
  }
}

function advanceStreet() {
  resetStreetBets();

  if (state.street === "preflop") {
    state.street = "flop";
    dealCommunity(3);
    addLog(`Lật FLOP: 3 lá chung.`, "street");
    playSfx("place");
  } else if (state.street === "flop") {
    state.street = "turn";
    dealCommunity(1);
    addLog(`Lật TURN: lá chung thứ 4.`, "street");
    playSfx("place");
  } else if (state.street === "turn") {
    state.street = "river";
    dealCommunity(1);
    addLog(`Lật RIVER: lá chung thứ 5.`, "street");
    playSfx("place");
  } else if (state.street === "river") {
    runShowdown();
    return;
  }

  // If 1 or 0 players can still act, auto run out remaining streets
  if (canActPlayers().length <= 1) {
    state.turnIndex = -1;
    state.phase = "runout";
    els.statusHeadline.textContent = `Lật ${STREET_LABELS[state.street]}!`;
    els.statusSubtext.textContent = "Đang tự động chia các lá còn lại để so bài…";
    renderAll();
    scheduleAutoRunout();
    return;
  }

  // Post-flop first to act: first active player left of Dealer
  state.turnIndex = nextIndexWhere(state.dealerIndex, (p) => !p.folded && !p.allIn && !p.busted);
  setTurnStatus();
  renderAll();

  if (state.players[state.turnIndex].isBot) {
    scheduleBotAction();
  }
}

function scheduleAutoRunout() {
  clearTimers();
  state.autoTimer = setTimeout(() => {
    advanceStreet();
  }, AUTO_RUNOUT_MS);
}

function finishByFold(winner) {
  clearTimers();
  const pot = totalPot();
  winner.chips += pot;
  winner.statusText = `Thắng +${fmt(pot)}`;
  winner.statusKind = "win";

  state.phase = "ended";
  state.street = "showdown";
  state.turnIndex = -1;
  state.winnerIds = new Set([winner.id]);
  state.revealAll = false;
  state.sidePots = [{ amount: pot, eligible: [winner] }];

  addLog(`${winner.name} thắng Pot ${fmt(pot)} xu (các nhà khác đã úp bài).`, "win");
  els.statusHeadline.textContent =
    winner.id === 0 ? `Bạn thắng trọn Pot ${fmt(pot)} xu!` : `${winner.name} thắng Pot ${fmt(pot)} xu!`;
  els.statusSubtext.textContent = "Tất cả đối thủ đã úp bài.";

  if (winner.id === 0) {
    state.stats.win += 1;
    recordGameResult("poker", "win", pot);
    playSfx("win");
    launchConfetti({ count: 70 });
    showFxToast(`Thắng +${fmt(pot)} xu!`, "emerald");
  } else {
    state.stats.loss += 1;
    recordGameResult("poker", "loss", state.players[0].totalCommitted);
    playSfx("lose");
  }

  renderAll();
}

function runShowdown() {
  clearTimers();
  state.phase = "ended";
  state.street = "showdown";
  state.turnIndex = -1;
  state.revealAll = true;
  state.winnerIds.clear();
  state.highlightCardIds.clear();

  const survivors = nonFoldedPlayers();
  for (const p of survivors) {
    p.evalResult = evaluateBestHand([...p.cards, ...state.communityCards]);
  }

  const pots = computeSidePots();
  state.sidePots = pots;
  const payouts = new Map();

  for (let i = 0; i < pots.length; i++) {
    const pot = pots[i];
    const eligible = pot.eligible.length > 0 ? pot.eligible : survivors;
    let bestEval = null;
    let winners = [];
    for (const p of eligible) {
      const cmp = compareEval(p.evalResult, bestEval);
      if (cmp > 0) {
        bestEval = p.evalResult;
        winners = [p];
      } else if (cmp === 0) {
        winners.push(p);
      }
    }

    const share = Math.floor(pot.amount / winners.length);
    let rem = pot.amount - share * winners.length;
    for (const w of winners) {
      const bonus = rem > 0 ? 1 : 0;
      rem -= bonus;
      const gain = share + bonus;
      w.chips += gain;
      payouts.set(w.id, (payouts.get(w.id) || 0) + gain);
      state.winnerIds.add(w.id);
    }

    if (pots.length > 1) {
      const label = i === 0 ? "Pot chính" : `Pot phụ #${i}`;
      const names = winners.map((w) => w.name).join(", ");
      addLog(`${label} (${fmt(pot.amount)} xu) → ${names} (${bestEval.name})`, "win");
    }
  }

  // Highlight winning 5 cards (from all pot winners)
  for (const p of survivors) {
    if (state.winnerIds.has(p.id) && p.evalResult?.bestCards) {
      for (const c of p.evalResult.bestCards) {
        state.highlightCardIds.add(c.id);
      }
    }
  }

  for (const p of survivors) {
    const won = payouts.get(p.id) || 0;
    if (won > 0) {
      p.statusText = `Thắng +${fmt(won)}`;
      p.statusKind = "win";
    } else {
      p.statusText = p.evalResult ? p.evalResult.shortName : "Thua";
      p.statusKind = "wait";
    }
  }

  const winnersList = [...state.winnerIds].map((id) => state.players[id]);
  const winnerSummary = winnersList
    .map((w) => `${w.name} (${w.evalResult?.shortName || ""}) +${fmt(payouts.get(w.id) || 0)}`)
    .join(" • ");

  if (pots.length === 1) {
    addLog(`Showdown: ${winnerSummary}`, "win");
  }

  const humanWon = payouts.get(0) || 0;
  const human = state.players[0];
  const humanNet = humanWon - human.totalCommitted;

  if (humanWon > 0 && winnersList.length === 1) {
    state.stats.win += 1;
    recordGameResult("poker", "win", humanWon);
    els.statusHeadline.textContent = `Bạn thắng ${fmt(humanWon)} xu!`;
    els.statusSubtext.textContent = `Bài thắng: ${human.evalResult?.name || ""}`;
    playSfx("win");
    launchConfetti({ count: 95 });
    showFxToast(`Thắng ${human.evalResult?.shortName}! +${fmt(humanWon)} xu`, "emerald");
  } else if (humanWon > 0 && winnersList.length > 1) {
    state.stats.draw += 1;
    recordGameResult("poker", "draw", humanWon);
    els.statusHeadline.textContent = `Chia Pot! Bạn nhận ${fmt(humanWon)} xu`;
    els.statusSubtext.textContent = winnerSummary;
    playSfx("score");
    showFxToast(`Chia Pot! +${fmt(humanWon)} xu`, "gold");
  } else {
    state.stats.loss += 1;
    recordGameResult("poker", "loss", Math.abs(humanNet));
    els.statusHeadline.textContent = `${winnersList[0]?.name || "Đối thủ"} thắng ván này`;
    els.statusSubtext.textContent = winnerSummary;
    playSfx("lose");
  }

  renderAll();
}

/* =========================================================================
   BOT AI (Easy / Medium / Hard)
   ========================================================================= */

function estimatePreflopStrength(cards) {
  if (!cards || cards.length < 2) return 0.3;
  const v1 = highRankValue(cards[0].rank);
  const v2 = highRankValue(cards[1].rank);
  const hi = Math.max(v1, v2);
  const lo = Math.min(v1, v2);
  const suited = cards[0].suit === cards[1].suit;
  const gap = hi - lo;

  if (hi === lo) {
    return 0.58 + ((hi - 2) / 12) * 0.4; // AA=0.98, 22=0.58
  }
  let score = ((hi - 2) / 12) * 0.42 + ((lo - 2) / 12) * 0.22;
  if (suited) score += 0.08;
  if (gap === 1) score += 0.07;
  else if (gap === 2) score += 0.04;
  else if (gap >= 5) score -= 0.08;
  return Math.max(0.08, Math.min(0.95, score));
}

function estimateHandStrength(player) {
  if (state.communityCards.length === 0) {
    return estimatePreflopStrength(player.cards);
  }
  const ev = evaluateBestHand([...player.cards, ...state.communityCards]);
  const rankBase = {
    1: 0.16,
    2: 0.44,
    3: 0.64,
    4: 0.78,
    5: 0.85,
    6: 0.89,
    7: 0.94,
    8: 0.97,
    9: 0.99,
    10: 1.0,
  }[ev.rank] || 0.2;
  const kickerBoost = ((ev.kickers[0] || 2) - 2) / 12 * 0.12;
  return Math.min(1, rankBase + kickerBoost);
}

function decideBotAction(bot) {
  const toCall = Math.max(0, state.currentBet - bot.streetBet);
  const pot = totalPot();
  const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0;
  const strength = estimateHandStrength(bot);
  const maxTotal = bot.streetBet + bot.chips;
  const minRaiseTarget = state.currentBet + state.minRaise;

  const noise =
    state.aiLevel === "easy"
      ? (Math.random() - 0.5) * 0.34
      : state.aiLevel === "medium"
      ? (Math.random() - 0.5) * 0.18
      : (Math.random() - 0.5) * 0.09;

  const bluffChance =
    state.aiLevel === "easy" ? 0.16 : state.aiLevel === "medium" ? 0.1 : 0.14;
  const eff = strength + noise;

  // Can check for free
  if (toCall === 0) {
    if (maxTotal >= minRaiseTarget && (eff > 0.68 || Math.random() < bluffChance * 0.75)) {
      const raiseAmt = Math.random() < 0.5 ? BIG_BLIND : Math.max(BIG_BLIND * 2, Math.floor(pot * 0.5 / 250) * 250);
      const target = Math.min(maxTotal, state.currentBet + Math.max(state.minRaise, raiseAmt));
      return { action: target >= maxTotal ? "allin" : "raise", targetBet: target };
    }
    return { action: "check" };
  }

  // Must call or fold
  const callPriceRatio = bot.chips > 0 ? toCall / bot.chips : 1;

  // Strong hand: raise or all-in
  if (maxTotal >= minRaiseTarget && eff > 0.78 && (state.aiLevel !== "easy" || Math.random() < 0.65)) {
    if (eff > 0.92 && Math.random() < 0.45) {
      return { action: "allin", targetBet: maxTotal };
    }
    const mult = eff > 0.85 ? 2 : 1;
    const target = Math.min(maxTotal, state.currentBet + Math.max(state.minRaise, BIG_BLIND * mult));
    return { action: target >= maxTotal ? "allin" : "raise", targetBet: target };
  }

  // Playable hand vs pot odds
  const threshold = state.aiLevel === "hard" ? potOdds + 0.06 : potOdds;
  if (eff >= Math.max(0.28, threshold)) {
    if (callPriceRatio > 0.75 && eff < 0.58) return { action: "fold" };
    return { action: "call" };
  }

  // Occasional bluff call on small bets
  if (toCall <= BIG_BLIND && Math.random() < bluffChance) {
    return { action: "call" };
  }

  return { action: "fold" };
}

function scheduleBotAction() {
  clearTimers();
  const actor = state.players[state.turnIndex];
  if (!actor || !actor.isBot || state.phase !== "playing") return;

  state.autoTimer = setTimeout(() => {
    const decision = decideBotAction(actor);
    applyAction(actor, decision.action, decision.targetBet || 0);
  }, BOT_DELAY_MS);
}

/* =========================================================================
   RENDERING
   ========================================================================= */

function roleBadgesHtml(idx) {
  const badges = [];
  if (idx === state.dealerIndex && state.handNumber > 0) {
    badges.push(`<span class="role-chip role-dealer" title="Dealer">D</span>`);
  }
  if (idx === state.sbIndex && state.handNumber > 0) {
    badges.push(`<span class="role-chip role-sb" title="Small Blind">SB</span>`);
  }
  if (idx === state.bbIndex && state.handNumber > 0) {
    badges.push(`<span class="role-chip role-bb" title="Big Blind">BB</span>`);
  }
  return badges.join("");
}

function statusPillClass(kind) {
  switch (kind) {
    case "think":
      return "status-pill status-think";
    case "call":
      return "status-pill status-call";
    case "raise":
      return "status-pill status-raise";
    case "allin":
      return "status-pill status-allin";
    case "fold":
      return "status-pill status-fold";
    case "win":
      return "status-pill status-win";
    default:
      return "status-pill status-wait";
  }
}

function extraCardClass(card, isShowdown) {
  if (!isShowdown || state.highlightCardIds.size === 0 || !card) return "";
  return state.highlightCardIds.has(card.id) ? "poker-best-card" : "poker-dim-card";
}

function renderBotSeats() {
  const isShowdown = state.phase === "ended" && state.revealAll;
  const html = state.players
    .slice(1)
    .map((bot) => {
      const isTurn = state.phase === "playing" && state.turnIndex === bot.id;
      const isWinner = state.winnerIds.has(bot.id);
      const cls = [
        "seat-panel rounded-2xl p-3 flex flex-col justify-between gap-1",
        isTurn ? "active-turn" : "",
        bot.folded && !isWinner ? "folded-seat" : "",
        isWinner ? "winner-card" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const showFace = isShowdown && !bot.folded && bot.cards.length > 0;
      const cardsHtml =
        bot.cards.length === 0
          ? `<div class="h-[74px] grid place-items-center text-[11px] text-emerald-200/45 font-mono">Chờ chia bài</div>`
          : bot.cards
              .map((c) =>
                renderCardHtml(c, {
                  size: "sm",
                  faceDown: !showFace,
                  extraClass: showFace ? extraCardClass(c, isShowdown) : "",
                })
              )
              .join("");

      const handBadge =
        showFace && bot.evalResult
          ? `<div class="hand-badge ${handTierClass(bot.evalResult.rank)} text-[10px] py-0.5 px-2 text-center truncate">${escapeHtml(bot.evalResult.shortName)}</div>`
          : "";

      return `
        <div class="${cls}">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1 flex-wrap">
                <span class="font-display font-extrabold text-xs sm:text-sm text-dark-on-surface truncate">${escapeHtml(bot.name)}</span>
                ${roleBadgesHtml(bot.id)}
              </div>
              <div class="text-[11px] font-mono text-gold font-bold">${fmt(bot.chips)} xu</div>
              <div class="text-[10px] font-mono text-emerald-200/75">Vòng: ${fmt(bot.streetBet)}</div>
            </div>
            <span class="${statusPillClass(bot.statusKind)}">${escapeHtml(bot.statusText)}</span>
          </div>

          <div class="bot-cards-row pt-5 pb-3 min-h-[106px]">
            ${cardsHtml}
          </div>
          ${handBadge}
        </div>
      `;
    })
    .join("");
  els.botSeatsGrid.innerHTML = html;
}

function renderCommunityCards() {
  const isShowdown = state.phase === "ended" && state.revealAll;
  const slots = [];
  for (let i = 0; i < 5; i++) {
    const c = state.communityCards[i];
    if (c) {
      slots.push(
        renderCardHtml(c, {
          size: "md",
          extraClass: `community-card ${extraCardClass(c, isShowdown)}`,
        })
      );
    } else {
      slots.push(`<div class="community-slot" aria-hidden="true">?</div>`);
    }
  }
  els.communityCardsRow.innerHTML = slots.join("");

  if (state.communityCards.length > state.lastCommunityCount) {
    const newCards = [...els.communityCardsRow.querySelectorAll(".community-card")].slice(
      state.lastCommunityCount
    );
    if (newCards.length > 0) {
      animateEntrance(newCards, { y: -12, scale: 0.92, stagger: 0.08 });
    }
    state.lastCommunityCount = state.communityCards.length;
  }

  // Side pots strip
  if (state.sidePots.length > 1) {
    els.sidePotsRow.hidden = false;
    els.sidePotsRow.innerHTML = state.sidePots
      .map((p, idx) => {
        const label = idx === 0 ? "Pot chính" : `Pot phụ #${idx}`;
        return `<span class="sidepot-pill">${label}: <strong>${fmt(p.amount)}</strong> xu (${p.eligible.length} nhà)</span>`;
      })
      .join("");
  } else {
    els.sidePotsRow.hidden = true;
    els.sidePotsRow.innerHTML = "";
  }
}

function renderHumanSeat() {
  const human = state.players[0];
  const isTurn = state.phase === "playing" && state.turnIndex === 0;
  const isWinner = state.winnerIds.has(0);
  const isShowdown = state.phase === "ended" && state.revealAll;

  els.humanSeatPanel.classList.toggle("active-turn", isTurn);
  els.humanSeatPanel.classList.toggle("folded-seat", human.folded && !isWinner);
  els.humanSeatPanel.classList.toggle("winner-card", isWinner);

  els.humanSeatName.textContent = human.name;
  els.humanRoleBadges.innerHTML = roleBadgesHtml(0);
  els.humanStatusBadge.className = statusPillClass(human.statusKind);
  els.humanStatusBadge.textContent = human.statusText;
  els.humanSeatChips.textContent = `${fmt(human.chips)} xu`;
  els.humanSeatBet.textContent = `Vòng: ${fmt(human.streetBet)}`;
  els.humanTotalBet.textContent = `Tổng góp: ${fmt(human.totalCommitted)}`;

  // Highlight active hand rank in right sidebar guide
  const currentRank = human.evalResult?.rank || 0;
  if (els.handRankGuide) {
    els.handRankGuide.querySelectorAll(".rank-row").forEach((row) => {
      row.classList.toggle(
        "active-rank",
        currentRank > 0 && !human.folded && Number(row.dataset.rank) === currentRank
      );
    });
  }

  if (human.cards.length > 0 && !human.folded && human.evalResult) {
    els.humanHandBadge.textContent = human.evalResult.name;
    els.humanHandBadge.className = `hand-badge ${handTierClass(human.evalResult.rank)}`;
  } else if (human.folded && state.handNumber > 0) {
    els.humanHandBadge.textContent = "Đã úp bài";
    els.humanHandBadge.className = "hand-badge";
  } else {
    els.humanHandBadge.textContent = "--";
    els.humanHandBadge.className = "hand-badge";
  }

  if (human.cards.length === 0) {
    els.humanCardsRow.innerHTML = `<div class="text-xs text-emerald-200/60 font-mono">Bấm "Bắt đầu ván mới" để chia 2 lá tẩy</div>`;
  } else {
    els.humanCardsRow.innerHTML = human.cards
      .map((c) =>
        renderCardHtml(c, {
          size: "lg",
          playable: isTurn && !human.folded,
          disabled: human.folded && !isWinner,
          extraClass: isShowdown && !human.folded ? extraCardClass(c, isShowdown) : "",
        })
      )
      .join("");
  }
}

function renderActionBar() {
  const human = state.players[0];
  const isHumanTurn = state.phase === "playing" && state.turnIndex === 0 && !human.folded && !human.allIn;
  const isEnded = state.phase === "idle" || state.phase === "ended";

  els.playingActions.hidden = isEnded;
  els.roundEndActions.hidden = !isEnded;

  if (isEnded) {
    const alive = activeInSession();
    const gameOver = alive.length < 2;
    els.nextHandBtn.hidden = gameOver;
    els.restartAfterBustBtn.hidden = !gameOver;
    els.nextHandBtnLabel.textContent = state.handNumber === 0 ? "Bắt đầu ván mới" : "Ván tiếp theo";
    return;
  }

  const toCall = Math.max(0, state.currentBet - human.streetBet);
  const maxStreetBet = human.streetBet + human.chips;
  const minRaiseTarget = state.currentBet + state.minRaise;
  const pot = totalPot();

  els.foldBtn.disabled = !isHumanTurn;
  els.callBtn.disabled = !isHumanTurn;

  if (toCall === 0) {
    els.callBtnLabel.textContent = "Xem";
  } else {
    const actualCall = Math.min(toCall, human.chips);
    els.callBtnLabel.textContent =
      actualCall >= human.chips ? `Theo (${fmt(actualCall)})` : `Theo ${fmt(actualCall)}`;
  }

  const canRaise500 = isHumanTurn && maxStreetBet >= Math.max(minRaiseTarget, state.currentBet + 500);
  const canRaise1000 = isHumanTurn && maxStreetBet >= Math.max(minRaiseTarget, state.currentBet + 1000);
  const canRaise2000 = isHumanTurn && maxStreetBet >= Math.max(minRaiseTarget, state.currentBet + 2000);

  // Pot-sized raise: currentBet + pot after calling
  const potRaiseAmt = Math.max(state.minRaise, pot + toCall);
  const potRaiseTarget = state.currentBet + potRaiseAmt;
  const canRaisePot = isHumanTurn && maxStreetBet >= potRaiseTarget;

  els.raise500Btn.disabled = !canRaise500;
  els.raise1000Btn.disabled = !canRaise1000;
  els.raise2000Btn.disabled = !canRaise2000;
  els.raisePotBtn.disabled = !canRaisePot;
  els.raisePotBtn.textContent = canRaisePot ? `Pot (${fmt(potRaiseTarget)})` : "Tố Pot";

  els.allInBtn.disabled = !isHumanTurn || human.chips <= 0;
  els.allInBtnLabel.textContent =
    human.chips > 0 ? `Tất tay (${fmt(human.chips)})` : "Tất tay";

  if (state.phase === "runout") {
    els.actionHintText.textContent = "Đang tự động lật các lá chung còn lại…";
  } else if (isHumanTurn) {
    els.actionHintText.textContent =
      toCall > 0
        ? `Cần ${fmt(toCall)} xu để theo. Tố tối thiểu lên ${fmt(minRaiseTarget)} xu.`
        : `Đang mở vòng — bạn có thể Xem miễn phí hoặc Tố từ ${fmt(minRaiseTarget)} xu.`;
  } else {
    const actor = state.players[state.turnIndex];
    els.actionHintText.textContent = actor ? `Chờ ${actor.name} hành động…` : "Đang xử lý…";
  }
}

function renderAll() {
  const human = state.players[0];
  const pot = totalPot();
  els.humanChipsStat.textContent = fmt(human.chips);
  els.potStat.textContent = fmt(pot);
  els.tablePotValue.textContent = `${fmt(pot)} xu`;
  els.currentBetBadge.textContent = `Cược vòng: ${fmt(state.currentBet)}`;
  els.streetBadge.textContent = STREET_LABELS[state.street] || "Chờ";
  els.handNumberStat.textContent =
    state.handNumber > 0 ? `${STREET_LABELS[state.street]} • #${state.handNumber}` : "Ván #0";
  els.recordStat.textContent = `${state.stats.win}T • ${state.stats.loss}B • ${state.stats.draw}H`;

  renderBotSeats();
  renderCommunityCards();
  renderHumanSeat();
  renderActionBar();
}

/* =========================================================================
   EVENT BINDING & BOOTSTRAP
   ========================================================================= */

function resetSession(keepName = true) {
  clearTimers();
  const name = keepName ? state.players[0]?.name || "Bạn" : "Bạn";
  initPlayers(name);
  state.communityCards = [];
  state.lastCommunityCount = 0;
  state.street = "idle";
  state.phase = "idle";
  state.dealerIndex = 0;
  state.sbIndex = -1;
  state.bbIndex = -1;
  state.turnIndex = -1;
  state.currentBet = 0;
  state.minRaise = BIG_BLIND;
  state.handNumber = 0;
  state.stats = { win: 0, loss: 0, draw: 0 };
  state.logs = [];
  state.winnerIds.clear();
  state.highlightCardIds.clear();
  state.sidePots = [];
  state.revealAll = false;
  els.statusHeadline.textContent = "Đã đặt lại bàn chơi";
  els.statusSubtext.textContent = "Tất cả 4 người chơi nhận lại 20.000 xu bàn. Bấm \"Bắt đầu ván mới\".";
  renderLogs();
  renderAll();
}

function bindEvents() {
  document.querySelectorAll("[data-ai]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.aiLevel = btn.dataset.ai;
      document.querySelectorAll("[data-ai]").forEach((b) => b.classList.toggle("active", b === btn));
      playSfx("click");
      showFxToast(`Độ khó Bot: ${btn.textContent}`, "gold");
    });
  });

  els.nextHandBtn.addEventListener("click", () => startHand());
  els.restartAfterBustBtn.addEventListener("click", () => resetSession(true));
  els.resetSessionBtn.addEventListener("click", () => resetSession(true));

  els.foldBtn.addEventListener("click", () => {
    if (state.phase === "playing" && state.turnIndex === 0) applyAction(state.players[0], "fold");
  });

  els.callBtn.addEventListener("click", () => {
    if (state.phase !== "playing" || state.turnIndex !== 0) return;
    const human = state.players[0];
    const toCall = Math.max(0, state.currentBet - human.streetBet);
    applyAction(human, toCall === 0 ? "check" : "call");
  });

  const handleRaiseInc = (inc) => {
    if (state.phase !== "playing" || state.turnIndex !== 0) return;
    const human = state.players[0];
    const target = state.currentBet + inc;
    applyAction(human, "raise", target);
  };

  els.raise500Btn.addEventListener("click", () => handleRaiseInc(500));
  els.raise1000Btn.addEventListener("click", () => handleRaiseInc(1000));
  els.raise2000Btn.addEventListener("click", () => handleRaiseInc(2000));

  els.raisePotBtn.addEventListener("click", () => {
    if (state.phase !== "playing" || state.turnIndex !== 0) return;
    const human = state.players[0];
    const toCall = Math.max(0, state.currentBet - human.streetBet);
    const potRaiseAmt = Math.max(state.minRaise, totalPot() + toCall);
    applyAction(human, "raise", state.currentBet + potRaiseAmt);
  });

  els.allInBtn.addEventListener("click", () => {
    if (state.phase !== "playing" || state.turnIndex !== 0) return;
    applyAction(state.players[0], "allin");
  });

  const closeRules = () => {
    els.rulesModal.hidden = true;
  };
  els.rulesBtn.addEventListener("click", () => {
    els.rulesModal.hidden = false;
    playSfx("click");
  });
  els.closeRulesBtn.addEventListener("click", closeRules);
  els.closeRulesFooterBtn.addEventListener("click", closeRules);
  els.rulesModal.addEventListener("click", (e) => {
    if (e.target === els.rulesModal) closeRules();
  });
}

async function init() {
  const me = await mountVipShell("lobby");
  const displayName = me?.username || "Bạn";
  initPlayers(displayName);
  bindEvents();
  renderLogs();
  renderAll();
}

init();
