import { mountVipShell } from "/shared/shell.js";
import { dieSvg, rollDice, playDiceRollSound } from "/shared/dice-ui.js";
import { createDiceTray3D } from "/shared/dice-3d.js";
import { haptic, launchConfetti, playSfx, showFxToast } from "/shared/game-fx.js";

// Classic staggered Qwinto layout across 12 columns (0..11)
// Red shifted +2, Yellow shifted +1, Purple shifted +0
// Each row has 9 fillable cells + 1 blocked gap cell.
// 5 full 3-cell columns (cols 2, 3, 7, 8, 9) each contain exactly 1 pentagon bonus cell!
const ROWS = [
  {
    color: "red",
    label: "Đỏ",
    startCol: 2,
    gapCol: 5,
    cols: [2, 3, 4, 6, 7, 8, 9, 10, 11],
    pentagonCols: [3, 7],
  },
  {
    color: "yellow",
    label: "Vàng",
    startCol: 1,
    gapCol: 6,
    cols: [1, 2, 3, 4, 5, 7, 8, 9, 10],
    pentagonCols: [8],
  },
  {
    color: "purple",
    label: "Tím",
    startCol: 0,
    gapCol: 4,
    cols: [0, 1, 2, 3, 5, 6, 7, 8, 9],
    pentagonCols: [2, 9],
  },
];

const BONUS_COLS = [
  { col: 2, row: "purple", idx: 2 },
  { col: 3, row: "red", idx: 1 },
  { col: 7, row: "red", idx: 4 },
  { col: 8, row: "yellow", idx: 6 },
  { col: 9, row: "purple", idx: 8 },
];

const COLORS = ["red", "yellow", "purple"];
const COLOR_LABELS = { red: "Đỏ", yellow: "Vàng", purple: "Tím" };
const MAX_PENALTIES = 4;

const el = {
  modeBotBtn: document.getElementById("modeBotBtn"),
  modeSoloBtn: document.getElementById("modeSoloBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
  resetBtn: document.getElementById("resetBtn"),
  playAgainBannerBtn: document.getElementById("playAgainBannerBtn"),
  statusDot: document.getElementById("statusDot"),
  statusTitle: document.getElementById("statusTitle"),
  statusSubtitle: document.getElementById("statusSubtitle"),
  roundBadge: document.getElementById("roundBadge"),
  sumBadge: document.getElementById("sumBadge"),
  gameOverBanner: document.getElementById("gameOverBanner"),
  gameOverTitle: document.getElementById("gameOverTitle"),
  gameOverSummary: document.getElementById("gameOverSummary"),
  diceTray: document.getElementById("diceTray"),
  rollBtn: document.getElementById("rollBtn"),
  rollBtnLabel: document.getElementById("rollBtnLabel"),
  rerollBtn: document.getElementById("rerollBtn"),
  penaltyBtn: document.getElementById("penaltyBtn"),
  skipFreeBtn: document.getElementById("skipFreeBtn"),
  playerBoard: document.getElementById("playerBoard"),
  playerPenalties: document.getElementById("playerPenalties"),
  playerBreakdown: document.getElementById("playerBreakdown"),
  playerFullRowsBadge: document.getElementById("playerFullRowsBadge"),
  playerScoreBadge: document.getElementById("playerScoreBadge"),
  botSection: document.getElementById("botSection"),
  botBoard: document.getElementById("botBoard"),
  botPenalties: document.getElementById("botPenalties"),
  botBreakdown: document.getElementById("botBreakdown"),
  botFullRowsBadge: document.getElementById("botFullRowsBadge"),
  botScoreBadge: document.getElementById("botScoreBadge"),
  logList: document.getElementById("logList"),
  logCount: document.getElementById("logCount"),
};

let state = createInitialState("bot");
let botTimer = null;

const qwintoDice3dHostEl = document.getElementById("qwintoDice3dHost");
let qwintoTray3d = null;
try {
  qwintoTray3d = createDiceTray3D(qwintoDice3dHostEl, {
    count: 3,
    colors: ["red", "yellow", "purple"],
    values: [3, 4, 5],
  });
  if (!qwintoTray3d && qwintoDice3dHostEl) qwintoDice3dHostEl.hidden = true;
} catch (_) {
  qwintoTray3d = null;
  if (qwintoDice3dHostEl) qwintoDice3dHostEl.hidden = true;
}

function createEmptySheet() {
  return {
    rows: {
      red: Array(9).fill(null),
      yellow: Array(9).fill(null),
      purple: Array(9).fill(null),
    },
    penalties: 0,
    lastPlaced: null,
  };
}

function createInitialState(mode) {
  return {
    mode, // "bot" | "solo"
    round: 1,
    activePlayer: "player", // "player" | "bot"
    phase: "choose", // "choose" | "rolled" | "bot-thinking" | "bot-offer" | "gameover"
    selectedColors: { red: true, yellow: true, purple: true },
    diceValues: { red: 3, yellow: 4, purple: 5 },
    rerolled: false,
    rollingAnim: false,
    player: createEmptySheet(),
    bot: createEmptySheet(),
    logs: [],
  };
}

function getSelectedList() {
  return COLORS.filter((c) => state.selectedColors[c]);
}

function getRolledSum() {
  return getSelectedList().reduce((sum, c) => sum + state.diceValues[c], 0);
}

function getRowDef(color) {
  return ROWS.find((r) => r.color === color);
}

function canPlace(sheet, color, idx, value, allowedColors) {
  if (!allowedColors.includes(color)) return false;
  if (value <= 0) return false;
  const rowArr = sheet.rows[color];
  if (rowArr[idx] !== null) return false;

  // Strictly increasing left to right
  for (let i = 0; i < idx; i++) {
    if (rowArr[i] !== null && rowArr[i] >= value) return false;
  }
  for (let i = idx + 1; i < rowArr.length; i++) {
    if (rowArr[i] !== null && rowArr[i] <= value) return false;
  }

  // No duplicate in same grid column across all rows
  const gridCol = getRowDef(color).cols[idx];
  for (const r of ROWS) {
    const otherIdx = r.cols.indexOf(gridCol);
    if (otherIdx !== -1 && sheet.rows[r.color][otherIdx] === value) {
      return false;
    }
  }
  return true;
}

function getValidMoves(sheet, value, allowedColors) {
  const moves = [];
  for (const r of ROWS) {
    if (!allowedColors.includes(r.color)) continue;
    for (let i = 0; i < 9; i++) {
      if (canPlace(sheet, r.color, i, value, allowedColors)) {
        moves.push({ color: r.color, idx: i, gridCol: r.cols[i] });
      }
    }
  }
  return moves;
}

function isBonusColCompleted(sheet, col) {
  return ROWS.every((r) => {
    const i = r.cols.indexOf(col);
    return i !== -1 && sheet.rows[r.color][i] !== null;
  });
}

function computeScore(sheet) {
  const rowScores = {};
  let rowsTotal = 0;
  let fullRows = 0;

  for (const r of ROWS) {
    const arr = sheet.rows[r.color];
    const filledCount = arr.filter((v) => v !== null).length;
    if (filledCount === 9) {
      fullRows += 1;
      rowScores[r.color] = arr[8];
    } else {
      rowScores[r.color] = filledCount;
    }
    rowsTotal += rowScores[r.color];
  }

  let bonusTotal = 0;
  let bonusCount = 0;
  for (const b of BONUS_COLS) {
    if (isBonusColCompleted(sheet, b.col)) {
      const val = sheet.rows[b.row][b.idx];
      if (val !== null) {
        bonusTotal += val;
        bonusCount += 1;
      }
    }
  }

  const penaltyTotal = sheet.penalties * 5;
  const total = rowsTotal + bonusTotal - penaltyTotal;

  return { rowScores, rowsTotal, bonusTotal, bonusCount, penaltyTotal, fullRows, total };
}

function checkGameOver() {
  const pScore = computeScore(state.player);
  const bScore = computeScore(state.bot);
  const pEnded = pScore.fullRows >= 2 || state.player.penalties >= MAX_PENALTIES;
  const bEnded =
    state.mode === "bot" && (bScore.fullRows >= 2 || state.bot.penalties >= MAX_PENALTIES);

  if (pEnded || bEnded) {
    state.phase = "gameover";
    playSfx("win");
    launchConfetti({ count: 90 });
    if (state.mode === "solo") {
      el.gameOverTitle.textContent =
        state.player.penalties >= MAX_PENALTIES
          ? "Kết thúc — Bạn đã nhận 4 lỗi phạt!"
          : "Xuất sắc — Bạn hoàn thành 2 hàng!";
      el.gameOverSummary.textContent = `Tổng điểm cuối cùng: ${pScore.total} điểm (Hàng: +${pScore.rowsTotal}, Ngũ giác: +${pScore.bonusTotal}, Phạt: -${pScore.penaltyTotal}).`;
    } else {
      let verdict = "Hòa nhau!";
      if (pScore.total > bScore.total) verdict = "Chúc mừng — Bạn chiến thắng!";
      else if (pScore.total < bScore.total) verdict = "Bot chiến thắng ván này!";
      el.gameOverTitle.textContent = verdict;
      el.gameOverSummary.textContent = `Bạn: ${pScore.total} điểm (đủ ${pScore.fullRows} hàng, ${state.player.penalties} lỗi) — Bot: ${bScore.total} điểm (đủ ${bScore.fullRows} hàng, ${state.bot.penalties} lỗi).`;
    }
    return true;
  }
  return false;
}

function addLog(text, tone = "normal") {
  state.logs.unshift({ text, tone, round: state.round });
  if (state.logs.length > 60) state.logs.pop();
}

function chooseBotDice() {
  // Prefer rolling 2 or 3 dice depending on remaining empty slots and desired range
  const filled = COLORS.reduce(
    (acc, c) => acc + state.bot.rows[c].filter((v) => v !== null).length,
    0
  );
  const openByColor = COLORS.map((c) => ({
    color: c,
    open: state.bot.rows[c].filter((v) => v === null).length,
  })).filter((x) => x.open > 0);

  if (openByColor.length === 0) return { red: true, yellow: true, purple: true };

  // Roll 1 die only early game or if we need small numbers
  const needSmall = openByColor.some((x) => {
    const arr = state.bot.rows[x.color];
    const firstFilled = arr.findIndex((v) => v !== null);
    return firstFilled > 0 && arr[firstFilled] <= 6;
  });

  const choice = { red: false, yellow: false, purple: false };
  if (needSmall && Math.random() < 0.45) {
    choice[openByColor[0].color] = true;
    return choice;
  }

  const count = filled < 10 ? 2 + (Math.random() < 0.45 ? 1 : 0) : 3;
  const shuffled = [...COLORS].sort((a, b) => {
    const oa = state.bot.rows[a].filter((v) => v === null).length;
    const ob = state.bot.rows[b].filter((v) => v === null).length;
    return ob - oa + (Math.random() - 0.5);
  });
  for (let i = 0; i < Math.min(count, shuffled.length); i++) {
    choice[shuffled[i]] = true;
  }
  return choice;
}

function evaluateBotMove(sheet, color, idx, value) {
  // Target linear distribution from 2 (idx 0) to 17 (idx 8)
  const target = 2 + idx * 1.9;
  const diffPenalty = Math.abs(value - target) * 2.2;

  const rowDef = getRowDef(color);
  const isPentagon = rowDef.pentagonCols.includes(rowDef.cols[idx]);
  let score = 20 - diffPenalty;

  // Strongly prefer pentagon cells when value is decent
  if (isPentagon) score += 6 + value * 0.4;

  // Prefer keeping room next to neighbors
  const rowArr = sheet.rows[color];
  for (let i = idx - 1; i >= 0; i--) {
    if (rowArr[i] !== null) {
      const gap = value - rowArr[i];
      if (gap === 1) score += 3;
      else if (gap >= 5 && idx - i === 1) score -= 5;
      break;
    }
  }
  for (let i = idx + 1; i < 9; i++) {
    if (rowArr[i] !== null) {
      const gap = rowArr[i] - value;
      if (gap === 1) score += 3;
      else if (gap >= 5 && i - idx === 1) score -= 5;
      break;
    }
  }

  // Bonus for almost completing a row
  const filledCount = rowArr.filter((v) => v !== null).length;
  score += filledCount * 1.1;

  // Bonus for progressing a pentagon column
  const col = rowDef.cols[idx];
  if (BONUS_COLS.some((b) => b.col === col)) {
    const othersFilled = ROWS.filter((r) => r.color !== color).filter((r) => {
      const i = r.cols.indexOf(col);
      return i !== -1 && sheet.rows[r.color][i] !== null;
    }).length;
    score += othersFilled * 4;
  }

  return score;
}

function getBestBotMove(sheet, value, allowedColors) {
  const moves = getValidMoves(sheet, value, allowedColors);
  if (moves.length === 0) return null;
  let best = moves[0];
  let bestScore = evaluateBotMove(sheet, best.color, best.idx, value);
  for (let i = 1; i < moves.length; i++) {
    const sc = evaluateBotMove(sheet, moves[i].color, moves[i].idx, value);
    if (sc > bestScore) {
      bestScore = sc;
      best = moves[i];
    }
  }
  return { move: best, score: bestScore };
}

function rollSelectedDice() {
  const selected = getSelectedList();
  const vals = rollDice(selected.length);
  selected.forEach((c, i) => {
    state.diceValues[c] = vals[i];
  });
  qwintoTray3d?.rollTo(COLORS.map((c) => state.diceValues[c]));
  playSfx("roll");
  haptic(18);
  state.rollingAnim = true;
  renderDiceTray();
  setTimeout(() => {
    state.rollingAnim = false;
    renderDiceTray();
  }, 440);
}

function advanceTurn() {
  if (checkGameOver()) {
    render();
    return;
  }

  state.rerolled = false;

  if (state.mode === "solo") {
    state.round += 1;
    state.activePlayer = "player";
    state.phase = "choose";
    render();
    return;
  }

  if (state.activePlayer === "player") {
    state.activePlayer = "bot";
    state.phase = "bot-thinking";
    render();
    runBotTurn();
  } else {
    state.round += 1;
    state.activePlayer = "player";
    state.phase = "choose";
    render();
  }
}

function runBotTurn() {
  clearTimeout(botTimer);
  botTimer = setTimeout(() => {
    if (state.phase === "gameover") return;

    state.selectedColors = chooseBotDice();
    rollSelectedDice();

    const selected = getSelectedList();
    let sum = getRolledSum();
    let best = getBestBotMove(state.bot, sum, selected);

    // Bot rerolls once if no valid move or score is weak
    if (!best || best.score < 9) {
      state.rerolled = true;
      botTimer = setTimeout(() => {
        if (state.phase === "gameover") return;
        rollSelectedDice();
        sum = getRolledSum();
        best = getBestBotMove(state.bot, sum, selected);
        finalizeBotMove(sum, selected, best, true);
      }, 650);
    } else {
      botTimer = setTimeout(() => {
        if (state.phase === "gameover") return;
        finalizeBotMove(sum, selected, best, false);
      }, 650);
    }
  }, 550);
}

function finalizeBotMove(sum, selected, best, didReroll) {
  const colorsText = selected.map((c) => COLOR_LABELS[c]).join("+");
  const rerollTag = didReroll ? " (đã tung lại)" : "";

  if (best && best.move) {
    state.bot.rows[best.move.color][best.move.idx] = sum;
    state.bot.lastPlaced = { color: best.move.color, idx: best.move.idx };
    if (state.bot.rows[best.move.color].every((v) => v !== null)) {
      playSfx("capture");
      showFxToast(`Bot hoàn thành hàng ${COLOR_LABELS[best.move.color]}! 🔒`, "gold");
    } else {
      playSfx("place");
    }
    addLog(
      `Bot tung [${colorsText}] = ${sum}${rerollTag} → điền vào hàng ${COLOR_LABELS[best.move.color]} (cột ${best.move.gridCol + 1}).`,
      "bot"
    );
  } else {
    state.bot.penalties += 1;
    state.bot.lastPlaced = null;
    playSfx("capture");
    showFxToast("Bot chịu 1 lỗi phạt (−5đ)", "rose");
    addLog(
      `Bot tung [${colorsText}] = ${sum}${rerollTag} → không điền được, chịu 1 lỗi phạt (-5đ).`,
      "penalty"
    );
  }

  if (checkGameOver()) {
    render();
    return;
  }

  // Non-active human player gets free option to place or skip!
  const playerValid = getValidMoves(state.player, sum, selected);
  if (playerValid.length > 0) {
    state.phase = "bot-offer";
    render();
  } else {
    addLog(`Bạn không có ô hợp lệ cho tổng ${sum} từ lượt của Bot (không bị phạt).`, "muted");
    advanceTurn();
  }
}

function handleToggleDie(color) {
  if (state.phase !== "choose" || state.activePlayer !== "player") return;
  const currently = state.selectedColors[color];
  if (currently && getSelectedList().length === 1) return; // Must keep at least 1
  state.selectedColors[color] = !currently;
  renderDiceTray();
}

function handleRoll() {
  if (state.phase !== "choose" || state.activePlayer !== "player") return;
  rollSelectedDice();
  state.phase = "rolled";
  const selected = getSelectedList();
  const sum = getRolledSum();
  const colorsText = selected.map((c) => COLOR_LABELS[c]).join("+");
  addLog(`Bạn tung [${colorsText}] = ${sum}.`, "player");
  render();
}

function handleReroll() {
  if (state.phase !== "rolled" || state.activePlayer !== "player" || state.rerolled) return;
  state.rerolled = true;
  rollSelectedDice();
  const selected = getSelectedList();
  const sum = getRolledSum();
  const colorsText = selected.map((c) => COLOR_LABELS[c]).join("+");
  addLog(`Bạn tung lại [${colorsText}] = ${sum}.`, "player");
  render();
}

function handlePlayerCellClick(color, idx) {
  if (state.phase !== "rolled" && state.phase !== "bot-offer") return;
  const selected = getSelectedList();
  const sum = getRolledSum();
  if (!canPlace(state.player, color, idx, sum, selected)) return;

  state.player.rows[color][idx] = sum;
  state.player.lastPlaced = { color, idx };
  if (state.player.rows[color].every((v) => v !== null)) {
    playSfx("capture");
    showFxToast(`Hoàn thành hàng ${COLOR_LABELS[color]}! 🔒`, "gold");
  } else {
    playSfx("place");
    haptic(10);
  }
  const colNum = getRowDef(color).cols[idx] + 1;

  if (state.phase === "rolled") {
    addLog(`Bạn điền ${sum} vào hàng ${COLOR_LABELS[color]} (cột ${colNum}).`, "player");

    // Bot may optionally write as non-active player (free!)
    if (state.mode === "bot" && !checkGameOver()) {
      const botBest = getBestBotMove(state.bot, sum, selected);
      if (botBest && botBest.score >= 12) {
        state.bot.rows[botBest.move.color][botBest.move.idx] = sum;
        state.bot.lastPlaced = { color: botBest.move.color, idx: botBest.move.idx };
        addLog(
          `Bot cũng tận dụng số ${sum} → điền vào hàng ${COLOR_LABELS[botBest.move.color]} (cột ${botBest.move.gridCol + 1}).`,
          "bot"
        );
      }
    }
  } else {
    addLog(`Bạn tận dụng tổng ${sum} từ Bot → điền vào hàng ${COLOR_LABELS[color]} (cột ${colNum}).`, "player");
  }

  advanceTurn();
}

function handlePenalty() {
  if (state.phase !== "rolled" || state.activePlayer !== "player") return;
  state.player.penalties += 1;
  state.player.lastPlaced = null;
  playSfx("capture");
  showFxToast("Bạn chịu 1 lỗi phạt (−5đ)", "rose");
  addLog(`Bạn chọn chịu 1 lỗi phạt (-5đ).`, "penalty");
  advanceTurn();
}

function handleSkipFree() {
  if (state.phase !== "bot-offer") return;
  addLog(`Bạn bỏ qua lượt điền phụ (không bị phạt).`, "muted");
  advanceTurn();
}

function renderDiceTray() {
  const canToggle = state.phase === "choose" && state.activePlayer === "player";
  el.diceTray.innerHTML = COLORS.map((color) => {
    const selected = state.selectedColors[color];
    const val = state.diceValues[color];
    const cls = [
      "die-choice-btn",
      selected ? "selected" : "",
      state.rollingAnim && selected ? "rolling" : "",
    ]
      .filter(Boolean)
      .join(" ");

    return `
      <button type="button" data-die="${color}" class="${cls}" ${canToggle ? "" : "disabled"} aria-label="Xí ngầu ${COLOR_LABELS[color]}">
        ${dieSvg(val, { theme: color, size: 58, selected })}
        <span class="block text-center text-[11px] font-bold mt-1 ${selected ? "text-gold" : "text-dark-on-surface-variant"}">
          ${COLOR_LABELS[color]}
        </span>
      </button>
    `;
  }).join("");

  el.diceTray.querySelectorAll("[data-die]").forEach((btn) => {
    btn.addEventListener("click", () => handleToggleDie(btn.dataset.die));
  });
}

function renderSheet(boardEl, penaltiesEl, breakdownEl, fullRowsEl, scoreEl, sheet, interactive) {
  const selected = getSelectedList();
  const sum = getRolledSum();
  const score = computeScore(sheet);
  const validSet = new Set();

  if (interactive && (state.phase === "rolled" || state.phase === "bot-offer")) {
    for (const m of getValidMoves(sheet, sum, selected)) {
      validSet.add(`${m.color}:${m.idx}`);
    }
  }

  let html = "";
  for (const r of ROWS) {
    const rowArr = sheet.rows[r.color];
    const isRowFull = rowArr.every((v) => v !== null);
    for (let col = 0; col < 12; col++) {
      if (col === r.gapCol) {
        html += `<div class="q-gap" title="Ô khóa">✕</div>`;
        continue;
      }
      const idx = r.cols.indexOf(col);
      if (idx === -1) {
        html += `<div class="q-spacer"></div>`;
        continue;
      }
      const val = rowArr[idx];
      const isPentagon = r.pentagonCols.includes(col);
      const isValid = validSet.has(`${r.color}:${idx}`);
      const isLast =
        sheet.lastPlaced && sheet.lastPlaced.color === r.color && sheet.lastPlaced.idx === idx;
      const colDone = isPentagon && isBonusColCompleted(sheet, col);

      const cellClasses = [
        "q-cell",
        `q-cell-${r.color}`,
        val !== null ? "filled" : "",
        isPentagon ? "pentagon" : "",
        isValid ? "valid" : "",
        isLast ? "last-placed" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const cellHtml = interactive
        ? `<button type="button" data-cell="${r.color}:${idx}" class="${cellClasses}" ${
            isValid ? "" : "disabled"
          } title="Hàng ${r.label} • Cột ${col + 1}${isPentagon ? " • Ô ngũ giác thưởng" : ""}">${
            val !== null ? val : ""
          }</button>`
        : `<div class="${cellClasses}">${val !== null ? val : ""}</div>`;

      if (isPentagon) {
        html += `<div class="q-pentagon-wrap ${colDone ? "completed" : ""} ${isValid ? "valid" : ""}">
          <span class="q-pentagon-star">★</span>
          ${cellHtml}
        </div>`;
      } else {
        html += cellHtml;
      }
    }

    html += `<div class="q-row-score ${isRowFull ? "full" : ""}" title="${
      isRowFull ? "Hàng hoàn thành: lấy ô ngoài cùng bên phải" : "1đ / ô đã điền"
    }">
      <span>${score.rowScores[r.color]}</span>
      <span class="text-[9px] text-dark-on-surface-variant font-semibold">${isRowFull ? "ĐỦ" : "đ"}</span>
    </div>`;
  }

  boardEl.innerHTML = html;

  if (interactive) {
    boardEl.querySelectorAll("[data-cell]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [color, idxStr] = btn.dataset.cell.split(":");
        handlePlayerCellClick(color, Number(idxStr));
      });
    });
  }

  // Penalties
  penaltiesEl.innerHTML = Array.from({ length: MAX_PENALTIES }, (_, i) => {
    const marked = i < sheet.penalties;
    return `<div class="penalty-slot ${marked ? "marked" : ""}">${marked ? "✕" : ""}</div>`;
  }).join("");

  fullRowsEl.textContent = `Hàng đủ: ${score.fullRows}/2`;
  scoreEl.textContent = `Tổng điểm: ${score.total}`;
  breakdownEl.innerHTML = `
    <span>Hàng: <strong class="text-dark-on-surface">+${score.rowsTotal}</strong></span>
    <span>Ngũ giác (${score.bonusCount}/5): <strong class="text-amber-300">+${score.bonusTotal}</strong></span>
    <span>Phạt: <strong class="text-dark-error">-${score.penaltyTotal}</strong></span>
  `;
}

function renderLogs() {
  el.logCount.textContent = `${state.logs.length} dòng`;
  if (state.logs.length === 0) {
    el.logList.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Hãy chọn xí ngầu và bắt đầu tung!</div>`;
    return;
  }

  el.logList.innerHTML = state.logs
    .map((item) => {
      let cls = "border-gold/20 bg-dark-surface-container-low text-dark-on-surface-variant";
      if (item.tone === "player") cls = "border-emerald-500/35 bg-emerald-950/35 text-emerald-100";
      if (item.tone === "bot") cls = "border-amber-400/35 bg-amber-950/30 text-amber-100";
      if (item.tone === "penalty") cls = "border-tai/45 bg-tai/15 text-dark-error";
      return `<div class="px-3 py-2 rounded-xl border ${cls} leading-relaxed">
        <span class="font-mono text-[10px] opacity-70 mr-1.5">[L${item.round}]</span>${item.text}
      </div>`;
    })
    .join("");
}

function renderStatusAndControls() {
  const sum = getRolledSum();
  const selected = getSelectedList();
  el.roundBadge.textContent = `Lượt ${state.round}`;
  el.sumBadge.textContent =
    state.phase === "choose" ? "Tổng: —" : `Tổng: ${sum}`;

  el.rollBtn.hidden = true;
  el.rerollBtn.hidden = true;
  el.penaltyBtn.hidden = true;
  el.skipFreeBtn.hidden = true;
  el.gameOverBanner.hidden = state.phase !== "gameover";

  if (state.phase === "choose") {
    el.statusDot.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse shrink-0";
    el.statusTitle.textContent = "Lượt của bạn — Chọn xí ngầu";
    el.statusSubtitle.textContent = `Đang chọn ${selected.length} viên (${selected
      .map((c) => COLOR_LABELS[c])
      .join(", ")}). Bấm Tung xí ngầu để bắt đầu.`;
    el.rollBtn.hidden = false;
  } else if (state.phase === "rolled") {
    const valid = getValidMoves(state.player, sum, selected);
    el.statusDot.className = "w-3 h-3 rounded-full bg-gold animate-pulse shrink-0";
    el.statusTitle.textContent = `Tổng ${sum} — Chọn 1 ô sáng để điền`;
    el.statusSubtitle.textContent =
      valid.length > 0
        ? `Có ${valid.length} ô hợp lệ. ${
            state.rerolled ? "Bạn đã dùng quyền tung lại." : "Có thể tung lại toàn bộ 1 lần."
          }`
        : `Không còn ô hợp lệ cho tổng ${sum}. ${
            state.rerolled ? "Hãy chịu 1 lỗi phạt (-5đ)." : "Hãy tung lại hoặc chịu phạt."
          }`;
    el.rerollBtn.hidden = state.rerolled;
    el.penaltyBtn.hidden = false;
  } else if (state.phase === "bot-thinking") {
    el.statusDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse shrink-0";
    el.statusTitle.textContent = "Đang đến lượt của Bot...";
    el.statusSubtitle.textContent = "Bot đang chọn xí ngầu và tính toán nước đi.";
  } else if (state.phase === "bot-offer") {
    const valid = getValidMoves(state.player, sum, selected);
    el.statusDot.className = "w-3 h-3 rounded-full bg-sky-400 animate-pulse shrink-0";
    el.statusTitle.textContent = `Lượt phụ — Có thể điền tổng ${sum} từ Bot`;
    el.statusSubtitle.textContent = `Bạn có ${valid.length} ô hợp lệ, hoặc bấm Bỏ qua miễn phí (không bị phạt).`;
    el.skipFreeBtn.hidden = false;
  } else if (state.phase === "gameover") {
    el.statusDot.className = "w-3 h-3 rounded-full bg-amber-300 shrink-0";
    el.statusTitle.textContent = "Ván đấu đã kết thúc";
    el.statusSubtitle.textContent = "Bấm Chơi lại để bắt đầu ván mới.";
  }
}

function render() {
  el.modeBotBtn.classList.toggle("active", state.mode === "bot");
  el.modeSoloBtn.classList.toggle("active", state.mode === "solo");
  el.botSection.hidden = state.mode !== "bot";

  renderDiceTray();
  renderStatusAndControls();
  renderSheet(
    el.playerBoard,
    el.playerPenalties,
    el.playerBreakdown,
    el.playerFullRowsBadge,
    el.playerScoreBadge,
    state.player,
    true
  );
  if (state.mode === "bot") {
    renderSheet(
      el.botBoard,
      el.botPenalties,
      el.botBreakdown,
      el.botFullRowsBadge,
      el.botScoreBadge,
      state.bot,
      false
    );
  }
  renderLogs();
}

function resetGame(mode = state.mode) {
  clearTimeout(botTimer);
  state = createInitialState(mode);
  render();
}

function bindEvents() {
  el.modeBotBtn.addEventListener("click", () => resetGame("bot"));
  el.modeSoloBtn.addEventListener("click", () => resetGame("solo"));
  el.resetBtn.addEventListener("click", () => resetGame(state.mode));
  el.playAgainBannerBtn.addEventListener("click", () => resetGame(state.mode));
  el.rollBtn.addEventListener("click", handleRoll);
  el.rerollBtn.addEventListener("click", handleReroll);
  el.penaltyBtn.addEventListener("click", handlePenalty);
  el.skipFreeBtn.addEventListener("click", handleSkipFree);

  const openRules = () => { el.rulesModal.hidden = false; };
  const closeRules = () => { el.rulesModal.hidden = true; };
  el.rulesBtn.addEventListener("click", openRules);
  el.closeRulesBtn.addEventListener("click", closeRules);
  el.closeRulesFooterBtn.addEventListener("click", closeRules);
  el.rulesModal.addEventListener("click", (e) => {
    if (e.target === el.rulesModal) closeRules();
  });
}

(async function init() {
  bindEvents();
  render();
  await mountVipShell("lobby");
})();
