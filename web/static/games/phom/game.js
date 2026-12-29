import { createDeck, renderCardHtml, shuffleCards, RANK_LABELS, SUITS } from "/shared/card-ui.js";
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

const STARTING_CHIPS = 50000;
const POINT_UNIT = 200; // 200 xu per deadwood point difference
const MOM_PENALTY = 3000;
const U_BONUS_PER_PLAYER = 5000;
const U_KHAN_BONUS_PER_PLAYER = 5000;
const BOT_DELAY_MS = 650;
const SUIT_ORDER = { spade: 0, club: 1, diamond: 2, heart: 3 };

const BOT_PROFILES = [
  { id: 1, name: "Minh Anh", avatar: "🦊" },
  { id: 2, name: "Hoàng Nam", avatar: "🦅" },
  { id: 3, name: "Bảo Ngọc", avatar: "🐉" },
];

const els = {
  aiBtns: () => Array.from(document.querySelectorAll("[data-ai]")),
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
  roundPhaseBadge: document.getElementById("roundPhaseBadge"),
  eatAvailableBadge: document.getElementById("eatAvailableBadge"),
  nocPileBox: document.getElementById("nocPileBox"),
  nocCountText: document.getElementById("nocCountText"),
  prevDiscardBox: document.getElementById("prevDiscardBox"),
  prevDiscardLabel: document.getElementById("prevDiscardLabel"),
  statusHeadline: document.getElementById("statusHeadline"),
  statusSubtext: document.getElementById("statusSubtext"),

  humanSeatPanel: document.getElementById("humanSeatPanel"),
  humanSeatName: document.getElementById("humanSeatName"),
  humanCountBadge: document.getElementById("humanCountBadge"),
  humanPhomCountBadge: document.getElementById("humanPhomCountBadge"),
  humanDeadwoodBadge: document.getElementById("humanDeadwoodBadge"),
  humanStatusBadge: document.getElementById("humanStatusBadge"),
  sortBtn: document.getElementById("sortBtn"),
  humanLaidRow: document.getElementById("humanLaidRow"),
  humanLaidCards: document.getElementById("humanLaidCards"),
  humanCardsRow: document.getElementById("humanCardsRow"),
  humanDiscardsStrip: document.getElementById("humanDiscardsStrip"),
  humanDiscardsCards: document.getElementById("humanDiscardsCards"),
  selectedCardHint: document.getElementById("selectedCardHint"),

  dealBtn: document.getElementById("dealBtn"),
  uKhanBtn: document.getElementById("uKhanBtn"),
  uBtn: document.getElementById("uBtn"),
  eatBtn: document.getElementById("eatBtn"),
  drawBtn: document.getElementById("drawBtn"),
  haPhomBtn: document.getElementById("haPhomBtn"),
  guiBtn: document.getElementById("guiBtn"),
  discardBtn: document.getElementById("discardBtn"),

  roundResultPanel: document.getElementById("roundResultPanel"),
  roundResultTitle: document.getElementById("roundResultTitle"),
  roundResultBody: document.getElementById("roundResultBody"),
  nextRoundBtn: document.getElementById("nextRoundBtn"),

  roundLogList: document.getElementById("roundLogList"),
  logCountBadge: document.getElementById("logCountBadge"),
};

const state = {
  user: null,
  aiLevel: "medium",
  handNumber: 0,
  wins: 0,
  losses: 0,
  firstPlayer: 0,
  phase: "idle", // idle | draw | discard | ha-phom | gui-or-discard | ended
  turn: 0,
  noc: [],
  players: [],
  lastDiscard: null, // { card, fromSeat, eaten: boolean }
  selectedCardId: null,
  sortMode: "phom", // phom | rank | suit
  botTimer: null,
  logs: [],
  laidOrder: [],
  uKhanAvailable: false,
  roundSummary: null,
  winnerSeat: null,
  specialWinType: null, // "u" | "u-khan" | null
};

function createPlayers() {
  const humanName = state.user?.username || "Bạn";
  const prevChips = state.players.length === 4 ? state.players.map((p) => p.chips) : [STARTING_CHIPS, STARTING_CHIPS, STARTING_CHIPS, STARTING_CHIPS];
  return [
    { id: 0, isHuman: true, name: humanName, avatar: "👑", chips: prevChips[0], hand: [], discards: [], eatenCardIds: new Set(), laidPhoms: [], hasLaid: false, isMom: false, lastDelta: 0, deadwoodSum: 0 },
    ...BOT_PROFILES.map((b, i) => ({
      id: b.id,
      isHuman: false,
      name: b.name,
      avatar: b.avatar,
      chips: prevChips[i + 1],
      hand: [],
      discards: [],
      eatenCardIds: new Set(),
      laidPhoms: [],
      hasLaid: false,
      isMom: false,
      lastDelta: 0,
      deadwoodSum: 0,
    })),
  ];
}

function fmtCoins(n) {
  return Number(n || 0).toLocaleString("vi-VN");
}

function cardText(c) {
  if (!c) return "";
  const s = SUITS[c.suit] || SUITS.spade;
  const r = c.label || RANK_LABELS[c.rank] || String(c.rank);
  return `${r}${s.symbol}`;
}

/** Deadwood point in Phỏm: A=1, 2..10=face, J=11, Q=12, K=13 */
function deadwoodValue(card) {
  return card.rank; // createDeck uses 1 for A, 11 J, 12 Q, 13 K
}

function sumDeadwood(cards) {
  return cards.reduce((acc, c) => acc + deadwoodValue(c), 0);
}

function compareCardRankSuit(a, b) {
  if (a.rank !== b.rank) return a.rank - b.rank;
  return (SUIT_ORDER[a.suit] ?? 0) - (SUIT_ORDER[b.suit] ?? 0);
}

function compareCardSuitRank(a, b) {
  const ds = (SUIT_ORDER[a.suit] ?? 0) - (SUIT_ORDER[b.suit] ?? 0);
  if (ds !== 0) return ds;
  return a.rank - b.rank;
}

/**
 * Generate all candidate valid Phỏms from a hand:
 * - Phỏm ngang (Set): 3 or 4 cards of same rank (also includes 3-card subsets of a quad)
 * - Phỏm dọc (Run): 3+ consecutive same suit, A=1 low
 */
function findCandidatePhoms(cards) {
  const candidates = [];

  // 1. Sets (Phỏm ngang)
  const byRank = new Map();
  for (const c of cards) {
    if (!byRank.has(c.rank)) byRank.set(c.rank, []);
    byRank.get(c.rank).push(c);
  }
  for (const group of byRank.values()) {
    if (group.length >= 3) {
      if (group.length === 3) {
        candidates.push({ type: "ngang", cards: [...group].sort(compareCardRankSuit) });
      } else if (group.length === 4) {
        candidates.push({ type: "ngang", cards: [...group].sort(compareCardRankSuit) });
        for (let i = 0; i < 4; i++) {
          const sub = group.filter((_, idx) => idx !== i).sort(compareCardRankSuit);
          candidates.push({ type: "ngang", cards: sub });
        }
      }
    }
  }

  // 2. Runs (Phỏm dọc), A=1 low
  const bySuit = new Map();
  for (const c of cards) {
    if (!bySuit.has(c.suit)) bySuit.set(c.suit, []);
    bySuit.get(c.suit).push(c);
  }
  for (const group of bySuit.values()) {
    const sorted = [...group].sort((a, b) => a.rank - b.rank);
    // Deduplicate same rank (deck has unique cards per suit anyway)
    let start = 0;
    while (start < sorted.length) {
      let end = start;
      while (end + 1 < sorted.length && sorted[end + 1].rank === sorted[end].rank + 1) {
        end++;
      }
      const len = end - start + 1;
      if (len >= 3) {
        for (let i = start; i <= end - 2; i++) {
          for (let j = i + 2; j <= end; j++) {
            candidates.push({ type: "doc", cards: sorted.slice(i, j + 1) });
          }
        }
      }
      start = end + 1;
    }
  }

  return candidates;
}

/**
 * Find the optimal set of non-overlapping Phỏms that covers every id in mustIncludeIds.
 * Minimizes remaining deadwood point sum.
 */
function findBestPhoms(cards, mustIncludeIds = new Set()) {
  const mustArr = Array.from(mustIncludeIds).filter((id) => cards.some((c) => c.id === id));
  const candidates = findCandidatePhoms(cards).map((m) => ({
    ...m,
    idSet: new Set(m.cards.map((c) => c.id)),
    points: sumDeadwood(m.cards),
  }));

  // Sort candidates by points desc so DFS finds strong solutions first
  candidates.sort((a, b) => b.points - a.points || b.cards.length - a.cards.length);

  let best = null;
  const totalPoints = sumDeadwood(cards);

  function evaluate(chosen) {
    const usedIds = new Set();
    let coveredMust = 0;
    let meldedPts = 0;
    let meldedCount = 0;
    for (const m of chosen) {
      meldedPts += m.points;
      meldedCount += m.cards.length;
      for (const c of m.cards) {
        usedIds.add(c.id);
        if (mustIncludeIds.has(c.id)) coveredMust++;
      }
    }
    if (coveredMust < mustArr.length) return;

    const deadwoodSum = totalPoints - meldedPts;
    const score = {
      deadwoodSum,
      phomCount: chosen.length,
      meldedCount,
      chosen: chosen.map((m) => ({ type: m.type, cards: m.cards })),
      usedIds,
    };

    if (!best) {
      best = score;
      return;
    }
    // Prefer lower deadwoodSum; tie-break by more melded cards, then more Phỏms
    if (
      score.deadwoodSum < best.deadwoodSum ||
      (score.deadwoodSum === best.deadwoodSum && score.meldedCount > best.meldedCount) ||
      (score.deadwoodSum === best.deadwoodSum && score.meldedCount === best.meldedCount && score.phomCount > best.phomCount)
    ) {
      best = score;
    }
  }

  function dfs(idx, usedMaskSet, chosen) {
    evaluate(chosen);
    for (let i = idx; i < candidates.length; i++) {
      const m = candidates[i];
      let conflict = false;
      for (const id of m.idSet) {
        if (usedMaskSet.has(id)) {
          conflict = true;
          break;
        }
      }
      if (conflict) continue;
      for (const id of m.idSet) usedMaskSet.add(id);
      chosen.push(m);
      dfs(i + 1, usedMaskSet, chosen);
      chosen.pop();
      for (const id of m.idSet) usedMaskSet.delete(id);
    }
  }

  dfs(0, new Set(), []);

  if (!best) {
    return {
      valid: false,
      phoms: [],
      phomCardIds: new Set(),
      deadwood: [...cards],
      deadwoodSum: totalPoints,
      phomCount: 0,
    };
  }

  const deadwood = cards.filter((c) => !best.usedIds.has(c.id));
  return {
    valid: true,
    phoms: best.chosen,
    phomCardIds: best.usedIds,
    deadwood,
    deadwoodSum: best.deadwoodSum,
    phomCount: best.phomCount,
  };
}

/**
 * Check if a player can eat `candidateCard` (forms a valid Phỏm with >= 2 cards in hand
 * while still allowing all previously eaten cards to remain in valid disjoint Phỏms).
 */
function canEatCard(player, candidateCard) {
  if (!candidateCard) return false;
  const combined = [...player.hand, candidateCard];
  const mustSet = new Set(player.eatenCardIds);
  mustSet.add(candidateCard.id);
  const res = findBestPhoms(combined, mustSet);
  return res.valid;
}

/**
 * Check if a card can be sent (Gửi bài) into a laid Phỏm.
 */
function canSendToPhom(card, phom) {
  if (!card || !phom || !phom.cards || phom.cards.length === 0) return false;
  if (phom.type === "ngang") {
    return phom.cards.length < 4 && phom.cards[0].rank === card.rank;
  }
  if (phom.type === "doc") {
    const suit = phom.cards[0].suit;
    if (card.suit !== suit) return false;
    const ranks = phom.cards.map((c) => c.rank).sort((a, b) => a - b);
    const min = ranks[0];
    const max = ranks[ranks.length - 1];
    return card.rank === min - 1 || card.rank === max + 1;
  }
  return false;
}

/**
 * Return all sendable actions for `player` across opponents' laid Phỏms.
 */
function findSendableOptions(player) {
  if (!player.hasLaid || player.isMom) return [];
  const options = [];
  for (const card of player.hand) {
    if (player.eatenCardIds.has(card.id)) continue;
    for (const opp of state.players) {
      if (opp.id === player.id || !opp.hasLaid || opp.isMom) continue;
      for (let pi = 0; pi < opp.laidPhoms.length; pi++) {
        if (canSendToPhom(card, opp.laidPhoms[pi])) {
          options.push({ card, targetSeat: opp.id, phomIndex: pi });
        }
      }
    }
  }
  return options;
}

/**
 * Check Ù khan: no pairs (2 same rank) and no same-suit connectors (diff 1 or 2, A=1 low).
 */
function isUKhan(cards) {
  if (!cards || cards.length < 9) return false;
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i];
      const b = cards[j];
      if (a.rank === b.rank) return false;
      if (a.suit === b.suit && Math.abs(a.rank - b.rank) <= 2) return false;
    }
  }
  return true;
}

/**
 * Check Ù: player has 3 valid Phỏms covering all required eaten cards and 0 deadwood remaining
 * (or after laying Phỏms, 0 remaining cards in hand).
 */
function checkHasU(player) {
  if (player.hasLaid && !player.isMom && player.hand.length === 0) {
    return true;
  }
  const res = findBestPhoms(player.hand, player.eatenCardIds);
  if (!res.valid) return false;
  // Classic Ù: 0 deadwood cards OR 3 Phỏms with 0 deadwood
  return res.deadwood.length === 0 && res.phomCount >= 2;
}

function getPreviousSeat(seat) {
  return (seat + 3) % 4;
}

function getAvailableEatCard() {
  if (!state.lastDiscard || state.lastDiscard.eaten) return null;
  if (state.lastDiscard.fromSeat !== getPreviousSeat(state.turn)) return null;
  return state.lastDiscard.card;
}

function playerCanEatNow(player) {
  if (state.phase !== "draw" || state.turn !== player.id) return false;
  const card = getAvailableEatCard();
  if (!card) return false;
  return canEatCard(player, card);
}

function addLog(text, kind = "") {
  state.logs.unshift({ text, kind, time: new Date().toLocaleTimeString("vi-VN", { hour12: false, minute: "2-digit", second: "2-digit" }) });
  if (state.logs.length > 60) state.logs.pop();
  renderLogs();
}

function clearBotTimer() {
  if (state.botTimer) {
    clearTimeout(state.botTimer);
    state.botTimer = null;
  }
}

function sortCardsForDisplay(player) {
  const res = findBestPhoms(player.hand, player.eatenCardIds);
  if (state.sortMode === "rank") {
    return [...player.hand].sort(compareCardRankSuit);
  }
  if (state.sortMode === "suit") {
    return [...player.hand].sort(compareCardSuitRank);
  }
  // Default: Phỏm groups first, then deadwood sorted by rank
  const ordered = [];
  for (const phom of res.phoms) {
    ordered.push(...phom.cards);
  }
  const rest = player.hand.filter((c) => !res.phomCardIds.has(c.id)).sort(compareCardRankSuit);
  ordered.push(...rest);
  return ordered;
}

function getPhomBadgeMap(player) {
  const res = findBestPhoms(player.hand, player.eatenCardIds);
  const map = new Map();
  res.phoms.forEach((phom, idx) => {
    for (const c of phom.cards) {
      map.set(c.id, `P${idx + 1}`);
    }
  });
  return { res, map };
}

function setStatus(headline, subtext = "") {
  if (els.statusHeadline) els.statusHeadline.textContent = headline;
  if (els.statusSubtext) els.statusSubtext.textContent = subtext;
}

function dealNewRound() {
  clearBotTimer();
  state.handNumber += 1;
  state.players = createPlayers();
  state.laidOrder = [];
  state.lastDiscard = null;
  state.selectedCardId = null;
  state.roundSummary = null;
  state.winnerSeat = null;
  state.specialWinType = null;
  state.uKhanAvailable = false;

  const deck = shuffleCards(createDeck());
  state.turn = state.firstPlayer;

  // Deal: firstPlayer gets 10 cards, others get 9
  for (let i = 0; i < 4; i++) {
    const seat = (state.firstPlayer + i) % 4;
    const count = seat === state.firstPlayer ? 10 : 9;
    state.players[seat].hand = deck.splice(0, count);
  }
  state.noc = deck;

  els.roundResultPanel.hidden = true;
  addLog(`— Ván #${state.handNumber}: ${state.players[state.firstPlayer].name} đi đầu (10 lá). Nọc còn ${state.noc.length} lá.`, "eat");

  const human = state.players[0];
  state.uKhanAvailable = isUKhan(human.hand);

  // First player already has 10 cards -> goes straight to discard
  state.phase = "discard";
  playSfx("roll");

  if (state.turn === 0) {
    if (state.uKhanAvailable) {
      setStatus("Bài bạn có Ù Khan!", "Có thể bấm 'Báo Ù Khan!' để thắng ngay, hoặc đánh 1 lá để chơi tiếp.");
      showFxToast("✨ Phát hiện Ù Khan!", "gold");
    } else {
      setStatus("Lượt đầu của bạn (10 lá)", "Chọn 1 lá bài rác để đánh ra bàn.");
    }
  } else {
    setStatus(`Lượt đầu của ${state.players[state.turn].name}`, "Đang suy nghĩ đánh lá đầu tiên...");
    scheduleBotTurn();
  }

  renderAll();
  animateEntrance("#humanCardsRow .playing-card", { y: 12, stagger: 0.025, duration: 0.25 });
}

function handleHumanEat() {
  const human = state.players[0];
  if (!playerCanEatNow(human)) return;
  const eatCard = getAvailableEatCard();
  if (!eatCard) return;

  const prevPlayer = state.players[state.lastDiscard.fromSeat];
  const isChot = prevPlayer.discards.length === 4;

  state.lastDiscard.eaten = true;
  human.hand.push(eatCard);
  human.eatenCardIds.add(eatCard.id);
  state.selectedCardId = null;

  playSfx("capture");
  haptic(25);
  showFxToast(isChot ? `🔥 Ăn chốt ${cardText(eatCard)}!` : `✨ Ăn bài ${cardText(eatCard)}!`, "emerald");
  addLog(`Bạn ăn ${cardText(eatCard)} từ ${prevPlayer.name}${isChot ? " (ĂN CHỐT!)" : ""}.`, "eat");

  // Check immediate Ù after eating
  if (checkHasU(human)) {
    finishWithU(0, "u");
    return;
  }

  if (human.discards.length === 3) {
    state.phase = "ha-phom";
    setStatus("Vòng 4: Hạ Phỏm!", "Bấm 'Hạ Phỏm' để hạ các bộ Phỏm tối ưu rồi gửi bài & đánh lá cuối.");
  } else {
    state.phase = "discard";
    setStatus("Đã ăn bài!", "Chọn 1 lá rác (không bị khoá) để đánh ra.");
  }

  renderAll();
}

function handleHumanDraw() {
  const human = state.players[0];
  if (state.phase !== "draw" || state.turn !== 0) return;
  if (state.noc.length === 0) {
    endRoundByScore();
    return;
  }

  const card = state.noc.pop();
  human.hand.push(card);
  state.selectedCardId = card.id;

  playSfx("place");
  haptic(12);
  addLog(`Bạn rút nọc được ${cardText(card)}.`);

  if (checkHasU(human)) {
    finishWithU(0, "u");
    return;
  }

  if (human.discards.length === 3) {
    state.phase = "ha-phom";
    setStatus("Vòng 4: Hạ Phỏm!", "Bạn đã rút nọc vòng cuối. Bấm 'Hạ Phỏm' để hệ thống gợi ý bộ Phỏm tốt nhất.");
  } else {
    state.phase = "discard";
    setStatus(`Bạn rút được ${cardText(card)}`, "Chọn 1 lá bài rác để đánh ra bàn.");
  }

  renderAll();
}

function handleHumanHaPhom() {
  const human = state.players[0];
  if (state.phase !== "ha-phom" || state.turn !== 0) return;

  layPhomsForPlayer(human);
  playSfx("score");
  haptic(20);

  if (human.isMom) {
    showFxToast("Cháy (Móm) — 0 Phỏm!", "rose");
    addLog("Bạn hạ bài: Cháy (Móm) — 0 Phỏm.", "warn");
  } else {
    showFxToast(`Đã hạ ${human.laidPhoms.length} Phỏm!`, "emerald");
    addLog(`Bạn hạ ${human.laidPhoms.length} Phỏm (${human.laidPhoms.map((p) => p.cards.map(cardText).join(" ")).join(" | ")}).`, "win");
  }

  if (checkHasU(human)) {
    finishWithU(0, "u");
    return;
  }

  state.phase = "gui-or-discard";
  const sendOpts = findSendableOptions(human);
  if (sendOpts.length > 0) {
    setStatus("Có thể Gửi bài!", "Bấm 'Gửi bài' để ghép lá rác vào Phỏm nhà trước, hoặc chọn 1 lá để đánh cuối.");
  } else {
    setStatus("Chọn lá đánh cuối", "Chọn 1 lá bài còn lại trên tay để kết thúc vòng 4.");
  }
  renderAll();
}

function handleHumanGui() {
  const human = state.players[0];
  if (state.phase !== "gui-or-discard" || state.turn !== 0) return;

  const sent = sendAllMatchingCards(human);
  if (sent === 0) {
    showFxToast("Không có lá bài nào gửi được", "rose");
    return;
  }

  playSfx("score");
  haptic(22);
  showFxToast(`📤 Đã gửi ${sent} lá bài!`, "gold");

  if (human.hand.length === 0 || checkHasU(human)) {
    finishWithU(0, "u");
    return;
  }

  setStatus(`Đã gửi ${sent} lá bài!`, "Chọn 1 lá rác cuối cùng để đánh ra.");
  renderAll();
}

function handleHumanDiscard() {
  const human = state.players[0];
  if ((state.phase !== "discard" && state.phase !== "gui-or-discard") || state.turn !== 0) return;

  if (human.hand.length === 0) {
    finishWithU(0, "u");
    return;
  }

  let card = human.hand.find((c) => c.id === state.selectedCardId);
  if (!card) {
    showFxToast("Hãy chọn 1 lá bài trên tay để đánh!", "rose");
    return;
  }
  if (human.eatenCardIds.has(card.id)) {
    showFxToast("Không thể đánh lá bài đã ăn!", "rose");
    return;
  }

  // Prevent discarding a card that breaks the only valid Phỏm containing eaten cards
  const remaining = human.hand.filter((c) => c.id !== card.id);
  if (human.eatenCardIds.size > 0 && !human.hasLaid) {
    const stillValid = findBestPhoms(remaining, human.eatenCardIds).valid;
    if (!stillValid) {
      showFxToast("Không được phá Phỏm chứa lá đã ăn!", "rose");
      return;
    }
  }

  state.uKhanAvailable = false;
  executeDiscard(human, card);
}

function layPhomsForPlayer(player) {
  const best = findBestPhoms(player.hand, player.eatenCardIds);
  player.hasLaid = true;
  if (!state.laidOrder.includes(player.id)) state.laidOrder.push(player.id);

  if (best.phoms.length === 0) {
    player.laidPhoms = [];
    player.isMom = true;
    return;
  }

  player.isMom = false;
  player.laidPhoms = best.phoms.map((p) => ({
    type: p.type,
    cards: [...p.cards],
  }));
  player.hand = player.hand.filter((c) => !best.phomCardIds.has(c.id));
  player.eatenCardIds.clear();
  if (player.id === 0) state.selectedCardId = null;
}

function sendAllMatchingCards(player) {
  if (!player.hasLaid || player.isMom) return 0;
  let totalSent = 0;
  let changed = true;
  while (changed) {
    changed = false;
    const opts = findSendableOptions(player);
    if (opts.length === 0) break;
    // Prefer sending highest deadwood point card first
    opts.sort((a, b) => deadwoodValue(b.card) - deadwoodValue(a.card));
    const pick = opts[0];
    const target = state.players[pick.targetSeat];
    const phom = target.laidPhoms[pick.phomIndex];
    phom.cards.push(pick.card);
    if (phom.type === "doc") {
      phom.cards.sort((a, b) => a.rank - b.rank);
    } else {
      phom.cards.sort(compareCardRankSuit);
    }
    player.hand = player.hand.filter((c) => c.id !== pick.card.id);
    if (player.id === 0 && state.selectedCardId === pick.card.id) state.selectedCardId = null;
    totalSent += 1;
    changed = true;
    addLog(`${player.name} gửi ${cardText(pick.card)} vào Phỏm của ${target.name}.`, "eat");
  }
  return totalSent;
}

function executeDiscard(player, card) {
  player.hand = player.hand.filter((c) => c.id !== card.id);
  player.discards.push(card);
  state.lastDiscard = { card, fromSeat: player.id, eaten: false };
  if (player.id === 0) state.selectedCardId = null;

  playSfx("place");
  addLog(`${player.name} đánh ${cardText(card)}.`);

  // Check if all 4 players finished 4 discards -> end round!
  const allDone = state.players.every((p) => p.discards.length >= 4);
  if (allDone) {
    endRoundByScore();
    return;
  }

  // Advance turn
  state.turn = (state.turn + 1) % 4;
  state.phase = "draw";

  const next = state.players[state.turn];
  if (next.id === 0) {
    const canEat = playerCanEatNow(next);
    if (canEat) {
      setStatus(`Có thể ăn ${cardText(state.lastDiscard.card)}!`, "Bấm 'Ăn bài' (nổi bật) hoặc 'Rút nọc' để tiếp tục.");
      playSfx("score");
    } else {
      setStatus("Lượt của bạn", "Không ăn được lá trước — bấm 'Rút nọc'.");
    }
    renderAll();
  } else {
    setStatus(`Lượt của ${next.name}`, "Đang cân nhắc ăn bài / rút nọc...");
    renderAll();
    scheduleBotTurn();
  }
}

function scheduleBotTurn() {
  clearBotTimer();
  state.botTimer = setTimeout(runBotTurn, BOT_DELAY_MS);
}

function chooseBotDiscard(bot) {
  const best = findBestPhoms(bot.hand, bot.eatenCardIds);
  // Candidate discards: non-eaten cards that keep eaten cards valid
  const candidates = bot.hand.filter((c) => {
    if (bot.eatenCardIds.has(c.id)) return false;
    if (bot.eatenCardIds.size === 0 || bot.hasLaid) return true;
    const rem = bot.hand.filter((x) => x.id !== c.id);
    return findBestPhoms(rem, bot.eatenCardIds).valid;
  });
  if (candidates.length === 0) return bot.hand[0];

  // Prefer deadwood cards not in any detected Phỏm
  const deadwood = candidates.filter((c) => !best.phomCardIds.has(c.id));
  const pool = deadwood.length > 0 ? deadwood : candidates;

  if (state.aiLevel === "easy") {
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Score discard safety & isolation (higher score = better to discard)
  pool.sort((a, b) => scoreDiscardCandidate(b, bot) - scoreDiscardCandidate(a, bot));
  return pool[0];
}

function scoreDiscardCandidate(card, bot) {
  let score = deadwoodValue(card) * 10 + highRankValue(card.rank) * 0.5;
  // Penalize throwing pairs or close same-suit connectors
  for (const other of bot.hand) {
    if (other.id === card.id) continue;
    if (other.rank === card.rank) score -= 42;
    if (other.suit === card.suit) {
      const diff = Math.abs(other.rank - card.rank);
      if (diff === 1) score -= 36;
      else if (diff === 2) score -= 18;
    }
  }
  if (state.aiLevel === "hard") {
    // Slightly prefer ranks already discarded on the table (safer)
    const seen = state.players.reduce(
      (acc, p) => acc + p.discards.filter((d) => d.rank === card.rank).length,
      0
    );
    score += seen * 12;
  }
  return score;
}

function runBotTurn() {
  if (state.phase === "ended" || state.phase === "idle") return;
  const bot = state.players[state.turn];
  if (!bot || bot.isHuman) return;

  if (state.phase === "draw") {
    const eatCard = getAvailableEatCard();
    let ate = false;
    if (eatCard && canEatCard(bot, eatCard)) {
      const prev = state.players[state.lastDiscard.fromSeat];
      const shouldEat = state.aiLevel === "easy" ? Math.random() < 0.7 : true;
      if (shouldEat) {
        state.lastDiscard.eaten = true;
        bot.hand.push(eatCard);
        bot.eatenCardIds.add(eatCard.id);
        ate = true;
        playSfx("capture");
        addLog(`${bot.name} ăn ${cardText(eatCard)} từ ${prev.name}.`, "eat");
      }
    }
    if (!ate) {
      if (state.noc.length === 0) {
        endRoundByScore();
        return;
      }
      bot.hand.push(state.noc.pop());
      addLog(`${bot.name} rút 1 lá từ nọc.`);
    }

    if (checkHasU(bot)) {
      finishWithU(bot.id, "u");
      return;
    }

    // Turn 4: bot lays Phỏms & sends cards
    if (bot.discards.length === 3) {
      layPhomsForPlayer(bot);
      if (bot.isMom) {
        addLog(`${bot.name} Cháy (Móm) — 0 Phỏm.`, "warn");
      } else {
        addLog(`${bot.name} hạ ${bot.laidPhoms.length} Phỏm.`, "win");
        sendAllMatchingCards(bot);
      }
      if (checkHasU(bot)) {
        finishWithU(bot.id, "u");
        return;
      }
    }

    state.phase = "discard";
    renderAll();
    state.botTimer = setTimeout(runBotTurn, BOT_DELAY_MS);
    return;
  }

  if (state.phase === "discard") {
    const discard = chooseBotDiscard(bot);
    if (!discard) {
      endRoundByScore();
      return;
    }
    executeDiscard(bot, discard);
  }
}

function finishWithU(winnerSeat, type = "u") {
  clearBotTimer();
  state.phase = "ended";
  state.winnerSeat = winnerSeat;
  state.specialWinType = type;
  state.firstPlayer = winnerSeat;

  // Reveal all players' best Phỏms
  for (const p of state.players) {
    if (!p.hasLaid) layPhomsForPlayer(p);
    p.deadwoodSum = p.id === winnerSeat ? 0 : sumDeadwood(p.hand);
    p.lastDelta = 0;
  }

  const bonus = type === "u-khan" ? U_KHAN_BONUS_PER_PLAYER : U_BONUS_PER_PLAYER;
  for (const p of state.players) {
    if (p.id === winnerSeat) {
      p.lastDelta = bonus * 3;
      p.chips += p.lastDelta;
    } else {
      p.lastDelta = -bonus;
      p.chips = Math.max(0, p.chips - bonus);
    }
  }

  const winner = state.players[winnerSeat];
  const label = type === "u-khan" ? "Ù KHAN" : "Ù";
  addLog(`🏆 ${winner.name} ${label}! Thắng +${fmtCoins(winner.lastDelta)} xu.`, "u");

  if (winnerSeat === 0) {
    state.wins += 1;
    playSfx("win");
    launchConfetti({ count: 110 });
    showFxToast(`🏆 BẠN ${label}! +${fmtCoins(winner.lastDelta)} xu`, "gold");
    recordGameResult("phom", "win", winner.lastDelta);
  } else {
    state.losses += 1;
    playSfx("lose");
    showFxToast(`${winner.name} ${label}!`, "rose");
    recordGameResult("phom", "loss", 0);
  }

  setStatus(`🏆 ${winner.name} ${label}!`, "Bấm 'Ván tiếp theo' để chia ván mới.");
  showRoundResult(`${winner.name} thắng ${label}!`);
  renderAll();
}

function endRoundByScore() {
  clearBotTimer();
  state.phase = "ended";
  state.specialWinType = null;

  for (const p of state.players) {
    if (!p.hasLaid) layPhomsForPlayer(p);
    p.deadwoodSum = sumDeadwood(p.hand);
    p.lastDelta = 0;
  }

  // Rank: non-Móm first by lowest deadwoodSum; tie-break by laidOrder, then lowest highRankValue card
  const ranked = [...state.players].sort((a, b) => {
    if (a.isMom !== b.isMom) return a.isMom ? 1 : -1;
    if (a.deadwoodSum !== b.deadwoodSum) return a.deadwoodSum - b.deadwoodSum;
    const ia = state.laidOrder.indexOf(a.id);
    const ib = state.laidOrder.indexOf(b.id);
    if (ia !== ib) return ia - ib;
    const maxA = a.hand.length ? Math.max(...a.hand.map((c) => highRankValue(c.rank))) : 0;
    const maxB = b.hand.length ? Math.max(...b.hand.map((c) => highRankValue(c.rank))) : 0;
    return maxA - maxB;
  });

  const winner = ranked[0];
  state.winnerSeat = winner.id;
  state.firstPlayer = winner.id;

  // Calculate payouts vs winner
  let totalWon = 0;
  for (let i = 1; i < ranked.length; i++) {
    const p = ranked[i];
    const diff = Math.max(1, p.deadwoodSum - winner.deadwoodSum);
    let penalty = p.isMom ? MOM_PENALTY : Math.min(4000, Math.max(500, diff * POINT_UNIT));
    if (winner.isMom) penalty = 500; // rare edge case if everyone is Móm
    p.lastDelta = -penalty;
    p.chips = Math.max(0, p.chips - penalty);
    totalWon += penalty;
  }
  winner.lastDelta = totalWon;
  winner.chips += totalWon;

  const isHumanWin = winner.id === 0;
  if (isHumanWin) {
    state.wins += 1;
    playSfx("win");
    launchConfetti({ count: 90 });
    showFxToast(`🥇 Bạn về Nhất! +${fmtCoins(totalWon)} xu`, "emerald");
    recordGameResult("phom", "win", winner.deadwoodSum);
  } else {
    state.losses += 1;
    playSfx("lose");
    showFxToast(`${winner.name} về Nhất (${winner.deadwoodSum}đ)`, "rose");
    recordGameResult("phom", "loss", state.players[0].deadwoodSum);
  }

  addLog(`🏁 Hết ván: ${winner.name} về Nhất (${winner.isMom ? "Móm" : `${winner.deadwoodSum}đ`}), +${fmtCoins(totalWon)} xu.`, "win");
  setStatus(`🏁 ${winner.name} về Nhất!`, winner.isMom ? "Tất cả đều Cháy (Móm)." : `Điểm rác thấp nhất: ${winner.deadwoodSum} điểm.`);
  showRoundResult(`Kết quả ván #${state.handNumber} — ${winner.name} về Nhất`, ranked);
  renderAll();
}

function showRoundResult(title, ranked = null) {
  const list = ranked || [...state.players].sort((a, b) => (a.id === state.winnerSeat ? -1 : b.id === state.winnerSeat ? 1 : a.deadwoodSum - b.deadwoodSum));
  els.roundResultTitle.textContent = title;
  els.roundResultBody.innerHTML = list
    .map((p, idx) => {
      const rankBadge = idx === 0 ? "🥇 Nhất" : idx === 1 ? "🥈 Nhì" : idx === 2 ? "🥉 Ba" : "4️⃣ Bét";
      const status = p.id === state.winnerSeat && state.specialWinType
        ? state.specialWinType === "u-khan"
          ? "Ù Khan"
          : "Ù!"
        : p.isMom
        ? "Cháy (Móm)"
        : `${p.deadwoodSum} điểm (${p.laidPhoms.length} Phỏm)`;
      const deltaCls = p.lastDelta >= 0 ? "text-emerald-300" : "text-rose-300";
      const deltaText = p.lastDelta >= 0 ? `+${fmtCoins(p.lastDelta)}` : fmtCoins(p.lastDelta);
      return `
        <div class="rounded-xl px-3 py-2 bg-black/35 border ${idx === 0 ? "border-emerald-400/60" : "border-gold/20"} flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="font-display font-bold text-dark-on-surface truncate">${rankBadge} • ${escapeHtml(p.name)}</div>
            <div class="text-[11px] text-dark-on-surface-variant">${status}</div>
          </div>
          <div class="font-mono font-extrabold ${deltaCls} shrink-0">${deltaText} xu</div>
        </div>
      `;
    })
    .join("");
  els.roundResultPanel.hidden = false;
}

function renderBotSeats() {
  const bots = state.players.slice(1);
  els.botSeatsGrid.innerHTML = bots
    .map((bot) => {
      const isTurn = state.phase !== "idle" && state.phase !== "ended" && state.turn === bot.id;
      const isWinner = state.phase === "ended" && state.winnerSeat === bot.id;
      const cls = [
        "seat-panel rounded-xl p-2.5 space-y-2",
        isTurn ? "active-turn" : "",
        isWinner ? "winner-seat" : "",
        state.phase === "ended" && bot.isMom ? "mom-seat" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const laidHtml =
        bot.laidPhoms.length > 0
          ? `<div class="flex flex-wrap gap-1.5 pt-1">
              ${bot.laidPhoms
                .map(
                  (phom) =>
                    `<div class="phom-group-mini">${phom.cards
                      .map((c) => renderCardHtml(c, { size: "sm" }))
                      .join("")}</div>`
                )
                .join("")}
            </div>`
          : bot.hasLaid && bot.isMom
          ? `<div class="text-[10px] font-bold text-rose-300">Cháy (Móm)</div>`
          : "";

      const discardsHtml =
        bot.discards.length > 0
          ? `<div class="flex items-center gap-1 flex-wrap">
              ${bot.discards
                .map((d) => {
                  const s = SUITS[d.suit] || SUITS.spade;
                  const cCls = s.isRed ? "text-rose-400" : "text-dark-on-surface";
                  return `<span class="px-1 py-0.5 rounded bg-black/45 border border-gold/20 font-mono text-[10px] font-bold ${cCls}">${cardText(d)}</span>`;
                })
                .join("")}
            </div>`
          : `<span class="text-[10px] text-dark-on-surface-variant italic">Chưa đánh</span>`;

      const statusText = isWinner
        ? state.specialWinType === "u-khan"
          ? "Ù KHAN"
          : state.specialWinType === "u"
          ? "Ù!"
          : "NHẤT"
        : state.phase === "ended"
        ? bot.isMom
          ? "Cháy"
          : `${bot.deadwoodSum}đ`
        : isTurn
        ? "Đang đánh..."
        : `${bot.hand.length} lá`;

      return `
        <div class="${cls}">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="text-base">${bot.avatar}</span>
              <span class="font-display font-bold text-xs text-dark-on-surface truncate">${escapeHtml(bot.name)}</span>
            </div>
            <span class="px-1.5 py-0.5 rounded-full bg-black/45 border border-gold/25 font-mono text-[10px] font-bold ${isWinner ? "text-emerald-300" : isTurn ? "text-gold" : "text-dark-on-surface-variant"} shrink-0">${statusText}</span>
          </div>
          <div class="flex items-center justify-between text-[10px] font-mono text-gold/85">
            <span>${fmtCoins(bot.chips)} xu</span>
            <span>Đã đánh: ${bot.discards.length}/4</span>
          </div>
          ${discardsHtml}
          ${laidHtml}
        </div>
      `;
    })
    .join("");
}

function renderCenterArena() {
  const roundNum = state.players.length
    ? Math.min(4, Math.max(1, Math.max(...state.players.map((p) => p.discards.length)) + (state.phase === "ended" ? 0 : 1)))
    : 0;
  els.roundPhaseBadge.textContent =
    state.phase === "idle" ? "Vòng 0/4 • Chưa chia" : state.phase === "ended" ? "Kết thúc ván" : `Vòng ${roundNum}/4`;

  // Nọc pile
  els.nocCountText.textContent = String(state.noc.length);
  if (state.noc.length > 0) {
    els.nocPileBox.innerHTML = `
      <div class="noc-shadow-2"></div>
      <div class="noc-shadow-1"></div>
      ${renderCardHtml(null, { size: "md", faceDown: true })}
    `;
  } else {
    els.nocPileBox.innerHTML = `<div class="w-[64px] h-[90px] rounded-lg border border-dashed border-gold/35 grid place-items-center text-[10px] text-emerald-100/50">Hết nọc</div>`;
  }

  // Previous discard
  const human = state.players[0];
  const canEat = playerCanEatNow(human);
  els.eatAvailableBadge.hidden = !canEat;
  els.prevDiscardBox.classList.toggle("eatable-hl", canEat);

  if (state.lastDiscard && !state.lastDiscard.eaten) {
    const fromName = state.players[state.lastDiscard.fromSeat]?.name || "";
    els.prevDiscardBox.innerHTML = renderCardHtml(state.lastDiscard.card, { size: "md" });
    els.prevDiscardLabel.textContent = `${fromName} đánh ${cardText(state.lastDiscard.card)}`;
  } else if (state.lastDiscard && state.lastDiscard.eaten) {
    els.prevDiscardBox.innerHTML = `<div class="w-[64px] h-[90px] rounded-lg border border-dashed border-emerald-400/50 grid place-items-center text-[10px] text-emerald-200 text-center px-1">Đã ăn</div>`;
    els.prevDiscardLabel.textContent = "Lá trước đã được ăn";
  } else {
    els.prevDiscardBox.innerHTML = `<div class="w-[64px] h-[90px] rounded-lg border border-dashed border-gold/35 grid place-items-center text-[10px] text-emerald-100/50 text-center px-1">Lá chờ ăn</div>`;
    els.prevDiscardLabel.textContent = "Chưa có bài đánh";
  }
}

function renderHumanSeat() {
  const human = state.players[0];
  if (!human) return;

  const isTurn = state.phase !== "idle" && state.phase !== "ended" && state.turn === 0;
  const isWinner = state.phase === "ended" && state.winnerSeat === 0;
  els.humanSeatPanel.classList.toggle("active-turn", isTurn);
  els.humanSeatPanel.classList.toggle("winner-seat", isWinner);
  els.humanSeatPanel.classList.toggle("mom-seat", state.phase === "ended" && human.isMom);

  els.humanSeatName.textContent = human.name;
  els.humanCountBadge.textContent = `${human.hand.length} lá`;

  const { res, map: phomBadgeMap } = getPhomBadgeMap(human);
  const totalPhoms = human.laidPhoms.length + (human.hasLaid ? 0 : res.phomCount);
  els.humanPhomCountBadge.textContent = `${totalPhoms} Phỏm`;
  els.humanDeadwoodBadge.textContent = `Rác: ${res.deadwoodSum}đ`;

  if (state.phase === "idle") {
    els.humanStatusBadge.textContent = "Chờ chia";
  } else if (state.phase === "ended") {
    els.humanStatusBadge.textContent = isWinner
      ? state.specialWinType
        ? state.specialWinType === "u-khan"
          ? "Ù KHAN!"
          : "Ù!"
        : "NHẤT"
      : human.isMom
      ? "Cháy (Móm)"
      : `${human.deadwoodSum}đ`;
  } else if (isTurn) {
    const mapPhase = {
      draw: "Ăn / Rút nọc",
      discard: "Đánh 1 lá",
      "ha-phom": "Hạ Phỏm",
      "gui-or-discard": "Gửi / Đánh cuối",
    };
    els.humanStatusBadge.textContent = mapPhase[state.phase] || "Lượt của bạn";
  } else {
    els.humanStatusBadge.textContent = "Đang chờ";
  }

  // Laid Phỏms display
  if (human.laidPhoms.length > 0) {
    els.humanLaidRow.hidden = false;
    els.humanLaidCards.innerHTML = human.laidPhoms
      .map(
        (phom) =>
          `<div class="phom-group-mini">${phom.cards
            .map((c) => renderCardHtml(c, { size: "sm" }))
            .join("")}</div>`
      )
      .join("");
  } else {
    els.humanLaidRow.hidden = true;
  }

  // Human hand cards
  const ordered = sortCardsForDisplay(human);
  const sendableIds =
    state.phase === "gui-or-discard" && isTurn
      ? new Set(findSendableOptions(human).map((o) => o.card.id))
      : new Set();

  els.sortBtn.hidden = ordered.length < 2;

  if (ordered.length === 0) {
    els.humanCardsRow.innerHTML = `<div class="text-xs text-emerald-100/65 italic py-6">${state.phase === "idle" ? "Bấm 'Chia bài' để bắt đầu ván Phỏm mới." : "Không còn lá bài rác trên tay."}</div>`;
  } else {
    els.humanCardsRow.innerHTML = ordered
      .map((card) => {
        const isEaten = human.eatenCardIds.has(card.id);
        const phomTag = phomBadgeMap.get(card.id);
        const isSendable = sendableIds.has(card.id);
        const isSelected = state.selectedCardId === card.id;
        const canSelect = isTurn && (state.phase === "discard" || state.phase === "gui-or-discard") && !isEaten;

        let badge = "";
        if (isEaten) badge = "ĂN";
        else if (isSendable) badge = "GỬI";
        else if (phomTag) badge = phomTag;

        const extraClass = [
          isEaten ? "eaten-card-hl" : phomTag ? "phom-card-hl" : "",
          isSendable ? "sendable-card-hl" : "",
        ]
          .filter(Boolean)
          .join(" ");

        return renderCardHtml(card, {
          size: "md",
          selected: isSelected,
          playable: canSelect,
          disabled: isEaten && isTurn && (state.phase === "discard" || state.phase === "gui-or-discard"),
          badge,
          extraClass: `${extraClass} cursor-pointer`,
        }).replace(
          '<div class="playing-card',
          `<div data-card-id="${card.id}" class="playing-card`
        );
      })
      .join("");
  }

  // Human discards strip
  if (human.discards.length > 0) {
    els.humanDiscardsStrip.hidden = false;
    els.humanDiscardsCards.innerHTML = human.discards
      .map((d) => {
        const s = SUITS[d.suit] || SUITS.spade;
        return `<span class="px-1.5 py-0.5 rounded bg-black/45 border border-gold/25 font-mono text-[11px] font-bold ${s.isRed ? "text-rose-400" : "text-dark-on-surface"}">${cardText(d)}</span>`;
      })
      .join("");
  } else {
    els.humanDiscardsStrip.hidden = true;
  }

  // Selected card hint
  const selCard = human.hand.find((c) => c.id === state.selectedCardId);
  els.selectedCardHint.textContent = selCard ? `Đang chọn: ${cardText(selCard)} (${deadwoodValue(selCard)}đ)` : "";

  // Action buttons visibility
  const canEat = playerCanEatNow(human);
  const canU = isTurn && (state.phase === "draw" || state.phase === "discard" || state.phase === "ha-phom" || state.phase === "gui-or-discard") && checkHasU(human);
  const sendOpts = state.phase === "gui-or-discard" && isTurn ? findSendableOptions(human) : [];

  els.dealBtn.hidden = state.phase !== "idle" && state.phase !== "ended";
  els.uKhanBtn.hidden = !(isTurn && state.uKhanAvailable && human.discards.length === 0);
  els.uBtn.hidden = !canU;
  els.eatBtn.hidden = !canEat;
  els.drawBtn.hidden = !(isTurn && state.phase === "draw");
  els.haPhomBtn.hidden = !(isTurn && state.phase === "ha-phom");
  if (!els.haPhomBtn.hidden) {
    const labelSpan = els.haPhomBtn.querySelector("span:last-child");
    if (labelSpan) labelSpan.textContent = res.phomCount > 0 ? `Hạ Phỏm (${res.phomCount})` : "Báo Cháy / Tiếp tục";
  }
  els.guiBtn.hidden = !(isTurn && state.phase === "gui-or-discard" && sendOpts.length > 0);
  if (!els.guiBtn.hidden) {
    const labelSpan = els.guiBtn.querySelector("span:last-child");
    if (labelSpan) labelSpan.textContent = `Gửi bài (${sendOpts.length})`;
  }
  els.discardBtn.hidden = !(isTurn && (state.phase === "discard" || state.phase === "gui-or-discard"));
}

function renderStats() {
  const human = state.players[0];
  els.humanChipsStat.textContent = fmtCoins(human ? human.chips : STARTING_CHIPS);
  els.handNumberStat.textContent = `Ván #${state.handNumber}`;
  els.recordStat.textContent = `${state.wins}T • ${state.losses}B`;
  if (state.phase === "idle") {
    els.turnStat.textContent = "Sẵn sàng";
  } else if (state.phase === "ended") {
    els.turnStat.textContent = "Kết thúc";
  } else {
    els.turnStat.textContent = state.players[state.turn]?.name || "--";
  }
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
      <div class="log-entry ${l.kind}">
        <span class="font-mono text-[10px] text-dark-on-surface-variant mr-1.5">${l.time}</span>
        <span class="text-dark-on-surface">${escapeHtml(l.text)}</span>
      </div>`
    )
    .join("");
}

function renderAll() {
  renderStats();
  renderBotSeats();
  renderCenterArena();
  renderHumanSeat();
}

function resetSession() {
  clearBotTimer();
  state.handNumber = 0;
  state.wins = 0;
  state.losses = 0;
  state.firstPlayer = 0;
  state.phase = "idle";
  state.noc = [];
  state.lastDiscard = null;
  state.selectedCardId = null;
  state.logs = [];
  state.uKhanAvailable = false;
  state.winnerSeat = null;
  state.specialWinType = null;
  state.players = [];
  state.players = createPlayers();
  els.roundResultPanel.hidden = true;
  setStatus("Sẵn sàng chia bài", "Người đi đầu 10 lá, các nhà khác 9 lá • 4 vòng đấu • Điểm rác thấp nhất thắng.");
  renderLogs();
  renderAll();
}

function bindEvents() {
  els.dealBtn.addEventListener("click", dealNewRound);
  els.nextRoundBtn.addEventListener("click", dealNewRound);
  els.resetBtn.addEventListener("click", () => {
    playSfx("click");
    resetSession();
  });

  els.eatBtn.addEventListener("click", handleHumanEat);
  els.drawBtn.addEventListener("click", handleHumanDraw);
  els.haPhomBtn.addEventListener("click", handleHumanHaPhom);
  els.guiBtn.addEventListener("click", handleHumanGui);
  els.discardBtn.addEventListener("click", handleHumanDiscard);
  els.uBtn.addEventListener("click", () => {
    if (checkHasU(state.players[0])) finishWithU(0, "u");
  });
  els.uKhanBtn.addEventListener("click", () => {
    if (state.uKhanAvailable) finishWithU(0, "u-khan");
  });

  els.sortBtn.addEventListener("click", () => {
    const modes = ["phom", "rank", "suit"];
    const nextIdx = (modes.indexOf(state.sortMode) + 1) % modes.length;
    state.sortMode = modes[nextIdx];
    const labels = { phom: "Theo Phỏm", rank: "Theo Số", suit: "Theo Chất" };
    showFxToast(`Xếp bài: ${labels[state.sortMode]}`, "gold");
    playSfx("click");
    renderHumanSeat();
  });

  els.humanCardsRow.addEventListener("click", (e) => {
    const cardEl = e.target.closest("[data-card-id]");
    if (!cardEl) return;
    if (state.turn !== 0 || (state.phase !== "discard" && state.phase !== "gui-or-discard")) return;
    const id = Number(cardEl.dataset.cardId);
    const human = state.players[0];
    if (human.eatenCardIds.has(id)) {
      showFxToast("Lá bài đã ăn được khoá!", "rose");
      return;
    }
    state.selectedCardId = state.selectedCardId === id ? null : id;
    renderHumanSeat();
  });

  els.humanCardsRow.addEventListener("dblclick", (e) => {
    const cardEl = e.target.closest("[data-card-id]");
    if (!cardEl) return;
    if (state.turn !== 0 || (state.phase !== "discard" && state.phase !== "gui-or-discard")) return;
    state.selectedCardId = Number(cardEl.dataset.cardId);
    handleHumanDiscard();
  });

  els.aiBtns().forEach((btn) => {
    btn.addEventListener("click", () => {
      state.aiLevel = btn.dataset.ai || "medium";
      els.aiBtns().forEach((b) => b.classList.toggle("active", b === btn));
      playSfx("click");
      showFxToast(`Độ khó Bot: ${btn.textContent.trim()}`, "gold");
    });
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
  state.user = await mountVipShell("lobby");
  state.players = createPlayers();
  bindEvents();
  renderAll();
  renderLogs();
}

init();
