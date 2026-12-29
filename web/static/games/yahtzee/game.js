import { mountVipShell } from "/shared/shell.js";
import { dieSvg, playDiceRollSound, rollDie, rollDice } from "/shared/dice-ui.js";
import { createDiceTray3D } from "/shared/dice-3d.js";
import { haptic, launchConfetti, playSfx, recordGameResult, showFxToast } from "/shared/game-fx.js";
import { createOnlineRoom } from "/shared/online-room.js";

const CATEGORIES = [
  { id: "ones", section: "upper", name: "Số 1 (Ones)", desc: "Tổng các mặt 1" },
  { id: "twos", section: "upper", name: "Số 2 (Twos)", desc: "Tổng các mặt 2" },
  { id: "threes", section: "upper", name: "Số 3 (Threes)", desc: "Tổng các mặt 3" },
  { id: "fours", section: "upper", name: "Số 4 (Fours)", desc: "Tổng các mặt 4" },
  { id: "fives", section: "upper", name: "Số 5 (Fives)", desc: "Tổng các mặt 5" },
  { id: "sixes", section: "upper", name: "Số 6 (Sixes)", desc: "Tổng các mặt 6" },
  { id: "threeKind", section: "lower", name: "Bộ ba (3 of a Kind)", desc: "Tổng 5 xí ngầu" },
  { id: "fourKind", section: "lower", name: "Bộ tư (4 of a Kind)", desc: "Tổng 5 xí ngầu" },
  { id: "fullHouse", section: "lower", name: "Cù lũ (Full House)", desc: "25 điểm (3 + 2)" },
  { id: "smallStraight", section: "lower", name: "Sảnh nhỏ (4 liên tiếp)", desc: "30 điểm" },
  { id: "largeStraight", section: "lower", name: "Sảnh lớn (5 liên tiếp)", desc: "40 điểm" },
  { id: "yahtzee", section: "lower", name: "Yahtzee (5 giống nhau)", desc: "50 điểm" },
  { id: "chance", section: "lower", name: "Cơ hội (Chance)", desc: "Tổng 5 xí ngầu" },
];

const modeSoloBtn = document.getElementById("modeSoloBtn");
const modeBotBtn = document.getElementById("modeBotBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const aiLevelWrapEl = document.getElementById("aiLevelWrap");
const onlineRoomMountEl = document.getElementById("onlineRoomMount");
const rulesBtn = document.getElementById("rulesBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");
const resetBtn = document.getElementById("resetBtn");
const resultPlayAgainBtn = document.getElementById("resultPlayAgainBtn");

const turnDotEl = document.getElementById("turnDot");
const turnTitleEl = document.getElementById("turnTitle");
const turnSubtitleEl = document.getElementById("turnSubtitle");
const roundLabelEl = document.getElementById("roundLabel");
const rollCountLabelEl = document.getElementById("rollCountLabel");

const resultBannerEl = document.getElementById("resultBanner");
const resultTitleEl = document.getElementById("resultTitle");
const resultSubtitleEl = document.getElementById("resultSubtitle");

const diceTrayEl = document.getElementById("diceTray");
const holdHintEl = document.getElementById("holdHint");
const rollBtn = document.getElementById("rollBtn");
const rollBtnLabelEl = document.getElementById("rollBtnLabel");
const clearHoldBtn = document.getElementById("clearHoldBtn");

const scoreSummaryGridEl = document.getElementById("scoreSummaryGrid");
const playerTotalCardEl = document.getElementById("playerTotalCard");
const playerUpperCardEl = document.getElementById("playerUpperCard");
const botSummaryCardEl = document.getElementById("botSummaryCard");
const botSummaryLabelEl = document.getElementById("botSummaryLabel");
const botTotalCardEl = document.getElementById("botTotalCard");
const botUpperCardEl = document.getElementById("botUpperCard");
const botColHeaderEl = document.getElementById("botColHeader");
const actionLogEl = document.getElementById("actionLog");
const scorecardBodyEl = document.getElementById("scorecardBody");

let gameMode = "solo"; // "solo" | "bot" | "online"
let aiLevel = "medium"; // "easy" | "medium" | "hard"
let scores = [createEmptyScores(), createEmptyScores()]; // [player/seat1, bot/seat2]
let currentPlayer = 0; // 0 = player/seat1, 1 = bot/seat2
let round = 1;
let dice = [1, 2, 3, 4, 5];
let held = [false, false, false, false, false];
let rollsUsed = 0;
let rollingMask = [false, false, false, false, false];
let gameOver = false;
let botBusy = false;
let botTimer = null;
let recordedForRound = false;

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

function getMySeatIdx() {
  return online.getSeat() === 2 ? 1 : 0;
}

function getOppSeatIdx() {
  return getMySeatIdx() === 0 ? 1 : 0;
}

function isMyOnlineTurn() {
  return isOnlineMode() && online.isReady() && currentPlayer === getMySeatIdx();
}

function serializeState() {
  return {
    scores: [Object.assign({}, scores[0]), Object.assign({}, scores[1])],
    currentPlayer,
    round,
    dice: [...dice],
    held: [...held],
    rollsUsed,
    gameOver,
    lastActionHtml: actionLogEl.innerHTML,
  };
}

function recordEndStats() {
  if (!gameOver || recordedForRound) return;
  recordedForRound = true;
  if (isOnlineMode()) {
    const myT = calcTotals(scores[getMySeatIdx()]).total;
    const oppT = calcTotals(scores[getOppSeatIdx()]).total;
    const result = myT > oppT ? "win" : oppT > myT ? "loss" : "draw";
    recordGameResult("yahtzee", result, myT);
  } else if (gameMode === "bot") {
    const pT = calcTotals(scores[0]).total;
    const bT = calcTotals(scores[1]).total;
    const result = pT > bT ? "win" : bT > pT ? "loss" : "draw";
    recordGameResult("yahtzee", result, pT);
  } else {
    const pT = calcTotals(scores[0]).total;
    recordGameResult("yahtzee", pT >= 180 ? "win" : "draw", pT);
  }
}

function resetLocalOnlineState(firstSeat = 1) {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  botBusy = false;
  scores = [createEmptyScores(), createEmptyScores()];
  currentPlayer = firstSeat === 2 ? 1 : 0;
  round = 1;
  dice = rollDice(5);
  held = [false, false, false, false, false];
  rollsUsed = 0;
  rollingMask = [false, false, false, false, false];
  gameOver = false;
  recordedForRound = false;
  yzTray3d?.setHeld([false, false, false, false, false]);
  setActionLog(`Ván Online mới! Người chơi <strong>P${firstSeat}</strong> đi trước.`);
}

function applyRemoteState(s) {
  if (!s || !Array.isArray(s.scores) || !Array.isArray(s.dice)) return;
  const prevDiceStr = dice.join(",");
  const prevRolls = rollsUsed;
  const prevGameOver = gameOver;

  scores = [
    Object.assign(createEmptyScores(), s.scores[0]),
    Object.assign(createEmptyScores(), s.scores[1]),
  ];
  currentPlayer = s.currentPlayer ?? 0;
  round = s.round ?? 1;
  dice = s.dice.slice(0, 5);
  held = Array.isArray(s.held) ? s.held.slice(0, 5) : [false, false, false, false, false];
  rollsUsed = s.rollsUsed ?? 0;
  gameOver = Boolean(s.gameOver);
  if (s.lastActionHtml) {
    actionLogEl.innerHTML = s.lastActionHtml;
  }

  const diceChanged = dice.join(",") !== prevDiceStr || rollsUsed !== prevRolls;
  if (rollsUsed > 0 && diceChanged) {
    yzTray3d?.rollTo(dice, { held });
    rollingMask = [true, true, true, true, true];
    playSfx("roll");
  } else {
    yzTray3d?.setHeld(held);
  }

  if (gameOver && !prevGameOver) {
    const myT = calcTotals(scores[getMySeatIdx()]).total;
    const oppT = calcTotals(scores[getOppSeatIdx()]).total;
    if (myT >= oppT) {
      playSfx("win");
      launchConfetti({ count: 90 });
    } else {
      playSfx("lose");
    }
    recordEndStats();
  }
}

const online = createOnlineRoom({
  gameId: "yahtzee",
  anchorEl: onlineRoomMountEl,
  onEnterOnline(_seat, room) {
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
    botBusy = false;
    gameMode = "online";
    recordedForRound = false;
    if (!room.state) {
      resetLocalOnlineState(online.getFirstSeat());
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged, phaseChanged }) {
    if (phaseChanged && room.phase === "setup") {
      recordedForRound = false;
    }
    if (room.state && versionChanged) {
      applyRemoteState(room.state);
      renderAll();
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      resetLocalOnlineState(online.getFirstSeat());
      renderAll();
      online.pushState(serializeState());
    } else if (!room.state && room.phase === "setup") {
      resetLocalOnlineState(online.getFirstSeat());
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    if (gameMode === "online") {
      startNewGame("solo");
    }
  },
});

function createEmptyScores() {
  const map = {};
  for (const c of CATEGORIES) {
    map[c.id] = null;
  }
  return map;
}

function getCounts(vals) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const v of vals) {
    if (v >= 1 && v <= 6) counts[v]++;
  }
  return counts;
}

function sumAll(vals) {
  return vals.reduce((a, b) => a + b, 0);
}

function hasConsecutive(vals, needed) {
  const unique = Array.from(new Set(vals)).sort((a, b) => a - b);
  let run = 1;
  let best = 1;
  for (let i = 1; i < unique.length; i++) {
    if (unique[i] === unique[i - 1] + 1) {
      run++;
      if (run > best) best = run;
    } else {
      run = 1;
    }
  }
  return best >= needed;
}

function calcCategoryScore(catId, vals) {
  const counts = getCounts(vals);
  const total = sumAll(vals);
  const freqValues = counts.slice(1);
  const maxFreq = Math.max(...freqValues);

  switch (catId) {
    case "ones":
      return counts[1] * 1;
    case "twos":
      return counts[2] * 2;
    case "threes":
      return counts[3] * 3;
    case "fours":
      return counts[4] * 4;
    case "fives":
      return counts[5] * 5;
    case "sixes":
      return counts[6] * 6;
    case "threeKind":
      return maxFreq >= 3 ? total : 0;
    case "fourKind":
      return maxFreq >= 4 ? total : 0;
    case "fullHouse": {
      const has3 = freqValues.includes(3);
      const has2 = freqValues.includes(2);
      return has3 && has2 ? 25 : 0;
    }
    case "smallStraight":
      return hasConsecutive(vals, 4) ? 30 : 0;
    case "largeStraight":
      return hasConsecutive(vals, 5) ? 40 : 0;
    case "yahtzee":
      return maxFreq === 5 ? 50 : 0;
    case "chance":
      return total;
    default:
      return 0;
  }
}

function calcTotals(scoreMap) {
  let upper = 0;
  let lower = 0;
  for (const c of CATEGORIES) {
    const val = scoreMap[c.id];
    if (val === null) continue;
    if (c.section === "upper") upper += val;
    else lower += val;
  }
  const bonus = upper >= 63 ? 35 : 0;
  return { upper, bonus, lower, total: upper + bonus + lower };
}

function countFilled(scoreMap) {
  return CATEGORIES.reduce((n, c) => n + (scoreMap[c.id] !== null ? 1 : 0), 0);
}

function setActionLog(html) {
  actionLogEl.innerHTML = html;
}

function startNewGame(mode = gameMode) {
  if (mode === "online") {
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
    botBusy = false;
    gameMode = "online";
    resetLocalOnlineState(1);
    online.show();
    renderAll();
    return;
  }
  if (online.isActive()) {
    online.hide();
  }
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  gameMode = mode;
  scores = [createEmptyScores(), createEmptyScores()];
  currentPlayer = 0;
  round = 1;
  dice = rollDice(5);
  held = [false, false, false, false, false];
  rollsUsed = 0;
  rollingMask = [false, false, false, false, false];
  gameOver = false;
  botBusy = false;
  recordedForRound = false;
  setActionLog(`Bắt đầu ván mới! Bấm <strong class="text-dark-on-surface">Đổ xí ngầu</strong> để thực hiện lượt đầu tiên.`);
  renderAll();
}

function rollAction() {
  if (gameOver || botBusy) return;
  if (isOnlineMode() && !isMyOnlineTurn()) return;
  if (gameMode === "bot" && currentPlayer === 1) return;
  if (rollsUsed >= 3) return;

  if (rollsUsed === 0) {
    held = [false, false, false, false, false];
    dice = rollDice(5);
    rollingMask = [true, true, true, true, true];
  } else {
    rollingMask = [false, false, false, false, false];
    for (let i = 0; i < 5; i++) {
      if (!held[i]) {
        dice[i] = rollDie();
        rollingMask[i] = true;
      }
    }
  }

  rollsUsed++;
  yzTray3d?.rollTo(dice, { held });
  playSfx("roll");
  haptic(18);
  if (calcCategoryScore("yahtzee", dice) === 50) {
    showFxToast("YAHTZEE! 5 VIÊN GIỐNG NHAU! 🎉", "gold");
    launchConfetti({ count: 60 });
  }

  const left = 3 - rollsUsed;
  const actorPrefix = isOnlineMode() ? `<strong>P${getMySeatIdx() + 1}</strong> đổ lần` : "Lần đổ";
  setActionLog(
    left > 0
      ? `${actorPrefix} <strong>${rollsUsed}/3</strong>: <strong>[${dice.join(" - ")}]</strong>. Giữ mặt đẹp rồi đổ tiếp hoặc chọn ô để ghi điểm.`
      : `Đã hết lượt đổ (<strong>3/3</strong>): <strong>[${dice.join(" - ")}]</strong>. Hãy chọn 1 hạng mục trống để chốt điểm!`
  );
  renderAll();
  if (isOnlineMode()) {
    online.pushState(serializeState());
  }
}

const yzDice3dHostEl = document.getElementById("yzDice3dHost");
let yzTray3d = null;
try {
  yzTray3d = createDiceTray3D(yzDice3dHostEl, { count: 5, values: [1, 2, 3, 4, 5] });
  if (!yzTray3d && yzDice3dHostEl) yzDice3dHostEl.hidden = true;
} catch (_) {
  yzTray3d = null;
  if (yzDice3dHostEl) yzDice3dHostEl.hidden = true;
}

function toggleHold(index) {
  if (gameOver || botBusy) return;
  if (isOnlineMode() && !isMyOnlineTurn()) return;
  if (gameMode === "bot" && currentPlayer === 1) return;
  if (rollsUsed === 0 || rollsUsed >= 3) return;
  held[index] = !held[index];
  yzTray3d?.setHeld(held);
  playSfx("click");
  haptic(10);
  renderAll();
  if (isOnlineMode()) {
    online.pushState(serializeState());
  }
}

function clearHolds() {
  if (gameOver || botBusy || rollsUsed === 0) return;
  if (isOnlineMode() && !isMyOnlineTurn()) return;
  held = [false, false, false, false, false];
  yzTray3d?.setHeld(held);
  renderAll();
  if (isOnlineMode()) {
    online.pushState(serializeState());
  }
}

function commitScore(playerIdx, catId) {
  if (gameOver) return;
  if (playerIdx !== currentPlayer) return;
  if (isOnlineMode() && (!online.isReady() || playerIdx !== getMySeatIdx())) return;
  if (rollsUsed === 0) return;
  if (scores[playerIdx][catId] !== null) return;

  const pts = calcCategoryScore(catId, dice);
  scores[playerIdx][catId] = pts;
  if (pts >= 25) {
    playSfx("score");
    showFxToast(`+${pts} điểm!`, "emerald");
  } else {
    playSfx("place");
  }
  yzTray3d?.setHeld([false, false, false, false, false]);
  const cat = CATEGORIES.find((c) => c.id === catId);

  const actor = isOnlineMode() ? `P${playerIdx + 1}` : playerIdx === 0 ? "Bạn" : "Bot";
  setActionLog(
    `<strong>${actor}</strong> ghi <strong class="text-gold">${pts} điểm</strong> vào mục <strong>${cat ? cat.name : catId}</strong>.`
  );

  // Advance turn or round
  if (gameMode === "solo") {
    if (countFilled(scores[0]) >= 13) {
      finishGame();
      return;
    }
    round = countFilled(scores[0]) + 1;
    rollsUsed = 0;
    held = [false, false, false, false, false];
    rollingMask = [false, false, false, false, false];
    renderAll();
    return;
  }

  // Bot or Online 2P mode
  if (countFilled(scores[0]) >= 13 && countFilled(scores[1]) >= 13) {
    finishGame();
    return;
  }

  if (isOnlineMode()) {
    currentPlayer = playerIdx === 0 ? 1 : 0;
    round = Math.min(13, Math.min(countFilled(scores[0]), countFilled(scores[1])) + 1);
    rollsUsed = 0;
    held = [false, false, false, false, false];
    rollingMask = [false, false, false, false, false];
    renderAll();
    online.pushState(serializeState());
    return;
  }

  if (playerIdx === 0) {
    currentPlayer = 1;
    rollsUsed = 0;
    held = [false, false, false, false, false];
    rollingMask = [false, false, false, false, false];
    renderAll();
    runBotTurn();
  } else {
    currentPlayer = 0;
    round = Math.min(13, countFilled(scores[0]) + 1);
    rollsUsed = 0;
    held = [false, false, false, false, false];
    rollingMask = [false, false, false, false, false];
    renderAll();
  }
}

function finishGame() {
  gameOver = true;
  botBusy = false;
  rollsUsed = 0;
  held = [false, false, false, false, false];
  yzTray3d?.setHeld(held);

  const s0 = calcTotals(scores[0]).total;
  const s1 = calcTotals(scores[1]).total;
  if (isOnlineMode()) {
    const myT = calcTotals(scores[getMySeatIdx()]).total;
    const oppT = calcTotals(scores[getOppSeatIdx()]).total;
    if (myT >= oppT) {
      playSfx("win");
      launchConfetti({ count: 90 });
    } else {
      playSfx("lose");
    }
    recordEndStats();
    renderAll();
    const winnerSeat = s0 > s1 ? 1 : s1 > s0 ? 2 : 0;
    online.pushState(serializeState()).then(() => online.reportFinish(winnerSeat));
    return;
  }

  if (gameMode === "bot" && s1 > s0) {
    playSfx("lose");
  } else {
    playSfx("win");
    launchConfetti({ count: 90 });
  }
  recordEndStats();
  renderAll();
}

function findLongestRunSet(vals) {
  const sorted = Array.from(new Set(vals)).sort((a, b) => a - b);
  let best = [sorted[0]];
  let cur = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === sorted[i - 1] + 1) {
      cur.push(sorted[i]);
      if (cur.length > best.length) best = [...cur];
    } else {
      cur = [sorted[i]];
    }
  }
  return new Set(best);
}

function chooseBotHolds(vals) {
  const counts = getCounts(vals);
  const freq = counts.slice(1);
  const maxFreq = Math.max(...freq);
  const botScoreMap = scores[1];

  // Easy: random/suboptimal decisions
  if (aiLevel === "easy") {
    if (Math.random() < 0.4) {
      return vals.map(() => Math.random() < 0.35);
    }
    // Just keep one random high-ish face or nothing
    const target = vals[Math.floor(Math.random() * vals.length)];
    return vals.map((v) => v === target);
  }

  // Hard: category-aware optimal heuristic
  if (aiLevel === "hard") {
    const yahtzeeOpen = botScoreMap.yahtzee === null;
    const largeOpen = botScoreMap.largeStraight === null;
    const smallOpen = botScoreMap.smallStraight === null;
    const fhOpen = botScoreMap.fullHouse === null;
    const { upper } = calcTotals(botScoreMap);

    if (maxFreq === 5 && yahtzeeOpen) return [true, true, true, true, true];
    if (hasConsecutive(vals, 5) && largeOpen) return [true, true, true, true, true];
    if (freq.includes(3) && freq.includes(2) && fhOpen) return [true, true, true, true, true];

    // Hold 4-straight if small or large straight still open (unless we already have a valuable triple for upper bonus)
    if (hasConsecutive(vals, 4) && (largeOpen || smallOpen)) {
      const runSet = findLongestRunSet(vals);
      const used = new Set();
      return vals.map((v) => {
        if (runSet.has(v) && !used.has(v)) {
          used.add(v);
          return true;
        }
        return false;
      });
    }

    // Hold 3 or 4 of a kind (chase 4K / Yahtzee / Upper >= 63)
    if (maxFreq >= 3) {
      let targetFace = 1;
      for (let f = 6; f >= 1; f--) {
        if (counts[f] === maxFreq) {
          targetFace = f;
          break;
        }
      }
      // If full house is open and we have 3+2, already caught above; otherwise hold all matching face
      return vals.map((v) => v === targetFace);
    }

    // Hold 3-consecutive when Large Straight is still open and no strong high pair exists
    const highPairOpen = [6, 5, 4].some((f) => counts[f] >= 2 && botScoreMap[CATEGORIES[f - 1].id] === null);
    if ((largeOpen || smallOpen) && !highPairOpen) {
      const runSet = findLongestRunSet(vals);
      if (runSet.size === 3) {
        const used = new Set();
        return vals.map((v) => {
          if (runSet.has(v) && !used.has(v)) {
            used.add(v);
            return true;
          }
          return false;
        });
      }
    }

    // Hold best pair (prefer higher face, bonus if upper section still open and pursuing >= 63)
    if (maxFreq === 2) {
      let bestFace = 1;
      let bestScore = -1;
      for (let f = 1; f <= 6; f++) {
        if (counts[f] >= 2) {
          const upperOpen = botScoreMap[CATEGORIES[f - 1].id] === null;
          const sc = f + (upperOpen ? 2.5 : 0) + (upper < 63 && f >= 4 && upperOpen ? 1.5 : 0);
          if (sc > bestScore) {
            bestScore = sc;
            bestFace = f;
          }
        }
      }
      return vals.map((v) => v === bestFace);
    }

    // Otherwise hold 5s and 6s (or 4s if fours open and chasing upper bonus)
    const keepFour = botScoreMap.fours === null && upper < 63;
    return vals.map((v) => v >= 5 || (keepFour && v === 4));
  }

  // Medium: balanced heuristic (existing logic)
  if (
    maxFreq === 5 ||
    (freq.includes(3) && freq.includes(2)) ||
    hasConsecutive(vals, 5)
  ) {
    return [true, true, true, true, true];
  }

  if (maxFreq >= 2) {
    let targetFace = 1;
    let bestCount = 0;
    for (let f = 6; f >= 1; f--) {
      if (counts[f] > bestCount) {
        bestCount = counts[f];
        targetFace = f;
      }
    }
    return vals.map((v) => v === targetFace);
  }

  if (hasConsecutive(vals, 4)) {
    const keep = findLongestRunSet(vals);
    const used = new Set();
    return vals.map((v) => {
      if (keep.has(v) && !used.has(v)) {
        used.add(v);
        return true;
      }
      return false;
    });
  }

  return vals.map((v) => v >= 5);
}

function chooseBotCategory(vals) {
  const botScoreMap = scores[1];
  const openCats = CATEGORIES.filter((c) => botScoreMap[c.id] === null);
  if (openCats.length === 0) return null;

  // Easy: mostly random selection
  if (aiLevel === "easy") {
    if (Math.random() < 0.25 && botScoreMap.yahtzee === null && calcCategoryScore("yahtzee", vals) === 50) {
      return "yahtzee";
    }
    return openCats[Math.floor(Math.random() * openCats.length)].id;
  }

  const ZERO_SACRIFICE_ORDER = [
    "yahtzee",
    "ones",
    "twos",
    "largeStraight",
    "fourKind",
    "fullHouse",
    "smallStraight",
    "threeKind",
    "threes",
    "fours",
    "fives",
    "sixes",
    "chance",
  ];

  const { upper: upperNow } = calcTotals(botScoreMap);
  let bestCat = openCats[0].id;
  let bestValue = -Infinity;

  for (const c of openCats) {
    const raw = calcCategoryScore(c.id, vals);
    let val = raw;

    if (aiLevel === "hard") {
      if (raw === 0) {
        const sacIdx = ZERO_SACRIFICE_ORDER.indexOf(c.id);
        // Smaller negative means sacrifice first
        val = -100 + (ZERO_SACRIFICE_ORDER.length - (sacIdx >= 0 ? sacIdx : ZERO_SACRIFICE_ORDER.length));
      } else if (c.section === "upper") {
        const face = ["ones", "twos", "threes", "fours", "fives", "sixes"].indexOf(c.id) + 1;
        const count = raw / face;
        // Strongly reward 3+ matching dice to hit Upper >= 63 bonus (+35)
        if (upperNow < 63 && upperNow + raw >= 63) val += 35;
        else if (count >= 3) val += 8 + face * 1.2;
        else if (count === 2 && face >= 4) val += 2;
        else if (count === 1 && face >= 5) val -= 8;
      } else if (c.id === "yahtzee" && raw === 50) {
        val += 35;
      } else if (c.id === "largeStraight" && raw === 40) {
        val += 18;
      } else if (c.id === "smallStraight" && raw === 30) {
        val += 10;
      } else if (c.id === "fullHouse" && raw === 25) {
        val += 8;
      } else if (c.id === "fourKind" && raw >= 18) {
        val += 4;
      } else if (c.id === "chance") {
        // Save chance for bad rolls
        val -= raw < 18 ? 14 : 6;
      }
    } else {
      // Medium: balanced heuristic
      if (c.id === "chance") val -= 4;
      if (c.id === "yahtzee" && val === 50) val += 25;
      if (c.id === "largeStraight" && val === 40) val += 10;
      if (c.id === "fullHouse" && val === 25) val += 5;
      if (val === 0) {
        if (c.id === "yahtzee") val = -0.1;
        else if (c.id === "ones") val = -0.2;
        else if (c.id === "fourKind") val = -0.3;
        else val = -1;
      }
    }

    if (val > bestValue) {
      bestValue = val;
      bestCat = c.id;
    }
  }
  return bestCat;
}

function runBotTurn() {
  if (gameOver || gameMode !== "bot" || currentPlayer !== 1) return;
  botBusy = true;
  renderStatus();

  const doRoll = (step) => {
    if (gameOver) {
      botBusy = false;
      return;
    }
    if (step === 1) {
      held = [false, false, false, false, false];
      dice = rollDice(5);
      rollingMask = [true, true, true, true, true];
    } else {
      held = chooseBotHolds(dice);
      if (held.every(Boolean)) {
        // Already great hand, score immediately
        const catId = chooseBotCategory(dice);
        botBusy = false;
        commitScore(1, catId);
        return;
      }
      rollingMask = [false, false, false, false, false];
      for (let i = 0; i < 5; i++) {
        if (!held[i]) {
          dice[i] = rollDie();
          rollingMask[i] = true;
        }
      }
    }

    rollsUsed = step;
    playDiceRollSound();
    setActionLog(`Bot đổ lần <strong>${step}/3</strong>: <strong>[${dice.join(" - ")}]</strong>`);
    renderAll();

    if (step < 3) {
      botTimer = setTimeout(() => doRoll(step + 1), 650);
    } else {
      botTimer = setTimeout(() => {
        const catId = chooseBotCategory(dice);
        botBusy = false;
        if (catId) commitScore(1, catId);
        else renderAll();
      }, 650);
    }
  };

  botTimer = setTimeout(() => doRoll(1), 500);
}

function renderDiceTray() {
  const isMyTurn = isOnlineMode() ? isMyOnlineTurn() : !gameOver && !botBusy && currentPlayer === 0;
  const canToggle = !gameOver && !botBusy && rollsUsed > 0 && rollsUsed < 3 && isMyTurn;
  diceTrayEl.innerHTML = "";

  dice.forEach((val, idx) => {
    const isHeld = held[idx];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.disabled = !canToggle;
    btn.className = [
      "yz-die-btn",
      isHeld ? "held" : "",
      rollingMask[idx] ? "rolling" : "",
    ].join(" ");
    btn.setAttribute("aria-label", `Xí ngầu ${idx + 1}: mặt ${val}${isHeld ? " (đang giữ)" : ""}`);

    const theme = rollsUsed === 0 ? "dark" : isHeld ? "gold" : currentPlayer === 1 && !isOnlineMode() ? "red" : isOnlineMode() && !isMyTurn ? "red" : "white";
    btn.innerHTML = `
      ${dieSvg(val, { size: 60, held: isHeld, theme })}
      <span class="yz-hold-tag ${isHeld ? "active" : "idle"}">${isHeld ? "GIỮ" : rollsUsed === 0 ? "—" : "Giữ?"}</span>
    `;
    if (canToggle) {
      btn.addEventListener("click", () => toggleHold(idx));
    }
    diceTrayEl.appendChild(btn);
  });

  rollingMask = [false, false, false, false, false];
}

function renderScorecard() {
  const isDual = gameMode === "bot" || isOnlineMode();
  const myIdx = isOnlineMode() ? getMySeatIdx() : 0;
  const oppIdx = myIdx === 0 ? 1 : 0;

  botColHeaderEl.hidden = !isDual;
  botColHeaderEl.textContent = isOnlineMode() ? "Đối thủ" : "Bot";
  botSummaryCardEl.hidden = !isDual;
  if (botSummaryLabelEl) {
    botSummaryLabelEl.textContent = isOnlineMode() ? "Điểm đối thủ" : "Điểm Bot";
  }
  scoreSummaryGridEl.className = isDual ? "grid grid-cols-2 gap-3" : "grid grid-cols-1 gap-3";

  const pTotals = calcTotals(scores[myIdx]);
  const bTotals = calcTotals(scores[oppIdx]);
  playerTotalCardEl.textContent = String(pTotals.total);
  playerUpperCardEl.textContent = String(pTotals.upper);
  botTotalCardEl.textContent = String(bTotals.total);
  botUpperCardEl.textContent = String(bTotals.upper);

  const canHumanScore =
    !gameOver &&
    !botBusy &&
    rollsUsed > 0 &&
    (isOnlineMode() ? isMyOnlineTurn() : currentPlayer === 0);
  const rows = [];

  rows.push(`<tr class="yz-section-row"><td colspan="${isDual ? 4 : 3}">Phần trên (Upper Section) • Đạt ≥ 63 thưởng +35</td></tr>`);
  for (const c of CATEGORIES.filter((x) => x.section === "upper")) {
    rows.push(renderCategoryRow(c, canHumanScore, isDual, myIdx, oppIdx));
  }

  rows.push(`
    <tr class="yz-summary-row border-t border-gold/30">
      <td class="py-2.5 px-3 sm:px-4 text-dark-on-surface">Tổng phần trên</td>
      <td class="py-2.5 px-2 text-dark-on-surface-variant text-xs hidden sm:table-cell">Mục tiêu 63</td>
      <td class="py-2.5 px-3 text-center font-mono text-gold">${pTotals.upper} / 63</td>
      ${isDual ? `<td class="py-2.5 px-3 text-center font-mono text-rose-300">${bTotals.upper} / 63</td>` : ""}
    </tr>
    <tr class="yz-summary-row">
      <td class="py-2.5 px-3 sm:px-4 text-emerald-300">Thưởng phần trên</td>
      <td class="py-2.5 px-2 text-dark-on-surface-variant text-xs hidden sm:table-cell">+35 nếu ≥ 63</td>
      <td class="py-2.5 px-3 text-center font-mono ${pTotals.bonus > 0 ? "text-emerald-300" : "text-dark-on-surface-variant"}">+${pTotals.bonus}</td>
      ${isDual ? `<td class="py-2.5 px-3 text-center font-mono ${bTotals.bonus > 0 ? "text-emerald-300" : "text-dark-on-surface-variant"}">+${bTotals.bonus}</td>` : ""}
    </tr>
  `);

  rows.push(`<tr class="yz-section-row"><td colspan="${isDual ? 4 : 3}">Phần dưới (Lower Section)</td></tr>`);
  for (const c of CATEGORIES.filter((x) => x.section === "lower")) {
    rows.push(renderCategoryRow(c, canHumanScore, isDual, myIdx, oppIdx));
  }

  rows.push(`
    <tr class="yz-summary-row border-t border-gold/30">
      <td class="py-2.5 px-3 sm:px-4 text-dark-on-surface">Tổng phần dưới</td>
      <td class="py-2.5 px-2 text-dark-on-surface-variant text-xs hidden sm:table-cell">7 hạng mục</td>
      <td class="py-2.5 px-3 text-center font-mono text-gold">${pTotals.lower}</td>
      ${isDual ? `<td class="py-2.5 px-3 text-center font-mono text-rose-300">${bTotals.lower}</td>` : ""}
    </tr>
    <tr class="yz-total-row border-t-2 border-gold/50 text-sm sm:text-base">
      <td class="py-3 px-3 sm:px-4">TỔNG ĐIỂM</td>
      <td class="py-3 px-2 text-xs text-amber-200/80 hidden sm:table-cell">Trên + Thưởng + Dưới</td>
      <td class="py-3 px-3 text-center font-mono text-lg">${pTotals.total}</td>
      ${isDual ? `<td class="py-3 px-3 text-center font-mono text-lg text-rose-200">${bTotals.total}</td>` : ""}
    </tr>
  `);

  scorecardBodyEl.innerHTML = rows.join("");

  // Bind click handlers for preview buttons
  scorecardBodyEl.querySelectorAll("[data-score-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const catId = btn.getAttribute("data-score-cat");
      if (catId) commitScore(myIdx, catId);
    });
  });
}

function renderCategoryRow(cat, canHumanScore, isDual, myIdx = 0, oppIdx = 1) {
  const pVal = scores[myIdx][cat.id];
  const bVal = scores[oppIdx][cat.id];

  let pCell = "";
  if (pVal !== null) {
    pCell = `<span class="font-mono font-bold ${pVal === 0 ? "text-dark-on-surface-variant" : "text-dark-on-surface"}">${pVal}</span>`;
  } else if (canHumanScore) {
    const preview = calcCategoryScore(cat.id, dice);
    const isHot =
      (cat.id === "yahtzee" && preview >= 50) ||
      (cat.id === "largeStraight" && preview >= 40) ||
      (cat.id === "smallStraight" && preview >= 30) ||
      (cat.id === "fullHouse" && preview >= 25);
    const cls = preview === 0 ? "zero" : isHot ? "hot" : "";
    pCell = `<button type="button" data-score-cat="${cat.id}" class="yz-score-btn ${cls}" title="Ghi ${preview} điểm vào ${cat.name}">${preview > 0 ? `+${preview}` : "0"}</button>`;
  } else {
    pCell = `<span class="font-mono text-dark-on-surface-variant/45">—</span>`;
  }

  const bCell = isDual
    ? `<td class="py-2 px-3 text-center font-mono ${bVal === null ? "text-dark-on-surface-variant/45" : bVal === 0 ? "text-dark-on-surface-variant" : "text-rose-200 font-bold"}">${bVal === null ? "—" : bVal}</td>`
    : "";

  return `
    <tr class="hover:bg-dark-surface-container-low/60 transition">
      <td class="py-2 px-3 sm:px-4">
        <div class="font-semibold text-dark-on-surface leading-snug">${cat.name}</div>
        <div class="text-[11px] text-dark-on-surface-variant sm:hidden">${cat.desc}</div>
      </td>
      <td class="py-2 px-2 text-xs text-dark-on-surface-variant hidden sm:table-cell">${cat.desc}</td>
      <td class="py-2 px-3 text-center">${pCell}</td>
      ${bCell}
    </tr>
  `;
}

function renderStatus() {
  modeSoloBtn.classList.toggle("active", gameMode === "solo");
  modeBotBtn.classList.toggle("active", gameMode === "bot");
  modeOnlineBtn.classList.toggle("active", gameMode === "online");
  if (aiLevelWrapEl) {
    aiLevelWrapEl.hidden = gameMode !== "bot";
    aiLevelWrapEl.querySelectorAll("[data-ai]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.ai === aiLevel);
    });
  }

  roundLabelEl.textContent = String(Math.min(13, round));
  rollCountLabelEl.textContent = String(rollsUsed);

  const isMyTurn = isOnlineMode() ? isMyOnlineTurn() : currentPlayer === 0;
  const left = Math.max(0, 3 - rollsUsed);
  rollBtn.disabled = gameOver || botBusy || !isMyTurn || left === 0;
  rollBtnLabelEl.textContent =
    rollsUsed === 0
      ? "Đổ xí ngầu (còn 3)"
      : left > 0
        ? `Đổ lại (còn ${left})`
        : "Đã hết 3 lần đổ";

  clearHoldBtn.disabled = gameOver || botBusy || !isMyTurn || rollsUsed === 0 || rollsUsed >= 3 || !held.some(Boolean);
  holdHintEl.textContent =
    rollsUsed === 0
      ? "Bấm Đổ xí ngầu để bắt đầu"
      : rollsUsed >= 3
        ? "Chọn 1 ô điểm bên phải"
        : "Chạm từng viên để giữ / thả";

  if (isOnlineMode() && !online.isReady()) {
    resultBannerEl.hidden = true;
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    turnTitleEl.textContent = "Đang chờ đủ 2 người chơi...";
    turnSubtitleEl.textContent = "Ghép ngẫu nhiên, tạo phòng hoặc nhập mã phòng để bắt đầu.";
    return;
  }

  if (gameOver) {
    resultBannerEl.hidden = false;
    turnDotEl.className = "w-3 h-3 rounded-full bg-gold";
    const myIdx = isOnlineMode() ? getMySeatIdx() : 0;
    const oppIdx = myIdx === 0 ? 1 : 0;
    const pT = calcTotals(scores[myIdx]).total;
    const bT = calcTotals(scores[oppIdx]).total;

    if (gameMode === "solo") {
      turnTitleEl.textContent = "HOÀN THÀNH 13 VÒNG!";
      turnSubtitleEl.textContent = `Tổng điểm của bạn: ${pT} điểm.`;
      resultTitleEl.textContent = `TỔNG ĐIỂM: ${pT}`;
      resultSubtitleEl.textContent =
        pT >= 250
          ? "Xuất sắc! Phong độ đỉnh cao."
          : pT >= 180
            ? "Rất khá! Thử chinh phục mốc 250 điểm nhé."
            : "Đã hoàn thành ván đấu. Chơi lại để phá kỷ lục!";
    } else if (pT > bT) {
      turnTitleEl.textContent = "BẠN CHIẾN THẮNG!";
      turnSubtitleEl.textContent = `Tỉ số: Bạn ${pT} – ${bT} ${isOnlineMode() ? "Đối thủ" : "Bot"}`;
      resultTitleEl.textContent = "BẠN CHIẾN THẮNG!";
      resultSubtitleEl.textContent = `Bạn đạt ${pT} điểm • ${isOnlineMode() ? "Đối thủ" : "Bot"} đạt ${bT} điểm`;
    } else if (bT > pT) {
      const oppLabel = isOnlineMode() ? "ĐỐI THỦ" : "BOT";
      turnTitleEl.textContent = `${oppLabel} CHIẾN THẮNG!`;
      turnSubtitleEl.textContent = `Tỉ số: Bạn ${pT} – ${bT} ${isOnlineMode() ? "Đối thủ" : "Bot"}`;
      resultTitleEl.textContent = `${oppLabel} CHIẾN THẮNG!`;
      resultSubtitleEl.textContent = `Bạn đạt ${pT} điểm • ${isOnlineMode() ? "Đối thủ" : "Bot"} đạt ${bT} điểm`;
    } else {
      turnTitleEl.textContent = "HÒA NHAU!";
      turnSubtitleEl.textContent = `Cả hai cùng đạt ${pT} điểm.`;
      resultTitleEl.textContent = "VÁN ĐẤU HÒA!";
      resultSubtitleEl.textContent = `Cả hai bên cùng đạt ${pT} điểm`;
    }
  } else {
    resultBannerEl.hidden = true;
    if (botBusy) {
      turnDotEl.className = "w-3 h-3 rounded-full bg-rose-400 animate-ping";
      turnTitleEl.textContent = `Vòng ${round} / 13 — Lượt của Bot`;
      turnSubtitleEl.textContent = "Bot đang đổ xí ngầu và chọn hạng mục...";
    } else if (isOnlineMode() && !isMyTurn) {
      turnDotEl.className = "w-3 h-3 rounded-full bg-sky-400 animate-pulse";
      turnTitleEl.textContent = `Vòng ${round} / 13 — Lượt của đối thủ`;
      turnSubtitleEl.textContent = "Vui lòng chờ đối thủ đổ xí ngầu và ghi điểm...";
    } else {
      turnDotEl.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse";
      turnTitleEl.textContent = `Vòng ${round} / 13 — Lượt của bạn`;
      turnSubtitleEl.textContent =
        rollsUsed === 0
          ? "Bấm Đổ xí ngầu để bắt đầu lượt."
          : rollsUsed < 3
            ? "Giữ các mặt đẹp rồi đổ lại, hoặc bấm 1 ô trống để chốt điểm."
            : "Đã hết 3 lần đổ — hãy bấm 1 ô trống để chốt điểm!";
    }
  }
}

function renderAll() {
  renderStatus();
  renderDiceTray();
  renderScorecard();
}

// Event listeners
modeSoloBtn.addEventListener("click", () => startNewGame("solo"));
modeBotBtn.addEventListener("click", () => startNewGame("bot"));
modeOnlineBtn.addEventListener("click", () => startNewGame("online"));
if (aiLevelWrapEl) {
  aiLevelWrapEl.querySelectorAll("[data-ai]").forEach((btn) => {
    btn.addEventListener("click", () => {
      aiLevel = btn.dataset.ai;
      renderStatus();
    });
  });
}
resetBtn.addEventListener("click", () => {
  if (online.isActive()) {
    online.requestRematch();
    return;
  }
  startNewGame(gameMode);
});
resultPlayAgainBtn.addEventListener("click", () => {
  if (online.isActive()) {
    online.requestRematch();
    return;
  }
  startNewGame(gameMode);
});
rollBtn.addEventListener("click", rollAction);
clearHoldBtn.addEventListener("click", clearHolds);

rulesBtn.addEventListener("click", () => {
  rulesModal.hidden = false;
});
closeRulesBtn.addEventListener("click", () => {
  rulesModal.hidden = true;
});
closeRulesFooterBtn.addEventListener("click", () => {
  rulesModal.hidden = true;
});
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) rulesModal.hidden = true;
});

async function init() {
  if (online.autoJoinFromUrl()) {
    gameMode = "online";
    renderAll();
  } else {
    startNewGame("solo");
  }
  try {
    await mountVipShell("lobby");
  } catch {
    // Allow standalone preview even if session API is unavailable
  }
}

init();
