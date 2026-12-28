import { mountVipShell } from "/shared/shell.js";
import { dieSvg, playDiceRollSound, rollDie } from "/shared/dice-ui.js";

const modePvpBtn = document.getElementById("modePvpBtn");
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
const currentDieWrapEl = document.getElementById("currentDieWrap");
const rollDieBtn = document.getElementById("rollDieBtn");

const resultBannerEl = document.getElementById("resultBanner");
const resultTitleEl = document.getElementById("resultTitle");
const resultSubtitleEl = document.getElementById("resultSubtitle");

const panelP1El = document.getElementById("panelP1");
const panelP2El = document.getElementById("panelP2");
const p1NameEl = document.getElementById("p1Name");
const p2NameEl = document.getElementById("p2Name");
const p1TurnBadgeEl = document.getElementById("p1TurnBadge");
const p2TurnBadgeEl = document.getElementById("p2TurnBadge");
const p1CountEl = document.getElementById("p1Count");
const p2CountEl = document.getElementById("p2Count");
const p1TotalEl = document.getElementById("p1Total");
const p2TotalEl = document.getElementById("p2Total");
const boardP1El = document.getElementById("boardP1");
const boardP2El = document.getElementById("boardP2");

const moveCountBadgeEl = document.getElementById("moveCountBadge");
const moveLogEl = document.getElementById("moveLog");

let gameMode = "bot"; // "bot" | "pvp"
let boards = [[[], [], []], [[], [], []]];
let currentPlayer = 0; // 0 = P1, 1 = P2/Bot
let currentDie = null;
let winner = null; // null | 0 | 1 | "tie"
let moveHistory = [];
let botTimer = null;
let botBusy = false;
let lastPlaced = null; // { player, col, row }
let lastDestroyed = null; // { player, col }
let spinDieAnim = false;

function getPlayerName(idx) {
  if (gameMode === "bot") {
    return idx === 0 ? "Bạn (Người chơi 1)" : "Bot Hoằng Viễn";
  }
  return idx === 0 ? "Người chơi 1" : "Người chơi 2";
}

function getFreqMap(col) {
  const freq = {};
  for (const v of col) {
    freq[v] = (freq[v] || 0) + 1;
  }
  return freq;
}

function calcColumnScore(col) {
  const freq = getFreqMap(col);
  let total = 0;
  for (const [valStr, count] of Object.entries(freq)) {
    const v = Number(valStr);
    total += v * count * count;
  }
  return total;
}

function calcBoardScore(board) {
  return board.reduce((sum, col) => sum + calcColumnScore(col), 0);
}

function countDice(board) {
  return board.reduce((sum, col) => sum + col.length, 0);
}

function countMatchingInCol(col, value) {
  let n = 0;
  for (const v of col) {
    if (v === value) n++;
  }
  return n;
}

function startNewGame(mode = gameMode) {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  gameMode = mode;
  boards = [[[], [], []], [[], [], []]];
  currentPlayer = 0;
  winner = null;
  moveHistory = [];
  botBusy = false;
  lastPlaced = null;
  lastDestroyed = null;
  currentDie = rollDie();
  spinDieAnim = true;
  renderAll();
}

function rollCurrentDieManual() {
  if (winner !== null || botBusy) return;
  if (gameMode === "bot" && currentPlayer === 1) return;
  currentDie = rollDie();
  spinDieAnim = true;
  playDiceRollSound();
  renderAll();
}

function placeDie(playerIdx, colIdx) {
  if (winner !== null) return false;
  if (playerIdx !== currentPlayer) return false;
  if (currentDie === null) return false;

  const col = boards[playerIdx][colIdx];
  if (col.length >= 3) return false;

  const value = currentDie;
  const oppIdx = playerIdx === 0 ? 1 : 0;
  const oppColBefore = boards[oppIdx][colIdx];
  const oppScoreBefore = calcColumnScore(oppColBefore);

  col.push(value);
  lastPlaced = { player: playerIdx, col: colIdx, row: col.length - 1 };

  const removedCount = countMatchingInCol(oppColBefore, value);
  let removedPoints = 0;
  if (removedCount > 0) {
    boards[oppIdx][colIdx] = oppColBefore.filter((v) => v !== value);
    const oppScoreAfter = calcColumnScore(boards[oppIdx][colIdx]);
    removedPoints = oppScoreBefore - oppScoreAfter;
    lastDestroyed = { player: oppIdx, col: colIdx };
  } else {
    lastDestroyed = null;
  }

  playDiceRollSound();

  moveHistory.unshift({
    turn: moveHistory.length + 1,
    player: playerIdx,
    col: colIdx + 1,
    value,
    removedCount,
    removedPoints,
  });

  // Check end condition
  if (countDice(boards[0]) === 9 || countDice(boards[1]) === 9) {
    const s0 = calcBoardScore(boards[0]);
    const s1 = calcBoardScore(boards[1]);
    if (s0 > s1) winner = 0;
    else if (s1 > s0) winner = 1;
    else winner = "tie";
    currentDie = null;
    botBusy = false;
    renderAll();
    return true;
  }

  // Next turn automatically gets a rolled die
  currentPlayer = oppIdx;
  currentDie = rollDie();
  spinDieAnim = true;
  renderAll();

  maybeScheduleBotTurn();
  return true;
}

function chooseBotColumn(dieVal) {
  const botBoard = boards[1];
  const oppBoard = boards[0];
  let bestCol = -1;
  let bestScore = -Infinity;

  for (let c = 0; c < 3; c++) {
    if (botBoard[c].length >= 3) continue;

    const oldBotColScore = calcColumnScore(botBoard[c]);
    const newBotCol = [...botBoard[c], dieVal];
    const newBotColScore = calcColumnScore(newBotCol);
    const selfGain = newBotColScore - oldBotColScore;

    const oldOppColScore = calcColumnScore(oppBoard[c]);
    const removed = countMatchingInCol(oppBoard[c], dieVal);
    const newOppCol = oppBoard[c].filter((v) => v !== dieVal);
    const oppLoss = removed > 0 ? oldOppColScore - calcColumnScore(newOppCol) : 0;

    // Slight preference to preserve open slots when placing low singles
    const fillPenalty = botBoard[c].length === 2 && selfGain < 8 && oppLoss === 0 ? 3 : 0;
    const heuristic = selfGain + oppLoss * 1.15 - fillPenalty + Math.random() * 0.4;

    if (heuristic > bestScore) {
      bestScore = heuristic;
      bestCol = c;
    }
  }
  return bestCol;
}

function maybeScheduleBotTurn() {
  if (gameMode !== "bot" || winner !== null || currentPlayer !== 1) return;
  botBusy = true;
  renderStatus();

  botTimer = setTimeout(() => {
    botTimer = null;
    if (winner !== null || currentPlayer !== 1) {
      botBusy = false;
      renderAll();
      return;
    }
    const col = chooseBotColumn(currentDie);
    botBusy = false;
    if (col >= 0) {
      placeDie(1, col);
    } else {
      renderAll();
    }
  }, 700);
}

function renderBoard(containerEl, playerIdx) {
  const board = boards[playerIdx];
  const oppIdx = playerIdx === 0 ? 1 : 0;
  const oppBoard = boards[oppIdx];
  const isTurnPlayer = winner === null && currentPlayer === playerIdx;
  const canHumanClick = isTurnPlayer && !botBusy && !(gameMode === "bot" && playerIdx === 1);
  const dieTheme = playerIdx === 0 ? "white" : "gold";

  containerEl.innerHTML = "";

  for (let c = 0; c < 3; c++) {
    const colDice = board[c];
    const colScore = calcColumnScore(colDice);
    const freq = getFreqMap(colDice);
    const hasSpace = colDice.length < 3;
    const clickable = canHumanClick && hasSpace;
    const matchCount = clickable && currentDie !== null ? countMatchingInCol(oppBoard[c], currentDie) : 0;

    const colEl = document.createElement(clickable ? "button" : "div");
    if (clickable) {
      colEl.type = "button";
      colEl.setAttribute("aria-label", `Đặt xí ngầu ${currentDie} vào Cột ${c + 1}`);
      colEl.addEventListener("click", () => placeDie(playerIdx, c));
    }

    colEl.className = [
      "kb-column",
      clickable ? "clickable" : hasSpace ? "" : "full",
      matchCount > 0 ? "attack-hint" : "",
    ].join(" ");

    const headerHtml = `
      <div class="flex items-center justify-between gap-1 px-0.5 min-h-[24px]">
        <span class="text-[11px] font-bold text-emerald-100/80 uppercase">Cột ${c + 1}</span>
        ${
          matchCount > 0
            ? `<span class="kb-attack-badge">Xóa ×${matchCount}</span>`
            : `<span class="kb-col-score">${colScore}</span>`
        }
      </div>
    `;

    // For Player 2 (top), render cells bottom-to-top so opposing columns visually face each other
    const rowsOrder = playerIdx === 1 ? [2, 1, 0] : [0, 1, 2];
    const cellsHtml = rowsOrder
      .map((r) => {
        const val = colDice[r];
        if (val === undefined) {
          const isFlash = lastDestroyed && lastDestroyed.player === playerIdx && lastDestroyed.col === c;
          return `<div class="kb-cell ${isFlash ? "destroyed-flash" : ""}"></div>`;
        }
        const f = freq[val] || 1;
        const matchCls = f >= 3 ? "triple-match" : f === 2 ? "pair-match" : "";
        const popCls =
          lastPlaced && lastPlaced.player === playerIdx && lastPlaced.col === c && lastPlaced.row === r
            ? "pop-in"
            : "";
        return `
          <div class="kb-cell filled ${matchCls} ${popCls}">
            ${dieSvg(val, { size: 54, theme: f >= 3 ? "green" : f === 2 ? "yellow" : dieTheme })}
          </div>
        `;
      })
      .join("");

    const footerHtml =
      matchCount > 0
        ? `<div class="flex justify-center pt-0.5"><span class="kb-col-score">${colScore}</span></div>`
        : "";

    colEl.innerHTML =
      playerIdx === 1
        ? `${cellsHtml}${headerHtml}${footerHtml}`
        : `${headerHtml}${cellsHtml}${footerHtml}`;

    containerEl.appendChild(colEl);
  }
}

function renderStatus() {
  modePvpBtn.classList.toggle("active", gameMode === "pvp");
  modeBotBtn.classList.toggle("active", gameMode === "bot");

  p1NameEl.textContent = getPlayerName(0);
  p2NameEl.textContent = getPlayerName(1);

  const s0 = calcBoardScore(boards[0]);
  const s1 = calcBoardScore(boards[1]);
  p1TotalEl.textContent = String(s0);
  p2TotalEl.textContent = String(s1);
  p1CountEl.textContent = String(countDice(boards[0]));
  p2CountEl.textContent = String(countDice(boards[1]));

  panelP1El.classList.toggle("active-turn", winner === null && currentPlayer === 0);
  panelP2El.classList.toggle("active-turn", winner === null && currentPlayer === 1);
  p1TurnBadgeEl.hidden = !(winner === null && currentPlayer === 0);
  p2TurnBadgeEl.hidden = !(winner === null && currentPlayer === 1);

  if (currentDie !== null) {
    currentDieWrapEl.innerHTML = dieSvg(currentDie, {
      size: 46,
      theme: currentPlayer === 0 ? "white" : "gold",
    });
    if (spinDieAnim) {
      currentDieWrapEl.classList.remove("spin");
      void currentDieWrapEl.offsetWidth;
      currentDieWrapEl.classList.add("spin");
      spinDieAnim = false;
    }
  } else {
    currentDieWrapEl.innerHTML = `<span class="text-xs font-mono text-dark-on-surface-variant">—</span>`;
  }

  rollDieBtn.disabled = winner !== null || botBusy || (gameMode === "bot" && currentPlayer === 1);

  if (winner !== null) {
    resultBannerEl.hidden = false;
    turnDotEl.className = "w-3.5 h-3.5 rounded-full bg-gold shrink-0";
    if (winner === "tie") {
      turnTitleEl.textContent = "HÒA NHAU!";
      turnSubtitleEl.textContent = `Cả hai bên cùng đạt ${s0} điểm.`;
      resultTitleEl.textContent = "VÁN ĐẤU HÒA!";
      resultSubtitleEl.textContent = `${getPlayerName(0)} ${s0} – ${s1} ${getPlayerName(1)}`;
    } else {
      const winName = getPlayerName(winner);
      turnTitleEl.textContent = `${winName.toUpperCase()} CHIẾN THẮNG!`;
      turnSubtitleEl.textContent = `Tỉ số chung cuộc: ${s0} – ${s1}`;
      resultTitleEl.textContent = `${winName.toUpperCase()} CHIẾN THẮNG!`;
      resultSubtitleEl.textContent = `Tỉ số chung cuộc: ${getPlayerName(0)} ${s0} điểm • ${getPlayerName(1)} ${s1} điểm`;
    }
  } else {
    resultBannerEl.hidden = true;
    const activeName = getPlayerName(currentPlayer);
    if (botBusy) {
      turnDotEl.className = "w-3.5 h-3.5 rounded-full bg-amber-400 animate-ping shrink-0";
      turnTitleEl.textContent = "Bot đang suy nghĩ nước đi...";
      turnSubtitleEl.textContent = `Bot vừa đổ được mặt ${currentDie}.`;
    } else {
      turnDotEl.className = `w-3.5 h-3.5 rounded-full ${currentPlayer === 0 ? "bg-emerald-400" : "bg-rose-400"} animate-pulse shrink-0`;
      turnTitleEl.textContent = `Lượt của ${activeName}`;
      turnSubtitleEl.textContent = `Bạn có xí ngầu mặt ${currentDie}. Chọn một cột còn trống để đặt!`;
    }
  }
}

function renderLog() {
  moveCountBadgeEl.textContent = `${moveHistory.length} lượt`;
  if (moveHistory.length === 0) {
    moveLogEl.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có nước đi nào.</div>`;
    return;
  }

  moveLogEl.innerHTML = moveHistory
    .slice(0, 20)
    .map((m) => {
      const badgeCls =
        m.player === 0
          ? "bg-gold/20 text-gold border-gold/40"
          : "bg-rose-500/20 text-rose-200 border-rose-400/40";
      const label = m.player === 0 ? "P1" : gameMode === "bot" ? "Bot" : "P2";
      const destroyTag =
        m.removedCount > 0
          ? `<span class="text-rose-300 font-bold"> • Xóa ${m.removedCount} viên (−${m.removedPoints}đ)</span>`
          : "";
      return `
        <div class="px-3 py-2 rounded-xl bg-dark-surface-container-low border border-gold/15 flex items-center justify-between gap-2">
          <div class="min-w-0 leading-snug">
            <span class="font-mono text-[11px] text-dark-on-surface-variant mr-1">#${m.turn}</span>
            <span class="px-1.5 py-0.5 rounded-full border text-[10px] font-bold ${badgeCls}">${label}</span>
            <span class="ml-1 text-dark-on-surface">đặt <strong>${m.value}</strong> → Cột ${m.col}${destroyTag}</span>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderStatus();
  renderBoard(boardP2El, 1);
  renderBoard(boardP1El, 0);
  renderLog();
  // Clear one-shot animations after rendering
  lastPlaced = null;
  lastDestroyed = null;
}

// Event listeners
modePvpBtn.addEventListener("click", () => startNewGame("pvp"));
modeBotBtn.addEventListener("click", () => startNewGame("bot"));
resetBtn.addEventListener("click", () => startNewGame(gameMode));
resultPlayAgainBtn.addEventListener("click", () => startNewGame(gameMode));
rollDieBtn.addEventListener("click", rollCurrentDieManual);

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
  startNewGame("bot");
  try {
    await mountVipShell("lobby");
  } catch {
    // Allow standalone preview even if session API is unavailable
  }
}

init();
