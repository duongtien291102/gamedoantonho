import { highRankValue } from "/shared/card-rules.js";
import { createDeck, renderCardHtml, shuffleCards, SUITS } from "/shared/card-ui.js";
import {
  animateEntrance,
  haptic,
  launchConfetti,
  playSfx,
  recordGameResult,
  showFxToast,
} from "/shared/game-fx.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";

const HAND_SIZE = 8;
const RANKS_36 = [6, 7, 8, 9, 10, 11, 12, 13, 1];
const RANKS_52 = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 1];
const SUIT_ORDER = { spade: 0, club: 1, diamond: 2, heart: 3 };

const els = {
  deck36Btn: document.getElementById("deck36Btn"),
  deck52Btn: document.getElementById("deck52Btn"),
  mode2pBtn: document.getElementById("mode2pBtn"),
  mode4pBtn: document.getElementById("mode4pBtn"),
  hintBtn: document.getElementById("hintBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  resetBtn: document.getElementById("resetBtn"),
  turnDot: document.getElementById("turnDot"),
  turnTitle: document.getElementById("turnTitle"),
  turnSubtitle: document.getElementById("turnSubtitle"),
  trumpBadge: document.getElementById("trumpBadge"),
  deckBadge: document.getElementById("deckBadge"),
  discardBadge: document.getElementById("discardBadge"),
  opponentsZone: document.getElementById("opponentsZone"),
  boutRoleLabel: document.getElementById("boutRoleLabel"),
  pairsCapacityLabel: document.getElementById("pairsCapacityLabel"),
  deckStackBox: document.getElementById("deckStackBox"),
  trumpTextSmall: document.getElementById("trumpTextSmall"),
  tablePairs: document.getElementById("tablePairs"),
  discardStackBox: document.getElementById("discardStackBox"),
  gameOverPanel: document.getElementById("gameOverPanel"),
  gameOverTitle: document.getElementById("gameOverTitle"),
  gameOverDesc: document.getElementById("gameOverDesc"),
  gameOverRankings: document.getElementById("gameOverRankings"),
  playAgainBtn: document.getElementById("playAgainBtn"),
  myNameLabel: document.getElementById("myNameLabel"),
  myCountBadge: document.getElementById("myCountBadge"),
  myRoleBadge: document.getElementById("myRoleBadge"),
  sortToggleBtn: document.getElementById("sortToggleBtn"),
  myHandRow: document.getElementById("myHandRow"),
  actionHintText: document.getElementById("actionHintText"),
  clearSelBtn: document.getElementById("clearSelBtn"),
  pickupBtn: document.getElementById("pickupBtn"),
  passBtn: document.getElementById("passBtn"),
  primaryActionBtn: document.getElementById("primaryActionBtn"),
  deckModeTag: document.getElementById("deckModeTag"),
  seatStatusList: document.getElementById("seatStatusList"),
  rankOrderHint: document.getElementById("rankOrderHint"),
  logCountBadge: document.getElementById("logCountBadge"),
  logList: document.getElementById("logList"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
};

let config = {
  deckSize: 52, // 36 | 52
  playerCount: 2, // 2 | 4
  sortTrumpRight: true,
};

let currentUserName = "Bạn";
let botTimer = null;
let state = null;
let hintCardIds = new Set();
let hintTimeout = null;
let lastRenderedCount = 0;

function clearBotTimer() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function clearHint() {
  hintCardIds.clear();
  if (hintTimeout) {
    clearTimeout(hintTimeout);
    hintTimeout = null;
  }
}

function suitInfo(suit) {
  return SUITS[suit] || SUITS.spade;
}

function cardLabel(card) {
  const s = suitInfo(card.suit);
  return `${card.label}${s.symbol}`;
}

function cardHtmlName(card) {
  const s = suitInfo(card.suit);
  const colorCls = s.isRed ? "text-rose-400" : "text-slate-100";
  return `<span class="font-mono font-bold ${colorCls}">${escapeHtml(card.label + s.symbol)}</span>`;
}

function canBeat(atk, def, trumpSuit) {
  if (!atk || !def) return false;
  if (def.suit === atk.suit) {
    return highRankValue(def.rank) > highRankValue(atk.rank);
  }
  return def.suit === trumpSuit && atk.suit !== trumpSuit;
}

function sortHand(hand, trumpSuit) {
  const out = [...hand];
  out.sort((a, b) => {
    const at = a.suit === trumpSuit ? 1 : 0;
    const bt = b.suit === trumpSuit ? 1 : 0;
    if (at !== bt) return config.sortTrumpRight ? at - bt : bt - at;
    if (a.suit !== b.suit) return (SUIT_ORDER[a.suit] ?? 0) - (SUIT_ORDER[b.suit] ?? 0);
    return highRankValue(a.rank) - highRankValue(b.rank);
  });
  return out;
}

function getTableRanks() {
  const ranks = new Set();
  for (const p of state.table) {
    ranks.add(p.atk.rank);
    if (p.def) ranks.add(p.def.rank);
  }
  return ranks;
}

function undefendedPairs() {
  return state.table
    .map((pair, idx) => ({ pair, idx }))
    .filter(({ pair }) => !pair.def);
}

function remainingDefendCapacity() {
  const defender = state.players[state.defenderIdx];
  if (!defender) return 0;
  const openCount = undefendedPairs().length;
  return Math.max(0, defender.hand.length - openCount);
}

function activePlayerIndices() {
  const arr = [];
  for (let i = 0; i < state.players.length; i++) {
    if (!state.players[i].finished) arr.push(i);
  }
  return arr;
}

function nextActiveIdx(fromIdx, skipIdx = -1) {
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIdx + step) % n;
    if (idx === skipIdx) continue;
    if (!state.players[idx].finished) return idx;
  }
  return -1;
}

function makePlayers(count) {
  if (count === 2) {
    return [
      { id: 0, name: currentUserName, isHuman: true, hand: [], finished: false, finishOrder: 0 },
      { id: 1, name: "Bot Bắc", isHuman: false, hand: [], finished: false, finishOrder: 0 },
    ];
  }
  return [
    { id: 0, name: currentUserName, isHuman: true, hand: [], finished: false, finishOrder: 0 },
    { id: 1, name: "Bot Đông", isHuman: false, hand: [], finished: false, finishOrder: 0 },
    { id: 2, name: "Bot Bắc", isHuman: false, hand: [], finished: false, finishOrder: 0 },
    { id: 3, name: "Bot Tây", isHuman: false, hand: [], finished: false, finishOrder: 0 },
  ];
}

function addLog(htmlText, tone = "normal") {
  state.log.unshift({ html: htmlText, tone, ts: state.log.length + 1 });
  if (state.log.length > 60) state.log.pop();
}

function findStartingAttacker(players, trumpSuit) {
  let bestPlayer = 0;
  let bestVal = Infinity;
  for (let i = 0; i < players.length; i++) {
    for (const c of players[i].hand) {
      if (c.suit === trumpSuit) {
        const val = highRankValue(c.rank);
        if (val < bestVal) {
          bestVal = val;
          bestPlayer = i;
        }
      }
    }
  }
  return bestPlayer;
}

function newGame() {
  clearBotTimer();
  clearHint();

  const ranks = config.deckSize === 36 ? RANKS_36 : RANKS_52;
  const deck = shuffleCards(createDeck({ ranks }));
  const trumpCard = deck[0]; // bottom card revealed under deck
  const trumpSuit = trumpCard.suit;

  const players = makePlayers(config.playerCount);
  for (let r = 0; r < HAND_SIZE; r++) {
    for (const p of players) {
      if (deck.length > 0) {
        p.hand.push(deck.pop());
      }
    }
  }
  for (const p of players) {
    p.hand = sortHand(p.hand, trumpSuit);
  }

  const attackerIdx = findStartingAttacker(players, trumpSuit);
  const defenderIdx = (attackerIdx + 1) % players.length;

  state = {
    deck,
    trumpCard,
    trumpSuit,
    discard: [],
    players,
    attackerIdx,
    defenderIdx,
    table: [], // [{ atk, def, by }]
    phase: "attack", // "attack" | "defend" | "throwin" | "gameover"
    boutNumber: 1,
    boutAttackers: new Set([attackerIdx]),
    passedThrowIn: new Set(),
    selectedCardIds: [],
    targetPairIdx: 0,
    finishCount: 0,
    log: [],
    statsRecorded: false,
  };

  const s = suitInfo(trumpSuit);
  addLog(
    `Ván mới (${config.deckSize} lá, ${config.playerCount} người). Chất chủ: <strong class="${s.isRed ? "text-rose-400" : "text-slate-100"}">${s.symbol} ${s.name}</strong>.`,
    "gold"
  );
  addLog(
    `<strong>${escapeHtml(players[attackerIdx].name)}</strong> cầm lá chủ nhỏ nhất, tấn công <strong>${escapeHtml(players[defenderIdx].name)}</strong> trước.`
  );

  lastRenderedCount = 0;
  playSfx("place");
  render();
  animateEntrance("#myHandRow .playing-card", { y: 18, stagger: 0.03 });
  scheduleBotIfNeeded();
}

function drawUpToEight() {
  const order = [];
  const primary = state.attackerIdx;
  if (state.players[primary] && !state.players[primary].finished) {
    order.push(primary);
  }
  for (const idx of state.boutAttackers) {
    if (idx !== primary && idx !== state.defenderIdx && !state.players[idx].finished) {
      order.push(idx);
    }
  }
  for (let i = 0; i < state.players.length; i++) {
    if (i !== state.defenderIdx && !order.includes(i) && !state.players[i].finished) {
      order.push(i);
    }
  }
  if (!state.players[state.defenderIdx].finished) {
    order.push(state.defenderIdx);
  }

  for (const idx of order) {
    const p = state.players[idx];
    while (p.hand.length < HAND_SIZE && state.deck.length > 0) {
      p.hand.push(state.deck.pop());
    }
    p.hand = sortHand(p.hand, state.trumpSuit);
  }
}

function markFinishedPlayers() {
  if (state.deck.length > 0) return;
  for (const p of state.players) {
    if (!p.finished && p.hand.length === 0) {
      p.finished = true;
      state.finishCount += 1;
      p.finishOrder = state.finishCount;
      addLog(`<strong>${escapeHtml(p.name)}</strong> đã thoát bài (Hạng #${p.finishOrder})!`, "emerald");
      if (p.isHuman) {
        showFxToast("🎉 Bạn đã thoát bài!", "emerald");
        playSfx("score");
      }
    }
  }
}

function checkGameOver() {
  const active = activePlayerIndices();
  if (active.length > 1) return false;

  state.phase = "gameover";
  clearBotTimer();

  const human = state.players[0];
  let result = "loss";
  let score = 0;

  if (active.length === 0) {
    result = "draw";
    addLog("Tất cả đã thoát bài cùng lúc — Ván đấu HÒA!", "gold");
  } else {
    const loser = state.players[active[0]];
    addLog(`<strong>${escapeHtml(loser.name)}</strong> là người cuối cùng còn bài — <strong>BỊ TẤN (DURAK)!</strong>`, "rose");
    if (human.finished) {
      result = "win";
      score = Math.max(10, (state.players.length - human.finishOrder + 1) * 10);
    } else {
      result = "loss";
      score = 0;
    }
  }

  if (!state.statsRecorded) {
    state.statsRecorded = true;
    recordGameResult("tan", result, score);
  }

  if (result === "win") {
    playSfx("win");
    launchConfetti({ count: 95 });
    showFxToast("🏆 Chiến thắng! Bạn không bị tấn!", "gold");
  } else if (result === "draw") {
    playSfx("score");
    showFxToast("🤝 Ván đấu hòa!", "gold");
  } else {
    playSfx("lose");
    showFxToast("😅 Bị Tấn rồi! Phục thù nào!", "rose");
  }

  render();
  return true;
}

function finishBout(defendedSuccess) {
  clearHint();
  const defender = state.players[state.defenderIdx];

  if (defendedSuccess) {
    for (const pair of state.table) {
      state.discard.push(pair.atk);
      if (pair.def) state.discard.push(pair.def);
    }
    addLog(`<strong>${escapeHtml(defender.name)}</strong> đỡ thành công! ${state.table.length * 2} lá vào chồng bỏ.`, "emerald");
    playSfx("score");
  } else {
    let taken = 0;
    for (const pair of state.table) {
      defender.hand.push(pair.atk);
      taken += 1;
      if (pair.def) {
        defender.hand.push(pair.def);
        taken += 1;
      }
    }
    defender.hand = sortHand(defender.hand, state.trumpSuit);
    addLog(`<strong>${escapeHtml(defender.name)}</strong> phải <strong>Ôm ${taken} lá</strong> trên bàn.`, "rose");
    playSfx("capture");
  }

  state.table = [];
  state.selectedCardIds = [];
  state.targetPairIdx = 0;
  state.passedThrowIn.clear();

  drawUpToEight();
  markFinishedPlayers();
  if (checkGameOver()) return;

  // Determine next attacker & defender
  let nextAtk;
  if (defendedSuccess) {
    nextAtk = !state.players[state.defenderIdx].finished
      ? state.defenderIdx
      : nextActiveIdx(state.defenderIdx);
  } else {
    // Defender picked up -> skip defender's turn to attack
    nextAtk = nextActiveIdx(state.defenderIdx, state.defenderIdx);
  }
  const nextDef = nextActiveIdx(nextAtk);

  state.attackerIdx = nextAtk;
  state.defenderIdx = nextDef;
  state.boutAttackers = new Set([nextAtk]);
  state.boutNumber += 1;
  state.phase = "attack";

  addLog(
    `--- Vòng #${state.boutNumber}: <strong>${escapeHtml(state.players[nextAtk].name)}</strong> tấn → <strong>${escapeHtml(state.players[nextDef].name)}</strong> đỡ ---`
  );

  render();
  scheduleBotIfNeeded();
}

function playAttackCards(playerIdx, cards) {
  if (!cards.length) return;
  const p = state.players[playerIdx];
  const ids = new Set(cards.map((c) => c.id));
  p.hand = p.hand.filter((c) => !ids.has(c.id));
  for (const c of cards) {
    state.table.push({ atk: c, def: null, by: playerIdx });
  }
  state.boutAttackers.add(playerIdx);
  state.passedThrowIn.clear();
  state.selectedCardIds = [];
  state.phase = "defend";
  state.targetPairIdx = state.table.findIndex((pair) => !pair.def);

  const verb = state.table.length === cards.length ? "tấn" : "nhồi";
  const names = cards.map(cardHtmlName).join(", ");
  addLog(`<strong>${escapeHtml(p.name)}</strong> ${verb} ${names}.`);
  playSfx("place");
  haptic(14);
  clearHint();
  render();
  scheduleBotIfNeeded();
}

function playDefendCard(pairIdx, card) {
  const pair = state.table[pairIdx];
  const defender = state.players[state.defenderIdx];
  if (!pair || pair.def || !canBeat(pair.atk, card, state.trumpSuit)) return;

  defender.hand = defender.hand.filter((c) => c.id !== card.id);
  pair.def = card;
  state.selectedCardIds = [];

  addLog(`<strong>${escapeHtml(defender.name)}</strong> đỡ ${cardHtmlName(pair.atk)} bằng ${cardHtmlName(card)}.`, "emerald");
  playSfx("place");
  haptic(16);
  clearHint();

  const open = undefendedPairs();
  if (open.length > 0) {
    state.targetPairIdx = open[0].idx;
    render();
    scheduleBotIfNeeded();
    return;
  }

  // All attacking cards defended!
  if (defender.hand.length === 0) {
    showFxToast("✨ Hết bài đỡ — Qua lượt!", "emerald");
    finishBout(true);
    return;
  }

  state.phase = "throwin";
  state.passedThrowIn.clear();
  render();
  scheduleBotIfNeeded();
}

function getThrowInEligibleIndices() {
  const res = [];
  for (let i = 0; i < state.players.length; i++) {
    if (i === state.defenderIdx) continue;
    if (state.players[i].finished) continue;
    if (state.players[i].hand.length === 0) continue;
    res.push(i);
  }
  return res;
}

function isHumanAttackerTurn() {
  if (!state || state.phase === "gameover") return false;
  if (state.phase === "attack" && state.attackerIdx === 0) return true;
  if (state.phase === "throwin" && state.defenderIdx !== 0 && !state.players[0].finished) {
    return remainingDefendCapacity() > 0 && !state.passedThrowIn.has(0);
  }
  return false;
}

function isHumanDefenderTurn() {
  if (!state || state.phase === "gameover") return false;
  return state.phase === "defend" && state.defenderIdx === 0;
}

function getThrowInPlayableCards(playerIdx) {
  if (remainingDefendCapacity() <= 0) return [];
  const tableRanks = getTableRanks();
  return state.players[playerIdx].hand.filter((c) => tableRanks.has(c.rank));
}

function getCardPlayableStatus(card) {
  if (!state || state.phase === "gameover") return false;
  if (state.phase === "attack" && state.attackerIdx === 0) {
    if (state.selectedCardIds.length === 0) return true;
    const first = state.players[0].hand.find((c) => c.id === state.selectedCardIds[0]);
    if (!first) return true;
    return card.rank === first.rank;
  }
  if (state.phase === "defend" && state.defenderIdx === 0) {
    const pair = state.table[state.targetPairIdx] || undefendedPairs()[0]?.pair;
    if (!pair) return false;
    return canBeat(pair.atk, card, state.trumpSuit);
  }
  if (state.phase === "throwin" && state.defenderIdx !== 0 && !state.passedThrowIn.has(0)) {
    if (remainingDefendCapacity() <= 0) return false;
    const tableRanks = getTableRanks();
    if (!tableRanks.has(card.rank)) return false;
    return true;
  }
  return false;
}

// --- Bot AI ---
function pickBotAttack(botIdx) {
  const bot = state.players[botIdx];
  const def = state.players[state.defenderIdx];
  if (!bot.hand.length || !def.hand.length) return [];

  const nonTrumps = bot.hand.filter((c) => c.suit !== state.trumpSuit);
  const pool = nonTrumps.length > 0 ? nonTrumps : bot.hand;
  pool.sort((a, b) => highRankValue(a.rank) - highRankValue(b.rank));

  const lowestRank = pool[0].rank;
  const sameRank = pool.filter((c) => c.rank === lowestRank);
  // Attack with 1-2 cards of same rank (up to defender hand size)
  const maxTake = Math.min(sameRank.length, def.hand.length, nonTrumps.length > 0 ? 2 : 1);
  return sameRank.slice(0, maxTake);
}

function pickBotDefense(botIdx, atkCard) {
  const bot = state.players[botIdx];
  const candidates = bot.hand.filter((c) => canBeat(atkCard, c, state.trumpSuit));
  if (!candidates.length) return null;

  const nonTrumps = candidates
    .filter((c) => c.suit !== state.trumpSuit)
    .sort((a, b) => highRankValue(a.rank) - highRankValue(b.rank));
  if (nonTrumps.length > 0) return nonTrumps[0];

  const trumps = candidates.sort((a, b) => highRankValue(a.rank) - highRankValue(b.rank));
  const bestTrump = trumps[0];
  const deckHasCards = state.deck.length > 0;
  // Don't waste high trump (Q/K/A) early on a low non-trump card if bot can afford to pick up
  if (
    deckHasCards &&
    atkCard.suit !== state.trumpSuit &&
    highRankValue(atkCard.rank) <= 9 &&
    highRankValue(bestTrump.rank) >= 13 &&
    state.table.length >= 2
  ) {
    return null;
  }
  return bestTrump;
}

function pickBotThrowIn(botIdx) {
  if (remainingDefendCapacity() <= 0) return null;
  const bot = state.players[botIdx];
  const ranks = getTableRanks();
  const matches = bot.hand
    .filter((c) => ranks.has(c.rank))
    .sort((a, b) => {
      const at = a.suit === state.trumpSuit ? 1 : 0;
      const bt = b.suit === state.trumpSuit ? 1 : 0;
      if (at !== bt) return at - bt;
      return highRankValue(a.rank) - highRankValue(b.rank);
    });
  if (!matches.length) return null;

  const candidate = matches[0];
  const isTrump = candidate.suit === state.trumpSuit;
  if (state.deck.length > 0) {
    if (isTrump) return null;
    if (highRankValue(candidate.rank) >= 12) return null;
  }
  return candidate;
}

function scheduleBotIfNeeded() {
  clearBotTimer();
  if (!state || state.phase === "gameover") return;

  if (state.phase === "attack" && !state.players[state.attackerIdx].isHuman) {
    botTimer = setTimeout(() => {
      const cards = pickBotAttack(state.attackerIdx);
      if (cards.length) {
        playAttackCards(state.attackerIdx, cards);
      } else {
        finishBout(true);
      }
    }, 650);
    return;
  }

  if (state.phase === "defend" && !state.players[state.defenderIdx].isHuman) {
    botTimer = setTimeout(() => {
      const open = undefendedPairs();
      if (!open.length) {
        state.phase = "throwin";
        render();
        scheduleBotIfNeeded();
        return;
      }
      const { pair, idx } = open[0];
      const defCard = pickBotDefense(state.defenderIdx, pair.atk);
      if (defCard) {
        playDefendCard(idx, defCard);
      } else {
        finishBout(false);
      }
    }, 620);
    return;
  }

  if (state.phase === "throwin") {
    // Check if any eligible bot hasn't passed yet
    const eligible = getThrowInEligibleIndices();
    const pendingHuman =
      eligible.includes(0) && !state.passedThrowIn.has(0) && getThrowInPlayableCards(0).length > 0;
    const cap = remainingDefendCapacity();

    if (cap <= 0) {
      botTimer = setTimeout(() => finishBout(true), 420);
      return;
    }

    // If human has throw-in cards available, wait for human to throw or pass!
    if (pendingHuman) {
      return;
    }

    const pendingBot = eligible.find((idx) => !state.players[idx].isHuman && !state.passedThrowIn.has(idx));
    if (pendingBot !== undefined) {
      botTimer = setTimeout(() => {
        const card = pickBotThrowIn(pendingBot);
        if (card) {
          playAttackCards(pendingBot, [card]);
        } else {
          state.passedThrowIn.add(pendingBot);
          render();
          scheduleBotIfNeeded();
        }
      }, 520);
      return;
    }

    // Everyone eligible passed (or human has no matching cards left)
    botTimer = setTimeout(() => finishBout(true), 420);
  }
}

// --- Human Interactions ---
function handleCardClick(cardId) {
  if (!state || state.phase === "gameover") return;
  const human = state.players[0];
  const card = human.hand.find((c) => c.id === cardId);
  if (!card) return;
  clearHint();

  // DEFENDER: clicking a valid card immediately covers targeted undefended card
  if (isHumanDefenderTurn()) {
    const open = undefendedPairs();
    if (!open.length) return;
    let targetIdx = state.targetPairIdx;
    if (!state.table[targetIdx] || state.table[targetIdx].def) {
      targetIdx = open[0].idx;
    }
    const targetPair = state.table[targetIdx];
    if (canBeat(targetPair.atk, card, state.trumpSuit)) {
      playDefendCard(targetIdx, card);
      return;
    }
    // Smart convenience: if it beats another undefended card on table, cover that one!
    const alt = open.find((o) => canBeat(o.pair.atk, card, state.trumpSuit));
    if (alt) {
      playDefendCard(alt.idx, card);
      return;
    }
    showFxToast("Lá này không đỡ được bài trên bàn!", "rose");
    playSfx("alert");
    return;
  }

  // ATTACKER: select 1 or multiple cards of same rank
  if (state.phase === "attack" && state.attackerIdx === 0) {
    const maxAllowed = state.players[state.defenderIdx].hand.length;
    const idx = state.selectedCardIds.indexOf(cardId);
    if (idx !== -1) {
      state.selectedCardIds.splice(idx, 1);
      render();
      return;
    }
    if (state.selectedCardIds.length === 0) {
      state.selectedCardIds = [cardId];
      render();
      return;
    }
    const first = human.hand.find((c) => c.id === state.selectedCardIds[0]);
    if (first && first.rank === card.rank && state.selectedCardIds.length < maxAllowed) {
      state.selectedCardIds.push(cardId);
    } else {
      state.selectedCardIds = [cardId];
    }
    render();
    return;
  }

  // THROW-IN: select cards matching any rank currently on table
  if (state.phase === "throwin" && state.defenderIdx !== 0 && !state.players[0].finished) {
    const cap = remainingDefendCapacity();
    const tableRanks = getTableRanks();
    if (!tableRanks.has(card.rank)) {
      showFxToast("Chỉ nhồi được lá trùng số trên bàn!", "rose");
      playSfx("alert");
      return;
    }
    const idx = state.selectedCardIds.indexOf(cardId);
    if (idx !== -1) {
      state.selectedCardIds.splice(idx, 1);
      render();
      return;
    }
    if (state.selectedCardIds.length >= cap) {
      showFxToast(`Người đỡ chỉ còn ${cap} lá có thể đỡ!`, "rose");
      return;
    }
    state.selectedCardIds.push(cardId);
    render();
  }
}

function handlePrimaryAction() {
  if (!state || state.phase === "gameover") return;
  const human = state.players[0];
  const selected = state.selectedCardIds
    .map((id) => human.hand.find((c) => c.id === id))
    .filter(Boolean);
  if (!selected.length) return;

  if (state.phase === "attack" && state.attackerIdx === 0) {
    playAttackCards(0, selected);
  } else if (state.phase === "throwin" && state.defenderIdx !== 0) {
    playAttackCards(0, selected);
  }
}

function handlePassThrowIn() {
  if (!state || state.phase !== "throwin") return;
  clearHint();
  state.selectedCardIds = [];
  state.passedThrowIn.add(0);
  playSfx("click");
  // If 1v1, finish immediately
  if (config.playerCount === 2) {
    finishBout(true);
  } else {
    render();
    scheduleBotIfNeeded();
  }
}

function handlePickup() {
  if (!isHumanDefenderTurn()) return;
  finishBout(false);
}

function handleHint() {
  if (!state || state.phase === "gameover") return;
  clearHint();
  const human = state.players[0];

  if (state.phase === "attack" && state.attackerIdx === 0) {
    const cards = pickBotAttack(0);
    if (cards.length) {
      cards.forEach((c) => hintCardIds.add(c.id));
      state.selectedCardIds = cards.map((c) => c.id);
      showFxToast(`💡 Gợi ý tấn: ${cards.map(cardLabel).join(", ")}`, "emerald");
    }
  } else if (isHumanDefenderTurn()) {
    const open = undefendedPairs();
    const target = open.find((o) => o.idx === state.targetPairIdx) || open[0];
    if (target) {
      const def = pickBotDefense(0, target.pair.atk);
      if (def) {
        hintCardIds.add(def.id);
        showFxToast(`💡 Gợi ý đỡ ${cardLabel(target.pair.atk)} bằng ${cardLabel(def)}`, "emerald");
      } else {
        showFxToast("💡 Không có lá hợp lý — Nên bấm Ôm bài!", "gold");
      }
    }
  } else if (state.phase === "throwin" && state.defenderIdx !== 0) {
    const playable = getThrowInPlayableCards(0);
    if (!playable.length) {
      showFxToast("💡 Không có lá trùng số — Bấm Xong / Qua lượt!", "gold");
    } else {
      const best = pickBotThrowIn(0);
      if (best) {
        hintCardIds.add(best.id);
        showFxToast(`💡 Gợi ý nhồi thêm: ${cardLabel(best)}`, "emerald");
      } else {
        showFxToast("💡 Nên giữ bài chủ/bài lớn — Bấm Xong / Qua lượt!", "gold");
      }
    }
  } else {
    showFxToast("⏳ Đang tới lượt đối thủ...", "gold");
  }

  playSfx("click");
  render();
  hintTimeout = setTimeout(() => {
    hintCardIds.clear();
    render();
  }, 3000);
}

// --- Rendering ---
function renderOpponents() {
  const opps = state.players.slice(1);
  els.opponentsZone.className =
    opps.length === 1
      ? "grid grid-cols-1 gap-2.5"
      : "grid grid-cols-1 sm:grid-cols-3 gap-2.5";

  els.opponentsZone.innerHTML = opps
    .map((p) => {
      const isAtk = state.phase !== "gameover" && state.attackerIdx === p.id;
      const isDef = state.phase !== "gameover" && state.defenderIdx === p.id;
      const cls = [
        "opp-seat",
        p.finished ? "seat-finished" : isDef ? "seat-defending" : isAtk ? "seat-attacking" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const roleBadge = p.finished
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">Thoát #${p.finishOrder}</span>`
        : isDef
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-200 border border-rose-400/40">Đang đỡ</span>`
        : isAtk
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/40">Đang tấn</span>`
        : "";

      const visibleBacks = Math.min(p.hand.length, 10);
      const fanHtml = Array.from({ length: visibleBacks })
        .map(() => `<div class="opp-fan-card"><img src="/assets/cards/BACK.svg" alt="úp" /></div>`)
        .join("");

      return `
        <div class="${cls} flex items-center justify-between gap-2 flex-wrap">
          <div class="space-y-1 min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="font-display font-bold text-xs sm:text-sm text-gold truncate">${escapeHtml(p.name)}</span>
              <span class="px-1.5 py-0.5 rounded-full bg-dark-surface-container text-[10px] font-mono font-bold text-dark-on-surface">${p.hand.length} lá</span>
              ${roleBadge}
            </div>
            <div class="opp-fan">${fanHtml || `<span class="text-[11px] text-emerald-200/70 italic">Hết bài</span>`}</div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderDeckAndDiscard() {
  const s = suitInfo(state.trumpSuit);
  const deckLen = state.deck.length;

  els.trumpBadge.innerHTML = `<span class="${s.isRed ? "text-rose-400" : "text-slate-100"} font-extrabold text-sm">${s.symbol}</span> Chủ (${s.name})`;
  els.trumpTextSmall.innerHTML = `Chất Chủ: <span class="${s.isRed ? "text-rose-400" : "text-slate-100"}">${s.symbol} ${s.name}</span>`;
  els.deckBadge.textContent = `Nọc: ${deckLen}`;
  els.discardBadge.textContent = `Bỏ: ${state.discard.length}`;

  if (deckLen === 0) {
    els.deckStackBox.innerHTML = `
      <div class="w-[62px] h-[86px] rounded-xl border-2 border-dashed border-gold/45 bg-black/30 flex flex-col items-center justify-center gap-1">
        <span class="text-2xl ${s.isRed ? "text-rose-400" : "text-slate-200"}">${s.symbol}</span>
        <span class="text-[9px] font-mono text-gold/80 font-bold">HẾT NỌC</span>
      </div>
    `;
  } else if (deckLen === 1) {
    els.deckStackBox.innerHTML = `
      <div class="relative flex items-center justify-center">
        ${renderCardHtml(state.trumpCard, { size: "sm" })}
      </div>
    `;
  } else {
    els.deckStackBox.innerHTML = `
      <div class="flex items-center justify-center">
        <div class="deck-trump-reveal">${renderCardHtml(state.trumpCard, { size: "sm" })}</div>
        <div class="deck-top-back relative">
          ${renderCardHtml(null, { size: "sm", faceDown: true })}
          <span class="absolute inset-0 flex items-center justify-center font-mono font-extrabold text-xs text-gold drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            ${deckLen}
          </span>
        </div>
      </div>
    `;
  }

  els.discardStackBox.textContent = String(state.discard.length);
}

function renderTablePairs() {
  const def = state.players[state.defenderIdx];
  const atk = state.players[state.attackerIdx];
  els.boutRoleLabel.innerHTML = `Vòng #${state.boutNumber} • <span class="text-amber-200">${escapeHtml(atk?.name || "")}</span> → <span class="text-rose-200">${escapeHtml(def?.name || "")}</span>`;
  els.pairsCapacityLabel.textContent = `Cặp bài: ${state.table.length} | Có thể đỡ thêm: ${remainingDefendCapacity()}`;

  if (state.table.length === 0) {
    els.tablePairs.innerHTML = `<div class="text-xs text-emerald-100/65 italic py-6 text-center">Bàn đang trống — ${escapeHtml(atk?.name || "")} ra bài tấn công!</div>`;
    return;
  }

  const humanDef = isHumanDefenderTurn();
  els.tablePairs.innerHTML = state.table
    .map((pair, idx) => {
      const isTarget = humanDef && !pair.def && idx === state.targetPairIdx;
      const targetable = humanDef && !pair.def;
      const cls = ["pair-slot", targetable ? "targetable" : "", isTarget ? "targeted" : ""]
        .filter(Boolean)
        .join(" ");
      return `
        <div class="${cls}" data-pair-idx="${idx}">
          <div class="pair-atk">${renderCardHtml(pair.atk, { size: "md" })}</div>
          ${pair.def ? `<div class="pair-def">${renderCardHtml(pair.def, { size: "md" })}</div>` : ""}
          ${!pair.def ? `<span class="pair-await">${isTarget ? "ĐỠ LÁ NÀY" : "Chờ đỡ"}</span>` : ""}
        </div>
      `;
    })
    .join("");

  if (humanDef) {
    els.tablePairs.querySelectorAll("[data-pair-idx]").forEach((el) => {
      const idx = Number(el.dataset.pairIdx);
      if (state.table[idx] && !state.table[idx].def) {
        el.addEventListener("click", () => {
          state.targetPairIdx = idx;
          playSfx("click");
          renderTablePairs();
          renderHand();
        });
      }
    });
  }
}

function renderHand() {
  const human = state.players[0];
  els.myNameLabel.textContent = human.name;
  els.myCountBadge.textContent = `${human.hand.length} lá`;
  els.sortToggleBtn.textContent = config.sortTrumpRight ? "Sắp xếp: Chất chủ phải" : "Sắp xếp: Chất chủ trái";

  const isAtk = state.phase !== "gameover" && state.attackerIdx === 0;
  const isDef = state.phase !== "gameover" && state.defenderIdx === 0;
  if (human.finished) {
    els.myRoleBadge.textContent = `Đã thoát #${human.finishOrder}`;
    els.myRoleBadge.className = "px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 border border-emerald-400/45 text-emerald-200";
  } else if (isDef) {
    els.myRoleBadge.textContent = "Bạn đang ĐỠ";
    els.myRoleBadge.className = "px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/20 border border-rose-400/45 text-rose-200";
  } else if (isAtk) {
    els.myRoleBadge.textContent = "Bạn đang TẤN";
    els.myRoleBadge.className = "px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 border border-amber-400/45 text-amber-200";
  } else {
    els.myRoleBadge.textContent = "Hỗ trợ nhồi";
    els.myRoleBadge.className = "px-2 py-0.5 rounded-full text-[11px] font-bold bg-dark-surface-container border border-gold/25 text-dark-on-surface-variant";
  }

  const selSet = new Set(state.selectedCardIds);
  const canInteract = isHumanAttackerTurn() || isHumanDefenderTurn();

  els.myHandRow.innerHTML = human.hand
    .map((card) => {
      const selected = selSet.has(card.id);
      const playable = canInteract && getCardPlayableStatus(card);
      const hinted = hintCardIds.has(card.id);
      const extraClass = [
        hinted ? "card-hint" : "",
        playable ? "" : canInteract && !selected ? "opacity-55" : "",
      ]
        .filter(Boolean)
        .join(" ");
      return `<div data-card-id="${card.id}" class="inline-flex">${renderCardHtml(card, {
        size: "lg",
        selected,
        playable: playable || selected,
        extraClass,
      })}</div>`;
    })
    .join("");

  if (human.hand.length === 0) {
    els.myHandRow.innerHTML = `<div class="text-xs text-emerald-200/80 italic py-6 px-3">Bạn đã đánh hết bài!</div>`;
  }

  els.myHandRow.querySelectorAll("[data-card-id]").forEach((wrap) => {
    wrap.addEventListener("click", () => handleCardClick(Number(wrap.dataset.cardId)));
  });

  // Action bar state
  const selCount = state.selectedCardIds.length;
  els.clearSelBtn.hidden = selCount === 0;
  els.pickupBtn.hidden = !isHumanDefenderTurn();
  els.passBtn.hidden = !(state.phase === "throwin" && state.defenderIdx !== 0 && !human.finished && !state.passedThrowIn.has(0));

  if (state.phase === "gameover") {
    els.primaryActionBtn.hidden = true;
    els.actionHintText.textContent = "Ván đấu đã kết thúc. Bấm Chơi ván mới để tiếp tục!";
  } else if (isHumanDefenderTurn()) {
    els.primaryActionBtn.hidden = true;
    els.actionHintText.textContent = "Bấm vào lá bài sáng trên tay để đỡ lá đang chọn, hoặc bấm Ôm bài.";
  } else if (state.phase === "attack" && state.attackerIdx === 0) {
    els.primaryActionBtn.hidden = false;
    els.primaryActionBtn.textContent = selCount > 1 ? `Tấn (${selCount} lá)` : "Tấn";
    els.primaryActionBtn.disabled = selCount === 0;
    els.actionHintText.textContent =
      selCount === 0
        ? "Chọn 1 lá (hoặc nhiều lá cùng số) để tấn công."
        : `Đã chọn ${selCount} lá. Bấm Tấn hoặc chọn thêm lá cùng số.`;
  } else if (state.phase === "throwin" && state.defenderIdx !== 0 && !human.finished && !state.passedThrowIn.has(0)) {
    const playable = getThrowInPlayableCards(0);
    els.primaryActionBtn.hidden = false;
    els.primaryActionBtn.textContent = selCount > 0 ? `Nhồi (${selCount} lá)` : "Nhồi bài";
    els.primaryActionBtn.disabled = selCount === 0;
    els.actionHintText.textContent =
      playable.length > 0
        ? "Có thể nhồi thêm lá trùng số trên bàn, hoặc bấm Xong / Qua lượt."
        : "Không còn lá trùng số trên bàn — bấm Xong / Qua lượt.";
  } else {
    els.primaryActionBtn.hidden = true;
    els.actionHintText.textContent = "Đang chờ đối thủ hành động...";
  }
}

function renderBannerAndSidebar() {
  const atk = state.players[state.attackerIdx];
  const def = state.players[state.defenderIdx];

  if (state.phase === "gameover") {
    els.turnDot.className = "w-3 h-3 rounded-full bg-gold shrink-0";
    els.turnTitle.textContent = state.players[0].finished ? "Chiến thắng! Bạn đã thoát bài" : "Kết thúc — Bạn Bị Tấn (Durak)";
    els.turnSubtitle.textContent = "Bấm Chơi lại để bắt đầu ván mới.";
  } else if (state.phase === "attack") {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse shrink-0";
    els.turnTitle.textContent = isHumanAttackerTurn() ? "Lượt bạn Tấn (Attack)" : `${atk.name} đang Tấn...`;
    els.turnSubtitle.textContent = isHumanAttackerTurn()
      ? "Chọn 1 hoặc nhiều lá cùng số để mở vòng tấn."
      : `Tấn công ${def.name}.`;
  } else if (state.phase === "defend") {
    els.turnDot.className = "w-3 h-3 rounded-full bg-rose-400 animate-pulse shrink-0";
    els.turnTitle.textContent = isHumanDefenderTurn() ? "Lượt bạn Đỡ (Defend)" : `${def.name} đang Đỡ...`;
    els.turnSubtitle.textContent = isHumanDefenderTurn()
      ? "Đè từng lá tấn bằng lá cùng chất lớn hơn hoặc lá Chủ."
      : "Chờ người đỡ phản đòn...";
  } else if (state.phase === "throwin") {
    els.turnDot.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse shrink-0";
    els.turnTitle.textContent =
      state.defenderIdx !== 0 && !state.players[0].finished && !state.passedThrowIn.has(0)
        ? "Nhồi bài (Throw-in) hoặc Qua lượt"
        : "Đang xét nhồi bài...";
    els.turnSubtitle.textContent = "Tất cả lá tấn đã bị đỡ — có thể nhồi thêm lá trùng số trên bàn.";
  }

  // Game Over overlay
  if (state.phase === "gameover") {
    els.gameOverPanel.hidden = false;
    const human = state.players[0];
    const active = activePlayerIndices();
    const loser = active.length === 1 ? state.players[active[0]] : null;
    els.gameOverTitle.textContent =
      active.length === 0 ? "🤝 Ván đấu HÒA!" : human.finished ? "🏆 Bạn chiến thắng!" : "😅 Bạn Bị Tấn (Durak)!";
    els.gameOverDesc.textContent = loser
      ? `${loser.name} là người cuối cùng còn cầm ${loser.hand.length} lá trên tay.`
      : "Tất cả người chơi đều đã thoát bài.";

    const ranked = [...state.players].sort((a, b) => {
      if (a.finished && b.finished) return a.finishOrder - b.finishOrder;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return a.hand.length - b.hand.length;
    });
    els.gameOverRankings.innerHTML = ranked
      .map((p) => {
        const badge = p.finished ? `Hạng #${p.finishOrder}` : "Bị Tấn";
        const cls = p.finished
          ? "bg-emerald-500/20 border-emerald-400/45 text-emerald-200"
          : "bg-rose-500/20 border-rose-400/45 text-rose-200";
        return `<span class="px-3 py-1 rounded-full border font-mono text-xs font-bold ${cls}">${escapeHtml(p.name)}: ${badge}</span>`;
      })
      .join("");
  } else {
    els.gameOverPanel.hidden = true;
  }

  // Sidebar seat statuses
  els.deckModeTag.textContent = `${config.deckSize} LÁ`;
  els.rankOrderHint.textContent = config.deckSize === 36 ? "6 → 7 → 8 → 9 → 10 → J → Q → K → A" : "2 → 3 → … → 10 → J → Q → K → A";
  els.seatStatusList.innerHTML = state.players
    .map((p) => {
      const role = p.finished
        ? `<span class="text-emerald-300 font-bold">Thoát #${p.finishOrder}</span>`
        : state.phase !== "gameover" && state.defenderIdx === p.id
        ? `<span class="text-rose-300 font-bold">Đỡ</span>`
        : state.phase !== "gameover" && state.attackerIdx === p.id
        ? `<span class="text-amber-300 font-bold">Tấn</span>`
        : `<span class="text-dark-on-surface-variant">Chờ</span>`;
      return `
        <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-dark-surface-container border border-gold/20">
          <span class="font-semibold ${p.isHuman ? "text-emerald-200" : "text-dark-on-surface"}">${escapeHtml(p.name)}</span>
          <div class="flex items-center gap-2 font-mono text-[11px]">
            <span class="text-gold">${p.hand.length} lá</span>
            <span>•</span>
            ${role}
          </div>
        </div>
      `;
    })
    .join("");

  // Log
  els.logCountBadge.textContent = `${state.log.length} dòng`;
  els.logList.innerHTML = state.log
    .map((item) => {
      const cls =
        item.tone === "gold"
          ? "border-gold/40 bg-gold-container/25 text-amber-100"
          : item.tone === "emerald"
          ? "border-emerald-400/35 bg-emerald-950/50 text-emerald-100"
          : item.tone === "rose"
          ? "border-rose-400/35 bg-rose-950/50 text-rose-100"
          : "border-gold/15 bg-dark-surface-container/60 text-dark-on-surface-variant";
      return `<div class="px-2.5 py-1.5 rounded-lg border leading-relaxed ${cls}">${item.html}</div>`;
    })
    .join("");
}

function render() {
  if (!state) return;
  renderOpponents();
  renderDeckAndDiscard();
  renderTablePairs();
  renderHand();
  renderBannerAndSidebar();

  if (state.log.length !== lastRenderedCount) {
    lastRenderedCount = state.log.length;
  }
}

function updateToggleButtons() {
  els.deck36Btn.classList.toggle("active", config.deckSize === 36);
  els.deck52Btn.classList.toggle("active", config.deckSize === 52);
  els.mode2pBtn.classList.toggle("active", config.playerCount === 2);
  els.mode4pBtn.classList.toggle("active", config.playerCount === 4);
}

function bindEvents() {
  els.deck36Btn.addEventListener("click", () => {
    if (config.deckSize === 36) return;
    config.deckSize = 36;
    updateToggleButtons();
    newGame();
  });
  els.deck52Btn.addEventListener("click", () => {
    if (config.deckSize === 52) return;
    config.deckSize = 52;
    updateToggleButtons();
    newGame();
  });
  els.mode2pBtn.addEventListener("click", () => {
    if (config.playerCount === 2) return;
    config.playerCount = 2;
    updateToggleButtons();
    newGame();
  });
  els.mode4pBtn.addEventListener("click", () => {
    if (config.playerCount === 4) return;
    config.playerCount = 4;
    updateToggleButtons();
    newGame();
  });
  els.hintBtn.addEventListener("click", handleHint);
  els.resetBtn.addEventListener("click", newGame);
  els.playAgainBtn.addEventListener("click", newGame);
  els.primaryActionBtn.addEventListener("click", handlePrimaryAction);
  els.passBtn.addEventListener("click", handlePassThrowIn);
  els.pickupBtn.addEventListener("click", handlePickup);
  els.clearSelBtn.addEventListener("click", () => {
    state.selectedCardIds = [];
    render();
  });
  els.sortToggleBtn.addEventListener("click", () => {
    config.sortTrumpRight = !config.sortTrumpRight;
    state.players[0].hand = sortHand(state.players[0].hand, state.trumpSuit);
    render();
  });

  // Rules modal
  const openRules = () => (els.rulesModal.hidden = false);
  const closeRules = () => (els.rulesModal.hidden = true);
  els.rulesBtn.addEventListener("click", openRules);
  els.closeRulesBtn.addEventListener("click", closeRules);
  els.closeRulesFooterBtn.addEventListener("click", closeRules);
  els.rulesModal.addEventListener("click", (e) => {
    if (e.target === els.rulesModal) closeRules();
  });
}

async function init() {
  bindEvents();
  updateToggleButtons();
  const me = await mountVipShell("lobby");
  if (!me) return;
  currentUserName = me.username || "Bạn";
  newGame();
}

init();
