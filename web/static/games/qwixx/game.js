import { mountVipShell } from "/shared/shell.js";
import { dieSvg, rollDice, playDiceRollSound } from "/shared/dice-ui.js";
import { createDiceTray3D } from "/shared/dice-3d.js";
import { haptic, launchConfetti, playSfx, recordGameResult, showFxToast } from "/shared/game-fx.js";
import { createOnlineRoom } from "/shared/online-room.js";

const COLORS = ["red", "yellow", "green", "blue"];
const AI_DIFF_LABELS = { easy: "Dễ", medium: "Vừa", hard: "Khó" };
const COLOR_META = {
  red: { label: "Đỏ", nums: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], lockNum: 12, dot: "bg-red-500" },
  yellow: { label: "Vàng", nums: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], lockNum: 12, dot: "bg-amber-400" },
  green: { label: "Xanh lá", nums: [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2], lockNum: 2, dot: "bg-emerald-500" },
  blue: { label: "Xanh dương", nums: [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2], lockNum: 2, dot: "bg-blue-500" },
};

// DOM
const modeBotBtn = document.getElementById("modeBotBtn");
const modePvpBtn = document.getElementById("modePvpBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const aiDiffWrap = document.getElementById("aiDiffWrap");
const onlineRoomMount = document.getElementById("onlineRoomMount");
const rulesBtn = document.getElementById("rulesBtn");
const resetBtn = document.getElementById("resetBtn");
const finishResetBtn = document.getElementById("finishResetBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const phaseBadgeEl = document.getElementById("phaseBadge");
const lockedCountBadgeEl = document.getElementById("lockedCountBadge");
const turnTitleEl = document.getElementById("turnTitle");
const turnSubtitleEl = document.getElementById("turnSubtitle");
const diceTrayEl = document.getElementById("diceTray");
const turnActionsEl = document.getElementById("turnActions");
const comboHintsEl = document.getElementById("comboHints");

const finishBannerEl = document.getElementById("finishBanner");
const finishEmojiEl = document.getElementById("finishEmoji");
const finishTitleEl = document.getElementById("finishTitle");
const finishSubtitleEl = document.getElementById("finishSubtitle");

const sheetP0El = document.getElementById("sheetP0");
const sheetP1El = document.getElementById("sheetP1");
const triScaleEl = document.getElementById("triScale");

const qwixxDice3dHostEl = document.getElementById("qwixxDice3dHost");
let qwixxTray3d = null;
try {
  qwixxTray3d = createDiceTray3D(qwixxDice3dHostEl, {
    count: 6,
    colors: ["white", "white", "red", "yellow", "green", "blue"],
    values: [1, 2, 3, 4, 5, 6],
  });
  if (!qwixxTray3d && qwixxDice3dHostEl) qwixxDice3dHostEl.hidden = true;
} catch (_) {
  qwixxTray3d = null;
  if (qwixxDice3dHostEl) qwixxDice3dHostEl.hidden = true;
}

let mode = "bot"; // "bot" | "pvp" | "online"
let aiDiff = "medium"; // "easy" | "medium" | "hard"
let state = null;
let rollingAnim = false;
let botTimer = null;
let statsRecorded = false;
let onlineRoundNum = 0;
let onlinePlayerNames = ["Người chơi 1", "Người chơi 2"];

function getMySeatIdx() {
  return Math.max(0, onlineRoom.getSeat() - 1);
}

function isOnlinePlaying() {
  return mode === "online" && onlineRoom.isReady();
}

function serializeState() {
  return {
    roundNum: onlineRoundNum || (onlineRoom.getRoom()?.roundNum || 1),
    turn: state.turn,
    activePlayer: state.activePlayer,
    phase: state.phase,
    dice: state.dice ? { ...state.dice } : null,
    lockedRows: { ...state.lockedRows },
    pendingLocks: [...state.pendingLocks],
    whiteDone: [...state.whiteDone],
    activeMarkedWhite: Boolean(state.activeMarkedWhite),
    activeMarkedColor: Boolean(state.activeMarkedColor),
    sheets: state.sheets.map((s) => ({
      rows: {
        red: { marked: [...s.rows.red.marked], lockBonus: Boolean(s.rows.red.lockBonus) },
        yellow: { marked: [...s.rows.yellow.marked], lockBonus: Boolean(s.rows.yellow.lockBonus) },
        green: { marked: [...s.rows.green.marked], lockBonus: Boolean(s.rows.green.lockBonus) },
        blue: { marked: [...s.rows.blue.marked], lockBonus: Boolean(s.rows.blue.lockBonus) },
      },
      penalties: Number(s.penalties) || 0,
    })),
    endReason: state.endReason || "",
    statusNote: state.statusNote || "",
    rollSeq: Number(state.rollSeq) || 0,
  };
}

function pushOnlineState() {
  if (isOnlinePlaying()) {
    onlineRoom.pushState(serializeState());
  }
}

function applyRemoteState(snap) {
  if (!snap || typeof snap !== "object") return;
  const prevRollSeq = Number(state?.rollSeq) || 0;
  onlineRoundNum = snap.roundNum || onlineRoundNum;
  state = {
    mode: "online",
    turn: Number(snap.turn) || 1,
    activePlayer: snap.activePlayer === 1 ? 1 : 0,
    phase: snap.phase || "roll",
    dice: snap.dice ? { ...snap.dice } : null,
    lockedRows: snap.lockedRows ? { ...snap.lockedRows } : { red: false, yellow: false, green: false, blue: false },
    pendingLocks: Array.isArray(snap.pendingLocks) ? [...snap.pendingLocks] : [],
    whiteDone: Array.isArray(snap.whiteDone) ? [Boolean(snap.whiteDone[0]), Boolean(snap.whiteDone[1])] : [false, false],
    activeMarkedWhite: Boolean(snap.activeMarkedWhite),
    activeMarkedColor: Boolean(snap.activeMarkedColor),
    sheets: Array.isArray(snap.sheets) && snap.sheets.length === 2 ? snap.sheets : [createSheet(), createSheet()],
    endReason: snap.endReason || "",
    statusNote: snap.statusNote || "",
    rollSeq: Number(snap.rollSeq) || 0,
  };

  if (state.rollSeq !== prevRollSeq && state.dice) {
    const vals = [state.dice.w1, state.dice.w2, state.dice.red, state.dice.yellow, state.dice.green, state.dice.blue];
    qwixxTray3d?.rollTo(vals);
    playSfx("roll");
  }

  if (state.phase === "ended") {
    recordStatsIfNeeded();
  }
  renderAll();
}

function recordStatsIfNeeded() {
  if (statsRecorded || !state || state.phase !== "ended") return;
  statsRecorded = true;
  const s0 = totalScore(state.sheets[0]);
  const s1 = totalScore(state.sheets[1]);
  let result = "draw";
  let myScore = s0;
  if (mode === "online") {
    const myIdx = getMySeatIdx();
    const myS = myIdx === 0 ? s0 : s1;
    const oppS = myIdx === 0 ? s1 : s0;
    myScore = myS;
    result = myS > oppS ? "win" : myS < oppS ? "loss" : "draw";
  } else {
    result = s0 > s1 ? "win" : s0 < s1 ? "loss" : "draw";
  }
  recordGameResult("qwixx", result, myScore);
}

const onlineRoom = createOnlineRoom({
  gameId: "qwixx",
  anchorEl: onlineRoomMount,
  onEnterOnline: (_seat, room) => {
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
    mode = "online";
    onlineRoundNum = 0;
    statsRecorded = false;
    if (room?.players) {
      onlinePlayerNames = [room.players[0] || "Người chơi 1", room.players[1] || "Người chơi 2"];
    }
    state = createInitialState("online");
    renderAll();
  },
  onRoomUpdate: (room, seat, meta) => {
    if (mode !== "online") return;
    if (room?.players) {
      onlinePlayerNames = [room.players[0] || "Người chơi 1", room.players[1] || "Người chơi 2"];
    }
    if (room.phase === "playing") {
      const snap = room.state;
      const sameRound = snap && typeof snap === "object" && snap.roundNum === room.roundNum;
      if (sameRound && (meta.versionChanged || meta.phaseChanged || onlineRoundNum !== room.roundNum)) {
        applyRemoteState(snap);
      } else if (onlineRoundNum !== room.roundNum) {
        onlineRoundNum = room.roundNum;
        statsRecorded = false;
        state = createInitialState("online");
        state.activePlayer = (room.firstSeat || 1) - 1;
        state.rollSeq = 0;
        renderAll();
        if (seat === room.firstSeat) {
          pushOnlineState();
        }
      }
      return;
    }
    if (room.phase === "finished") {
      const snap = room.state;
      if (snap && typeof snap === "object" && snap.roundNum === room.roundNum && meta.versionChanged) {
        applyRemoteState(snap);
      }
      recordStatsIfNeeded();
      return;
    }
    renderAll();
  },
  onExitOnline: () => {
    mode = "bot";
    onlineRoundNum = 0;
    resetGame("bot");
  },
});

function triScore(marks) {
  return (marks * (marks + 1)) / 2;
}

function createSheet() {
  return {
    rows: {
      red: { marked: [], lockBonus: false },
      yellow: { marked: [], lockBonus: false },
      green: { marked: [], lockBonus: false },
      blue: { marked: [], lockBonus: false },
    },
    penalties: 0,
  };
}

function createInitialState(newMode) {
  return {
    mode: newMode,
    turn: 1,
    activePlayer: 0, // 0 = P1 / Bạn, 1 = P2 / Bot
    phase: "roll", // "roll" | "white" | "color" | "ended"
    dice: null, // { w1, w2, red, yellow, green, blue }
    lockedRows: { red: false, yellow: false, green: false, blue: false },
    pendingLocks: [],
    whiteDone: [false, false],
    activeMarkedWhite: false,
    activeMarkedColor: false,
    sheets: [createSheet(), createSheet()],
    endReason: "",
    statusNote: "",
    rollSeq: 0,
  };
}

function playerName(idx) {
  if (state.mode === "online") return onlinePlayerNames[idx] || `Người chơi ${idx + 1}`;
  if (state.mode === "bot") return idx === 0 ? "Bạn" : `Bot (${AI_DIFF_LABELS[aiDiff]})`;
  return idx === 0 ? "Người chơi 1" : "Người chơi 2";
}

function rowMarkCount(sheet, color) {
  return sheet.rows[color].marked.length + (sheet.rows[color].lockBonus ? 1 : 0);
}

function totalScore(sheet) {
  const rowSum = COLORS.reduce((acc, c) => acc + triScore(rowMarkCount(sheet, c)), 0);
  return rowSum - sheet.penalties * 5;
}

function getRightmostMarkedIdx(sheet, color) {
  const nums = COLOR_META[color].nums;
  let maxIdx = -1;
  for (const val of sheet.rows[color].marked) {
    const idx = nums.indexOf(val);
    if (idx > maxIdx) maxIdx = idx;
  }
  return maxIdx;
}

function canMark(playerIdx, color, num) {
  if (state.lockedRows[color]) return false;
  const nums = COLOR_META[color].nums;
  const targetIdx = nums.indexOf(num);
  if (targetIdx === -1) return false;

  const sheet = state.sheets[playerIdx];
  const rightmostIdx = getRightmostMarkedIdx(sheet, color);
  if (targetIdx <= rightmostIdx) return false;

  // Locking number (rightmost cell) requires >= 5 marks in this row
  if (targetIdx === nums.length - 1 && sheet.rows[color].marked.length < 5) {
    return false;
  }
  return true;
}

function getWhiteSum() {
  if (!state.dice) return null;
  return state.dice.w1 + state.dice.w2;
}

function getColorOptions(color) {
  if (!state.dice) return [];
  const cVal = state.dice[color];
  const set = new Set([state.dice.w1 + cVal, state.dice.w2 + cVal]);
  return Array.from(set);
}

function isCellPlayable(playerIdx, color, num) {
  if (state.phase === "ended") return false;
  if (state.mode === "bot" && playerIdx === 1) return false;
  if (state.mode === "online") {
    if (!onlineRoom.isReady()) return false;
    const myIdx = getMySeatIdx();
    if (playerIdx !== myIdx) return false;
  }

  if (state.phase === "white") {
    if (state.whiteDone[playerIdx]) return false;
    return num === getWhiteSum() && canMark(playerIdx, color, num);
  }
  if (state.phase === "color") {
    if (playerIdx !== state.activePlayer) return false;
    return getColorOptions(color).includes(num) && canMark(playerIdx, color, num);
  }
  return false;
}

function applyMark(playerIdx, color, num) {
  const sheet = state.sheets[playerIdx];
  const row = sheet.rows[color];
  row.marked.push(num);
  playSfx("place");
  haptic(10);

  // Check lock condition
  if (num === COLOR_META[color].lockNum) {
    row.lockBonus = true;
    if (!state.pendingLocks.includes(color) && !state.lockedRows[color]) {
      state.pendingLocks.push(color);
      playSfx("capture");
      showFxToast(`Khóa hàng ${COLOR_META[color].label}! 🔒`, "gold");
    }
  }
}

function commitPendingLocks() {
  for (const c of state.pendingLocks) {
    state.lockedRows[c] = true;
  }
  state.pendingLocks = [];
}

function finishOnlineIfEnded() {
  if (state.phase !== "ended") return;
  recordStatsIfNeeded();
  if (mode === "online" && onlineRoom.isReady()) {
    const s0 = totalScore(state.sheets[0]);
    const s1 = totalScore(state.sheets[1]);
    const winnerSeat = s0 > s1 ? 1 : s1 > s0 ? 2 : 0;
    pushOnlineState();
    onlineRoom.reportFinish(winnerSeat);
  }
}

function checkGameEnd() {
  const lockedCount = COLORS.filter((c) => state.lockedRows[c]).length;
  if (lockedCount >= 2) {
    state.phase = "ended";
    state.endReason = "Đã có 2 hàng màu bị khóa!";
    playSfx("win");
    launchConfetti({ count: 90 });
    finishOnlineIfEnded();
    return true;
  }
  if (state.sheets[0].penalties >= 4 || state.sheets[1].penalties >= 4) {
    state.phase = "ended";
    const who = state.sheets[0].penalties >= 4 ? playerName(0) : playerName(1);
    state.endReason = `${who} đã nhận đủ 4 ô phạt!`;
    playSfx("win");
    launchConfetti({ count: 90 });
    finishOnlineIfEnded();
    return true;
  }
  return false;
}

// Bot AI 3 levels: easy | medium | hard
function chooseBotMove(playerIdx, allowedPairs) {
  const oppIdx = 1 - playerIdx;
  let best = null;
  let bestScore = -999;

  for (const { color, num } of allowedPairs) {
    if (!canMark(playerIdx, color, num)) continue;
    const nums = COLOR_META[color].nums;
    const sheet = state.sheets[playerIdx];
    const oppSheet = state.sheets[oppIdx];
    const lastIdx = getRightmostMarkedIdx(sheet, color);
    const targetIdx = nums.indexOf(num);
    const skipped = targetIdx - lastIdx - 1;
    const marks = sheet.rows[color].marked.length;
    const oppMarks = oppSheet.rows[color].marked.length;
    const isLock = num === COLOR_META[color].lockNum;

    let score = 0;
    if (aiDiff === "easy") {
      // Suboptimal/noisy: under-penalizes skipping, adds randomness
      score = 8 - skipped * 1.6 + (isLock ? 8 : 0) + (Math.random() * 6 - 3);
    } else if (aiDiff === "hard") {
      // Smart: strongly minimizes skipped boxes (esp. early & high-odds numbers 6-8),
      // prioritizes building toward >=5 marks & locking rows (and denying opponent locks)
      const skipPenalty = marks < 3 ? 4.4 : 3.6;
      const gainNext = triScore(marks + 1) - triScore(marks);
      const midBonus = (num >= 6 && num <= 8 && skipped === 0) ? 2.2 : 0;
      const lockRace = (marks >= 4 ? 5.5 : marks >= 3 ? 2.5 : 0) + (oppMarks >= 4 && isLock ? 10 : 0);
      score = 10 + gainNext * 0.9 + midBonus + lockRace - skipped * skipPenalty;
      if (isLock) score += 28;
      if (skipped === 0) score += 6;
      else if (skipped === 1) score += 1.5;
      else if (skipped >= 3) score -= 4;
    } else {
      // Medium: balanced heuristic
      score = 10 - skipped * 3.5;
      if (marks >= 4) score += 3;
      if (isLock) score += 20;
      if (skipped === 0) score += 4;
      if (skipped === 1) score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      best = { color, num, skipped };
    }
  }
  return { best, bestScore };
}

function botDecideWhite() {
  if (state.whiteDone[1]) return;
  const wSum = getWhiteSum();
  const pairs = COLORS.map((c) => ({ color: c, num: wSum }));
  const { best, bestScore } = chooseBotMove(1, pairs);
  const mustAvoidPenalty = state.activePlayer === 1;
  const threshold =
    aiDiff === "easy"
      ? (mustAvoidPenalty ? -1.5 : 4.5)
      : aiDiff === "hard"
        ? (mustAvoidPenalty ? -1.0 : 5.2)
        : (mustAvoidPenalty ? 0.5 : 3.5);

  if (best && bestScore >= threshold) {
    applyMark(1, best.color, best.num);
    if (state.activePlayer === 1) state.activeMarkedWhite = true;
    state.statusNote = `Bot gạch số ${best.num} hàng ${COLOR_META[best.color].label} (Tổng 2 Trắng).`;
  } else {
    state.statusNote = `Bot bỏ qua Tổng 2 Trắng (${wSum}).`;
  }
  state.whiteDone[1] = true;
}

function advanceAfterWhite() {
  commitPendingLocks();
  if (checkGameEnd()) {
    renderAll();
    return;
  }

  state.phase = "color";
  pushOnlineState();
  renderAll();

  if (state.mode === "bot" && state.activePlayer === 1) {
    scheduleBotColor();
  }
}

function endTurn() {
  if (mode === "online" && (!onlineRoom.isReady() || state.activePlayer !== getMySeatIdx())) return;
  // Apply penalty if active player marked nothing in both steps
  if (!state.activeMarkedWhite && !state.activeMarkedColor) {
    state.sheets[state.activePlayer].penalties++;
    state.statusNote = `${playerName(state.activePlayer)} không gạch ô nào → +1 Ô PHẠT (−5 điểm)!`;
    playSfx("capture");
    showFxToast(`${playerName(state.activePlayer)}: +1 Ô PHẠT (−5đ)`, "rose");
  }

  commitPendingLocks();
  if (checkGameEnd()) {
    renderAll();
    return;
  }

  state.activePlayer = state.activePlayer === 0 ? 1 : 0;
  if (state.activePlayer === 0) state.turn++;
  state.phase = "roll";
  state.dice = null;
  state.whiteDone = [false, false];
  state.activeMarkedWhite = false;
  state.activeMarkedColor = false;
  pushOnlineState();
  renderAll();

  if (state.mode === "bot" && state.activePlayer === 1) {
    scheduleBotRoll();
  }
}

function scheduleBotRoll() {
  if (botTimer) clearTimeout(botTimer);
  botTimer = setTimeout(() => {
    botTimer = null;
    if (state.phase === "roll" && state.activePlayer === 1 && state.mode === "bot") {
      doRoll();
    }
  }, 550);
}

function scheduleBotColor() {
  if (botTimer) clearTimeout(botTimer);
  botTimer = setTimeout(() => {
    botTimer = null;
    if (state.phase !== "color" || state.activePlayer !== 1 || state.mode !== "bot") return;

    const pairs = [];
    for (const c of COLORS) {
      for (const n of getColorOptions(c)) {
        pairs.push({ color: c, num: n });
      }
    }
    const { best, bestScore } = chooseBotMove(1, pairs);
    const threshold = state.activeMarkedWhite
      ? (aiDiff === "hard" ? 4.5 : aiDiff === "easy" ? 1.0 : 2.5)
      : -99; // avoid penalty if didn't take white

    if (best && bestScore >= threshold) {
      applyMark(1, best.color, best.num);
      state.activeMarkedColor = true;
      state.statusNote = `Bot gạch số ${best.num} hàng ${COLOR_META[best.color].label} (Trắng + Màu).`;
    } else if (state.activeMarkedWhite) {
      state.statusNote = `Bot dừng bước 2 để giữ hàng đẹp.`;
    }
    endTurn();
  }, 650);
}

function doRoll() {
  if (mode === "online" && (!onlineRoom.isReady() || state.activePlayer !== getMySeatIdx())) return;
  rollingAnim = true;
  const vals = rollDice(6);
  qwixxTray3d?.rollTo(vals);
  playSfx("roll");
  haptic(18);
  state.dice = {
    w1: vals[0],
    w2: vals[1],
    red: vals[2],
    yellow: vals[3],
    green: vals[4],
    blue: vals[5],
  };
  state.rollSeq = (Number(state.rollSeq) || 0) + 1;
  state.phase = "white";
  state.whiteDone = [false, false];
  state.activeMarkedWhite = false;
  state.activeMarkedColor = false;
  state.statusNote = "";
  pushOnlineState();
  renderAll();

  setTimeout(() => {
    rollingAnim = false;
    document.querySelectorAll(".die-rolling").forEach((el) => el.classList.remove("die-rolling"));
  }, 360);
}

function handleCellClick(playerIdx, color, num) {
  if (!isCellPlayable(playerIdx, color, num)) return;

  if (state.phase === "white") {
    applyMark(playerIdx, color, num);
    state.whiteDone[playerIdx] = true;
    if (playerIdx === state.activePlayer) state.activeMarkedWhite = true;

    if (state.mode === "bot" && !state.whiteDone[1]) {
      botDecideWhite();
    }
    if (state.whiteDone[0] && state.whiteDone[1]) {
      advanceAfterWhite();
    } else {
      pushOnlineState();
      renderAll();
    }
    return;
  }

  if (state.phase === "color") {
    applyMark(playerIdx, color, num);
    state.activeMarkedColor = true;
    endTurn();
  }
}

function skipWhite(playerIdx) {
  if (state.phase !== "white" || state.whiteDone[playerIdx]) return;
  if (mode === "online" && (!onlineRoom.isReady() || playerIdx !== getMySeatIdx())) return;
  state.whiteDone[playerIdx] = true;
  if (state.mode === "bot" && !state.whiteDone[1]) {
    botDecideWhite();
  }
  if (state.whiteDone[0] && state.whiteDone[1]) {
    advanceAfterWhite();
  } else {
    pushOnlineState();
    renderAll();
  }
}

function renderDiceTray() {
  if (!state.dice) {
    const placeholders = [
      { theme: "white", label: "Trắng 1" },
      { theme: "white", label: "Trắng 2" },
      { theme: "red", label: "Đỏ" },
      { theme: "yellow", label: "Vàng" },
      { theme: "green", label: "X.Lá" },
      { theme: "blue", label: "X.Dương" },
    ];
    diceTrayEl.innerHTML = placeholders
      .map(
        (p) => `<div class="die-wrap opacity-45">
          ${dieSvg(1, { size: 46, theme: p.theme })}
          <span class="text-[10px] font-mono text-white/70">${p.label}</span>
        </div>`
      )
      .join("");
    return;
  }

  const items = [
    { val: state.dice.w1, theme: "white", label: "Trắng 1" },
    { val: state.dice.w2, theme: "white", label: "Trắng 2" },
    { val: state.dice.red, theme: "red", label: "Đỏ" },
    { val: state.dice.yellow, theme: "yellow", label: "Vàng" },
    { val: state.dice.green, theme: "green", label: "X.Lá" },
    { val: state.dice.blue, theme: "blue", label: "X.Dương" },
  ];

  diceTrayEl.innerHTML = items
    .map(
      (it) => `<div class="die-wrap ${rollingAnim ? "die-rolling" : ""}">
        ${dieSvg(it.val, { size: 48, theme: it.theme })}
        <span class="text-[10px] font-mono font-bold text-white/85">${it.label}</span>
      </div>`
    )
    .join("");
}

function renderTurnHeader() {
  const lockedCount = COLORS.filter((c) => state.lockedRows[c]).length;
  phaseBadgeEl.textContent = `LƯỢT ${state.turn}`;
  lockedCountBadgeEl.textContent = `Đã khóa: ${lockedCount} / 2 hàng`;

  turnActionsEl.innerHTML = "";
  comboHintsEl.innerHTML = "";

  if (state.mode === "online" && !onlineRoom.isReady()) {
    turnTitleEl.textContent = "Đang chờ phòng Online 2 người...";
    turnSubtitleEl.textContent = "Tạo phòng, ghép ngẫu nhiên hoặc sẵn sàng trong bảng phòng.";
    return;
  }

  if (state.phase === "ended") {
    turnTitleEl.textContent = "Ván đấu đã kết thúc!";
    turnSubtitleEl.textContent = state.endReason;
    return;
  }

  if (state.phase === "roll") {
    turnTitleEl.textContent = `Lượt của ${playerName(state.activePlayer)} — Gieo 6 xí ngầu`;
    turnSubtitleEl.textContent = state.statusNote || "Bấm nút Gieo xí ngầu để bắt đầu lượt mới.";
    if (state.mode === "bot" && state.activePlayer === 1) {
      turnActionsEl.innerHTML = `<span class="px-4 py-2 rounded-xl bg-black/30 border border-gold/30 text-xs font-mono text-gold">🤖 Bot đang gieo...</span>`;
    } else if (state.mode === "online" && state.activePlayer !== getMySeatIdx()) {
      turnActionsEl.innerHTML = `<span class="px-4 py-2 rounded-xl bg-black/30 border border-gold/30 text-xs font-mono text-gold">⏳ Đang chờ ${playerName(state.activePlayer)} gieo...</span>`;
    } else {
      turnActionsEl.innerHTML = `<button id="rollDiceBtn" class="gold-btn px-5 py-2.5 rounded-xl text-sm">🎲 Gieo 6 xí ngầu</button>`;
      document.getElementById("rollDiceBtn").onclick = doRoll;
    }
    return;
  }

  const wSum = getWhiteSum();

  if (state.phase === "white") {
    turnTitleEl.textContent = `Bước 1: Tổng 2 Trắng = ${wSum}`;
    turnSubtitleEl.textContent =
      state.mode === "bot"
        ? `Chọn ô số ${wSum} ở bất kỳ hàng nào chưa khóa (hoặc Bỏ qua).`
        : `Cả 2 người chơi đều được gạch số ${wSum} trên bảng của mình.`;

    comboHintsEl.innerHTML = `<span class="px-3 py-1 rounded-full bg-white/15 border border-white/35 text-white font-mono font-bold">⚪ Trắng + Trắng = ${wSum}</span>`;

    if (state.mode === "bot") {
      if (!state.whiteDone[0]) {
        turnActionsEl.innerHTML = `<button id="skipP0Btn" class="px-4 py-2 rounded-xl text-xs font-bold bg-black/35 border border-white/25 hover:border-gold text-white">Bỏ qua Bước 1</button>`;
        document.getElementById("skipP0Btn").onclick = () => skipWhite(0);
      }
    } else if (state.mode === "online") {
      const myIdx = getMySeatIdx();
      if (!state.whiteDone[myIdx]) {
        turnActionsEl.innerHTML = `<button id="skipMyWhiteBtn" class="px-4 py-2 rounded-xl text-xs font-bold bg-black/35 border border-white/25 hover:border-gold text-white">Bỏ qua Bước 1</button>`;
        document.getElementById("skipMyWhiteBtn").onclick = () => skipWhite(myIdx);
      } else {
        turnActionsEl.innerHTML = `<span class="px-4 py-2 rounded-xl bg-black/30 border border-gold/30 text-xs font-mono text-gold">⏳ Chờ đối thủ hoàn tất Bước 1...</span>`;
      }
    } else {
      if (!state.whiteDone[0]) {
        const b = document.createElement("button");
        b.className = "px-3.5 py-2 rounded-xl text-xs font-bold bg-black/35 border border-white/25 hover:border-gold text-white";
        b.textContent = `${playerName(0)} bỏ qua`;
        b.onclick = () => skipWhite(0);
        turnActionsEl.appendChild(b);
      }
      if (!state.whiteDone[1]) {
        const b = document.createElement("button");
        b.className = "px-3.5 py-2 rounded-xl text-xs font-bold bg-black/35 border border-white/25 hover:border-gold text-white";
        b.textContent = `${playerName(1)} bỏ qua`;
        b.onclick = () => skipWhite(1);
        turnActionsEl.appendChild(b);
      }
    }
    return;
  }

  if (state.phase === "color") {
    const active = state.activePlayer;
    turnTitleEl.textContent = `Bước 2: ${playerName(active)} — Chọn 1 Trắng + 1 Màu`;
    turnSubtitleEl.textContent = state.activeMarkedWhite
      ? "Bạn đã gạch ở Bước 1. Có thể gạch thêm 1 ô màu hoặc Kết thúc lượt."
      : "Chưa gạch ở Bước 1! Nếu bỏ qua bước này sẽ bị +1 Ô PHẠT (−5 điểm).";

    const pillCls = {
      red: "bg-red-600/35 border-red-400/60 text-red-100",
      yellow: "bg-amber-500/30 border-amber-300/60 text-amber-100",
      green: "bg-emerald-600/35 border-emerald-400/60 text-emerald-100",
      blue: "bg-blue-600/35 border-blue-400/60 text-blue-100",
    };

    comboHintsEl.innerHTML = COLORS.map((c) => {
      if (state.lockedRows[c]) {
        return `<span class="px-2.5 py-1 rounded-full bg-black/30 border border-white/15 text-white/40 font-mono line-through">🔒 ${COLOR_META[c].label}</span>`;
      }
      const opts = getColorOptions(c).join(" / ");
      return `<span class="px-3 py-1 rounded-full border font-mono font-bold ${pillCls[c]}">${COLOR_META[c].label}: ${opts}</span>`;
    }).join("");

    if (state.mode === "bot" && active === 1) {
      turnActionsEl.innerHTML = `<span class="px-4 py-2 rounded-xl bg-black/30 border border-gold/30 text-xs font-mono text-gold">🤖 Bot đang chọn ô màu...</span>`;
    } else if (state.mode === "online" && active !== getMySeatIdx()) {
      turnActionsEl.innerHTML = `<span class="px-4 py-2 rounded-xl bg-black/30 border border-gold/30 text-xs font-mono text-gold">⏳ Đang chờ ${playerName(active)} chọn ô màu...</span>`;
    } else {
      const willPenalty = !state.activeMarkedWhite;
      turnActionsEl.innerHTML = `<button id="endTurnBtn" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold ${
        willPenalty
          ? "bg-tai/30 border border-tai/60 text-dark-error hover:bg-tai/45"
          : "felt-btn"
      }">${willPenalty ? "⚠️ Chấp nhận +1 Phạt (−5)" : "✅ Xong lượt"}</button>`;
      document.getElementById("endTurnBtn").onclick = endTurn;
    }
  }
}

function renderSheet(el, playerIdx) {
  const sheet = state.sheets[playerIdx];
  const score = totalScore(sheet);
  const isTurnFocus =
    state.phase !== "ended" &&
    ((state.phase === "white" && !state.whiteDone[playerIdx]) ||
      ((state.phase === "roll" || state.phase === "color") && state.activePlayer === playerIdx));

  el.classList.toggle("sheet-active", isTurnFocus && !(state.mode === "bot" && playerIdx === 1));

  const rowsHtml = COLORS.map((c) => {
    const meta = COLOR_META[c];
    const row = sheet.rows[c];
    const locked = state.lockedRows[c];
    const rightmostIdx = getRightmostMarkedIdx(sheet, c);
    const rowCount = rowMarkCount(sheet, c);

    const cellsHtml = meta.nums
      .map((num, idx) => {
        const isMarked = row.marked.includes(num);
        const isSkipped = !isMarked && idx < rightmostIdx;
        const playable = isCellPlayable(playerIdx, c, num);

        const cls = [
          "qw-cell",
          `qw-cell-${c}`,
          isMarked ? "marked" : "",
          isSkipped ? "skipped" : "",
          playable ? "playable" : "",
        ].join(" ");

        return `<button type="button" class="${cls}" ${playable ? `data-p="${playerIdx}" data-c="${c}" data-n="${num}"` : "disabled"} title="${meta.label} ${num}">
          <span>${num}</span>
        </button>`;
      })
      .join("");

    return `<div class="qw-row qw-row-${c} ${locked ? "locked" : ""}">
      ${cellsHtml}
      <div class="qw-lock-badge ${row.lockBonus ? "bonus-marked" : ""}" title="${row.lockBonus ? "Đã nhận +1 điểm khóa hàng" : "Cần ≥5 dấu X để khóa"}">
        ${row.lockBonus ? "🔐" : locked ? "🔒" : "🔓"}
      </div>
    </div>
    <div class="flex items-center justify-between text-[10px] font-mono px-1 -mt-1.5 mb-1 text-dark-on-surface-variant">
      <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full ${meta.dot}"></span>${meta.label}</span>
      <span>${rowCount} dấu X → <strong class="text-gold">+${triScore(rowCount)} đ</strong></span>
    </div>`;
  }).join("");

  const penaltyBoxes = [0, 1, 2, 3]
    .map((i) => `<span class="penalty-box ${i < sheet.penalties ? "filled" : ""}">${i < sheet.penalties ? "✕" : ""}</span>`)
    .join("");

  el.innerHTML = `
    <div class="flex items-center justify-between gap-2 pb-2 border-b border-gold/25">
      <div class="flex items-center gap-2">
        <span class="w-2.5 h-2.5 rounded-full ${playerIdx === 0 ? "bg-emerald-400" : "bg-sky-400"}"></span>
        <span class="font-display font-extrabold text-sm sm:text-base text-gold">${playerName(playerIdx)}</span>
        ${state.activePlayer === playerIdx && state.phase !== "ended" ? `<span class="px-2 py-0.5 rounded-full bg-gold/20 border border-gold/50 text-[10px] font-mono font-bold text-gold">ĐANG CẦM XÚC XẮC</span>` : ""}
      </div>
      <div class="font-mono font-extrabold text-lg text-gold">${score} <span class="text-xs text-dark-on-surface-variant">đ</span></div>
    </div>

    <div class="space-y-1 overflow-x-auto pb-1">
      <div class="min-w-[430px] space-y-1">
        ${rowsHtml}
      </div>
    </div>

    <div class="flex items-center justify-between gap-2 pt-2 border-t border-gold/20 flex-wrap">
      <div class="flex items-center gap-2">
        <span class="text-xs font-semibold text-dark-error">Phạt (−5đ/ô):</span>
        <div class="flex items-center gap-1.5">${penaltyBoxes}</div>
      </div>
      <div class="font-mono text-xs text-dark-on-surface-variant">
        Trừ phạt: <strong class="text-dark-error">−${sheet.penalties * 5} đ</strong>
      </div>
    </div>
  `;

  el.querySelectorAll("[data-p]").forEach((btn) => {
    btn.onclick = () => {
      handleCellClick(Number(btn.dataset.p), btn.dataset.c, Number(btn.dataset.n));
    };
  });
}

function renderFinish() {
  finishBannerEl.hidden = state.phase !== "ended";
  if (state.phase !== "ended") return;

  const s0 = totalScore(state.sheets[0]);
  const s1 = totalScore(state.sheets[1]);
  if (s0 > s1) {
    finishEmojiEl.textContent = "🏆";
    finishTitleEl.textContent = `${playerName(0).toUpperCase()} THẮNG! (${s0} – ${s1})`;
    finishSubtitleEl.textContent = `${state.endReason} Cách biệt ${s0 - s1} điểm.`;
  } else if (s1 > s0) {
    finishEmojiEl.textContent = state.mode === "bot" ? "🤖" : "🏆";
    finishTitleEl.textContent = `${playerName(1).toUpperCase()} THẮNG! (${s1} – ${s0})`;
    finishSubtitleEl.textContent = `${state.endReason} Cách biệt ${s1 - s0} điểm.`;
  } else {
    finishEmojiEl.textContent = "🤝";
    finishTitleEl.textContent = `HÒA NHAU! (${s0} – ${s1})`;
    finishSubtitleEl.textContent = state.endReason;
  }
}

function renderTriScale() {
  triScaleEl.innerHTML = Array.from({ length: 12 }, (_, i) => {
    const n = i + 1;
    return `<div class="rounded-lg bg-dark-surface-container border border-gold/20 py-1.5">
      <div class="text-dark-on-surface-variant text-[10px]">${n}×</div>
      <div class="text-gold font-bold">${triScore(n)}</div>
    </div>`;
  }).join("");
}

function renderAll() {
  modeBotBtn.classList.toggle("active", mode === "bot");
  modePvpBtn.classList.toggle("active", mode === "pvp");
  modeOnlineBtn.classList.toggle("active", mode === "online");
  if (aiDiffWrap) aiDiffWrap.hidden = mode !== "bot";
  document.querySelectorAll("[data-ai-diff]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.aiDiff === aiDiff);
  });
  renderDiceTray();
  renderTurnHeader();
  renderSheet(sheetP0El, 0);
  renderSheet(sheetP1El, 1);
  renderFinish();
}

function resetGame(newMode = mode) {
  if (newMode === "online") {
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
    mode = "online";
    onlineRoom.show();
    renderAll();
    return;
  }
  if (onlineRoom.isActive()) {
    onlineRoom.hide();
  }
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  mode = newMode;
  statsRecorded = false;
  state = createInitialState(newMode);
  renderAll();
}

modeBotBtn.addEventListener("click", () => resetGame("bot"));
modePvpBtn.addEventListener("click", () => resetGame("pvp"));
modeOnlineBtn.addEventListener("click", () => resetGame("online"));
document.querySelectorAll("[data-ai-diff]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const next = btn.dataset.aiDiff;
    if (!AI_DIFF_LABELS[next]) return;
    aiDiff = next;
    renderAll();
  });
});
resetBtn.addEventListener("click", () => {
  if (mode === "online") {
    if (onlineRoom.isReady()) onlineRoom.requestRematch();
    else onlineRoom.show();
    return;
  }
  resetGame(mode);
});
finishResetBtn.addEventListener("click", () => {
  if (mode === "online") {
    onlineRoom.requestRematch();
    return;
  }
  resetGame(mode);
});

rulesBtn.addEventListener("click", () => { rulesModal.hidden = false; });
closeRulesBtn.addEventListener("click", () => { rulesModal.hidden = true; });
closeRulesFooterBtn.addEventListener("click", () => { rulesModal.hidden = true; });
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) rulesModal.hidden = true;
});

async function init() {
  renderTriScale();
  if (!onlineRoom.autoJoinFromUrl()) {
    resetGame("bot");
  } else {
    state = createInitialState("online");
    mode = "online";
    renderAll();
  }
  mountVipShell("lobby").catch(() => {});
}

init();
