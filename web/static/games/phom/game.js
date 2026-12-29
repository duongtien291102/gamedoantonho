import { mountCardTable } from "/shared/card-table-motion.js";
import { createDeck, renderCardHtml, shuffleCards, SUITS } from "/shared/card-ui.js";
import {
  haptic,
  launchConfetti,
  playSfx,
  recordGameResult,
  showFxToast,
} from "/shared/game-fx.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";
import {
  MOM_PENALTY,
  POINT_UNIT,
  STARTING_CHIPS,
  U_BONUS_PER_PLAYER,
  U_KHAN_BONUS_PER_PLAYER,
  canEatCard,
  cardText,
  checkHasU,
  compareCardRankSuit,
  deadwoodValue,
  findBestPhoms,
  findSendableOptions,
  fmtCoins,
  getPhomBadgeMap,
  getPreviousSeat,
  isUKhan,
  rankPlayersAtRoundEnd,
  sortCardsForDisplay,
  sumDeadwood,
} from "./rules.js";
import { chooseBotDiscard, shouldBotEat } from "./ai.js";

const resetDealMotion = mountCardTable({
  hand: "#humanCardsRow", table: "#prevDiscardBox, #humanLaidCards, #humanDiscardsCards, #nocPileBox",
  opponents: "#botSeatsGrid", deck: "#nocPileBox",
  playedFrom: card => card.closest("#prevDiscardBox") && els.botSeatsGrid.children[state.lastDiscard?.fromSeat - 1],
  draggable: "#humanCardsRow, #prevDiscardBox, #nocPileBox",
  offer(card, over, up) {
    const hand = over.closest("#humanCardsRow");
    if (card.closest("#nocPileBox")) {
      if (hand && !els.drawBtn.hidden) return { label: "Bốc nọc", target: hand, run: handleHumanDraw };
      return;
    }
    if (card.closest("#prevDiscardBox")) {
      if (hand && !els.eatBtn.hidden) return { label: "Ăn bài", target: hand, run: handleHumanEat };
      return;
    }
    const id = Number(card.dataset.cardId);
    if (!up || els.discardBtn.hidden || state.players[0].eatenCardIds.has(id)) return;
    return { label: "Đánh bài", run() {
      state.selectedCardId = id;
      handleHumanDiscard();
      renderHumanSeat();
    } };
  },
});

const BOT_DELAY_MS = 650;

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
      setStatus("Lượt đầu của bạn (10 lá)", "Ném một lá rác lên bàn hoặc chọn lá rồi bấm Đánh.");
    }
  } else {
    setStatus(`Lượt đầu của ${state.players[state.turn].name}`, "Đang suy nghĩ đánh lá đầu tiên...");
    scheduleBotTurn();
  }

  renderAll();
  resetDealMotion();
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
    setStatus(`Bạn rút được ${cardText(card)}`, "Ném một lá rác lên bàn hoặc chọn lá rồi bấm Đánh.");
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
  const sendOpts = findSendableOptions(human, state.players);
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
    const opts = findSendableOptions(player, state.players);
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
      setStatus(`Có thể ăn ${cardText(state.lastDiscard.card)}!`, "Kéo lá vừa đánh hoặc lá trên nọc về tay. Bạn cũng có thể bấm Ăn bài hoặc Rút nọc.");
      playSfx("score");
    } else {
      setStatus("Lượt của bạn", "Kéo lá trên nọc về tay hoặc bấm Rút nọc.");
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

function runBotTurn() {
  if (state.phase === "ended" || state.phase === "idle") return;
  const bot = state.players[state.turn];
  if (!bot || bot.isHuman) return;

  if (state.phase === "draw") {
    const eatCard = getAvailableEatCard();
    let ate = false;
    if (eatCard && canEatCard(bot, eatCard)) {
      const prev = state.players[state.lastDiscard.fromSeat];
      if (shouldBotEat(state.aiLevel)) {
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
    const discard = chooseBotDiscard(bot, state.players, state.aiLevel);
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

  const ranked = rankPlayersAtRoundEnd(state.players, state.laidOrder);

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
          : "";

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
    els.prevDiscardLabel.textContent = "";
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
  const ordered = sortCardsForDisplay(human, state.sortMode);
  const sendableIds =
    state.phase === "gui-or-discard" && isTurn
      ? new Set(findSendableOptions(human, state.players).map((o) => o.card.id))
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
  const sendOpts = state.phase === "gui-or-discard" && isTurn ? findSendableOptions(human, state.players) : [];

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
  document.querySelector(".phom-table").classList.toggle("awaiting-deal", state.phase === "idle");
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
