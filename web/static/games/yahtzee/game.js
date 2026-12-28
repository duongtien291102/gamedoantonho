import { mountVipShell } from "/shared/shell.js";
import { dieSvg, playDiceRollSound, rollDie, rollDice } from "/shared/dice-ui.js";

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
const botTotalCardEl = document.getElementById("botTotalCard");
const botUpperCardEl = document.getElementById("botUpperCard");
const botColHeaderEl = document.getElementById("botColHeader");
const actionLogEl = document.getElementById("actionLog");
const scorecardBodyEl = document.getElementById("scorecardBody");

let gameMode = "solo"; // "solo" | "bot"
let scores = [createEmptyScores(), createEmptyScores()]; // [player, bot]
let currentPlayer = 0; // 0 = player, 1 = bot
let round = 1;
let dice = [1, 2, 3, 4, 5];
let held = [false, false, false, false, false];
let rollsUsed = 0;
let rollingMask = [false, false, false, false, false];
let gameOver = false;
let botBusy = false;
let botTimer = null;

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
  setActionLog(`Bắt đầu ván mới! Bấm <strong class="text-dark-on-surface">Đổ xí ngầu</strong> để thực hiện lượt đầu tiên.`);
  renderAll();
}

function rollAction() {
  if (gameOver || botBusy) return;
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
  playDiceRollSound();

  const left = 3 - rollsUsed;
  setActionLog(
    left > 0
      ? `Lần đổ <strong>${rollsUsed}/3</strong>: <strong>[${dice.join(" - ")}]</strong>. Giữ mặt đẹp rồi đổ tiếp hoặc chọn ô để ghi điểm.`
      : `Đã hết lượt đổ (<strong>3/3</strong>): <strong>[${dice.join(" - ")}]</strong>. Hãy chọn 1 hạng mục trống để chốt điểm!`
  );
  renderAll();
}

function toggleHold(index) {
  if (gameOver || botBusy) return;
  if (gameMode === "bot" && currentPlayer === 1) return;
  if (rollsUsed === 0 || rollsUsed >= 3) return;
  held[index] = !held[index];
  renderAll();
}

function clearHolds() {
  if (gameOver || botBusy || rollsUsed === 0) return;
  held = [false, false, false, false, false];
  renderAll();
}

function commitScore(playerIdx, catId) {
  if (gameOver) return;
  if (playerIdx !== currentPlayer) return;
  if (rollsUsed === 0) return;
  if (scores[playerIdx][catId] !== null) return;

  const pts = calcCategoryScore(catId, dice);
  scores[playerIdx][catId] = pts;
  const cat = CATEGORIES.find((c) => c.id === catId);

  const actor = playerIdx === 0 ? "Bạn" : "Bot";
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

  // Bot mode
  if (countFilled(scores[0]) >= 13 && countFilled(scores[1]) >= 13) {
    finishGame();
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
  renderAll();
}

function chooseBotHolds(vals) {
  const counts = getCounts(vals);
  const freq = counts.slice(1);
  const maxFreq = Math.max(...freq);

  // If Yahtzee, Full House, or Large Straight, hold all
  if (
    maxFreq === 5 ||
    (freq.includes(3) && freq.includes(2)) ||
    hasConsecutive(vals, 5)
  ) {
    return [true, true, true, true, true];
  }

  // Hold majority matching face if we have >= 2 of a kind (prefer higher face on ties)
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

  // Otherwise hold 4-5-6 or part of small straight
  if (hasConsecutive(vals, 4)) {
    const keep = new Set();
    const sorted = Array.from(new Set(vals)).sort((a, b) => a - b);
    for (let i = 0; i <= sorted.length - 4; i++) {
      if (
        sorted[i + 1] === sorted[i] + 1 &&
        sorted[i + 2] === sorted[i] + 2 &&
        sorted[i + 3] === sorted[i] + 3
      ) {
        keep.add(sorted[i]);
        keep.add(sorted[i + 1]);
        keep.add(sorted[i + 2]);
        keep.add(sorted[i + 3]);
      }
    }
    const used = new Set();
    return vals.map((v) => {
      if (keep.has(v) && !used.has(v)) {
        used.add(v);
        return true;
      }
      return false;
    });
  }

  // Hold 5s or 6s
  return vals.map((v) => v >= 5);
}

function chooseBotCategory(vals) {
  let bestCat = null;
  let bestValue = -Infinity;
  const botScoreMap = scores[1];

  for (const c of CATEGORIES) {
    if (botScoreMap[c.id] !== null) continue;
    let val = calcCategoryScore(c.id, vals);

    // Slight preference to save Chance when score is low or better option exists
    if (c.id === "chance") val -= 4;
    // Slight preference to take guaranteed high-value combos
    if (c.id === "yahtzee" && val === 50) val += 25;
    if (c.id === "largeStraight" && val === 40) val += 10;
    if (c.id === "fullHouse" && val === 25) val += 5;
    // When forced to score 0, sacrifice Yahtzee/Large Straight/Ones first
    if (val === 0) {
      if (c.id === "yahtzee") val = -0.1;
      else if (c.id === "ones") val = -0.2;
      else if (c.id === "fourKind") val = -0.3;
      else val = -1;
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
  const canToggle = !gameOver && !botBusy && rollsUsed > 0 && rollsUsed < 3 && currentPlayer === 0;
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

    const theme = rollsUsed === 0 ? "dark" : isHeld ? "gold" : currentPlayer === 1 ? "red" : "white";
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
  const isBotMode = gameMode === "bot";
  botColHeaderEl.hidden = !isBotMode;
  botSummaryCardEl.hidden = !isBotMode;
  scoreSummaryGridEl.className = isBotMode ? "grid grid-cols-2 gap-3" : "grid grid-cols-1 gap-3";

  const pTotals = calcTotals(scores[0]);
  const bTotals = calcTotals(scores[1]);
  playerTotalCardEl.textContent = String(pTotals.total);
  playerUpperCardEl.textContent = String(pTotals.upper);
  botTotalCardEl.textContent = String(bTotals.total);
  botUpperCardEl.textContent = String(bTotals.upper);

  const canHumanScore = !gameOver && !botBusy && currentPlayer === 0 && rollsUsed > 0;
  const rows = [];

  rows.push(`<tr class="yz-section-row"><td colspan="${isBotMode ? 4 : 3}">Phần trên (Upper Section) • Đạt ≥ 63 thưởng +35</td></tr>`);
  for (const c of CATEGORIES.filter((x) => x.section === "upper")) {
    rows.push(renderCategoryRow(c, canHumanScore, isBotMode));
  }

  rows.push(`
    <tr class="yz-summary-row border-t border-gold/30">
      <td class="py-2.5 px-3 sm:px-4 text-dark-on-surface">Tổng phần trên</td>
      <td class="py-2.5 px-2 text-dark-on-surface-variant text-xs hidden sm:table-cell">Mục tiêu 63</td>
      <td class="py-2.5 px-3 text-center font-mono text-gold">${pTotals.upper} / 63</td>
      ${isBotMode ? `<td class="py-2.5 px-3 text-center font-mono text-rose-300">${bTotals.upper} / 63</td>` : ""}
    </tr>
    <tr class="yz-summary-row">
      <td class="py-2.5 px-3 sm:px-4 text-emerald-300">Thưởng phần trên</td>
      <td class="py-2.5 px-2 text-dark-on-surface-variant text-xs hidden sm:table-cell">+35 nếu ≥ 63</td>
      <td class="py-2.5 px-3 text-center font-mono ${pTotals.bonus > 0 ? "text-emerald-300" : "text-dark-on-surface-variant"}">+${pTotals.bonus}</td>
      ${isBotMode ? `<td class="py-2.5 px-3 text-center font-mono ${bTotals.bonus > 0 ? "text-emerald-300" : "text-dark-on-surface-variant"}">+${bTotals.bonus}</td>` : ""}
    </tr>
  `);

  rows.push(`<tr class="yz-section-row"><td colspan="${isBotMode ? 4 : 3}">Phần dưới (Lower Section)</td></tr>`);
  for (const c of CATEGORIES.filter((x) => x.section === "lower")) {
    rows.push(renderCategoryRow(c, canHumanScore, isBotMode));
  }

  rows.push(`
    <tr class="yz-summary-row border-t border-gold/30">
      <td class="py-2.5 px-3 sm:px-4 text-dark-on-surface">Tổng phần dưới</td>
      <td class="py-2.5 px-2 text-dark-on-surface-variant text-xs hidden sm:table-cell">7 hạng mục</td>
      <td class="py-2.5 px-3 text-center font-mono text-gold">${pTotals.lower}</td>
      ${isBotMode ? `<td class="py-2.5 px-3 text-center font-mono text-rose-300">${bTotals.lower}</td>` : ""}
    </tr>
    <tr class="yz-total-row border-t-2 border-gold/50 text-sm sm:text-base">
      <td class="py-3 px-3 sm:px-4">TỔNG ĐIỂM</td>
      <td class="py-3 px-2 text-xs text-amber-200/80 hidden sm:table-cell">Trên + Thưởng + Dưới</td>
      <td class="py-3 px-3 text-center font-mono text-lg">${pTotals.total}</td>
      ${isBotMode ? `<td class="py-3 px-3 text-center font-mono text-lg text-rose-200">${bTotals.total}</td>` : ""}
    </tr>
  `);

  scorecardBodyEl.innerHTML = rows.join("");

  // Bind click handlers for preview buttons
  scorecardBodyEl.querySelectorAll("[data-score-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const catId = btn.getAttribute("data-score-cat");
      if (catId) commitScore(0, catId);
    });
  });
}

function renderCategoryRow(cat, canHumanScore, isBotMode) {
  const pVal = scores[0][cat.id];
  const bVal = scores[1][cat.id];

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

  const bCell = isBotMode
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

  roundLabelEl.textContent = String(Math.min(13, round));
  rollCountLabelEl.textContent = String(rollsUsed);

  const left = Math.max(0, 3 - rollsUsed);
  rollBtn.disabled = gameOver || botBusy || currentPlayer !== 0 || left === 0;
  rollBtnLabelEl.textContent =
    rollsUsed === 0
      ? "Đổ xí ngầu (còn 3)"
      : left > 0
        ? `Đổ lại (còn ${left})`
        : "Đã hết 3 lần đổ";

  clearHoldBtn.disabled = gameOver || botBusy || currentPlayer !== 0 || rollsUsed === 0 || rollsUsed >= 3 || !held.some(Boolean);
  holdHintEl.textContent =
    rollsUsed === 0
      ? "Bấm Đổ xí ngầu để bắt đầu"
      : rollsUsed >= 3
        ? "Chọn 1 ô điểm bên phải"
        : "Chạm từng viên để giữ / thả";

  if (gameOver) {
    resultBannerEl.hidden = false;
    turnDotEl.className = "w-3 h-3 rounded-full bg-gold";
    const pT = calcTotals(scores[0]).total;
    const bT = calcTotals(scores[1]).total;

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
      turnSubtitleEl.textContent = `Tỉ số: Bạn ${pT} – ${bT} Bot`;
      resultTitleEl.textContent = "BẠN CHIẾN THẮNG!";
      resultSubtitleEl.textContent = `Bạn đạt ${pT} điểm • Bot đạt ${bT} điểm`;
    } else if (bT > pT) {
      turnTitleEl.textContent = "BOT CHIẾN THẮNG!";
      turnSubtitleEl.textContent = `Tỉ số: Bạn ${pT} – ${bT} Bot`;
      resultTitleEl.textContent = "BOT CHIẾN THẮNG!";
      resultSubtitleEl.textContent = `Bạn đạt ${pT} điểm • Bot đạt ${bT} điểm`;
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
resetBtn.addEventListener("click", () => startNewGame(gameMode));
resultPlayAgainBtn.addEventListener("click", () => startNewGame(gameMode));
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
  startNewGame("solo");
  try {
    await mountVipShell("lobby");
  } catch {
    // Allow standalone preview even if session API is unavailable
  }
}

init();
