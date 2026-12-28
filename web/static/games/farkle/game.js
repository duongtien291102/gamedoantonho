import { dieSvg, playDiceRollSound, rollDice } from "/shared/dice-ui.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";

const TARGET_SCORE = 10000;
const MIN_OPEN_SCORE = 500;

const state = {
  mode: "pvp", // "pvp" | "bot"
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
};

const els = {
  modePvpBtn: document.getElementById("modePvpBtn"),
  modeBotBtn: document.getElementById("modeBotBtn"),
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
  state.mode = mode;
  els.modePvpBtn.classList.toggle("active", mode === "pvp");
  els.modeBotBtn.classList.toggle("active", mode === "bot");
  resetGame();
}

function resetGame() {
  clearBotTimer();
  state.players = [
    { name: "Người chơi 1", score: 0, onBoard: false },
    {
      name: state.mode === "bot" ? "Bot Hoằng Viễn" : "Người chơi 2",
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
  els.gameOverModal.hidden = true;
  showTableBanner("", "info");
  addLog(
    `Ván mới (${state.mode === "bot" ? "Đấu với Bot" : "2 Người cùng máy"}). Chạm mốc 10.000 điểm!`,
    "normal"
  );
  render();
}

function performRoll() {
  if (state.phase !== "ready") return;
  const count = state.remainingDice;
  state.phase = "rolling";
  state.hotDiceJustTriggered = false;
  showTableBanner("", "info");
  playDiceRollSound();

  const values = rollDice(count);
  state.rolledDice = values.map((v) => ({ value: v, selected: false }));
  els.rolledDiceRow.classList.add("rolling");
  render();

  setTimeout(() => {
    els.rolledDiceRow.classList.remove("rolling");
    if (!hasScoringCombo(values)) {
      state.phase = "farkle";
      const lost = state.turnScore;
      const pName = state.players[state.currentPlayer].name;
      state.turnScore = 0;
      addLog(
        `💥 ${pName} đổ [${values.join("-")}] → FARKLE! Mất ${fmt(lost)} điểm chưa chốt.`,
        "farkle"
      );
      showTableBanner("💥 FARKLE! Không có xí ngầu ăn điểm — mất hết điểm lượt này!", "farkle");
      render();
      if (isBotTurn()) {
        state.botTimer = setTimeout(() => endTurn(), 1300);
      }
      return;
    }

    state.phase = "selecting";
    render();
    if (isBotTurn()) {
      state.botTimer = setTimeout(() => runBotSelection(), 650);
    }
  }, 360);
}

function toggleDie(index) {
  if (state.phase !== "selecting" || isBotTurn()) return;
  const die = state.rolledDice[index];
  if (!die) return;
  die.selected = !die.selected;
  render();
}

function applyBestSelection() {
  if (state.phase !== "selecting" || isBotTurn()) return;
  const vals = state.rolledDice.map((d) => d.value);
  const best = new Set(findBestScoringIndices(vals));
  state.rolledDice.forEach((d, idx) => {
    d.selected = best.has(idx);
  });
  render();
}

function keepAndRollAgain() {
  if (state.phase !== "selecting") return;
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
  render();
  if (isBotTurn()) {
    state.botTimer = setTimeout(() => performRoll(), 700);
  }
}

function bankTurn() {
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
  render();

  if (isBotTurn()) {
    state.botTimer = setTimeout(() => performRoll(), 750);
  }
}

function finishGame() {
  state.phase = "gameover";
  const p0 = state.players[0];
  const p1 = state.players[1];

  if (p0.score > p1.score) {
    els.winnerEmoji.textContent = "🏆";
    els.winnerTitle.textContent = `${p0.name} chiến thắng!`;
    els.winnerSubtitle.textContent = `Dẫn trước ${fmt(p0.score - p1.score)} điểm sau lượt cuối.`;
  } else if (p1.score > p0.score) {
    els.winnerEmoji.textContent = state.mode === "bot" ? "🤖" : "🏆";
    els.winnerTitle.textContent = `${p1.name} chiến thắng!`;
    els.winnerSubtitle.textContent = `Dẫn trước ${fmt(p1.score - p0.score)} điểm sau lượt cuối.`;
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

  addLog(`🏆 Kết thúc trận: ${p0.name} (${fmt(p0.score)}) — ${p1.name} (${fmt(p1.score)}).`, "bank");
  els.gameOverModal.hidden = false;
  render();
}

function runBotSelection() {
  if (!isBotTurn() || state.phase !== "selecting") return;

  const vals = state.rolledDice.map((d) => d.value);
  const bestIdxs = findBestScoringIndices(vals);
  state.rolledDice.forEach((d, i) => {
    d.selected = bestIdxs.includes(i);
  });
  render();

  const ev = getCurrentSelectionEval();
  const bot = state.players[1];
  const opp = state.players[0];
  const potentialTotal = state.turnScore + ev.score;
  const remainingAfter = state.remainingDice - bestIdxs.length;
  const canBank = bot.onBoard || potentialTotal >= MIN_OPEN_SCORE;
  const inFinalChase = state.finalRoundTriggeredBy === 0;

  let shouldBank = false;
  if (inFinalChase) {
    // Must beat opponent to win!
    shouldBank = canBank && bot.score + potentialTotal > opp.score;
  } else if (remainingAfter === 0) {
    // Always roll Hot Dice unless already reached 10,000+ safely
    shouldBank = bot.score + potentialTotal >= TARGET_SCORE;
  } else if (!bot.onBoard) {
    shouldBank = canBank && (potentialTotal >= 550 || remainingAfter <= 2);
  } else if (bot.score + potentialTotal >= TARGET_SCORE) {
    shouldBank = true;
  } else if (remainingAfter === 1) {
    shouldBank = true;
  } else if (remainingAfter === 2) {
    shouldBank = potentialTotal >= 350;
  } else {
    shouldBank = potentialTotal >= 700;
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
  if (state.phase === "gameover") {
    els.statusDot.className = "w-3 h-3 rounded-full bg-gold shrink-0";
    els.statusTitle.textContent = "Trận đấu đã kết thúc";
    els.statusSubtitle.textContent = "Bấm Chơi lại để mở ván mới.";
  } else if (state.phase === "farkle") {
    els.statusDot.className = "w-3 h-3 rounded-full bg-red-500 animate-pulse shrink-0";
    els.statusTitle.textContent = `${p.name} dính FARKLE!`;
    els.statusSubtitle.textContent = botTurn
      ? "Bot đang chuyển lượt..."
      : "Bấm Qua lượt để chuyển sang người tiếp theo.";
  } else if (state.phase === "ready") {
    els.statusDot.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse shrink-0";
    els.statusTitle.textContent = `Lượt của ${p.name}`;
    els.statusSubtitle.textContent = state.hotDiceJustTriggered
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
        const disabled = state.phase !== "selecting" || botTurn ? "disabled" : "";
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
  const canRoll = state.phase === "ready" && !botTurn;
  els.rollBtn.hidden = !(state.phase === "ready" || state.phase === "rolling");
  els.rollBtn.disabled = !canRoll;
  els.rollBtnLabel.textContent = state.hotDiceJustTriggered
    ? "Hot Dice! Đổ 6 xí ngầu"
    : `Đổ ${state.remainingDice} xí ngầu`;

  els.autoPickBtn.hidden = state.phase !== "selecting" || botTurn;

  const selectedCount = getSelectedValues().length;
  const remainingAfter = state.remainingDice - selectedCount;
  const canKeepRoll = state.phase === "selecting" && ev.valid && ev.score > 0 && !botTurn;
  els.keepRollBtn.hidden = state.phase === "farkle" || state.phase === "gameover";
  els.keepRollBtn.disabled = !canKeepRoll;
  els.keepRollLabel.textContent =
    canKeepRoll && remainingAfter === 0
      ? "Giữ hết (Hot Dice!)"
      : "Giữ điểm & Đổ tiếp";

  const meetsOpen = p.onBoard || totalBank >= MIN_OPEN_SCORE;
  const canBank =
    !botTurn &&
    meetsOpen &&
    totalBank > 0 &&
    ((state.phase === "selecting" && ev.valid && ev.score > 0) ||
      (state.phase === "ready" && state.turnScore > 0));
  els.bankBtn.hidden = state.phase === "farkle" || state.phase === "gameover";
  els.bankBtn.disabled = !canBank;
  if (!p.onBoard && totalBank > 0 && totalBank < MIN_OPEN_SCORE && !botTurn) {
    els.bankBtnLabel.textContent = `Cần ≥ ${MIN_OPEN_SCORE} để chốt`;
  } else {
    els.bankBtnLabel.textContent = totalBank > 0 ? `Chốt ${fmt(totalBank)} điểm` : "Chốt điểm";
  }

  els.passBtn.hidden = state.phase !== "farkle" || botTurn;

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
  resetGame();
}

init();
