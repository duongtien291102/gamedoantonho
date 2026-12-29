import { mountVipShell, escapeHtml } from "/shared/shell.js";
import { dieSvg, rollDice, playDiceRollSound } from "/shared/dice-ui.js";
import { createDiceTray3D } from "/shared/dice-3d.js";
import { haptic, launchConfetti, playSfx, showFxToast } from "/shared/game-fx.js";

const DIFF_CONFIG = {
  easy: { label: "Dễ", minMs: 1450, maxMs: 2100 },
  medium: { label: "Vừa", minMs: 850, maxMs: 1300 },
  hard: { label: "Khó", minMs: 480, maxMs: 780 },
};

const BOT_PROFILES = [
  { id: "bot1", name: "Minh Anh", avatar: "M", theme: "blue" },
  { id: "bot2", name: "Hạo Nhiên", avatar: "H", theme: "green" },
  { id: "bot3", name: "Linh Đan", avatar: "L", theme: "purple" },
];

const state = {
  mode: "classic", // "classic" | "splitzi"
  difficulty: "medium",
  phase: "idle", // "idle" | "racing" | "finished"
  playerDice: Array(10).fill(1),
  playerLocked: Array(10).fill(false),
  rollingFlags: Array(10).fill(false),
  rollCount: 0,
  startTime: 0,
  elapsedMs: 0,
  timerHandle: null,
  bots: [],
  botTimers: [],
  winnerId: null,
};

const el = {
  modeClassicBtn: document.getElementById("modeClassicBtn"),
  modeSplitziBtn: document.getElementById("modeSplitziBtn"),
  diffBtns: [...document.querySelectorAll(".diff-btn")],
  timerText: document.getElementById("timerText"),
  rollCountText: document.getElementById("rollCountText"),
  lockedCountText: document.getElementById("lockedCountText"),
  statusDot: document.getElementById("statusDot"),
  statusTitle: document.getElementById("statusTitle"),
  statusSub: document.getElementById("statusSub"),
  targetBadge: document.getElementById("targetBadge"),
  playerMatchHint: document.getElementById("playerMatchHint"),
  unlockAllBtn: document.getElementById("unlockAllBtn"),
  playerDiceGrid: document.getElementById("playerDiceGrid"),
  quickLockRow: document.getElementById("quickLockRow"),
  startBtn: document.getElementById("startBtn"),
  rollBtn: document.getElementById("rollBtn"),
  tenziBtn: document.getElementById("tenziBtn"),
  botSpeedLabel: document.getElementById("botSpeedLabel"),
  botsContainer: document.getElementById("botsContainer"),
  resetBtn: document.getElementById("resetBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  okRulesBtn: document.getElementById("okRulesBtn"),
  resultModal: document.getElementById("resultModal"),
  resultIcon: document.getElementById("resultIcon"),
  resultTitle: document.getElementById("resultTitle"),
  resultSub: document.getElementById("resultSub"),
  resTime: document.getElementById("resTime"),
  resRolls: document.getElementById("resRolls"),
  closeResultBtn: document.getElementById("closeResultBtn"),
  playAgainModalBtn: document.getElementById("playAgainModalBtn"),
};

const tenziDice3dHostEl = document.getElementById("tenziDice3dHost");
let tenziTray3d = null;
try {
  tenziTray3d = createDiceTray3D(tenziDice3dHostEl, {
    count: 10,
    values: Array.from({ length: 10 }, (_, i) => (i % 6) + 1),
  });
  if (!tenziTray3d && tenziDice3dHostEl) tenziDice3dHostEl.hidden = true;
} catch (_) {
  tenziTray3d = null;
  if (tenziDice3dHostEl) tenziDice3dHostEl.hidden = true;
}

function clearAllTimers() {
  if (state.timerHandle) {
    clearInterval(state.timerHandle);
    state.timerHandle = null;
  }
  state.botTimers.forEach((t) => clearTimeout(t));
  state.botTimers = [];
}

function initBots() {
  state.bots = BOT_PROFILES.map((p) => ({
    ...p,
    dice: rollDice(10),
    locked: Array(10).fill(false),
    rolling: Array(10).fill(false),
    rolls: 0,
    progress: 0,
    targetLabel: "—",
    done: false,
  }));
}

function countFaces(dice) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const v of dice) counts[v]++;
  return counts;
}

function evaluateTenziWin(dice, locked) {
  const allLocked = locked.every(Boolean);
  if (!allLocked) return false;
  const counts = countFaces(dice);
  if (state.mode === "classic") {
    return counts.some((c) => c === 10);
  }
  // splitzi: 5 of one face + 5 of another distinct face
  const fives = counts.filter((c) => c === 5).length;
  return fives === 2;
}

function computeProgress(dice, locked) {
  const lockedDice = dice.filter((_, i) => locked[i]);
  if (lockedDice.length === 0) return { count: 0, label: "Chưa khóa" };
  const counts = countFaces(lockedDice);
  if (state.mode === "classic") {
    let bestFace = 1;
    let bestCount = 0;
    for (let f = 1; f <= 6; f++) {
      if (counts[f] > bestCount) {
        bestCount = counts[f];
        bestFace = f;
      }
    }
    return { count: bestCount, label: `Mục tiêu số ${bestFace}` };
  }
  // splitzi
  const ranked = [];
  for (let f = 1; f <= 6; f++) {
    if (counts[f] > 0) ranked.push({ f, c: counts[f] });
  }
  ranked.sort((a, b) => b.c - a.c);
  const first = Math.min(5, ranked[0]?.c || 0);
  const second = Math.min(5, ranked[1]?.c || 0);
  const label = ranked.length >= 2
    ? `Cặp số ${ranked[0].f} & ${ranked[1].f}`
    : `Đang gom số ${ranked[0]?.f || "?"}`;
  return { count: first + second, label };
}

function playerMatchesAllTen() {
  const counts = countFaces(state.playerDice);
  if (state.mode === "classic") return counts.some((c) => c === 10);
  return counts.filter((c) => c === 5).length === 2;
}

function renderPlayerArea() {
  const lockedCount = state.playerLocked.filter(Boolean).length;
  el.lockedCountText.textContent = String(lockedCount);
  el.rollCountText.textContent = String(state.rollCount);
  el.unlockAllBtn.disabled = state.phase !== "racing" || lockedCount === 0;

  // Player dice grid
  el.playerDiceGrid.innerHTML = state.playerDice
    .map((val, i) => {
      const locked = state.playerLocked[i];
      const rolling = state.rollingFlags[i];
      const cls = [
        "die-slot",
        locked ? "locked" : "",
        rolling ? "rolling" : "",
      ].filter(Boolean).join(" ");
      return `
        <button type="button" class="${cls}" data-die-idx="${i}" ${state.phase !== "racing" ? "disabled" : ""} aria-label="Xí ngầu ${i + 1}: mặt ${val}${locked ? " (đã khóa)" : ""}">
          ${dieSvg(val, { size: 54, theme: locked ? "gold" : "white", held: locked })}
          ${locked ? `<span class="die-lock-badge">✓</span>` : ""}
        </button>
      `;
    })
    .join("");

  el.playerDiceGrid.querySelectorAll("[data-die-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.phase !== "racing") return;
      const idx = Number(btn.dataset.dieIdx);
      state.playerLocked[idx] = !state.playerLocked[idx];
      tenziTray3d?.setHeld(state.playerLocked);
      playSfx("place");
      haptic(10);
      updateAfterPlayerChange();
    });
  });

  // Quick lock buttons
  const counts = countFaces(state.playerDice);
  const unlockedCounts = [0, 0, 0, 0, 0, 0, 0];
  state.playerDice.forEach((v, i) => {
    if (!state.playerLocked[i]) unlockedCounts[v]++;
  });

  el.quickLockRow.innerHTML = [1, 2, 3, 4, 5, 6]
    .map((face) => {
      const canLock = state.phase === "racing" && unlockedCounts[face] > 0;
      const total = counts[face];
      return `
        <button type="button" data-quick-face="${face}" ${canLock ? "" : "disabled"}
          class="px-2 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition
          ${canLock ? "bg-dark-surface-dim/85 border-gold/45 hover:border-gold text-gold cursor-pointer" : "bg-dark-surface-dim/40 border-gold/15 text-dark-on-surface-variant/50 cursor-not-allowed"}">
          <span>Khóa số ${face}</span>
          <span class="font-mono text-[10px] opacity-80">(${total})</span>
        </button>
      `;
    })
    .join("");

  el.quickLockRow.querySelectorAll("[data-quick-face]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.phase !== "racing") return;
      const face = Number(btn.dataset.quickFace);
      let changed = false;
      for (let i = 0; i < 10; i++) {
        if (!state.playerLocked[i] && state.playerDice[i] === face) {
          state.playerLocked[i] = true;
          changed = true;
        }
      }
      if (changed) {
        tenziTray3d?.setHeld(state.playerLocked);
        playSfx("place");
        haptic(12);
        updateAfterPlayerChange();
      }
    });
  });

  // Match hint
  if (state.phase === "idle") {
    el.playerMatchHint.textContent = "Chưa bắt đầu";
  } else {
    const prog = computeProgress(state.playerDice, state.playerLocked);
    el.playerMatchHint.textContent = `${prog.label} (${prog.count}/10)`;
  }

  // Action buttons visibility
  const readyTenzi = state.phase === "racing" && evaluateTenziWin(state.playerDice, state.playerLocked);
  el.startBtn.hidden = state.phase !== "idle";
  el.rollBtn.hidden = state.phase !== "racing" || readyTenzi;
  el.tenziBtn.hidden = !readyTenzi;
  if (state.phase === "finished") {
    el.startBtn.hidden = false;
    el.startBtn.innerHTML = `<span class="material-symbols-outlined text-[20px]">replay</span> Đua ván mới`;
  } else if (state.phase === "idle") {
    el.startBtn.innerHTML = `<span class="material-symbols-outlined text-[20px]">play_arrow</span> Bắt đầu!`;
  }
}

function renderBots() {
  el.botsContainer.innerHTML = state.bots
    .map((bot) => {
      const pct = Math.min(100, Math.round((bot.progress / 10) * 100));
      const miniDice = bot.dice
        .map((v, i) => {
          const locked = bot.locked[i];
          const rolling = bot.rolling[i];
          return `<span class="bot-mini-die ${rolling ? "rolling" : ""}" style="opacity:${locked ? "1" : "0.62"}">${dieSvg(v, { size: 28, theme: locked ? bot.theme : "dark", held: locked })}</span>`;
        })
        .join("");

      return `
        <article class="vip-card bot-card p-3.5 space-y-2.5 ${bot.done && state.winnerId === bot.id ? "winner" : ""}">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-full bg-dark-surface-container border border-gold/40 grid place-items-center font-display font-extrabold text-xs text-gold">${escapeHtml(bot.avatar)}</div>
              <div>
                <div class="font-display font-bold text-sm text-dark-on-surface">${escapeHtml(bot.name)}</div>
                <div class="text-[11px] text-dark-on-surface-variant">${escapeHtml(bot.targetLabel)} • ${bot.rolls} lượt tung</div>
              </div>
            </div>
            <span class="font-mono font-extrabold text-xs px-2.5 py-1 rounded-full border ${bot.done ? "bg-emerald-500/20 border-emerald-400 text-emerald-300" : "bg-dark-surface-container border-gold/30 text-gold"}">
              ${bot.progress}/10
            </span>
          </div>

          <div class="bot-progress-track">
            <div class="bot-progress-fill ${bot.done ? "done" : ""}" style="width:${pct}%"></div>
          </div>

          <div class="flex items-center gap-1 flex-wrap">${miniDice}</div>
        </article>
      `;
    })
    .join("");
}

function updateAfterPlayerChange() {
  if (state.phase === "racing" && evaluateTenziWin(state.playerDice, state.playerLocked)) {
    el.statusTitle.textContent = "ĐÃ ĐỦ 10 VIÊN HỢP LỆ! NHẤN TENZI!";
    el.statusSub.textContent = "Bấm nút TENZI! ngay để giành chiến thắng!";
    el.statusDot.className = "w-3 h-3 rounded-full bg-emerald-400 animate-ping";
  } else if (state.phase === "racing" && playerMatchesAllTen()) {
    el.statusTitle.textContent = "Sắp xong rồi! Hãy khóa đủ 10 viên khớp nhau";
    el.statusSub.textContent = "Bạn đã có đủ 10 mặt hợp lệ, khóa hết để bấm TENZI!";
    el.statusDot.className = "w-3 h-3 rounded-full bg-gold animate-pulse";
  }
  renderPlayerArea();
}

function rollPlayerDice() {
  if (state.phase !== "racing") return;
  let rolledAny = false;
  state.rollingFlags = state.playerLocked.map((locked, i) => {
    if (!locked) {
      state.playerDice[i] = Math.floor(Math.random() * 6) + 1;
      rolledAny = true;
      return true;
    }
    return false;
  });
  if (!rolledAny) return;
  state.rollCount++;
  tenziTray3d?.rollTo(state.playerDice, { held: state.playerLocked });
  playSfx("roll");
  haptic(18);
  updateAfterPlayerChange();
  setTimeout(() => {
    state.rollingFlags = Array(10).fill(false);
    renderPlayerArea();
  }, 240);
}

function stepBot(bot) {
  if (state.phase !== "racing" || bot.done) return;
  bot.rolls++;
  bot.rolling = bot.locked.map((l) => !l);
  for (let i = 0; i < 10; i++) {
    if (!bot.locked[i]) {
      bot.dice[i] = Math.floor(Math.random() * 6) + 1;
    }
  }

  const counts = countFaces(bot.dice);
  if (state.mode === "classic") {
    let targetFace = 1;
    let best = 0;
    for (let f = 1; f <= 6; f++) {
      const lockedOfF = bot.dice.filter((v, i) => bot.locked[i] && v === f).length;
      const score = counts[f] + lockedOfF * 0.6;
      if (score > best) {
        best = score;
        targetFace = f;
      }
    }
    for (let i = 0; i < 10; i++) {
      bot.locked[i] = bot.dice[i] === targetFace;
    }
    bot.progress = bot.locked.filter(Boolean).length;
    bot.targetLabel = `Gom số ${targetFace}`;
  } else {
    // splitzi: lock up to 5 of top 2 faces
    const ranked = [1, 2, 3, 4, 5, 6]
      .map((f) => ({ f, c: counts[f] }))
      .sort((a, b) => b.c - a.c);
    const faceA = ranked[0].f;
    const faceB = ranked[1].f;
    let usedA = 0;
    let usedB = 0;
    for (let i = 0; i < 10; i++) {
      if (bot.dice[i] === faceA && usedA < 5) {
        bot.locked[i] = true;
        usedA++;
      } else if (bot.dice[i] === faceB && usedB < 5) {
        bot.locked[i] = true;
        usedB++;
      } else {
        bot.locked[i] = false;
      }
    }
    bot.progress = usedA + usedB;
    bot.targetLabel = `Cặp ${faceA} & ${faceB}`;
  }

  if (evaluateTenziWin(bot.dice, bot.locked)) {
    bot.done = true;
    renderBots();
    finishRace(bot.id, bot.name);
    return;
  }

  renderBots();
  setTimeout(() => {
    bot.rolling = Array(10).fill(false);
    renderBots();
  }, 220);

  const cfg = DIFF_CONFIG[state.difficulty];
  const delay = cfg.minMs + Math.random() * (cfg.maxMs - cfg.minMs);
  const t = setTimeout(() => stepBot(bot), delay);
  state.botTimers.push(t);
}

function finishRace(winnerId, winnerName) {
  if (state.phase === "finished") return;
  clearAllTimers();
  state.phase = "finished";
  state.winnerId = winnerId;
  state.elapsedMs = performance.now() - state.startTime;
  const timeStr = (state.elapsedMs / 1000).toFixed(2) + "s";
  el.timerText.textContent = timeStr;

  const isPlayerWin = winnerId === "player";
  tenziTray3d?.setHeld(state.playerLocked);
  if (isPlayerWin) {
    playSfx("win");
    launchConfetti({ count: 90 });
    showFxToast("TENZI! CHIẾN THẮNG! 🎉", "gold");
  } else {
    playSfx("lose");
  }
  el.statusDot.className = isPlayerWin
    ? "w-3 h-3 rounded-full bg-emerald-400"
    : "w-3 h-3 rounded-full bg-tai";
  el.statusTitle.textContent = isPlayerWin
    ? `CHIẾN THẮNG TENZI! (${timeStr})`
    : `${winnerName} đã hô TENZI trước bạn!`;
  el.statusSub.textContent = isPlayerWin
    ? `Bạn đã hoàn thành sau ${state.rollCount} lần tung xí ngầu.`
    : `Bạn đã khóa được ${state.playerLocked.filter(Boolean).length}/10 viên trong ${timeStr}.`;

  el.resultIcon.textContent = isPlayerWin ? "🏆" : "😅";
  el.resultTitle.textContent = isPlayerWin ? "CHIẾN THẮNG TENZI!" : "THUA TRONG GANG TẤC!";
  el.resultSub.textContent = isPlayerWin
    ? `Xuất sắc! Bạn đã hoàn thành chế độ ${state.mode === "classic" ? "Classic TENZI" : "Splitzi (5+5)"} nhanh nhất bàn!`
    : `${winnerName} đã về đích trước ở chế độ ${state.mode === "classic" ? "Classic TENZI" : "Splitzi (5+5)"}.`;
  el.resTime.textContent = timeStr;
  el.resRolls.textContent = String(state.rollCount);
  el.resultModal.hidden = false;

  renderPlayerArea();
  renderBots();
}

function startRace() {
  clearAllTimers();
  state.phase = "racing";
  state.winnerId = null;
  state.playerLocked = Array(10).fill(false);
  state.playerDice = rollDice(10);
  state.rollingFlags = Array(10).fill(true);
  state.rollCount = 1;
  state.startTime = performance.now();
  state.elapsedMs = 0;
  initBots();
  tenziTray3d?.rollTo(state.playerDice, { held: state.playerLocked });
  playSfx("roll");
  haptic(18);

  el.resultModal.hidden = true;
  el.statusDot.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse";
  el.statusTitle.textContent = "Đang đua tốc độ!";
  el.statusSub.textContent =
    state.mode === "classic"
      ? "Khóa các viên cùng số và nhấn Tung lại (Space) thật nhanh!"
      : "Gom 5 viên mặt A và 5 viên mặt B khác nhau rồi nhấn TENZI!";

  state.timerHandle = setInterval(() => {
    const sec = ((performance.now() - state.startTime) / 1000).toFixed(2);
    el.timerText.textContent = `${sec}s`;
  }, 50);

  const cfg = DIFF_CONFIG[state.difficulty];
  state.bots.forEach((bot, idx) => {
    const firstDelay = cfg.minMs * (0.65 + idx * 0.18) + Math.random() * 250;
    const t = setTimeout(() => stepBot(bot), firstDelay);
    state.botTimers.push(t);
  });

  renderPlayerArea();
  renderBots();
  setTimeout(() => {
    state.rollingFlags = Array(10).fill(false);
    renderPlayerArea();
  }, 240);
}

function resetToIdle() {
  clearAllTimers();
  state.phase = "idle";
  state.winnerId = null;
  state.playerDice = Array.from({ length: 10 }, (_, i) => (i % 6) + 1);
  state.playerLocked = Array(10).fill(false);
  state.rollingFlags = Array(10).fill(false);
  state.rollCount = 0;
  state.elapsedMs = 0;
  el.timerText.textContent = "0.00s";
  el.resultModal.hidden = true;
  el.statusDot.className = "w-3 h-3 rounded-full bg-gold";
  el.statusTitle.textContent = "Sẵn sàng xuất phát!";
  el.statusSub.textContent = 'Chọn chế độ và tốc độ Bot, sau đó nhấn "Bắt đầu!" để tung 10 xí ngầu (phím Space để tung nhanh).';
  initBots();
  tenziTray3d?.setHeld(state.playerLocked);
  tenziTray3d?.setValues(state.playerDice);
  renderPlayerArea();
  renderBots();
}

function setMode(mode) {
  state.mode = mode;
  el.modeClassicBtn.classList.toggle("active", mode === "classic");
  el.modeSplitziBtn.classList.toggle("active", mode === "splitzi");
  el.targetBadge.textContent =
    mode === "classic" ? "Mục tiêu: 10 viên cùng số" : "Mục tiêu: 5 viên số A + 5 viên số B";
  resetToIdle();
}

function setDifficulty(diff) {
  state.difficulty = diff;
  el.botSpeedLabel.textContent = `Tốc độ: ${DIFF_CONFIG[diff].label}`;
  el.diffBtns.forEach((btn) => {
    const active = btn.dataset.diff === diff;
    btn.classList.toggle("bg-gold", active);
    btn.classList.toggle("text-on-gold", active);
    btn.classList.toggle("bg-dark-surface-container", !active);
    btn.classList.toggle("text-dark-on-surface-variant", !active);
  });
}

function bindEvents() {
  el.modeClassicBtn.addEventListener("click", () => setMode("classic"));
  el.modeSplitziBtn.addEventListener("click", () => setMode("splitzi"));
  el.diffBtns.forEach((btn) => {
    btn.addEventListener("click", () => setDifficulty(btn.dataset.diff));
  });

  el.startBtn.addEventListener("click", startRace);
  el.rollBtn.addEventListener("click", rollPlayerDice);
  el.tenziBtn.addEventListener("click", () => {
    if (state.phase === "racing" && evaluateTenziWin(state.playerDice, state.playerLocked)) {
      finishRace("player", "Bạn");
    }
  });
  el.unlockAllBtn.addEventListener("click", () => {
    if (state.phase !== "racing") return;
    state.playerLocked = Array(10).fill(false);
    tenziTray3d?.setHeld(state.playerLocked);
    playSfx("click");
    updateAfterPlayerChange();
  });

  el.resetBtn.addEventListener("click", resetToIdle);
  el.playAgainModalBtn.addEventListener("click", startRace);
  el.closeResultBtn.addEventListener("click", () => {
    el.resultModal.hidden = true;
  });

  el.rulesBtn.addEventListener("click", () => {
    el.rulesModal.hidden = false;
  });
  el.closeRulesBtn.addEventListener("click", () => {
    el.rulesModal.hidden = true;
  });
  el.okRulesBtn.addEventListener("click", () => {
    el.rulesModal.hidden = true;
  });

  document.addEventListener("keydown", (e) => {
    if (e.code !== "Space") return;
    if (!el.rulesModal.hidden || !el.resultModal.hidden) return;
    if (state.phase === "racing") {
      e.preventDefault();
      if (evaluateTenziWin(state.playerDice, state.playerLocked)) {
        finishRace("player", "Bạn");
      } else {
        rollPlayerDice();
      }
    }
  });
}

(async function init() {
  bindEvents();
  setDifficulty("medium");
  resetToIdle();
  await mountVipShell("lobby");
})();
