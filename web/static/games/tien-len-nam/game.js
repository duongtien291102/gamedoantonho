import {
  RANK_LABELS,
  SUITS,
  createDeck,
  renderCardHtml,
  shuffleCards,
} from "/shared/card-ui.js";
import {
  VN_SUIT_ORDER,
  compareTlCard,
  sortTlCards,
  tlRankValue,
} from "/shared/card-rules.js";
import {
  animateEntrance,
  haptic,
  launchConfetti,
  playSfx,
  recordGameResult,
  showFxToast,
} from "/shared/game-fx.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";

const GAME_ID = "tien-len-nam";

const BOT_PROFILES = [
  { id: 1, name: "Minh Khôi", avatar: "🦊" },
  { id: 2, name: "Ngọc Linh", avatar: "🐉" },
  { id: 3, name: "Hải Âu", avatar: "🦅" },
];

const RULE_META = {
  traditional: {
    label: "Truyền thống",
    hint: "Đánh tới khi đủ Nhất / Nhì / Ba / Bét",
  },
  "winner-takes-all": {
    label: "Nhất ăn tất",
    hint: "Ai hết bài trước thắng ngay, 3 người còn lại chịu phạt lá",
  },
  "count-cards": {
    label: "Đếm lá",
    hint: "Phạt theo lá còn lại; giữ Heo (2) tính ×2, còn Hàng ×2 tổng phạt!",
  },
};

const els = {
  aiBtns: () => Array.from(document.querySelectorAll("[data-ai]")),
  ruleBtns: () => Array.from(document.querySelectorAll("[data-rule]")),
  ruleHintPill: document.getElementById("ruleHintPill"),
  rulesBtn: document.getElementById("rulesBtn"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
  resetBtn: document.getElementById("resetBtn"),

  humanScoreStat: document.getElementById("humanScoreStat"),
  roundNumberStat: document.getElementById("roundNumberStat"),
  activeRuleStat: document.getElementById("activeRuleStat"),
  recordStat: document.getElementById("recordStat"),

  botSeatsGrid: document.getElementById("botSeatsGrid"),
  turnDot: document.getElementById("turnDot"),
  statusHeadline: document.getElementById("statusHeadline"),
  statusSubtext: document.getElementById("statusSubtext"),
  currentComboBadge: document.getElementById("currentComboBadge"),
  centerCardsArea: document.getElementById("centerCardsArea"),

  roundResultOverlay: document.getElementById("roundResultOverlay"),
  resultTitle: document.getElementById("resultTitle"),
  resultSub: document.getElementById("resultSub"),
  resultTable: document.getElementById("resultTable"),
  nextRoundBtn: document.getElementById("nextRoundBtn"),

  humanSeatPanel: document.getElementById("humanSeatPanel"),
  humanSeatName: document.getElementById("humanSeatName"),
  humanRankBadge: document.getElementById("humanRankBadge"),
  humanStatusBadge: document.getElementById("humanStatusBadge"),
  humanCardCount: document.getElementById("humanCardCount"),
  humanScoreInline: document.getElementById("humanScoreInline"),
  selectionBadge: document.getElementById("selectionBadge"),
  humanHandRow: document.getElementById("humanHandRow"),
  actionHintText: document.getElementById("actionHintText"),

  clearBtn: document.getElementById("clearBtn"),
  hintBtn: document.getElementById("hintBtn"),
  passBtn: document.getElementById("passBtn"),
  playBtn: document.getElementById("playBtn"),

  roundLogList: document.getElementById("roundLogList"),
  logCountBadge: document.getElementById("logCountBadge"),
};

const state = {
  aiDifficulty: "medium", // easy | medium | hard
  ruleMode: "traditional", // traditional | winner-takes-all | count-cards
  roundNumber: 0,
  lastWinnerIdx: 0,
  phase: "idle", // idle | playing | round_end
  players: [],
  turnIdx: -1,
  firstPlayOfGame: false,
  currentCombo: null, // evaluated combo object
  currentCards: [],
  currentOwnerIdx: -1,
  trickHistory: [], // { cards, rot, dx, dy } for stacked visual pile
  showingFaceDown: false,
  passedSet: new Set(),
  finishOrder: [],
  selectedIds: new Set(),
  humanName: "Bạn",
  sessionWins: 0,
  sessionLosses: 0,
  scores: [0, 0, 0, 0],
  logs: [],
  botTimer: null,
  hintCursor: 0,
  lastHintKey: "",
};

/* ---------------- Card Formatting & Combo Logic ---------------- */

function cardText(c) {
  const s = SUITS[c.suit] || SUITS.spade;
  const r = c.label || RANK_LABELS[c.rank] || String(c.rank);
  return `${r}${s.symbol}`;
}

function comboDisplayName(combo) {
  if (!combo) return "Không hợp lệ";
  const top = combo.topCard ? cardText(combo.topCard) : "";
  switch (combo.type) {
    case "single":
      return `Rác ${top}`;
    case "pair":
      return `Đôi ${combo.rankLabel}`;
    case "triple":
      return `Sám ${combo.rankLabel}`;
    case "straight":
      return `Sảnh ${combo.length} lá (${combo.lowLabel}→${combo.highLabel})`;
    case "four":
      return `Tứ quý ${combo.rankLabel}`;
    case "consec-pairs":
      return `${combo.pairs} đôi thông (${combo.lowLabel}→${combo.highLabel})`;
    default:
      return "Không hợp lệ";
  }
}

/**
 * Evaluate a set of cards as a valid Tiến Lên Miền Nam combo.
 * Returns null if invalid.
 */
function analyzeCombo(cards) {
  if (!cards || cards.length === 0) return null;
  const sorted = sortTlCards(cards);
  const n = sorted.length;
  const vals = sorted.map((c) => tlRankValue(c.rank));
  const topCard = sorted[n - 1];
  const lowLabel = sorted[0].label || RANK_LABELS[sorted[0].rank];
  const highLabel = topCard.label || RANK_LABELS[topCard.rank];

  if (n === 1) {
    return {
      type: "single",
      length: 1,
      rankVal: vals[0],
      rankLabel: highLabel,
      topCard,
      cards: sorted,
    };
  }

  const allSameRank = vals.every((v) => v === vals[0]);
  if (allSameRank) {
    if (n === 2) {
      return {
        type: "pair",
        length: 2,
        rankVal: vals[0],
        rankLabel: highLabel,
        topCard,
        cards: sorted,
      };
    }
    if (n === 3) {
      return {
        type: "triple",
        length: 3,
        rankVal: vals[0],
        rankLabel: highLabel,
        topCard,
        cards: sorted,
      };
    }
    if (n === 4) {
      return {
        type: "four",
        length: 4,
        rankVal: vals[0],
        rankLabel: highLabel,
        topCard,
        cards: sorted,
      };
    }
    return null;
  }

  // Straight (Sảnh): >= 3 consecutive ranks, NO 2 (value 15)
  if (n >= 3 && vals.every((v) => v < 15)) {
    let isStraight = true;
    for (let i = 1; i < n; i++) {
      if (vals[i] !== vals[i - 1] + 1) {
        isStraight = false;
        break;
      }
    }
    if (isStraight) {
      return {
        type: "straight",
        length: n,
        rankVal: vals[n - 1],
        lowLabel,
        highLabel,
        topCard,
        cards: sorted,
      };
    }
  }

  // Consecutive pairs (Đôi thông): even >= 6 cards, NO 2 (value 15)
  if (n >= 6 && n % 2 === 0 && vals.every((v) => v < 15)) {
    const pairs = n / 2;
    let isConsecPairs = true;
    for (let i = 0; i < pairs; i++) {
      if (vals[i * 2] !== vals[i * 2 + 1]) {
        isConsecPairs = false;
        break;
      }
      if (i > 0 && vals[i * 2] !== vals[(i - 1) * 2] + 1) {
        isConsecPairs = false;
        break;
      }
    }
    if (isConsecPairs) {
      return {
        type: "consec-pairs",
        length: n,
        pairs,
        rankVal: vals[n - 1],
        lowLabel,
        highLabel,
        topCard,
        cards: sorted,
      };
    }
  }

  return null;
}

/**
 * Determine if `challenger` combo beats `target` combo.
 * Returns { beats: boolean, isChop: boolean, chopLabel: string }.
 */
function compareCombos(challenger, target) {
  if (!challenger) return { beats: false, isChop: false, chopLabel: "" };
  if (!target) return { beats: true, isChop: false, chopLabel: "" };

  // Special chopping rules (Chặt Heo / Chặt Hàng)
  const tIsSingle2 = target.type === "single" && target.rankVal === 15;
  const tIsPair2 = target.type === "pair" && target.rankVal === 15;
  const tIs3Consec = target.type === "consec-pairs" && target.pairs === 3;
  const tIs4Consec = target.type === "consec-pairs" && target.pairs >= 4;
  const tIsFour = target.type === "four";

  const cIs3Consec = challenger.type === "consec-pairs" && challenger.pairs === 3;
  const cIs4Consec = challenger.type === "consec-pairs" && challenger.pairs >= 4;
  const cIsFour = challenger.type === "four";

  if (tIsSingle2) {
    if (cIs3Consec || cIsFour || cIs4Consec) {
      return { beats: true, isChop: true, chopLabel: "CHẶT HEO!" };
    }
  }

  if (tIsPair2 && cIs4Consec) {
    return { beats: true, isChop: true, chopLabel: "CHẶT ĐÔI HEO!" };
  }

  if (tIs3Consec && (cIsFour || cIs4Consec)) {
    return { beats: true, isChop: true, chopLabel: "CHẶT 3 ĐÔI THÔNG!" };
  }

  if (tIsFour && cIs4Consec) {
    return { beats: true, isChop: true, chopLabel: "CHẶT TỨ QUÝ!" };
  }

  // Same type comparison
  if (challenger.type !== target.type) {
    return { beats: false, isChop: false, chopLabel: "" };
  }

  if (challenger.type === "straight" || challenger.type === "consec-pairs") {
    if (challenger.length !== target.length) {
      return { beats: false, isChop: false, chopLabel: "" };
    }
    const beats = compareTlCard(challenger.topCard, target.topCard) > 0;
    const isChop =
      beats && (tIs3Consec || tIs4Consec);
    return {
      beats,
      isChop,
      chopLabel: isChop ? "ĐÈ ĐÔI THÔNG!" : "",
    };
  }

  if (challenger.type === "single" || challenger.type === "pair") {
    return {
      beats: compareTlCard(challenger.topCard, target.topCard) > 0,
      isChop: false,
      chopLabel: "",
    };
  }

  if (challenger.type === "triple" || challenger.type === "four") {
    const beats = challenger.rankVal > target.rankVal;
    const isChop = beats && tIsFour;
    return {
      beats,
      isChop,
      chopLabel: isChop ? "ĐÈ TỨ QUÝ!" : "",
    };
  }

  return { beats: false, isChop: false, chopLabel: "" };
}

function isThreeSpade(card) {
  return card && card.rank === 3 && card.suit === "spade";
}

function isValidPlay(cards) {
  const combo = analyzeCombo(cards);
  if (!combo) return { ok: false, reason: "Bộ bài không hợp lệ.", combo: null, chop: false, chopLabel: "" };

  if (state.firstPlayOfGame && !cards.some(isThreeSpade)) {
    return {
      ok: false,
      reason: "Lượt đầu ván 1 phải đánh kèm lá 3♠!",
      combo,
      chop: false,
      chopLabel: "",
    };
  }

  if (!state.currentCombo) {
    return { ok: true, reason: "", combo, chop: false, chopLabel: "" };
  }

  const res = compareCombos(combo, state.currentCombo);
  if (!res.beats) {
    return {
      ok: false,
      reason: `Cần đánh bộ mạnh hơn ${comboDisplayName(state.currentCombo)}.`,
      combo,
      chop: false,
      chopLabel: "",
    };
  }

  return { ok: true, reason: "", combo, chop: res.isChop, chopLabel: res.chopLabel };
}

/* ---------------- Candidate Generation for Hint & AI ---------------- */

function groupByRank(hand) {
  const map = new Map();
  for (const c of sortTlCards(hand)) {
    const v = tlRankValue(c.rank);
    if (!map.has(v)) map.set(v, []);
    map.get(v).push(c);
  }
  return map;
}

function findAllValidCombos(hand, targetCombo, mustInclude3S = false) {
  const sorted = sortTlCards(hand);
  const byRank = groupByRank(sorted);
  const results = [];

  const pushIfValid = (cards) => {
    if (mustInclude3S && !cards.some(isThreeSpade)) return;
    const combo = analyzeCombo(cards);
    if (!combo) return;
    if (targetCombo && !compareCombos(combo, targetCombo).beats) return;
    results.push({ cards, combo });
  };

  // Singles
  if (!targetCombo || targetCombo.type === "single") {
    for (const c of sorted) pushIfValid([c]);
  }

  // Pairs
  if (!targetCombo || targetCombo.type === "pair") {
    for (const [, list] of byRank) {
      if (list.length >= 2) {
        // Prefer strongest pair if beating same rank, else smallest pair
        for (let i = 0; i < list.length - 1; i++) {
          for (let j = i + 1; j < list.length; j++) {
            pushIfValid([list[i], list[j]]);
          }
        }
      }
    }
  }

  // Triples
  if (!targetCombo || targetCombo.type === "triple") {
    for (const [, list] of byRank) {
      if (list.length >= 3) {
        pushIfValid(list.slice(0, 3));
      }
    }
  }

  // Four of a kind (also chops single 2 and 3 đôi thông)
  if (
    !targetCombo ||
    targetCombo.type === "four" ||
    (targetCombo.type === "single" && targetCombo.rankVal === 15) ||
    (targetCombo.type === "consec-pairs" && targetCombo.pairs === 3)
  ) {
    for (const [, list] of byRank) {
      if (list.length === 4) {
        pushIfValid(list.slice(0, 4));
      }
    }
  }

  // Straights (no 2)
  if (!targetCombo || targetCombo.type === "straight") {
    const rankVals = Array.from(byRank.keys())
      .filter((v) => v < 15)
      .sort((a, b) => a - b);

    const minLen = targetCombo?.type === "straight" ? targetCombo.length : 3;
    const maxLen = targetCombo?.type === "straight" ? targetCombo.length : rankVals.length;

    for (let i = 0; i < rankVals.length; i++) {
      const seq = [rankVals[i]];
      for (let j = i + 1; j < rankVals.length; j++) {
        if (rankVals[j] === seq[seq.length - 1] + 1) {
          seq.push(rankVals[j]);
          if (seq.length >= minLen && seq.length <= maxLen) {
            // Lowest cards for body, test lowest and highest for top card
            const body = seq.slice(0, -1).map((v) => {
              const list = byRank.get(v);
              const s3 = list.find(isThreeSpade);
              return s3 || list[0];
            });
            const topList = byRank.get(seq[seq.length - 1]);
            for (const top of topList) {
              pushIfValid([...body, top]);
            }
          }
        } else {
          break;
        }
      }
    }
  }

  // Consecutive pairs (Đôi thông)
  const pairRanks = Array.from(byRank.entries())
    .filter(([v, list]) => v < 15 && list.length >= 2)
    .map(([v]) => v)
    .sort((a, b) => a - b);

  for (let i = 0; i < pairRanks.length; i++) {
    const seq = [pairRanks[i]];
    for (let j = i + 1; j < pairRanks.length; j++) {
      if (pairRanks[j] === seq[seq.length - 1] + 1) {
        seq.push(pairRanks[j]);
        if (seq.length >= 3) {
          const cards = [];
          for (const v of seq) {
            const list = byRank.get(v);
            cards.push(list[0], list[list.length - 1]);
          }
          pushIfValid(cards);
        }
      } else {
        break;
      }
    }
  }

  // Deduplicate by sorted card IDs
  const seen = new Set();
  const unique = [];
  for (const item of results) {
    const key = item.cards.map((c) => c.id).sort((a, b) => a - b).join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }

  // Sort: prefer shorter non-chop plays on lead, and weakest winning play on follow
  unique.sort((a, b) => {
    if (!targetCombo) {
      // On free lead, prefer releasing longer combos (straights/pairs/triples) with low top card
      const aScore = a.combo.type === "four" || a.combo.type === "consec-pairs" ? 200 : a.combo.rankVal * 4 - a.combo.length * 6;
      const bScore = b.combo.type === "four" || b.combo.type === "consec-pairs" ? 200 : b.combo.rankVal * 4 - b.combo.length * 6;
      return aScore - bScore;
    }
    const aChop = compareCombos(a.combo, targetCombo).isChop ? 1 : 0;
    const bChop = compareCombos(b.combo, targetCombo).isChop ? 1 : 0;
    if (aChop !== bChop) return aChop - bChop;
    const dr = compareTlCard(a.combo.topCard, b.combo.topCard);
    if (dr !== 0) return dr;
    return a.combo.length - b.combo.length;
  });

  return unique;
}

function hasHangInHand(hand) {
  const byRank = groupByRank(hand);
  for (const [, list] of byRank) {
    if (list.length === 4) return true;
  }
  const pairRanks = Array.from(byRank.entries())
    .filter(([v, list]) => v < 15 && list.length >= 2)
    .map(([v]) => v)
    .sort((a, b) => a - b);
  let run = 1;
  for (let i = 1; i < pairRanks.length; i++) {
    if (pairRanks[i] === pairRanks[i - 1] + 1) {
      run++;
      if (run >= 3) return true;
    } else {
      run = 1;
    }
  }
  return false;
}

/* ---------------- AI Decision ---------------- */

function chooseBotMove(player) {
  const candidates = findAllValidCombos(
    player.hand,
    state.currentCombo,
    state.firstPlayOfGame
  );
  if (candidates.length === 0) return null;

  const isLead = !state.currentCombo;
  if (state.aiDifficulty === "easy") {
    if (!isLead && Math.random() < 0.25) return null;
    if (isLead) return candidates[Math.floor(Math.random() * Math.min(3, candidates.length))];
    return candidates[0];
  }

  // Medium & Hard: avoid breaking big combos needlessly
  const best = candidates[0];
  if (isLead) {
    // On lead, play straight/pair/triple if available and not hoarding 2s early
    if (player.hand.length > 3 && best.combo.rankVal === 15) {
      const nonTwo = candidates.find((c) => c.combo.rankVal < 15);
      if (nonTwo) return nonTwo;
    }
    return best;
  }

  const cmp = compareCombos(best.combo, state.currentCombo);
  const opponentMinCards = Math.min(
    ...state.players
      .filter((p) => p.id !== player.id && !p.finished)
      .map((p) => p.hand.length)
  );

  // Hard AI: smartly holds 2 or chops aggressively when opponents are close to winning
  if (state.aiDifficulty === "hard") {
    if (best.combo.rankVal === 15 && opponentMinCards > 4 && player.hand.length > 4 && !cmp.isChop) {
      return Math.random() < 0.45 ? null : best;
    }
    if (cmp.isChop) {
      return best; // Always chop a Heo or Hàng!
    }
  }

  // Medium AI: occasionally save a 2 if plenty of cards remain
  if (state.aiDifficulty === "medium" && best.combo.rankVal === 15 && player.hand.length > 6 && !cmp.isChop) {
    return Math.random() < 0.3 ? null : best;
  }

  return best;
}

/* ---------------- Round Lifecycle & Turn Flow ---------------- */

function addLog(text, kind = "info") {
  state.logs.unshift({ text, kind, time: new Date() });
  if (state.logs.length > 60) state.logs.length = 60;
  renderLog();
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
      avatar: "👤",
      isBot: false,
      hand: [],
      finished: false,
      finishRank: 0,
      lastAction: "Chờ",
      lastKind: "wait",
    },
    ...BOT_PROFILES.map((b) => ({
      id: b.id,
      name: b.name,
      avatar: b.avatar,
      isBot: true,
      hand: [],
      finished: false,
      finishRank: 0,
      lastAction: "Chờ",
      lastKind: "wait",
    })),
  ];
}

function startNewRound() {
  clearBotTimer();
  state.roundNumber += 1;
  state.phase = "playing";
  state.currentCombo = null;
  state.currentCards = [];
  state.currentOwnerIdx = -1;
  state.trickHistory = [];
  state.showingFaceDown = false;
  state.passedSet.clear();
  state.finishOrder = [];
  state.selectedIds.clear();
  state.hintCursor = 0;
  state.lastHintKey = "";
  els.roundResultOverlay.hidden = true;

  if (state.players.length === 0) initPlayers();

  const deck = shuffleCards(createDeck());
  for (let i = 0; i < 4; i++) {
    const p = state.players[i];
    p.hand = sortTlCards(deck.slice(i * 13, i * 13 + 13));
    p.finished = false;
    p.finishRank = 0;
    p.lastAction = "Chờ";
    p.lastKind = "wait";
  }

  // Round 1 starts with holder of 3♠
  if (state.roundNumber === 1) {
    const starter = state.players.findIndex((p) => p.hand.some(isThreeSpade));
    state.turnIdx = starter >= 0 ? starter : 0;
    state.firstPlayOfGame = true;
    addLog(
      `Ván #${state.roundNumber} bắt đầu (${RULE_META[state.ruleMode].label}). ${state.players[state.turnIdx].name} giữ 3♠ đi trước!`,
      "info"
    );
  } else {
    state.turnIdx = state.lastWinnerIdx >= 0 ? state.lastWinnerIdx : 0;
    state.firstPlayOfGame = false;
    addLog(
      `Ván #${state.roundNumber} bắt đầu (${RULE_META[state.ruleMode].label}). ${state.players[state.turnIdx].name} được đi trước!`,
      "info"
    );
  }

  playSfx("place");
  renderAll();
  animateEntrance("#humanHandRow > .playing-card", { y: 18, stagger: 0.025, duration: 0.28 });
  maybeScheduleBotTurn();
}

function nextActivePlayerIdx(fromIdx, respectPass = true) {
  for (let step = 1; step <= 4; step++) {
    const idx = (fromIdx + step) % 4;
    const p = state.players[idx];
    if (p.finished) continue;
    if (respectPass && state.passedSet.has(idx)) continue;
    return idx;
  }
  return -1;
}

function applyPlay(playerIdx, cards, combo, isChop, chopLabel) {
  const player = state.players[playerIdx];
  const cardIdSet = new Set(cards.map((c) => c.id));
  player.hand = player.hand.filter((c) => !cardIdSet.has(c.id));

  state.firstPlayOfGame = false;
  state.showingFaceDown = false;
  state.currentCombo = combo;
  state.currentCards = sortTlCards(cards);
  state.currentOwnerIdx = playerIdx;
  const rot = Math.round((Math.random() * 14 - 7) * 10) / 10;
  const dx = Math.round(Math.random() * 18 - 9);
  const dy = Math.round(Math.random() * 10 - 5);
  state.trickHistory.push({ cards: state.currentCards, rot, dx, dy });

  // Chopping resets passes only? In standard TLMN, active players continue; here keep passed players out except owner unless it's a chop
  if (isChop) {
    state.passedSet.clear();
    player.lastAction = chopLabel || "Chặt!";
    player.lastKind = "chop";
    showFxToast(`${player.name}: ${chopLabel}`, "gold");
    playSfx("capture");
    haptic([25, 35, 25]);
    addLog(`🔥 ${player.name} ${chopLabel} bằng ${comboDisplayName(combo)}!`, "chop");
  } else {
    player.lastAction = comboDisplayName(combo);
    player.lastKind = "play";
    playSfx("place");
    haptic(12);
    addLog(`${player.name} đánh ${comboDisplayName(combo)} (${cards.map(cardText).join(" ")}).`, "info");
  }

  if (playerIdx === 0) {
    state.selectedIds.clear();
    state.hintCursor = 0;
  }

  // Check if player emptied their hand
  if (player.hand.length === 0) {
    player.finished = true;
    state.finishOrder.push(playerIdx);
    player.finishRank = state.finishOrder.length;
    player.lastAction = `Về #${player.finishRank}!`;
    player.lastKind = "win";
    playSfx("score");
    showFxToast(`${player.name} về ${rankLabel(player.finishRank)}!`, "emerald");
    addLog(`🏆 ${player.name} đã hết bài — Về ${rankLabel(player.finishRank)}!`, "win");

    if (
      state.ruleMode === "winner-takes-all" ||
      state.ruleMode === "count-cards"
    ) {
      finishRound();
      return;
    }

    // Traditional mode ends when 3 players have finished
    if (state.finishOrder.length >= 3) {
      const last = state.players.findIndex((p) => !p.finished);
      if (last >= 0) {
        state.players[last].finished = true;
        state.finishOrder.push(last);
        state.players[last].finishRank = 4;
        state.players[last].lastAction = "Về Bét";
        state.players[last].lastKind = "pass";
      }
      finishRound();
      return;
    }
  }

  // Advance turn
  const next = nextActivePlayerIdx(playerIdx, true);
  if (next === -1 || next === state.currentOwnerIdx) {
    // Trick cleared! Next active player gets a free lead
    const freeLeader = !state.players[state.currentOwnerIdx].finished
      ? state.currentOwnerIdx
      : nextActivePlayerIdx(state.currentOwnerIdx, false);
    resetTrick(freeLeader);
  } else {
    state.turnIdx = next;
  }

  if (playerIdx === 0) {
    renderAll();
  } else {
    renderStats();
    renderBotSeats();
    renderCenterArena();
    updateHumanHeaderAndButtons();
  }
  maybeScheduleBotTurn();
}

function applyPass(playerIdx) {
  const player = state.players[playerIdx];
  state.passedSet.add(playerIdx);
  player.lastAction = "Bỏ lượt";
  player.lastKind = "pass";
  if (playerIdx === 0) state.selectedIds.clear();
  playSfx("click");
  addLog(`${player.name} bỏ lượt.`, "pass");

  // Check how many non-finished, non-passed players remain
  const remaining = state.players
    .map((p, idx) => ({ p, idx }))
    .filter(({ p, idx }) => !p.finished && !state.passedSet.has(idx));

  if (
    remaining.length === 0 ||
    (remaining.length === 1 && remaining[0].idx === state.currentOwnerIdx)
  ) {
    const owner = state.players[state.currentOwnerIdx];
    const freeLeader =
      owner && !owner.finished
        ? state.currentOwnerIdx
        : nextActivePlayerIdx(state.currentOwnerIdx, false);
    resetTrick(freeLeader);
  } else if (
    remaining.length === 1 &&
    state.players[state.currentOwnerIdx]?.finished
  ) {
    // Owner already finished, last remaining player takes free lead
    resetTrick(remaining[0].idx);
  } else {
    const next = nextActivePlayerIdx(playerIdx, true);
    if (next === -1) {
      const freeLeader = nextActivePlayerIdx(playerIdx, false);
      resetTrick(freeLeader);
    } else {
      state.turnIdx = next;
    }
  }

  renderStats();
  renderBotSeats();
  renderCenterArena();
  updateHumanHeaderAndButtons();
  maybeScheduleBotTurn();
}

function resetTrick(leaderIdx) {
  const hadTrick = state.trickHistory.length > 0;
  state.currentCombo = null;
  state.currentCards = [];
  state.currentOwnerIdx = -1;
  state.trickHistory = [];
  state.showingFaceDown = hadTrick;
  state.passedSet.clear();
  state.turnIdx = leaderIdx;
  for (const p of state.players) {
    if (!p.finished && p.lastKind === "pass") {
      p.lastAction = "Chờ";
      p.lastKind = "wait";
    }
  }
  if (hadTrick) {
    setTimeout(() => {
      if (state.showingFaceDown && !state.currentCombo) {
        state.showingFaceDown = false;
        renderCenterArena();
      }
    }, 950);
  }
  if (leaderIdx >= 0) {
    addLog(`↺ Vòng mới — ${state.players[leaderIdx].name} được đi trước tự do.`, "info");
  }
}

function rankLabel(rank) {
  if (rank === 1) return "Nhất";
  if (rank === 2) return "Nhì";
  if (rank === 3) return "Ba";
  return "Bét";
}

function finishRound() {
  clearBotTimer();
  state.phase = "round_end";
  const winnerIdx = state.finishOrder[0];
  state.lastWinnerIdx = winnerIdx;

  // Compute score deltas per rule mode
  const deltas = [0, 0, 0, 0];
  const notes = ["", "", "", ""];

  if (state.ruleMode === "traditional") {
    const payouts = [30, 10, -10, -30];
    state.finishOrder.forEach((pIdx, pos) => {
      deltas[pIdx] = payouts[pos] ?? 0;
      notes[pIdx] = `Về ${rankLabel(pos + 1)}`;
    });
  } else if (state.ruleMode === "winner-takes-all") {
    let total = 0;
    for (let i = 0; i < 4; i++) {
      if (i === winnerIdx) continue;
      const left = state.players[i].hand.length;
      const penalty = left * 5;
      deltas[i] = -penalty;
      total += penalty;
      notes[i] = `Còn ${left} lá`;
    }
    deltas[winnerIdx] = total;
    notes[winnerIdx] = "Về Nhất — Ăn tất!";
  } else {
    // Đếm lá: each card = 5 pts, each 2 counts double (+5 extra), holding Hàng (tứ quý / 3+ đôi thông) => ×2 total penalty
    let total = 0;
    for (let i = 0; i < 4; i++) {
      if (i === winnerIdx) continue;
      const hand = state.players[i].hand;
      const left = hand.length;
      const twos = hand.filter((c) => c.rank === 2).length;
      const hasHang = hasHangInHand(hand);
      let units = left + twos; // 2s counted double
      if (hasHang) units *= 2;
      const penalty = units * 5;
      deltas[i] = -penalty;
      total += penalty;
      const tags = [`${left} lá`];
      if (twos > 0) tags.push(`${twos} Heo (×2)`);
      if (hasHang) tags.push("có Hàng (×2)");
      notes[i] = tags.join(", ");
    }
    deltas[winnerIdx] = total;
    notes[winnerIdx] = "Về Nhất — Đếm lá!";
  }

  for (let i = 0; i < 4; i++) {
    state.scores[i] += deltas[i];
  }

  const humanWon = winnerIdx === 0;
  if (humanWon) {
    state.sessionWins += 1;
    launchConfetti({ count: 90, duration: 2400 });
    playSfx("win");
    recordGameResult(GAME_ID, "win", deltas[0]);
  } else {
    state.sessionLosses += 1;
    playSfx("lose");
    recordGameResult(GAME_ID, "loss", deltas[0]);
  }

  // Render overlay summary
  els.resultTitle.textContent = humanWon
    ? "🎉 Bạn đã về Nhất!"
    : `${state.players[winnerIdx].name} đã về Nhất!`;
  els.resultSub.textContent = `Chế độ: ${RULE_META[state.ruleMode].label} • Ván #${state.roundNumber}`;

  const order = [...state.finishOrder];
  for (let i = 0; i < 4; i++) {
    if (!order.includes(i)) order.push(i);
  }
  order.sort((a, b) => deltas[b] - deltas[a]);

  els.resultTable.innerHTML = order
    .map((pIdx) => {
      const p = state.players[pIdx];
      const d = deltas[pIdx];
      const sign = d > 0 ? `+${d}` : String(d);
      const cls = d > 0 ? "text-emerald-300" : d < 0 ? "text-rose-300" : "text-dark-on-surface";
      const remainingStr =
        p.hand.length > 0
          ? `<span class="text-[11px] text-dark-on-surface-variant ml-1">(${p.hand.map(cardText).join(" ")})</span>`
          : "";
      return `
        <div class="rounded-xl px-3 py-2 bg-dark-surface-container border border-gold/25 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="font-display font-bold text-dark-on-surface truncate">
              ${escapeHtml(p.name)}
              ${pIdx === winnerIdx ? '<span class="ml-1 text-gold">👑</span>' : ""}
            </div>
            <div class="text-[11px] text-dark-on-surface-variant truncate">${escapeHtml(notes[pIdx])}${remainingStr}</div>
          </div>
          <span class="font-mono font-extrabold ${cls} shrink-0">${sign} đ</span>
        </div>
      `;
    })
    .join("");

  els.roundResultOverlay.hidden = false;
  addLog(`Kết thúc ván #${state.roundNumber}: ${state.players[winnerIdx].name} về Nhất (${deltas[0] >= 0 ? "+" : ""}${deltas[0]}đ cho bạn).`, "win");
  renderAll();
}

function maybeScheduleBotTurn() {
  clearBotTimer();
  if (state.phase !== "playing") return;
  const p = state.players[state.turnIdx];
  if (!p || !p.isBot || p.finished) return;

  state.botTimer = setTimeout(() => {
    if (state.phase !== "playing" || state.turnIdx !== p.id) return;
    const move = chooseBotMove(p);
    if (!move) {
      applyPass(p.id);
    } else {
      const cmp = compareCombos(move.combo, state.currentCombo);
      applyPlay(p.id, move.cards, move.combo, cmp.isChop, cmp.chopLabel);
    }
  }, state.aiDifficulty === "easy" ? 700 : 880);
}

/* ---------------- Player Actions ---------------- */

function toggleCardSelection(cardId) {
  if (state.phase !== "playing" || state.turnIdx !== 0) return;
  if (state.selectedIds.has(cardId)) {
    state.selectedIds.delete(cardId);
  } else {
    state.selectedIds.add(cardId);
  }
  playSfx("click");
  haptic(8);
  updateSelectionUI();
}

function getSelectedCards() {
  const human = state.players[0];
  if (!human) return [];
  return human.hand.filter((c) => state.selectedIds.has(c.id));
}

function onPlayClicked() {
  if (state.phase !== "playing" || state.turnIdx !== 0) return;
  const cards = getSelectedCards();
  const check = isValidPlay(cards);
  if (!check.ok) {
    showFxToast(check.reason, "rose");
    playSfx("alert");
    return;
  }
  applyPlay(0, cards, check.combo, check.chop, check.chopLabel);
}

function onPassClicked() {
  if (state.phase !== "playing" || state.turnIdx !== 0) return;
  if (!state.currentCombo) {
    showFxToast("Bạn đang cầm cái, không thể bỏ lượt!", "rose");
    return;
  }
  applyPass(0);
}

function onHintClicked() {
  if (state.phase !== "playing" || state.turnIdx !== 0) return;
  const human = state.players[0];
  const candidates = findAllValidCombos(
    human.hand,
    state.currentCombo,
    state.firstPlayOfGame
  );
  if (candidates.length === 0) {
    showFxToast("Không có bộ bài nào chặn được — hãy Bỏ lượt!", "rose");
    playSfx("alert");
    return;
  }

  const key = `${state.roundNumber}-${state.currentCards.map((c) => c.id).join(",")}-${state.firstPlayOfGame}`;
  if (key !== state.lastHintKey) {
    state.hintCursor = 0;
    state.lastHintKey = key;
  } else {
    state.hintCursor = (state.hintCursor + 1) % candidates.length;
  }

  const chosen = candidates[state.hintCursor];
  state.selectedIds = new Set(chosen.cards.map((c) => c.id));
  playSfx("click");
  showFxToast(`Gợi ý: ${comboDisplayName(chosen.combo)}`, "emerald");
  renderPlayerHandAndActions();
}

function onClearClicked() {
  state.selectedIds.clear();
  renderPlayerHandAndActions();
}

/* ---------------- Rendering ---------------- */

function statusPillClass(kind) {
  switch (kind) {
    case "think":
      return "status-think";
    case "play":
      return "status-play";
    case "pass":
      return "status-pass";
    case "chop":
      return "status-chop";
    case "win":
      return "status-win";
    default:
      return "status-wait";
  }
}

function renderBotSeats() {
  els.botSeatsGrid.innerHTML = state.players
    .slice(1)
    .map((bot) => {
      const isActive = state.phase === "playing" && state.turnIdx === bot.id;
      const isPassed = state.passedSet.has(bot.id) && state.phase === "playing";
      const cls = [
        "seat-panel rounded-2xl p-3 flex flex-col gap-2",
        isActive ? "active-turn" : "",
        bot.finished ? "finished-seat" : isPassed ? "passed-seat" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const statusText = isActive ? "Đang nghĩ..." : bot.lastAction;
      const statusKind = isActive ? "think" : bot.lastKind;

      const backCount = Math.min(bot.hand.length, 13);
      const miniStack =
        backCount > 0
          ? Array.from({ length: backCount })
              .map(() => `<span class="bot-mini-card"></span>`)
              .join("")
          : `<span class="text-[11px] font-bold text-emerald-300">Hết bài</span>`;

      const rankBadge = bot.finished
        ? `<span class="rank-chip">#${bot.finishRank}</span>`
        : "";

      return `
        <div class="${cls}">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <div class="w-8 h-8 rounded-full bg-dark-surface-container border border-gold/40 grid place-items-center text-base shrink-0">
                ${bot.avatar}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-display font-bold text-xs sm:text-sm text-dark-on-surface truncate">${escapeHtml(bot.name)}</span>
                  ${rankBadge}
                </div>
                <div class="text-[10px] font-mono text-gold">${state.scores[bot.id] >= 0 ? "+" : ""}${state.scores[bot.id]} đ</div>
              </div>
            </div>
            <span class="status-pill ${statusPillClass(statusKind)}">${escapeHtml(statusText)}</span>
          </div>

          <div class="flex items-center justify-between gap-2 pt-0.5">
            <div class="flex items-center overflow-hidden">${miniStack}</div>
            <span class="font-mono font-extrabold text-xs text-dark-on-surface shrink-0">${bot.hand.length} lá</span>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderCenterArena() {
  const activePlayer = state.players[state.turnIdx];
  const isHumanTurn = state.phase === "playing" && state.turnIdx === 0;

  if (state.phase === "playing" && activePlayer) {
    els.statusHeadline.textContent = isHumanTurn
      ? "Đến lượt của bạn!"
      : `Lượt của ${activePlayer.name}`;
    els.turnDot.className = isHumanTurn
      ? "w-2.5 h-2.5 rounded-full bg-gold animate-pulse"
      : "w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse";

    if (state.firstPlayOfGame) {
      els.statusSubtext.textContent = "Lượt đầu ván 1: Phải đánh bộ có chứa lá 3♠.";
    } else if (!state.currentCombo) {
      els.statusSubtext.textContent = `${activePlayer.name} được đi trước tự do (Rác, Đôi, Sám, Sảnh, Đôi thông, Tứ quý).`;
    } else {
      const ownerName = state.players[state.currentOwnerIdx]?.name || "";
      els.statusSubtext.textContent = `Cần chặn bộ của ${ownerName}: ${comboDisplayName(state.currentCombo)}.`;
    }
  } else if (state.phase === "round_end") {
    els.statusHeadline.textContent = `Ván #${state.roundNumber} đã kết thúc`;
    els.turnDot.className = "w-2.5 h-2.5 rounded-full bg-emerald-400";
    els.statusSubtext.textContent = "Nhấn \"Ván tiếp theo\" để chia bài mới.";
  }

  if (state.showingFaceDown) {
    els.currentComboBadge.textContent = "Úp bài — vòng mới";
    els.centerCardsArea.innerHTML = `<div class="trick-facedown-pile" title="Lượt đã kết thúc — úp bài">
      <img src="/assets/cards/BACK.svg" alt="" />
      <img src="/assets/cards/BACK.svg" alt="" />
      <img src="/assets/cards/BACK.svg" alt="" />
    </div>`;
  } else if (state.currentCombo && state.currentCards.length > 0) {
    els.currentComboBadge.textContent = comboDisplayName(state.currentCombo);
    const layers = state.trickHistory.slice(-4);
    const layersHtml = layers
      .map((entry, idx) => {
        const isTop = idx === layers.length - 1;
        const dim = isTop ? "" : "opacity: 0.72; filter: brightness(0.76);";
        const cardsHtml = entry.cards.map((c) => renderCardHtml(c, { size: "md" })).join("");
        return `<div class="trick-stack-layer ${isTop ? "is-top" : ""}" style="--toss-rot:${entry.rot}deg; transform:translate(${entry.dx}px, ${entry.dy}px) rotate(${entry.rot}deg); z-index:${idx + 1}; ${dim}">
          <div class="card-overlap center-cards-overlap justify-center">${cardsHtml}</div>
        </div>`;
      })
      .join("");
    els.centerCardsArea.innerHTML = `<div class="trick-stack">${layersHtml}</div>`;
  } else {
    els.currentComboBadge.textContent = "Vòng mới — tự do";
    els.centerCardsArea.innerHTML = `<span class="text-xs text-emerald-100/75 italic text-center">${
      state.phase === "round_end"
        ? "Đã hết vòng đấu."
        : "Chưa có bài trên bàn — Người cầm cái đánh tự do."
    }</span>`;
  }
}

function updateHumanHeaderAndButtons() {
  const human = state.players[0];
  if (!human) return;
  const isHumanTurn = state.phase === "playing" && state.turnIdx === 0;
  const isPassed = state.passedSet.has(0) && state.phase === "playing";

  els.humanSeatPanel.className = [
    "seat-panel human-seat rounded-2xl p-3.5 sm:p-4 space-y-2.5",
    isHumanTurn ? "active-turn" : "",
    human.finished ? "finished-seat" : isPassed ? "passed-seat" : "",
  ]
    .filter(Boolean)
    .join(" ");

  els.humanSeatName.textContent = human.name;
  els.humanCardCount.textContent = `${human.hand.length} lá`;
  els.humanScoreInline.textContent = `Điểm: ${state.scores[0] >= 0 ? "+" : ""}${state.scores[0]}`;

  if (human.finished) {
    els.humanRankBadge.hidden = false;
    els.humanRankBadge.textContent = `Về #${human.finishRank}`;
  } else {
    els.humanRankBadge.hidden = true;
  }

  const sText = isHumanTurn ? "Lượt bạn" : human.lastAction;
  const sKind = isHumanTurn ? "think" : human.lastKind;
  els.humanStatusBadge.textContent = sText;
  els.humanStatusBadge.className = `status-pill ${statusPillClass(sKind)}`;

  updateSelectionUI();
}

function updateSelectionUI() {
  const human = state.players[0];
  if (!human) return;
  const isHumanTurn = state.phase === "playing" && state.turnIdx === 0;

  els.humanHandRow.querySelectorAll(".js-tl-card").forEach((node) => {
    const id = Number(node.getAttribute("data-card-id"));
    node.classList.toggle("card-svg-selected", state.selectedIds.has(id));
  });

  const selectedCards = getSelectedCards();
  if (selectedCards.length === 0) {
    els.selectionBadge.textContent = "Chưa chọn lá nào";
    els.selectionBadge.className =
      "px-2.5 py-1 rounded-full bg-black/40 border border-gold/30 text-[11px] font-bold text-dark-on-surface-variant";
  } else {
    const check = isValidPlay(selectedCards);
    if (check.ok) {
      els.selectionBadge.textContent = `${check.chop ? check.chopLabel + " " : ""}${comboDisplayName(check.combo)}`;
      els.selectionBadge.className = check.chop
        ? "px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/70 text-[11px] font-extrabold text-amber-200"
        : "px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-[11px] font-extrabold text-emerald-200";
    } else {
      els.selectionBadge.textContent = check.reason;
      els.selectionBadge.className =
        "px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-400/50 text-[11px] font-bold text-rose-200";
    }
  }

  const canPlaySelected =
    isHumanTurn && selectedCards.length > 0 && isValidPlay(selectedCards).ok;

  els.clearBtn.disabled = !isHumanTurn || selectedCards.length === 0;
  els.hintBtn.disabled = !isHumanTurn;
  els.passBtn.disabled = !isHumanTurn || !state.currentCombo;
  els.playBtn.disabled = !canPlaySelected;

  if (!isHumanTurn) {
    els.actionHintText.textContent =
      state.phase === "playing"
        ? `Chờ ${state.players[state.turnIdx]?.name || "đối thủ"} đánh bài...`
        : "Ván đấu đã kết thúc.";
  } else if (state.firstPlayOfGame) {
    els.actionHintText.textContent = "Bạn giữ 3♠ — chọn bộ có lá 3♠ rồi vuốt lên hoặc bấm Đánh bài.";
  } else {
    els.actionHintText.textContent = "Chạm bài để chọn sáng, hoặc giữ vuốt lên để đánh ngay!";
  }
}

function renderPlayerHandAndActions() {
  const human = state.players[0];
  if (!human) return;
  const isHumanTurn = state.phase === "playing" && state.turnIdx === 0;

  if (human.hand.length === 0) {
    els.humanHandRow.innerHTML = `<span class="text-xs text-emerald-300 font-bold py-6">Bạn đã hết bài!</span>`;
  } else {
    els.humanHandRow.innerHTML = human.hand
      .map((c) => {
        const selected = state.selectedIds.has(c.id);
        return renderCardHtml(c, {
          size: "md",
          selected,
          playable: isHumanTurn || state.phase === "playing",
          extraClass: `js-tl-card`,
        }).replace("<div ", `<div data-card-id="${c.id}" `);
      })
      .join("");

    els.humanHandRow.querySelectorAll(".js-tl-card").forEach((node) => {
      let startY = 0;
      let dragging = false;
      let moved = false;
      const cardId = Number(node.getAttribute("data-card-id"));

      node.addEventListener("pointerdown", (e) => {
        if (state.phase !== "playing" || e.button > 0) return;
        startY = e.clientY;
        dragging = true;
        moved = false;
        node.setPointerCapture?.(e.pointerId);
      });
      node.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        const dy = e.clientY - startY;
        if (dy < -8) {
          moved = true;
          node.style.transition = "none";
          node.style.transform = `translateY(${Math.max(dy, -90)}px)`;
          node.style.zIndex = "60";
        }
      });
      const finish = (e) => {
        if (!dragging) return;
        dragging = false;
        const dy = e.clientY - startY;
        node.style.transition = "";
        node.style.transform = "";
        node.style.zIndex = "";

        if (dy <= -48 && state.phase === "playing" && state.turnIdx === 0) {
          if (!state.selectedIds.has(cardId)) {
            state.selectedIds.clear();
            state.selectedIds.add(cardId);
          }
          updateSelectionUI();
          onPlayClicked();
          return;
        }
        if (!moved) toggleCardSelection(cardId);
      };
      node.addEventListener("pointerup", finish);
      node.addEventListener("pointercancel", finish);
    });
  }

  updateHumanHeaderAndButtons();
}

function renderStats() {
  els.humanScoreStat.textContent = `${state.scores[0] >= 0 ? "+" : ""}${state.scores[0]} đ`;
  els.roundNumberStat.textContent = `Ván #${state.roundNumber}`;
  els.activeRuleStat.textContent = RULE_META[state.ruleMode].label;
  els.ruleHintPill.textContent = RULE_META[state.ruleMode].hint;
  els.recordStat.textContent = `${state.sessionWins}T • ${state.sessionLosses}B`;
}

function renderLog() {
  els.logCountBadge.textContent = `${state.logs.length} dòng`;
  if (state.logs.length === 0) {
    els.roundLogList.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có diễn biến nào.</div>`;
    return;
  }
  els.roundLogList.innerHTML = state.logs
    .map((item) => {
      const cls =
        item.kind === "win"
          ? "log-win"
          : item.kind === "chop"
          ? "log-chop"
          : item.kind === "pass"
          ? "log-pass"
          : "";
      return `<div class="log-entry ${cls} text-dark-on-surface-variant leading-relaxed">${escapeHtml(item.text)}</div>`;
    })
    .join("");
}

function renderAll() {
  renderStats();
  renderBotSeats();
  renderCenterArena();
  renderPlayerHandAndActions();
}

/* ---------------- Bind Controls & Init ---------------- */

function bindEvents() {
  els.aiBtns().forEach((btn) => {
    btn.addEventListener("click", () => {
      const level = btn.getAttribute("data-ai");
      state.aiDifficulty = level;
      els.aiBtns().forEach((b) =>
        b.classList.toggle("active", b.getAttribute("data-ai") === level)
      );
      playSfx("click");
      showFxToast(`Độ khó Bot: ${btn.textContent.trim()}`, "gold");
    });
  });

  els.ruleBtns().forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.getAttribute("data-rule");
      if (mode === state.ruleMode) return;
      state.ruleMode = mode;
      els.ruleBtns().forEach((b) =>
        b.classList.toggle("active", b.getAttribute("data-rule") === mode)
      );
      playSfx("click");
      showFxToast(`Đổi chế độ: ${RULE_META[mode].label} (áp dụng từ ván mới)`, "emerald");
      renderStats();
    });
  });

  els.playBtn.addEventListener("click", onPlayClicked);
  els.passBtn.addEventListener("click", onPassClicked);
  els.hintBtn.addEventListener("click", onHintClicked);
  els.clearBtn.addEventListener("click", onClearClicked);
  els.nextRoundBtn.addEventListener("click", startNewRound);

  els.resetBtn.addEventListener("click", () => {
    state.roundNumber = 0;
    state.scores = [0, 0, 0, 0];
    state.sessionWins = 0;
    state.sessionLosses = 0;
    state.logs = [];
    renderLog();
    startNewRound();
  });

  const openRules = () => {
    els.rulesModal.hidden = false;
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
  bindEvents();
  const me = await mountVipShell("lobby");
  if (me && me.username) {
    state.humanName = me.username;
  }
  initPlayers();
  startNewRound();
}

boot();
