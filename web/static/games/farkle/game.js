import { dieSvg, playDiceRollSound, rollDice } from "/shared/dice-ui.js";
import { createDiceTray3D } from "/shared/dice-3d.js";
import { haptic, launchConfetti, playSfx, recordGameResult, showFxToast } from "/shared/game-fx.js";
import { createOnlineRoom } from "/shared/online-room.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";

const TARGET_SCORE = 10000;
const MIN_OPEN_SCORE = 500;
const AI_DIFF_LABELS = { easy: "Dễ", medium: "Vừa", hard: "Khó" };
const FARKLE_PROB = { 1: 4 / 6, 2: 16 / 36, 3: 60 / 216, 4: 204 / 1296, 5: 600 / 7776, 6: 1080 / 46656 };
const EXPECTED_ROLL = { 1: 25, 2: 50, 3: 85, 4: 135, 5: 205, 6: 390 };

const state = {
  mode: "pvp", // "pvp" | "bot" | "online"
  aiDiff: "medium", // "easy" | "medium" | "hard"
  players: [
    { name: "Người chơi 1", score: 0, onBoard: false },
    { name: "Người chơi 2", score: 0, onBoard: false },
  ],
  currentPlayer: 0,
  phase: "ready", // "ready" | "rolling" | "selecting" | "farkle" | "gameover"
  remainingDice: 6,
  rolledDice: [], // [{ value, selected }]
  keptDice: [], // [number]
  turnScore: 0,
  hotDiceJustTriggered: false,
  finalRoundTriggeredBy: null, // index of player who first hit >= 10000
  logs: [],
  botTimer: null,
  rollSeq: 0,
  tableBannerText: "",
  tableBannerKind: "info",
  onlineRoundNum: 0,
  statsRecorded: false,
};

const els = {
  modePvpBtn: document.getElementById("modePvpBtn"),
  modeBotBtn: document.getElementById("modeBotBtn"),
  modeOnlineBtn: document.getElementById("modeOnlineBtn"),
  aiDiffWrap: document.getElementById("aiDiffWrap"),
  onlineRoomMount: document.getElementById("onlineRoomMount"),
  rulesBtn: document.getElementById("rulesBtn"),
  resetBtn: document.getElementById("resetBtn"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
  gameOverModal: document.getElementById("gameOverModal"),
  winnerEmoji: document.getElementById("winnerEmoji"),
  winnerTitle: document.getElementById("winnerTitle"),
  winnerSubtitle: document.getElementById("winnerSubtitle"),
  finalScoresGrid: document.getElementById("finalScoresGrid"),
  closeGameOverBtn: document.getElementById("closeGameOverBtn"),
  playAgainModalBtn: document.getElementById("playAgainModalBtn"),
  statusDot: document.getElementById("statusDot"),
  statusTitle: document.getElementById("statusTitle"),
  statusSubtitle: document.getElementById("statusSubtitle"),
  finalTurnBadge: document.getElementById("finalTurnBadge"),
  turnScoreVal: document.getElementById("turnScoreVal"),
  selectedScoreVal: document.getElementById("selectedScoreVal"),
  totalBankPreview: document.getElementById("totalBankPreview"),
  tableBanner: document.getElementById("tableBanner"),
  remainingDiceCount: document.getElementById("remainingDiceCount"),
  selectionHint: document.getElementById("selectionHint"),
  rolledDiceRow: document.getElementById("rolledDiceRow"),
  keptDiceRow: document.getElementById("keptDiceRow"),
  rollBtn: document.getElementById("rollBtn"),
  rollBtnLabel: document.getElementById("rollBtnLabel"),
  autoPickBtn: document.getElementById("autoPickBtn"),
  keepRollBtn: document.getElementById("keepRollBtn"),
  keepRollLabel: document.getElementById("keepRollLabel"),
  bankBtn: document.getElementById("bankBtn"),
  bankBtnLabel: document.getElementById("bankBtnLabel"),
  passBtn: document.getElementById("passBtn"),
  logList: document.getElementById("logList"),
  logCountBadge: document.getElementById("logCountBadge"),
};

function fmt(n) {
  return Number(n || 0).toLocaleString("vi-VN");
}

function clearBotTimer() {
  if (state.botTimer) {
    clearTimeout(state.botTimer);
    state.botTimer = null;
  }
}

function isBotTurn() {
  return state.mode === "bot" && state.currentPlayer === 1 && state.phase !== "gameover";
}

function isOnlineReady() {
  return state.mode === "online" && onlineRoom.isReady();
}

function isRemoteTurn() {
  if (state.mode !== "online") return false;
  if (!onlineRoom.isReady()) return true;
  const myIdx = onlineRoom.getSeat() - 1;
  return state.currentPlayer !== myIdx;
}

function isActionLocked() {
  return isBotTurn() || isRemoteTurn();
}

function serializeState() {
  return {
    roundNum: state.onlineRoundNum || (onlineRoom.getRoom()?.roundNum || 1),
    players: state.players.map((p) => ({ name: p.name, score: p.score, onBoard: Boolean(p.onBoard) })),
    currentPlayer: state.currentPlayer,
    phase: state.phase === "rolling" ? "ready" : state.phase,
    remainingDice: state.remainingDice,
    rolledDice: state.rolledDice.map((d) => ({ value: d.value, selected: Boolean(d.selected) })),
    keptDice: [...state.keptDice],
    turnScore: state.turnScore,
    hotDiceJustTriggered: state.hotDiceJustTriggered,
    finalRoundTriggeredBy: state.finalRoundTriggeredBy,
    logs: state.logs.slice(0, 40),
    rollSeq: state.rollSeq,
    tableBannerText: state.tableBannerText,
    tableBannerKind: state.tableBannerKind,
  };
}

function pushOnlineState() {
  if (state.mode === "online" && onlineRoom.isReady()) {
    onlineRoom.pushState(serializeState());
  }
}

function syncModeButtons() {
  els.modePvpBtn.classList.toggle("active", state.mode === "pvp");
  els.modeBotBtn.classList.toggle("active", state.mode === "bot");
  els.modeOnlineBtn.classList.toggle("active", state.mode === "online");
  if (els.aiDiffWrap) els.aiDiffWrap.hidden = state.mode !== "bot";
  document.querySelectorAll("[data-ai-diff]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.aiDiff === state.aiDiff);
  });
}

function setAiDiff(diff) {
  if (!AI_DIFF_LABELS[diff]) return;
  state.aiDiff = diff;
  syncModeButtons();
  if (state.mode === "bot") {
    state.players[1].name = `Bot (${AI_DIFF_LABELS[diff]})`;
    render();
  }
}

function applyOnlinePlayersFromRoom(room) {
  if (!room?.players) return;
  state.players[0].name = room.players[0] || "Người chơi 1";
  state.players[1].name = room.players[1] || "Người chơi 2";
}

function applyRemoteState(snap) {
  if (!snap || typeof snap !== "object") return;
  const prevRollSeq = state.rollSeq;
  state.onlineRoundNum = snap.roundNum || state.onlineRoundNum;
  if (Array.isArray(snap.players) && snap.players.length === 2) {
    state.players = snap.players.map((p, idx) => ({
      name: p.name || `Người chơi ${idx + 1}`,
      score: Number(p.score) || 0,
      onBoard: Boolean(p.onBoard),
    }));
  }
  state.currentPlayer = snap.currentPlayer === 1 ? 1 : 0;
  state.phase = snap.phase || "ready";
  state.remainingDice = Number(snap.remainingDice) || 6;
  state.rolledDice = Array.isArray(snap.rolledDice)
    ? snap.rolledDice.map((d) => ({ value: Number(d.value) || 1, selected: Boolean(d.selected) }))
    : [];
  state.keptDice = Array.isArray(snap.keptDice) ? snap.keptDice.map(Number) : [];
  state.turnScore = Number(snap.turnScore) || 0;
  state.hotDiceJustTriggered = Boolean(snap.hotDiceJustTriggered);
  state.finalRoundTriggeredBy = snap.finalRoundTriggeredBy ?? null;
  state.logs = Array.isArray(snap.logs) ? snap.logs : [];
  state.rollSeq = Number(snap.rollSeq) || 0;
  showTableBanner(snap.tableBannerText || "", snap.tableBannerKind || "info");

  if (state.rollSeq !== prevRollSeq && state.rolledDice.length > 0) {
    fkTray3d?.rollTo(state.rolledDice.map((d) => d.value));
    playSfx("roll");
    if (state.phase === "farkle") {
      playSfx("lose");
      showFxToast("FARKLE! Mất hết điểm lượt này!", "rose");
    }
  }

  if (state.phase === "gameover") {
    showGameOverUi();
  } else {
    els.gameOverModal.hidden = true;
    render();
  }
}

const onlineRoom = createOnlineRoom({
  gameId: "farkle",
  anchorEl: els.onlineRoomMount,
  onEnterOnline: (_seat, room) => {
    clearBotTimer();
    state.mode = "online";
    state.onlineRoundNum = 0;
    state.statsRecorded = false;
    syncModeButtons();
    applyOnlinePlayersFromRoom(room);
    els.gameOverModal.hidden = true;
    render();
  },
  onRoomUpdate: (room, seat, meta) => {
    if (state.mode !== "online") return;
    applyOnlinePlayersFromRoom(room);

    if (room.phase === "playing") {
      const snap = room.state;
      const sameRoundSnap = snap && typeof snap === "object" && snap.roundNum === room.roundNum;
      if (sameRoundSnap && (meta.versionChanged || meta.phaseChanged || state.onlineRoundNum !== room.roundNum)) {
        applyRemoteState(snap);
      } else if (state.onlineRoundNum !== room.roundNum) {
        state.onlineRoundNum = room.roundNum;
        state.statsRecorded = false;
        state.players[0].score = 0;
        state.players[0].onBoard = false;
        state.players[1].score = 0;
        state.players[1].onBoard = false;
        state.currentPlayer = (room.firstSeat || 1) - 1;
        state.phase = "ready";
        state.remainingDice = 6;
        state.rolledDice = [];
        state.keptDice = [];
        state.turnScore = 0;
        state.hotDiceJustTriggered = false;
        state.finalRoundTriggeredBy = null;
        state.rollSeq = 0;
        state.logs = [];
        els.gameOverModal.hidden = true;
        showTableBanner("", "info");
        addLog(`Ván online #${room.roundNum} bắt đầu! ${state.players[state.currentPlayer].name} đi trước.`, "normal");
        render();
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

    render();
  },
  onExitOnline: () => {
    state.mode = "pvp";
    state.onlineRoundNum = 0;
    syncModeButtons();
    resetGame();
  },
});

function countFaces(values) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const v of values) {
    counts[v] += 1;
  }
  return counts;
}

/**
 * PlayMonster scoring (same roll only).
 * Every selected die must contribute to a scoring combo or single 1/5.
 */
function scoreSelection(values) {
  if (!values.length) {
    return { valid: false, score: 0, label: "Chưa chọn xí ngầu" };
  }

  const counts = countFaces(values);
  const nonZero = counts.slice(1).filter((c) => c > 0);

  // Special 6-dice combinations
  if (values.length === 6) {
    if (counts.slice(1).every((c) => c === 1)) {
      return { valid: true, score: 1500, label: "Sảnh 1–2–3–4–5–6" };
    }
    if (nonZero.length === 1 && nonZero[0] === 6) {
      return { valid: true, score: 3000, label: "Lục quý (6 giống)" };
    }
    if (nonZero.length === 2 && nonZero.every((c) => c === 3)) {
      return { valid: true, score: 2500, label: "2 bộ ba" };
    }
    if (nonZero.length === 2 && nonZero.includes(4) && nonZero.includes(2)) {
      return { valid: true, score: 1500, label: "Tứ quý + 1 đôi" };
    }
    if (nonZero.length === 3 && nonZero.every((c) => c === 2)) {
      return { valid: true, score: 1500, label: "3 đôi" };
    }
  }

  let total = 0;
  const parts = [];

  for (let face = 1; face <= 6; face += 1) {
    const c = counts[face];
    if (c === 0) continue;

    if (c === 6) {
      total += 3000;
      parts.push(`Lục quý ${face}`);
    } else if (c === 5) {
      total += 2000;
      parts.push(`Ngũ quý ${face}`);
    } else if (c === 4) {
      total += 1000;
      parts.push(`Tứ quý ${face}`);
    } else if (c === 3) {
      const pts = face === 1 ? 300 : face * 100;
      total += pts;
      parts.push(`Ba số ${face}`);
    } else if (face === 1) {
      total += c * 100;
      parts.push(`${c}×1`);
    } else if (face === 5) {
      total += c * 50;
      parts.push(`${c}×5`);
    } else {
      return {
        valid: false,
        score: 0,
        label: `Mặt ${face} lẻ không ăn điểm`,
      };
    }
  }

  return {
    valid: total > 0,
    score: total,
    label: parts.join(" + "),
  };
}

function hasScoringCombo(values) {
  if (!values.length) return false;
  const counts = countFaces(values);
  const nonZero = counts.slice(1).filter((c) => c > 0);

  if (values.length === 6) {
    if (counts.slice(1).every((c) => c === 1)) return true;
    if (nonZero.length === 2 && nonZero.every((c) => c === 3)) return true;
    if (nonZero.length === 2 && nonZero.includes(4) && nonZero.includes(2)) return true;
    if (nonZero.length === 3 && nonZero.every((c) => c === 2)) return true;
  }

  for (let face = 1; face <= 6; face += 1) {
    if (counts[face] >= 3) return true;
  }
  return counts[1] > 0 || counts[5] > 0;
}

/**
 * Find the highest-scoring valid subset of indices from rolledDice.
 * Used for both the suggestion button and Bot AI.
 */
function findBestScoringIndices(diceValues) {
  const n = diceValues.length;
  let bestIndices = [];
  let bestScore = 0;

  // All 2^n subsets (n <= 6, max 63 non-empty subsets — instant)
  for (let mask = 1; mask < 1 << n; mask += 1) {
    const idxs = [];
    const vals = [];
    for (let i = 0; i < n; i += 1) {
      if (mask & (1 << i)) {
        idxs.push(i);
        vals.push(diceValues[i]);
      }
    }
    const res = scoreSelection(vals);
    if (res.valid) {
      if (
        res.score > bestScore ||
        (res.score === bestScore && idxs.length > bestIndices.length)
      ) {
        bestScore = res.score;
        bestIndices = idxs;
      }
    }
  }
  return bestIndices;
}

function getSelectedValues() {
  return state.rolledDice.filter((d) => d.selected).map((d) => d.value);
}

function getCurrentSelectionEval() {
  return scoreSelection(getSelectedValues());
}

function addLog(text, type = "normal") {
  state.logs.unshift({ text, type });
  if (state.logs.length > 60) state.logs.pop();
}

function showTableBanner(text, kind = "info") {
  state.tableBannerText = text || "";
  state.tableBannerKind = kind || "info";
  if (!text) {
    els.tableBanner.hidden = true;
    els.tableBanner.textContent = "";
    els.tableBanner.className = "rounded-xl px-4 py-2.5 text-center font-display font-extrabold text-sm sm:text-base tracking-wide";
    return;
  }
  els.tableBanner.hidden = false;
  els.tableBanner.textContent = text;
  const cls =
    kind === "hot"
      ? "banner-hot"
      : kind === "farkle"
        ? "banner-farkle"
        : "banner-info";
  els.tableBanner.className = `rounded-xl px-4 py-2.5 text-center font-display font-extrabold text-sm sm:text-base tracking-wide ${cls}`;
}

function setMode(mode) {
  if (mode === "online") {
    clearBotTimer();
    state.mode = "online";
    syncModeButtons();
    onlineRoom.show();
    render();
    return;
  }
  if (onlineRoom.isActive()) {
    onlineRoom.hide();
  }
  state.mode = mode;
  syncModeButtons();
  resetGame();
}

function resetGame() {
  if (state.mode === "online") {
    if (onlineRoom.isReady()) {
      onlineRoom.requestRematch();
    } else {
      onlineRoom.show();
    }
    return;
  }
  clearBotTimer();
  state.players = [
    { name: "Người chơi 1", score: 0, onBoard: false },
    {
      name: state.mode === "bot" ? `Bot (${AI_DIFF_LABELS[state.aiDiff]})` : "Người chơi 2",
      score: 0,
      onBoard: false,
    },
  ];
  state.currentPlayer = 0;
  state.phase = "ready";
  state.remainingDice = 6;
  state.rolledDice = [];
  state.keptDice = [];
  state.turnScore = 0;
  state.hotDiceJustTriggered = false;
  state.finalRoundTriggeredBy = null;
  state.logs = [];
  state.rollSeq = 0;
  state.statsRecorded = false;
  els.gameOverModal.hidden = true;
  showTableBanner("", "info");
  addLog(
    `Ván mới (${state.mode === "bot" ? `Đấu với Bot - ${AI_DIFF_LABELS[state.aiDiff]}` : "2 Người cùng máy"}). Chạm mốc 10.000 điểm!`,
    "normal"
  );
  syncModeButtons();
  render();
}

let fkTray3d = null;
try {
  fkTray3d = createDiceTray3D(document.getElementById("fkDice3dHost"), { count: 6, values: [1, 2, 3, 4, 5, 6] });
  if (!fkTray3d) {
    const host = document.getElementById("fkDice3dHost");
    if (host) host.hidden = true;
  }
} catch (_) {
  fkTray3d = null;
}

function performRoll() {
  if (state.phase !== "ready" || isRemoteTurn()) return;
  const count = state.remainingDice;
  state.phase = "rolling";
  state.hotDiceJustTriggered = false;
  state.rollSeq += 1;
  showTableBanner("", "info");
  playSfx("roll");
  haptic(20);

  const values = rollDice(count);
  state.rolledDice = values.map((v) => ({ value: v, selected: false }));
  fkTray3d?.rollTo(values);
  els.rolledDiceRow.classList.add("rolling");
  render();

  setTimeout(() => {
    els.rolledDiceRow.classList.remove("rolling");
    if (!hasScoringCombo(values)) {
      state.phase = "farkle";
      const lost = state.turnScore;
      const pName = state.players[state.currentPlayer].name;
      state.turnScore = 0;
      playSfx("lose");
      haptic([40, 30, 40]);
      showFxToast("FARKLE! Mất hết điểm lượt này!", "rose");
      addLog(
        `💥 ${pName} đổ [${values.join("-")}] → FARKLE! Mất ${fmt(lost)} điểm chưa chốt.`,
        "farkle"
      );
      showTableBanner("💥 FARKLE! Không có xí ngầu ăn điểm — mất hết điểm lượt này!", "farkle");
      pushOnlineState();
      render();
      if (isBotTurn()) {
        state.botTimer = setTimeout(() => endTurn(), 1300);
      }
      return;
    }

    state.phase = "selecting";
    pushOnlineState();
    render();
    if (isBotTurn()) {
      state.botTimer = setTimeout(() => runBotSelection(), 650);
    }
  }, 360);
}

function toggleDie(index) {
  if (state.phase !== "selecting" || isActionLocked()) return;
  const die = state.rolledDice[index];
  if (!die) return;
  die.selected = !die.selected;
  pushOnlineState();
  render();
}

function applyBestSelection() {
  if (state.phase !== "selecting" || isActionLocked()) return;
  const vals = state.rolledDice.map((d) => d.value);
  const best = new Set(findBestScoringIndices(vals));
  state.rolledDice.forEach((d, idx) => {
    d.selected = best.has(idx);
  });
  pushOnlineState();
  render();
}

function keepAndRollAgain() {
  if (state.phase !== "selecting" || isRemoteTurn()) return;
  const ev = getCurrentSelectionEval();
  if (!ev.valid || ev.score <= 0) return;

  const pName = state.players[state.currentPlayer].name;
  const picked = state.rolledDice.filter((d) => d.selected).map((d) => d.value);
  state.turnScore += ev.score;
  state.keptDice.push(...picked);
  state.remainingDice -= picked.length;
  state.rolledDice = [];

  if (state.remainingDice === 0) {
    state.remainingDice = 6;
    state.keptDice = [];
    state.hotDiceJustTriggered = true;
    showTableBanner("🔥 HOT DICE! Đã giữ hết 6 viên — Đổ lại toàn bộ 6 xí ngầu!", "hot");
    playSfx("score");
    showFxToast("🔥 HOT DICE! Đổ lại cả 6 viên!", "gold");
    addLog(
      `🔥 ${pName} giữ ${ev.label} (+${fmt(ev.score)}) → HOT DICE! Tích lũy lượt: ${fmt(state.turnScore)}.`,
      "hot"
    );
  } else {
    showTableBanner(
      `Đã giữ ${ev.label} (+${fmt(ev.score)}). Còn ${state.remainingDice} viên để đổ tiếp!`,
      "info"
    );
    addLog(
      `${pName} giữ ${ev.label} (+${fmt(ev.score)}), tổng lượt ${fmt(state.turnScore)}.`,
      "normal"
    );
  }

  state.phase = "ready";
  pushOnlineState();
  render();
  if (isBotTurn()) {
    state.botTimer = setTimeout(() => performRoll(), 700);
  }
}

function bankTurn() {
  if (isRemoteTurn()) return;
  const player = state.players[state.currentPlayer];
  let totalToBank = state.turnScore;
  let picked = [];
  let evLabel = "";

  if (state.phase === "selecting") {
    const ev = getCurrentSelectionEval();
    if (!ev.valid || ev.score <= 0) return;
    totalToBank += ev.score;
    picked = state.rolledDice.filter((d) => d.selected).map((d) => d.value);
    evLabel = ` (${ev.label} +${fmt(ev.score)})`;
  } else if (state.phase !== "ready") {
    return;
  }

  if (totalToBank <= 0) return;
  if (!player.onBoard && totalToBank < MIN_OPEN_SCORE) return;

  player.score += totalToBank;
  player.onBoard = true;
  if (picked.length) state.keptDice.push(...picked);

  addLog(
    `✅ ${player.name} chốt +${fmt(totalToBank)} điểm${evLabel} → Tổng: ${fmt(player.score)}.`,
    "bank"
  );

  // Trigger final round if first player reaches >= 10000
  if (state.finalRoundTriggeredBy === null && player.score >= TARGET_SCORE) {
    state.finalRoundTriggeredBy = state.currentPlayer;
    addLog(
      `🏁 ${player.name} đã chạm mốc ${fmt(TARGET_SCORE)} điểm! Đối thủ có 1 lượt cuối cùng.`,
      "hot"
    );
  }

  endTurn();
}

function endTurn() {
  if (isRemoteTurn()) return;
  clearBotTimer();
  const nextPlayer = state.currentPlayer === 0 ? 1 : 0;

  // If the player who just finished was the final challenger after someone hit 10,000
  if (
    state.finalRoundTriggeredBy !== null &&
    nextPlayer === state.finalRoundTriggeredBy
  ) {
    finishGame();
    return;
  }

  state.currentPlayer = nextPlayer;
  state.phase = "ready";
  state.remainingDice = 6;
  state.rolledDice = [];
  state.keptDice = [];
  state.turnScore = 0;
  state.hotDiceJustTriggered = false;
  showTableBanner("", "info");
  pushOnlineState();
  render();

  if (isBotTurn()) {
    state.botTimer = setTimeout(() => performRoll(), 750);
  }
}

function recordStatsIfNeeded() {
  if (state.statsRecorded || state.phase !== "gameover") return;
  state.statsRecorded = true;
  const p0 = state.players[0];
  const p1 = state.players[1];
  let result = "draw";
  let myScore = p0.score;
  if (state.mode === "online") {
    const myIdx = Math.max(0, onlineRoom.getSeat() - 1);
    const oppIdx = 1 - myIdx;
    myScore = state.players[myIdx].score;
    result = state.players[myIdx].score > state.players[oppIdx].score
      ? "win"
      : state.players[myIdx].score < state.players[oppIdx].score
        ? "loss"
        : "draw";
  } else {
    result = p0.score > p1.score ? "win" : p0.score < p1.score ? "loss" : "draw";
  }
  recordGameResult("farkle", result, myScore);
}

function showGameOverUi() {
  const p0 = state.players[0];
  const p1 = state.players[1];
  const myIdx = state.mode === "online" ? Math.max(0, onlineRoom.getSeat() - 1) : 0;

  if (p0.score > p1.score) {
    els.winnerEmoji.textContent = "🏆";
    els.winnerTitle.textContent = `${p0.name} chiến thắng!`;
    els.winnerSubtitle.textContent = `Dẫn trước ${fmt(p0.score - p1.score)} điểm sau lượt cuối.`;
    if (state.mode === "online" && myIdx !== 0) playSfx("lose");
    else { playSfx("win"); launchConfetti({ count: 90 }); }
  } else if (p1.score > p0.score) {
    els.winnerEmoji.textContent = state.mode === "bot" ? "🤖" : "🏆";
    els.winnerTitle.textContent = `${p1.name} chiến thắng!`;
    els.winnerSubtitle.textContent = `Dẫn trước ${fmt(p1.score - p0.score)} điểm sau lượt cuối.`;
    if (state.mode === "bot" || (state.mode === "online" && myIdx !== 1)) playSfx("lose");
    else { playSfx("win"); launchConfetti({ count: 90 }); }
  } else {
    els.winnerEmoji.textContent = "🤝";
    els.winnerTitle.textContent = "Hòa nhau ngoạn mục!";
    els.winnerSubtitle.textContent = `Cả hai cùng đạt ${fmt(p0.score)} điểm.`;
  }

  els.finalScoresGrid.innerHTML = state.players
    .map(
      (p) => `
      <div class="rounded-xl bg-dark-surface-container border border-gold/30 p-3">
        <div class="text-xs text-dark-on-surface-variant truncate">${escapeHtml(p.name)}</div>
        <div class="font-mono font-extrabold text-2xl text-gold mt-1">${fmt(p.score)}</div>
      </div>`
    )
    .join("");

  recordStatsIfNeeded();
  els.gameOverModal.hidden = false;
  render();
}

function finishGame() {
  state.phase = "gameover";
  const p0 = state.players[0];
  const p1 = state.players[1];
  addLog(`🏆 Kết thúc trận: ${p0.name} (${fmt(p0.score)}) — ${p1.name} (${fmt(p1.score)}).`, "bank");

  if (state.mode === "online" && onlineRoom.isReady()) {
    const winnerSeat = p0.score > p1.score ? 1 : p1.score > p0.score ? 2 : 0;
    pushOnlineState();
    onlineRoom.reportFinish(winnerSeat);
  }

  showGameOverUi();
}

function findOptimalSubsetForHardBot(diceValues, turnScore, botOnBoard) {
  const n = diceValues.length;
  let bestIndices = [];
  let bestEv = -Infinity;

  for (let mask = 1; mask < 1 << n; mask += 1) {
    const idxs = [];
    const vals = [];
    for (let i = 0; i < n; i += 1) {
      if (mask & (1 << i)) {
        idxs.push(i);
        vals.push(diceValues[i]);
      }
    }
    const res = scoreSelection(vals);
    if (!res.valid || res.score <= 0) continue;

    const remAfter = n - idxs.length;
    const totalIfKept = turnScore + res.score;
    const fProb = remAfter === 0 ? 0 : FARKLE_PROB[remAfter];
    const expGain = remAfter === 0 ? EXPECTED_ROLL[6] : EXPECTED_ROLL[remAfter];
    const rollEv = remAfter === 0
      ? totalIfKept + expGain
      : totalIfKept + (1 - fProb) * expGain - fProb * totalIfKept;

    const canStopHere = botOnBoard || totalIfKept >= MIN_OPEN_SCORE;
    const nodeEv = canStopHere ? Math.max(totalIfKept, rollEv) : rollEv;

    if (nodeEv > bestEv || (nodeEv === bestEv && res.score > scoreSelection(bestIndices.map((i) => diceValues[i])).score)) {
      bestEv = nodeEv;
      bestIndices = idxs;
    }
  }
  return bestIndices;
}

function pickSuboptimalIndicesForEasyBot(diceValues) {
  const n = diceValues.length;
  const best = findBestScoringIndices(diceValues);
  if (best.length <= 1 || Math.random() > 0.45) return best;

  // Pick a smaller valid subset (e.g. only one scoring die like a single 1 or 5)
  const validSubsets = [];
  for (let mask = 1; mask < 1 << n; mask += 1) {
    const idxs = [];
    const vals = [];
    for (let i = 0; i < n; i += 1) {
      if (mask & (1 << i)) {
        idxs.push(i);
        vals.push(diceValues[i]);
      }
    }
    const res = scoreSelection(vals);
    if (res.valid && res.score > 0 && idxs.length < best.length) {
      validSubsets.push(idxs);
    }
  }
  if (!validSubsets.length) return best;
  return validSubsets[Math.floor(Math.random() * validSubsets.length)];
}

function runBotSelection() {
  if (!isBotTurn() || state.phase !== "selecting") return;

  const vals = state.rolledDice.map((d) => d.value);
  const bot = state.players[1];
  const opp = state.players[0];

  let pickedIdxs;
  if (state.aiDiff === "easy") {
    pickedIdxs = pickSuboptimalIndicesForEasyBot(vals);
  } else if (state.aiDiff === "hard") {
    pickedIdxs = findOptimalSubsetForHardBot(vals, state.turnScore, bot.onBoard);
  } else {
    pickedIdxs = findBestScoringIndices(vals);
  }

  state.rolledDice.forEach((d, i) => {
    d.selected = pickedIdxs.includes(i);
  });
  render();

  const ev = getCurrentSelectionEval();
  const potentialTotal = state.turnScore + ev.score;
  const remainingAfter = state.remainingDice - pickedIdxs.length;
  const canBank = bot.onBoard || potentialTotal >= MIN_OPEN_SCORE;
  const inFinalChase = state.finalRoundTriggeredBy === 0;

  let shouldBank = false;
  if (inFinalChase) {
    shouldBank = canBank && bot.score + potentialTotal > opp.score;
  } else if (bot.score + potentialTotal >= TARGET_SCORE) {
    shouldBank = true;
  } else if (remainingAfter === 0) {
    shouldBank = false; // Hot dice!
  } else if (state.aiDiff === "easy") {
    // Conservative: banks low early
    if (!bot.onBoard) shouldBank = canBank;
    else shouldBank = potentialTotal >= 250 || remainingAfter <= 3;
  } else if (state.aiDiff === "hard") {
    const fProb = FARKLE_PROB[remainingAfter] ?? 0.5;
    const expGain = EXPECTED_ROLL[remainingAfter] ?? 80;
    const lead = bot.score - opp.score;
    const riskFactor = lead > 1500 ? 1.18 : lead < -1500 ? 0.85 : 1.0;
    if (!bot.onBoard) {
      shouldBank = canBank && fProb * potentialTotal * riskFactor >= (1 - fProb) * expGain * 0.9;
    } else {
      shouldBank = fProb * potentialTotal * riskFactor >= (1 - fProb) * expGain;
    }
  } else {
    // Medium: balanced heuristic
    if (!bot.onBoard) {
      shouldBank = canBank && (potentialTotal >= 550 || remainingAfter <= 2);
    } else if (remainingAfter === 1) {
      shouldBank = true;
    } else if (remainingAfter === 2) {
      shouldBank = potentialTotal >= 350;
    } else {
      shouldBank = potentialTotal >= 700;
    }
  }

  state.botTimer = setTimeout(() => {
    if (!isBotTurn() || state.phase !== "selecting") return;
    if (shouldBank) {
      bankTurn();
    } else {
      keepAndRollAgain();
    }
  }, 850);
}

function renderScoreboard() {
  state.players.forEach((p, idx) => {
    const card = document.getElementById(`playerCard${idx}`);
    const nameEl = document.getElementById(`playerName${idx}`);
    const boardEl = document.getElementById(`playerBoard${idx}`);
    const badgeEl = document.getElementById(`playerTurnBadge${idx}`);
    const scoreEl = document.getElementById(`playerScore${idx}`);
    const barEl = document.getElementById(`playerBar${idx}`);
    const iconEl = document.getElementById(`playerIcon${idx}`);

    const active = idx === state.currentPlayer && state.phase !== "gameover";
    card.classList.toggle("active-turn", active);
    badgeEl.classList.toggle("hidden", !active);
    nameEl.textContent = p.name;
    if (idx === 1 && iconEl) iconEl.textContent = state.mode === "bot" ? "🤖" : "👥";
    boardEl.textContent = p.onBoard
      ? "Đã lên bảng"
      : `Chưa lên bảng (cần ≥ ${MIN_OPEN_SCORE})`;
    scoreEl.textContent = fmt(p.score);
    const pct = Math.min(100, (p.score / TARGET_SCORE) * 100);
    barEl.style.width = `${pct}%`;
  });
}

function render() {
  renderScoreboard();

  const p = state.players[state.currentPlayer];
  const ev = getCurrentSelectionEval();
  const selScore = state.phase === "selecting" && ev.valid ? ev.score : 0;
  const totalBank = state.turnScore + selScore;
  const botTurn = isBotTurn();
  const lockedTurn = isActionLocked();

  els.finalTurnBadge.hidden = state.finalRoundTriggeredBy === null || state.phase === "gameover";
  els.turnScoreVal.textContent = fmt(state.turnScore);
  els.selectedScoreVal.textContent = ev.valid ? `+${fmt(selScore)}` : "—";
  els.selectedScoreVal.className = `font-mono font-extrabold text-lg sm:text-2xl ${
    state.phase === "selecting" && getSelectedValues().length > 0 && !ev.valid
      ? "text-red-400"
      : "text-emerald-300"
  }`;
  els.totalBankPreview.textContent = fmt(totalBank);
  els.remainingDiceCount.textContent = String(state.remainingDice);

  // Status banner
  if (state.mode === "online" && !onlineRoom.isReady()) {
    els.statusDot.className = "w-3 h-3 rounded-full bg-gold animate-pulse shrink-0";
    els.statusTitle.textContent = "Đang chờ phòng Online 2 người...";
    els.statusSubtitle.textContent = "Tạo phòng, ghép ngẫu nhiên hoặc sẵn sàng trong bảng phòng.";
  } else if (state.phase === "gameover") {
    els.statusDot.className = "w-3 h-3 rounded-full bg-gold shrink-0";
    els.statusTitle.textContent = "Trận đấu đã kết thúc";
    els.statusSubtitle.textContent = "Bấm Chơi lại để mở ván mới.";
  } else if (state.phase === "farkle") {
    els.statusDot.className = "w-3 h-3 rounded-full bg-red-500 animate-pulse shrink-0";
    els.statusTitle.textContent = `${p.name} dính FARKLE!`;
    els.statusSubtitle.textContent = botTurn
      ? "Bot đang chuyển lượt..."
      : lockedTurn
        ? "Đang chờ đối thủ qua lượt..."
        : "Bấm Qua lượt để chuyển sang người tiếp theo.";
  } else if (state.phase === "ready") {
    els.statusDot.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse shrink-0";
    els.statusTitle.textContent = `Lượt của ${p.name}`;
    els.statusSubtitle.textContent = lockedTurn
      ? "Đang chờ đối thủ đổ xí ngầu..."
      : state.hotDiceJustTriggered
        ? "Hot Dice! Đổ lại 6 viên hoặc Chốt điểm ngay."
        : `Bấm Đổ ${state.remainingDice} xí ngầu để tiếp tục.`;
  } else if (state.phase === "rolling") {
    els.statusDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse shrink-0";
    els.statusTitle.textContent = `${p.name} đang đổ xí ngầu...`;
    els.statusSubtitle.textContent = "Chờ kết quả.";
  } else {
    els.statusDot.className = "w-3 h-3 rounded-full bg-gold animate-pulse shrink-0";
    els.statusTitle.textContent = `Lượt của ${p.name}`;
    els.statusSubtitle.textContent = botTurn
      ? "Bot đang tính toán tổ hợp điểm..."
      : lockedTurn
        ? "Đang chờ đối thủ chọn xí ngầu..."
        : ev.valid
          ? `Đang chọn: ${ev.label} (+${fmt(ev.score)} điểm)`
          : getSelectedValues().length > 0
            ? `Không hợp lệ: ${ev.label}`
            : "Chọn ít nhất 1 tổ hợp/viên ăn điểm để tiếp tục.";
  }

  // Selection hint
  if (state.phase === "selecting") {
    const selectedCount = getSelectedValues().length;
    if (selectedCount === 0) {
      els.selectionHint.textContent = "Bấm vào xí ngầu để chọn tổ hợp ăn điểm";
    } else if (ev.valid) {
      els.selectionHint.textContent = `Hợp lệ: ${ev.label} (+${fmt(ev.score)})`;
    } else {
      els.selectionHint.textContent = `⚠ ${ev.label}`;
    }
  } else {
    els.selectionHint.textContent = "";
  }

  // Rolled dice area
  if (!state.rolledDice.length) {
    els.rolledDiceRow.innerHTML = `<div class="text-xs sm:text-sm text-emerald-100/60">Bấm "Đổ ${state.remainingDice} xí ngầu" để tung xí ngầu.</div>`;
  } else {
    const size = window.innerWidth < 640 ? 50 : 62;
    els.rolledDiceRow.innerHTML = state.rolledDice
      .map((d, idx) => {
        const cls = [
          "die-btn",
          d.selected ? "selected" : "",
          state.phase === "farkle" ? "farkle-die" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const disabled = state.phase !== "selecting" || lockedTurn ? "disabled" : "";
        return `<button type="button" class="${cls}" data-die-idx="${idx}" ${disabled} aria-label="Xí ngầu mặt ${d.value}">
          ${dieSvg(d.value, { size, selected: d.selected, theme: "white" })}
        </button>`;
      })
      .join("");

    els.rolledDiceRow.querySelectorAll("[data-die-idx]").forEach((btn) => {
      btn.addEventListener("click", () => toggleDie(Number(btn.dataset.dieIdx)));
    });
  }

  // Kept dice area
  if (!state.keptDice.length) {
    els.keptDiceRow.innerHTML = `<span class="text-xs text-emerald-100/45">Chưa giữ viên nào trong lần tích lũy hiện tại.</span>`;
  } else {
    els.keptDiceRow.innerHTML = state.keptDice
      .map((v) => dieSvg(v, { size: 32, theme: "gold" }))
      .join("");
  }

  // Action buttons
  const canRoll = state.phase === "ready" && !lockedTurn;
  els.rollBtn.hidden = !(state.phase === "ready" || state.phase === "rolling");
  els.rollBtn.disabled = !canRoll;
  els.rollBtnLabel.textContent = state.hotDiceJustTriggered
    ? "Hot Dice! Đổ 6 xí ngầu"
    : `Đổ ${state.remainingDice} xí ngầu`;

  els.autoPickBtn.hidden = state.phase !== "selecting" || lockedTurn;

  const selectedCount = getSelectedValues().length;
  const remainingAfter = state.remainingDice - selectedCount;
  const canKeepRoll = state.phase === "selecting" && ev.valid && ev.score > 0 && !lockedTurn;
  els.keepRollBtn.hidden = state.phase === "farkle" || state.phase === "gameover";
  els.keepRollBtn.disabled = !canKeepRoll;
  els.keepRollLabel.textContent =
    canKeepRoll && remainingAfter === 0
      ? "Giữ hết (Hot Dice!)"
      : "Giữ điểm & Đổ tiếp";

  const meetsOpen = p.onBoard || totalBank >= MIN_OPEN_SCORE;
  const canBank =
    !lockedTurn &&
    meetsOpen &&
    totalBank > 0 &&
    ((state.phase === "selecting" && ev.valid && ev.score > 0) ||
      (state.phase === "ready" && state.turnScore > 0));
  els.bankBtn.hidden = state.phase === "farkle" || state.phase === "gameover";
  els.bankBtn.disabled = !canBank;
  if (!p.onBoard && totalBank > 0 && totalBank < MIN_OPEN_SCORE && !lockedTurn) {
    els.bankBtnLabel.textContent = `Cần ≥ ${MIN_OPEN_SCORE} để chốt`;
  } else {
    els.bankBtnLabel.textContent = totalBank > 0 ? `Chốt ${fmt(totalBank)} điểm` : "Chốt điểm";
  }

  els.passBtn.hidden = state.phase !== "farkle" || lockedTurn;

  // Log list
  els.logCountBadge.textContent = String(state.logs.length);
  if (!state.logs.length) {
    els.logList.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có diễn biến nào.</div>`;
  } else {
    els.logList.innerHTML = state.logs
      .map((item) => {
        const cls =
          item.type === "farkle"
            ? "log-item-farkle"
            : item.type === "bank"
              ? "log-item-bank"
              : item.type === "hot"
                ? "log-item-hot"
                : "bg-dark-surface-container-low border-white/10";
        return `<div class="rounded-lg border px-2.5 py-2 leading-relaxed ${cls}">${escapeHtml(item.text)}</div>`;
      })
      .join("");
  }
}

function bindEvents() {
  els.modePvpBtn.addEventListener("click", () => setMode("pvp"));
  els.modeBotBtn.addEventListener("click", () => setMode("bot"));
  els.modeOnlineBtn.addEventListener("click", () => setMode("online"));
  document.querySelectorAll("[data-ai-diff]").forEach((btn) => {
    btn.addEventListener("click", () => setAiDiff(btn.dataset.aiDiff));
  });
  els.resetBtn.addEventListener("click", resetGame);
  els.rollBtn.addEventListener("click", performRoll);
  els.autoPickBtn.addEventListener("click", applyBestSelection);
  els.keepRollBtn.addEventListener("click", keepAndRollAgain);
  els.bankBtn.addEventListener("click", bankTurn);
  els.passBtn.addEventListener("click", endTurn);

  const openRules = () => { els.rulesModal.hidden = false; };
  const closeRules = () => { els.rulesModal.hidden = true; };
  els.rulesBtn.addEventListener("click", openRules);
  els.closeRulesBtn.addEventListener("click", closeRules);
  els.closeRulesFooterBtn.addEventListener("click", closeRules);
  els.rulesModal.addEventListener("click", (e) => {
    if (e.target === els.rulesModal) closeRules();
  });

  els.closeGameOverBtn.addEventListener("click", () => {
    els.gameOverModal.hidden = true;
  });
  els.playAgainModalBtn.addEventListener("click", resetGame);
  window.addEventListener("resize", () => render());
}

async function init() {
  await mountVipShell("lobby");
  bindEvents();
  if (!onlineRoom.autoJoinFromUrl()) {
    resetGame();
  }
}

init();
