import { mountVipShell } from "/shared/shell.js";
import { dieSvg, rollDice } from "/shared/dice-ui.js";
import { createDiceTray3D } from "/shared/dice-3d.js";
import { haptic, launchConfetti, playSfx, showFxToast } from "/shared/game-fx.js";

const EVENTS = [
  {
    id: "100m",
    name: "100m",
    icon: "🏃",
    subtitle: "2 lượt × 4 xí ngầu • Tối đa 5 lần gieo lại",
    rule: "Gieo lần lượt 2 bộ (mỗi bộ 4 xí ngầu). Bạn có tổng cộng 5 lần gieo lại cho cả 2 bộ. Mỗi mặt 6 bị trừ −6 điểm! Chốt bộ 1 để sang bộ 2.",
  },
  {
    id: "longjump",
    name: "Nhảy xa",
    icon: "🦵",
    subtitle: "3 nhóm × 5 xí ngầu • Giữ tổng ≤ 8/nhóm",
    rule: "Qua 3 nhóm gieo (mỗi nhóm 5 xí ngầu). Bấm chọn giữ ít nhất 1 xí ngầu sao cho tổng đã giữ trong nhóm ≤ 8. Chốt nhóm để sang nhóm tiếp (tối đa 24 điểm).",
  },
  {
    id: "shotput",
    name: "Đẩy tạ",
    icon: "🪨",
    subtitle: "Tối đa 8 xí ngầu/lượt • 3 lượt lấy cao nhất",
    rule: "Gieo từng viên một (tối đa 8 viên mỗi lượt). Nếu ra mặt 1 sẽ PHẠM QUY (0 điểm lượt đó)! Có thể dừng bất cứ lúc nào để chốt điểm. Lấy lượt cao nhất trong 3 lượt.",
  },
  {
    id: "highjump",
    name: "Nhảy cao",
    icon: "📈",
    subtitle: "Chọn mức xà 10–30 • 5 xí ngầu • 3 lần thử",
    rule: "Chọn mức xà muốn chinh phục (10–30). Gieo 5 xí ngầu trong tối đa 3 lần thử để tổng ≥ mức xà. Đạt sẽ ghi điểm bằng đúng mức xà đã chọn.",
  },
  {
    id: "400m",
    name: "400m",
    icon: "⚡",
    subtitle: "4 lượt × 2 xí ngầu • Tối đa 5 lần gieo lại",
    rule: "Gieo lần lượt 4 bộ (mỗi bộ 2 xí ngầu). Bạn có tổng cộng 5 lần gieo lại cho cả 4 bộ. Mỗi mặt 6 bị trừ −6 điểm!",
  },
  {
    id: "hurdles",
    name: "110m vượt rào",
    icon: "🚧",
    subtitle: "5 xí ngầu • Tối đa 5 lần gieo lại",
    rule: "Gieo cả bộ 5 xí ngầu, tối đa 5 lần gieo lại toàn bộ. Điểm = tổng 5 xí ngầu (không bị phạt mặt 6 — ráng đạt tổng cao nhất!).",
  },
  {
    id: "discus",
    name: "Ném đĩa",
    icon: "🥏",
    subtitle: "5 xí ngầu • Chỉ tính mặt chẵn (2, 4, 6)",
    rule: "3 lượt thử (lấy lượt cao nhất). Mỗi lượt gieo 5 xí ngầu và CHỈ CỘNG điểm các mặt chẵn (2, 4, 6). Không có mặt chẵn = 0 điểm.",
  },
  {
    id: "polevault",
    name: "Nhảy sào",
    icon: "🗼",
    subtitle: "Chọn mức xà 10–36 • 8 xí ngầu • Tránh mặt 1",
    rule: "Chọn mức xà (10–36). Gieo 8 xí ngầu trong tối đa 3 lần thử để tổng ≥ mức xà và KHÔNG có mặt 1. Ra mặt 1 là phạm quy lượt thử đó!",
  },
  {
    id: "javelin",
    name: "Ném lao",
    icon: "🗡️",
    subtitle: "6 xí ngầu • Chỉ tính mặt lẻ (1, 3, 5)",
    rule: "3 lượt thử (lấy lượt cao nhất). Mỗi lượt gieo 6 xí ngầu và CHỈ CỘNG điểm các mặt lẻ (1, 3, 5). Mặt chẵn bị loại.",
  },
  {
    id: "1500m",
    name: "1500m",
    icon: "🏅",
    subtitle: "8 xí ngầu • Tối đa 5 lần gieo lại",
    rule: "Môn quyết định! Gieo 1 bộ 8 xí ngầu duy nhất, tối đa 5 lần gieo lại. Mỗi mặt 6 bị trừ −6 điểm! Bấm chốt để kết thúc giải đấu.",
  },
];

// DOM Refs
const modeSoloBtn = document.getElementById("modeSoloBtn");
const modeBotBtn = document.getElementById("modeBotBtn");
const rulesBtn = document.getElementById("rulesBtn");
const resetBtn = document.getElementById("resetBtn");
const finishResetBtn = document.getElementById("finishResetBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const progressTextEl = document.getElementById("progressText");
const eventProgressBarEl = document.getElementById("eventProgressBar");
const eventIconEl = document.getElementById("eventIcon");
const eventTitleEl = document.getElementById("eventTitle");
const eventSubtitleEl = document.getElementById("eventSubtitle");
const eventBadgesEl = document.getElementById("eventBadges");
const eventRuleTextEl = document.getElementById("eventRuleText");

const eventMetaBarEl = document.getElementById("eventMetaBar");
const diceArenaEl = document.getElementById("diceArena");
const arenaMessageEl = document.getElementById("arenaMessage");
const actionBarEl = document.getElementById("actionBar");

const finishBannerEl = document.getElementById("finishBanner");
const finishEmojiEl = document.getElementById("finishEmoji");
const finishTitleEl = document.getElementById("finishTitle");
const finishSubtitleEl = document.getElementById("finishSubtitle");

const modeTagEl = document.getElementById("modeTag");
const botColHeaderEl = document.getElementById("botColHeader");
const scoreboardBodyEl = document.getElementById("scoreboardBody");
const playerTotalCellEl = document.getElementById("playerTotalCell");
const botTotalCellEl = document.getElementById("botTotalCell");
const eventLogEl = document.getElementById("eventLog");

const decDice3dHostEl = document.getElementById("decDice3dHost");
let decTray3d = null;
try {
  decTray3d = createDiceTray3D(decDice3dHostEl, { count: 8, values: [1, 2, 3, 4, 5, 6, 1, 2] });
  if (!decTray3d && decDice3dHostEl) decDice3dHostEl.hidden = true;
} catch (_) {
  decTray3d = null;
  if (decDice3dHostEl) decDice3dHostEl.hidden = true;
}

let mode = "solo"; // "solo" | "bot"
let currentEventIdx = 0;
let playerScores = Array(10).fill(null);
let botScores = Array(10).fill(null);
let logs = [];
let finished = false;
let rollingAnim = false;
let evState = null;

function sumWithSixPenalty(dice) {
  return dice.reduce((acc, v) => acc + (v === 6 ? -6 : v), 0);
}

function sumAll(dice) {
  return dice.reduce((acc, v) => acc + v, 0);
}

function sumEven(dice) {
  return dice.reduce((acc, v) => acc + (v % 2 === 0 ? v : 0), 0);
}

function sumOdd(dice) {
  return dice.reduce((acc, v) => acc + (v % 2 === 1 ? v : 0), 0);
}

function createEventState(idx) {
  const id = EVENTS[idx].id;
  switch (id) {
    case "100m":
      return { sets: [[], []], activeSet: 0, rerollsLeft: 5, phase: "ready", message: "Bấm Gieo Bộ 1 (4 xí ngầu) để xuất phát!" };
    case "400m":
      return { sets: [[], [], [], []], activeSet: 0, rerollsLeft: 5, phase: "ready", message: "Bấm Gieo Bộ 1 (2 xí ngầu) để bắt đầu 400m!" };
    case "longjump":
      return { groups: [null, null, null], activeGroup: 0, dice: [], selected: new Set(), phase: "ready", message: "Nhóm 1/3: Bấm Gieo 5 xí ngầu rồi chọn giữ tổng ≤ 8." };
    case "shotput":
      return { attempts: [null, null, null], activeAttempt: 0, rolled: [], fouled: false, phase: "ready", message: "Lượt 1/3: Bấm Gieo viên đầu tiên (tránh mặt 1!)." };
    case "highjump":
      return { target: 16, lockedTarget: false, attemptsLeft: 3, dice: [], passed: false, phase: "pick", message: "Chọn mức xà (10–30) rồi bấm Khóa mức xà & Gieo." };
    case "hurdles":
      return { dice: [], rerollsLeft: 5, bestSum: 0, phase: "ready", message: "Bấm Gieo 5 xí ngầu (tối đa 5 lần gieo lại)." };
    case "discus":
      return { attempts: [null, null, null], activeAttempt: 0, dice: [], phase: "ready", message: "Lượt 1/3: Gieo 5 xí ngầu, chỉ tính mặt chẵn (2, 4, 6)." };
    case "polevault":
      return { target: 22, lockedTarget: false, attemptsLeft: 3, dice: [], fouled: false, passed: false, phase: "pick", message: "Chọn mức xà (10–36) rồi bấm Khóa mức xà & Gieo (tránh mặt 1!)." };
    case "javelin":
      return { attempts: [null, null, null], activeAttempt: 0, dice: [], phase: "ready", message: "Lượt 1/3: Gieo 6 xí ngầu, chỉ tính mặt lẻ (1, 3, 5)." };
    case "1500m":
      return { dice: [], rerollsLeft: 5, phase: "ready", message: "Bấm Gieo 8 xí ngầu (mỗi mặt 6 = −6 điểm)." };
    default:
      return {};
  }
}

function simulateBotEvent(id) {
  switch (id) {
    case "100m": {
      let rerolls = 5;
      let total = 0;
      for (let s = 0; s < 2; s++) {
        let d = rollDice(4);
        while (rerolls > 0 && sumWithSixPenalty(d) < (s === 0 ? 10 : 12)) {
          rerolls--;
          d = rollDice(4);
        }
        total += sumWithSixPenalty(d);
      }
      return total;
    }
    case "400m": {
      let rerolls = 5;
      let total = 0;
      for (let s = 0; s < 4; s++) {
        let d = rollDice(2);
        while (rerolls > 0 && sumWithSixPenalty(d) < 5) {
          rerolls--;
          d = rollDice(2);
        }
        total += sumWithSixPenalty(d);
      }
      return total;
    }
    case "longjump": {
      let total = 0;
      for (let g = 0; g < 3; g++) {
        const d = rollDice(5).sort((a, b) => a - b);
        let cur = 0;
        for (const v of d) {
          if (cur + v <= 8) cur += v;
        }
        total += cur;
      }
      return total;
    }
    case "shotput": {
      let best = 0;
      for (let a = 0; a < 3; a++) {
        let cur = 0;
        let foul = false;
        for (let i = 0; i < 8; i++) {
          const v = rollDice(1)[0];
          if (v === 1) { foul = true; break; }
          cur += v;
          if (cur >= 16 && i >= 3) break;
        }
        if (!foul && cur > best) best = cur;
      }
      return best;
    }
    case "highjump": {
      const target = 16 + Math.floor(Math.random() * 5);
      for (let t = 0; t < 3; t++) {
        if (sumAll(rollDice(5)) >= target) return target;
      }
      return 0;
    }
    case "hurdles": {
      let d = rollDice(5);
      let rerolls = 5;
      while (rerolls > 0 && sumAll(d) < 20) {
        rerolls--;
        d = rollDice(5);
      }
      return sumAll(d);
    }
    case "discus": {
      let best = 0;
      for (let a = 0; a < 3; a++) {
        best = Math.max(best, sumEven(rollDice(5)));
      }
      return best;
    }
    case "polevault": {
      const target = 20 + Math.floor(Math.random() * 7);
      for (let t = 0; t < 3; t++) {
        const d = rollDice(8);
        if (!d.includes(1) && sumAll(d) >= target) return target;
      }
      return 0;
    }
    case "javelin": {
      let best = 0;
      for (let a = 0; a < 3; a++) {
        best = Math.max(best, sumOdd(rollDice(6)));
      }
      return best;
    }
    case "1500m": {
      let d = rollDice(8);
      let rerolls = 5;
      while (rerolls > 0 && sumWithSixPenalty(d) < 16) {
        rerolls--;
        d = rollDice(8);
      }
      return sumWithSixPenalty(d);
    }
    default:
      return 0;
  }
}

function addLog(text) {
  logs.unshift(text);
  if (logs.length > 20) logs.pop();
}

function finalizeCurrentEvent(score, detail = "") {
  const ev = EVENTS[currentEventIdx];
  playerScores[currentEventIdx] = score;
  let logLine = `<strong class="text-gold">${currentEventIdx + 1}. ${ev.name}:</strong> Bạn đạt <strong class="text-white font-mono">${score}</strong>`;
  if (detail) logLine += ` <span class="opacity-75">(${detail})</span>`;

  if (mode === "bot") {
    const bScore = simulateBotEvent(ev.id);
    botScores[currentEventIdx] = bScore;
    logLine += ` • Bot: <strong class="text-emerald-300 font-mono">${bScore}</strong>`;
  }

  addLog(logLine);
  decTray3d?.setHeld([]);

  if (currentEventIdx >= EVENTS.length - 1) {
    finished = true;
    playSfx("win");
    launchConfetti({ count: 90 });
    renderAll();
    return;
  }

  if (score >= 15) {
    playSfx("score");
    showFxToast(`${ev.name}: +${score} điểm!`, "emerald");
  } else {
    playSfx("place");
  }

  currentEventIdx++;
  evState = createEventState(currentEventIdx);
  renderAll();
}

function triggerRollEffect(fn, getTrayRoll) {
  rollingAnim = true;
  fn();
  const rollInfo = typeof getTrayRoll === "function" ? getTrayRoll() : null;
  if (rollInfo && Array.isArray(rollInfo.values)) {
    decTray3d?.rollTo(rollInfo.values, { held: rollInfo.held || [] });
  }
  playSfx("roll");
  haptic(18);
  renderAll();
  setTimeout(() => {
    rollingAnim = false;
    document.querySelectorAll(".die-rolling").forEach((el) => el.classList.remove("die-rolling"));
  }, 340);
}

function badge(label, value, accent = "gold") {
  const cls =
    accent === "red"
      ? "bg-tai/20 text-dark-error border-tai/45"
      : accent === "green"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/45"
      : "bg-gold-container/70 text-on-gold-container border-gold/45";
  return `<span class="px-2.5 py-1 rounded-full border font-mono text-[11px] font-bold ${cls}">${label}: ${value}</span>`;
}

function dieCard(val, opts = {}) {
  const classes = ["die-slot"];
  if (opts.clickable) classes.push("clickable");
  if (opts.selected) classes.push("selected");
  if (opts.penalty) classes.push("penalty");
  if (opts.dimmed) classes.push("dimmed");
  if (opts.keptGood) classes.push("kept-good");
  if (rollingAnim && !opts.noAnim) classes.push("die-rolling");

  const label = opts.tag
    ? `<span class="text-[10px] font-mono font-bold ${opts.tagColor || "text-dark-on-surface-variant"}">${opts.tag}</span>`
    : "";

  const attr = opts.idx !== undefined ? `data-die-idx="${opts.idx}"` : "";
  return `<button type="button" class="${classes.join(" ")}" ${attr} ${opts.clickable ? "" : "disabled"}>
    ${dieSvg(val, { size: opts.size || 54, theme: opts.theme || "white", selected: opts.selected })}
    ${label}
  </button>`;
}

function renderProgress() {
  progressTextEl.textContent = finished ? "Hoàn thành 10 / 10 môn" : `Môn ${currentEventIdx + 1} / 10`;
  eventProgressBarEl.innerHTML = EVENTS.map((ev, i) => {
    const done = playerScores[i] !== null;
    const cur = !finished && i === currentEventIdx;
    const cls = cur ? "prog-step current" : done ? "prog-step done" : "prog-step";
    return `<div class="${cls}" title="${ev.name}">
      <div class="text-xs sm:text-sm leading-none">${ev.icon}</div>
      <div class="font-mono text-[10px] font-bold mt-1">${i + 1}</div>
    </div>`;
  }).join("");
}

function renderScoreboard() {
  modeTagEl.textContent = mode === "bot" ? "VS BOT" : "SOLO";
  botColHeaderEl.hidden = mode !== "bot";
  botTotalCellEl.hidden = mode !== "bot";

  const pTotal = playerScores.reduce((a, v) => a + (v ?? 0), 0);
  const bTotal = botScores.reduce((a, v) => a + (v ?? 0), 0);

  scoreboardBodyEl.innerHTML = EVENTS.map((ev, i) => {
    const active = !finished && i === currentEventIdx;
    const ps = playerScores[i];
    const bs = botScores[i];
    const rowCls = active ? "bg-gold/10" : "";
    return `<tr class="${rowCls}">
      <td class="px-3 py-2 font-mono text-dark-on-surface-variant">${i + 1}</td>
      <td class="px-2 py-2 font-medium text-dark-on-surface whitespace-nowrap">${ev.icon} ${ev.name}</td>
      <td class="px-3 py-2 text-right font-mono font-bold ${ps === null ? "text-dark-on-surface-variant" : ps < 0 ? "text-dark-error" : "text-gold"}">${ps === null ? "—" : ps}</td>
      ${mode === "bot" ? `<td class="px-3 py-2 text-right font-mono font-bold ${bs === null ? "text-dark-on-surface-variant" : bs < 0 ? "text-dark-error" : "text-emerald-300"}">${bs === null ? "—" : bs}</td>` : ""}
    </tr>`;
  }).join("");

  playerTotalCellEl.textContent = String(pTotal);
  botTotalCellEl.textContent = String(bTotal);

  if (logs.length === 0) {
    eventLogEl.innerHTML = `<div class="text-center py-3 opacity-70">Bấm gieo xí ngầu để bắt đầu môn 100m!</div>`;
  } else {
    eventLogEl.innerHTML = logs.map((l) => `<div class="px-2.5 py-1.5 rounded-lg bg-dark-surface-container-low border border-gold/15">${l}</div>`).join("");
  }
}

function renderFinish() {
  finishBannerEl.hidden = !finished;
  if (!finished) return;

  const pTotal = playerScores.reduce((a, v) => a + (v ?? 0), 0);
  const bTotal = botScores.reduce((a, v) => a + (v ?? 0), 0);

  if (mode === "solo") {
    finishEmojiEl.textContent = pTotal >= 140 ? "🏆" : pTotal >= 100 ? "🥈" : "🥉";
    finishTitleEl.textContent = `Tổng điểm: ${pTotal} điểm`;
    finishSubtitleEl.textContent =
      pTotal >= 150
        ? "Huyền thoại Olympic! Một giải đấu xuất sắc."
        : pTotal >= 115
        ? "Thành tích rất tốt! Thử phá kỷ lục của chính mình nhé."
        : "Giải đấu đã khép lại. Chơi lại để tối ưu chiến thuật từng môn!";
  } else {
    if (pTotal > bTotal) {
      finishEmojiEl.textContent = "🏆";
      finishTitleEl.textContent = `BẠN VÔ ĐỊCH! (${pTotal} – ${bTotal})`;
      finishSubtitleEl.textContent = `Bạn hơn Bot ${pTotal - bTotal} điểm sau 10 môn điền kinh!`;
    } else if (pTotal < bTotal) {
      finishEmojiEl.textContent = "🤖";
      finishTitleEl.textContent = `BOT THẮNG! (${bTotal} – ${pTotal})`;
      finishSubtitleEl.textContent = `Bot dẫn trước ${bTotal - pTotal} điểm. Thử phục thù ván mới nhé!`;
    } else {
      finishEmojiEl.textContent = "🤝";
      finishTitleEl.textContent = `HÒA NHAU! (${pTotal} – ${bTotal})`;
      finishSubtitleEl.textContent = "Hai vận động viên ngang tài ngang sức!";
    }
  }
}

function renderArena() {
  const ev = EVENTS[currentEventIdx];
  eventIconEl.textContent = ev.icon;
  eventTitleEl.textContent = `${currentEventIdx + 1}. ${ev.name}`;
  eventSubtitleEl.textContent = ev.subtitle;
  eventRuleTextEl.textContent = ev.rule;

  if (finished) {
    eventBadgesEl.innerHTML = badge("Trạng thái", "Đã xong", "green");
    eventMetaBarEl.innerHTML = "";
    diceArenaEl.innerHTML = `<div class="text-center text-emerald-100/80 text-sm py-6">Bạn đã hoàn thành tất cả 10 môn! Xem tổng kết bên dưới.</div>`;
    arenaMessageEl.textContent = "Giải đấu đã kết thúc. Bấm Chơi lại để bắt đầu hành trình mới.";
    actionBarEl.innerHTML = "";
    return;
  }

  const s = evState;
  const id = ev.id;
  arenaMessageEl.textContent = s.message || "";
  eventMetaBarEl.innerHTML = "";
  eventBadgesEl.innerHTML = "";
  actionBarEl.innerHTML = "";
  diceArenaEl.innerHTML = "";

  // 1) 100m & 400m
  if (id === "100m" || id === "400m") {
    const totalSets = s.sets.length;
    const dicePerSet = id === "100m" ? 4 : 2;
    const curTotal = s.sets.reduce((acc, arr) => acc + (arr.length ? sumWithSixPenalty(arr) : 0), 0);

    eventBadgesEl.innerHTML =
      badge("Gieo lại còn", s.rerollsLeft, s.rerollsLeft > 0 ? "gold" : "red") +
      badge("Điểm hiện tại", curTotal, curTotal < 0 ? "red" : "green");

    eventMetaBarEl.innerHTML = `<div class="flex items-center gap-2 flex-wrap w-full justify-center">
      ${s.sets
        .map((arr, idx) => {
          const isCur = idx === s.activeSet;
          const sc = arr.length ? sumWithSixPenalty(arr) : "—";
          return `<div class="px-3 py-1 rounded-full text-xs font-mono font-bold border ${
            isCur ? "border-gold bg-gold/20 text-gold" : arr.length ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200" : "border-white/15 bg-black/25 text-white/50"
          }">Bộ ${idx + 1}: ${sc}</div>`;
        })
        .join("")}
    </div>`;

    const curDice = s.sets[s.activeSet];
    if (curDice.length === 0) {
      diceArenaEl.innerHTML = `<div class="text-sm text-emerald-100/75 py-4">Sẵn sàng gieo Bộ ${s.activeSet + 1} (${dicePerSet} xí ngầu)</div>`;
      actionBarEl.innerHTML = `<button id="actRoll" class="gold-btn px-5 py-2.5 rounded-xl text-sm">🎲 Gieo Bộ ${s.activeSet + 1}</button>`;
      document.getElementById("actRoll").onclick = () => {
        triggerRollEffect(() => {
          s.sets[s.activeSet] = rollDice(dicePerSet);
          s.phase = "rolled";
          const sc = sumWithSixPenalty(s.sets[s.activeSet]);
          s.message = `Bộ ${s.activeSet + 1} đạt ${sc} điểm${s.sets[s.activeSet].includes(6) ? " (có mặt 6 bị trừ −6!)" : ""}.`;
        }, () => ({ values: s.sets[s.activeSet] }));
      };
    } else {
      const sixCount = curDice.filter((v) => v === 6).length;
      diceArenaEl.innerHTML = `<div class="flex items-center justify-center gap-3 flex-wrap">
        ${curDice
          .map((v) =>
            dieCard(v, {
              penalty: v === 6,
              theme: v === 6 ? "red" : "white",
              tag: v === 6 ? "-6" : `+${v}`,
              tagColor: v === 6 ? "text-dark-error" : "text-emerald-200",
            })
          )
          .join("")}
      </div>
      <div class="text-xs font-mono text-emerald-100/85">Điểm bộ ${s.activeSet + 1}: <strong>${sumWithSixPenalty(curDice)}</strong>${sixCount ? ` (${sixCount} mặt 6)` : ""}</div>`;

      const canReroll = s.rerollsLeft > 0;
      const isLast = s.activeSet === totalSets - 1;
      actionBarEl.innerHTML = `
        <button id="actReroll" ${canReroll ? "" : "disabled"} class="felt-btn px-4 py-2.5 rounded-xl text-sm disabled:opacity-40 disabled:cursor-not-allowed">
          🔄 Gieo lại (còn ${s.rerollsLeft})
        </button>
        <button id="actKeep" class="gold-btn px-5 py-2.5 rounded-xl text-sm">
          ${isLast ? "✅ Chốt điểm môn" : `➡️ Chốt Bộ ${s.activeSet + 1} & sang Bộ ${s.activeSet + 2}`}
        </button>`;
      document.getElementById("actReroll").onclick = () => {
        if (s.rerollsLeft <= 0) return;
        triggerRollEffect(() => {
          s.rerollsLeft--;
          s.sets[s.activeSet] = rollDice(dicePerSet);
          s.message = `Gieo lại Bộ ${s.activeSet + 1}: ${sumWithSixPenalty(s.sets[s.activeSet])} điểm (còn ${s.rerollsLeft} lượt gieo lại).`;
        }, () => ({ values: s.sets[s.activeSet] }));
      };
      document.getElementById("actKeep").onclick = () => {
        if (isLast) {
          const total = s.sets.reduce((acc, arr) => acc + sumWithSixPenalty(arr), 0);
          finalizeCurrentEvent(total, `${totalSets} bộ`);
        } else {
          s.activeSet++;
          s.phase = "ready";
          s.message = `Đã chốt Bộ ${s.activeSet}. Bấm Gieo Bộ ${s.activeSet + 1}!`;
          renderAll();
        }
      };
    }
    return;
  }

  // 2) Long Jump
  if (id === "longjump") {
    const banked = s.groups.reduce((a, v) => a + (v ?? 0), 0);
    const selSum = Array.from(s.selected).reduce((a, i) => a + s.dice[i], 0);
    eventBadgesEl.innerHTML =
      badge("Nhóm", `${s.activeGroup + 1} / 3`) +
      badge("Đã tích", banked, "green");

    eventMetaBarEl.innerHTML = `<div class="flex items-center gap-2 justify-center w-full">
      ${s.groups
        .map((val, i) => `<div class="px-3 py-1 rounded-full text-xs font-mono font-bold border ${
          i === s.activeGroup ? "border-gold bg-gold/20 text-gold" : val !== null ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200" : "border-white/15 bg-black/25 text-white/50"
        }">Nhóm ${i + 1}: ${val === null ? "—" : val}</div>`)
        .join("")}
    </div>`;

    if (s.dice.length === 0) {
      diceArenaEl.innerHTML = `<div class="text-sm text-emerald-100/75 py-4">Bấm Gieo 5 xí ngầu cho Nhóm ${s.activeGroup + 1}</div>`;
      actionBarEl.innerHTML = `<button id="actRoll" class="gold-btn px-5 py-2.5 rounded-xl text-sm">🎲 Gieo 5 xí ngầu</button>`;
      document.getElementById("actRoll").onclick = () => {
        triggerRollEffect(() => {
          s.dice = rollDice(5);
          s.selected = new Set();
          s.message = "Bấm chọn giữ ít nhất 1 xí ngầu sao cho tổng ≤ 8.";
        }, () => ({ values: s.dice }));
      };
    } else {
      const over = selSum > 8;
      diceArenaEl.innerHTML = `<div class="flex items-center justify-center gap-3 flex-wrap">
        ${s.dice
          .map((v, i) =>
            dieCard(v, {
              idx: i,
              clickable: true,
              selected: s.selected.has(i),
              tag: s.selected.has(i) ? "GIỮ" : "",
              tagColor: "text-gold",
            })
          )
          .join("")}
      </div>
      <div class="text-xs font-mono ${over ? "text-dark-error font-bold" : "text-emerald-100"}">Tổng đã chọn: ${selSum} / 8 ${over ? "(VƯỢT QUÁ 8!)" : ""}</div>`;

      diceArenaEl.querySelectorAll("[data-die-idx]").forEach((btn) => {
        btn.onclick = () => {
          const i = Number(btn.dataset.dieIdx);
          if (s.selected.has(i)) s.selected.delete(i);
          else s.selected.add(i);
          decTray3d?.setHeld(s.dice.map((_, idx) => s.selected.has(idx)));
          playSfx("click");
          haptic(10);
          renderAll();
        };
      });

      const canLock = s.selected.size >= 1 && selSum <= 8;
      const isLast = s.activeGroup === 2;
      actionBarEl.innerHTML = `
        <button id="actFoul" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-tai/25 border border-tai/50 text-dark-error hover:bg-tai/35">
          Bỏ nhóm (0 điểm)
        </button>
        <button id="actKeep" ${canLock ? "" : "disabled"} class="gold-btn px-5 py-2.5 rounded-xl text-sm">
          ${isLast ? `✅ Chốt nhóm (+${selSum}) & Xong môn` : `➡️ Chốt nhóm (+${selSum})`}
        </button>`;

      const commitGroup = (val) => {
        s.groups[s.activeGroup] = val;
        if (isLast) {
          finalizeCurrentEvent(s.groups.reduce((a, v) => a + v, 0), s.groups.join("+"));
        } else {
          s.activeGroup++;
          s.dice = [];
          s.selected = new Set();
          s.message = `Nhóm ${s.activeGroup + 1}/3: Bấm Gieo 5 xí ngầu!`;
          renderAll();
        }
      };
      document.getElementById("actKeep").onclick = () => commitGroup(selSum);
      document.getElementById("actFoul").onclick = () => commitGroup(0);
    }
    return;
  }

  // 3) Shot Put
  if (id === "shotput") {
    const curSum = sumAll(s.rolled);
    const best = Math.max(0, ...s.attempts.filter((v) => v !== null));
    eventBadgesEl.innerHTML =
      badge("Lượt", `${s.activeAttempt + 1} / 3`) +
      badge("Cao nhất", best, "green");

    eventMetaBarEl.innerHTML = `<div class="flex items-center gap-2 justify-center w-full">
      ${s.attempts
        .map((v, i) => `<div class="px-3 py-1 rounded-full text-xs font-mono font-bold border ${
          i === s.activeAttempt ? "border-gold bg-gold/20 text-gold" : v !== null ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200" : "border-white/15 bg-black/25 text-white/50"
        }">Lượt ${i + 1}: ${v === null ? "—" : v}</div>`)
        .join("")}
    </div>`;

    if (s.rolled.length === 0) {
      diceArenaEl.innerHTML = `<div class="text-sm text-emerald-100/75 py-4">Đã gieo 0/8 viên • Tránh mặt 1!</div>`;
    } else {
      diceArenaEl.innerHTML = `<div class="flex items-center justify-center gap-2.5 flex-wrap">
        ${s.rolled
          .map((v, idx) =>
            dieCard(v, {
              size: 50,
              penalty: v === 1,
              theme: v === 1 ? "red" : "white",
              noAnim: idx < s.rolled.length - 1,
              tag: v === 1 ? "PHẠM" : `#${idx + 1}`,
              tagColor: v === 1 ? "text-dark-error" : "text-emerald-200",
            })
          )
          .join("")}
      </div>
      <div class="text-xs font-mono ${s.fouled ? "text-dark-error font-bold" : "text-emerald-100"}">
        ${s.fouled ? "Ra mặt 1 — Lượt này PHẠM QUY (0 điểm)!" : `Tổng lượt hiện tại: ${curSum} (${s.rolled.length}/8 viên)`}
      </div>`;
    }

    const isLast = s.activeAttempt === 2;
    const endAttempt = (score) => {
      s.attempts[s.activeAttempt] = score;
      if (isLast) {
        finalizeCurrentEvent(Math.max(...s.attempts), `3 lượt: ${s.attempts.join("/")}`);
      } else {
        s.activeAttempt++;
        s.rolled = [];
        s.fouled = false;
        s.message = `Lượt ${s.activeAttempt + 1}/3: Bấm Gieo viên đầu tiên!`;
        renderAll();
      }
    };

    if (s.fouled) {
      actionBarEl.innerHTML = `<button id="actNext" class="gold-btn px-5 py-2.5 rounded-xl text-sm">${isLast ? "✅ Kết thúc môn (lấy cao nhất)" : `➡️ Sang lượt ${s.activeAttempt + 2}`}</button>`;
      document.getElementById("actNext").onclick = () => endAttempt(0);
    } else {
      const canRollMore = s.rolled.length < 8;
      actionBarEl.innerHTML = `
        <button id="actRollOne" ${canRollMore ? "" : "disabled"} class="felt-btn px-5 py-2.5 rounded-xl text-sm disabled:opacity-40">
          🎲 Gieo viên ${s.rolled.length + 1}/8
        </button>
        <button id="actBank" ${s.rolled.length > 0 ? "" : "disabled"} class="gold-btn px-5 py-2.5 rounded-xl text-sm disabled:opacity-40">
          ${isLast ? `✅ Chốt (${curSum}) & Xong môn` : `💾 Dừng & chốt (${curSum})`}
        </button>`;
      document.getElementById("actRollOne").onclick = () => {
        if (s.rolled.length >= 8) return;
        triggerRollEffect(() => {
          const val = rollDice(1)[0];
          s.rolled.push(val);
          if (val === 1) {
            s.fouled = true;
            s.message = "Ôi không! Mặt 1 xuất hiện — Phạm quy lượt này (0 điểm).";
          } else {
            s.message = `Ra mặt ${val}! Tổng tạm tính: ${sumAll(s.rolled)}. Gieo tiếp hoặc dừng chốt?`;
          }
        }, () => ({ values: s.rolled, held: s.rolled.map((_, idx) => idx < s.rolled.length - 1) }));
      };
      document.getElementById("actBank").onclick = () => endAttempt(curSum);
    }
    return;
  }

  // 4) High Jump & 8) Pole Vault
  if (id === "highjump" || id === "polevault") {
    const isPole = id === "polevault";
    const minT = 10;
    const maxT = isPole ? 36 : 30;
    const diceCount = isPole ? 8 : 5;

    eventBadgesEl.innerHTML =
      badge("Mức xà", s.target) +
      badge("Lần thử còn", s.attemptsLeft, s.attemptsLeft > 0 ? "green" : "red");

    if (!s.lockedTarget) {
      diceArenaEl.innerHTML = `<div class="w-full max-w-md bg-black/25 border border-gold/30 rounded-2xl p-5 space-y-4 text-center">
        <div class="text-xs font-display font-bold text-gold uppercase tracking-wider">Chọn mức xà muốn chinh phục</div>
        <div id="targetVal" class="font-mono font-extrabold text-5xl text-white">${s.target}</div>
        <input id="targetSlider" type="range" min="${minT}" max="${maxT}" value="${s.target}" class="w-full target-range cursor-pointer" />
        <div class="flex justify-between text-[11px] font-mono text-dark-on-surface-variant">
          <span>${minT}</span>
          <span>Trung bình ~${Math.round(diceCount * 3.5)}</span>
          <span>${maxT}</span>
        </div>
      </div>`;
      const slider = document.getElementById("targetSlider");
      const valEl = document.getElementById("targetVal");
      slider.oninput = () => {
        s.target = Number(slider.value);
        valEl.textContent = String(s.target);
        eventBadgesEl.innerHTML = badge("Mức xà", s.target) + badge("Lần thử còn", s.attemptsLeft, "green");
      };
      actionBarEl.innerHTML = `<button id="actLockRoll" class="gold-btn px-6 py-2.5 rounded-xl text-sm">🔒 Khóa xà ${s.target} & Gieo ${diceCount} viên</button>`;
      document.getElementById("actLockRoll").onclick = () => {
        triggerRollEffect(() => {
          s.lockedTarget = true;
          s.attemptsLeft--;
          s.dice = rollDice(diceCount);
          s.fouled = isPole && s.dice.includes(1);
          s.passed = !s.fouled && sumAll(s.dice) >= s.target;
          s.message = s.passed
            ? `VƯỢT XÀ THÀNH CÔNG! Tổng ${sumAll(s.dice)} ≥ ${s.target}.`
            : s.fouled
            ? `Có mặt 1 — Phạm quy lần thử này! Còn ${s.attemptsLeft} lần thử.`
            : `Tổng ${sumAll(s.dice)} < ${s.target}. Còn ${s.attemptsLeft} lần thử.`;
        }, () => ({ values: s.dice }));
      };
    } else {
      const curSum = sumAll(s.dice);
      diceArenaEl.innerHTML = `<div class="flex items-center justify-center gap-2.5 flex-wrap">
        ${s.dice
          .map((v) =>
            dieCard(v, {
              size: isPole ? 48 : 54,
              penalty: isPole && v === 1,
              theme: isPole && v === 1 ? "red" : "white",
              tag: isPole && v === 1 ? "PHẠM" : `+${v}`,
              tagColor: isPole && v === 1 ? "text-dark-error" : "text-emerald-200",
            })
          )
          .join("")}
      </div>
      <div class="text-sm font-mono font-bold ${s.passed ? "text-emerald-300" : s.fouled ? "text-dark-error" : "text-amber-300"}">
        Tổng: ${curSum} / Mức xà: ${s.target} ${s.passed ? "✅ ĐẠT!" : s.fouled ? "❌ PHẠM QUY (MẶT 1)" : "— CHƯA ĐẠT"}
      </div>`;

      if (s.passed) {
        actionBarEl.innerHTML = `<button id="actDone" class="gold-btn px-6 py-2.5 rounded-xl text-sm">🏆 Ghi điểm ${s.target} & Tiếp tục</button>`;
        document.getElementById("actDone").onclick = () => finalizeCurrentEvent(s.target, `vượt xà ${s.target}`);
      } else if (s.attemptsLeft > 0) {
        actionBarEl.innerHTML = `<button id="actRetry" class="felt-btn px-6 py-2.5 rounded-xl text-sm">🔄 Thử lại (còn ${s.attemptsLeft} lần)</button>`;
        document.getElementById("actRetry").onclick = () => {
          triggerRollEffect(() => {
            s.attemptsLeft--;
            s.dice = rollDice(diceCount);
            s.fouled = isPole && s.dice.includes(1);
            s.passed = !s.fouled && sumAll(s.dice) >= s.target;
            s.message = s.passed
              ? `VƯỢT XÀ THÀNH CÔNG! Tổng ${sumAll(s.dice)} ≥ ${s.target}.`
              : s.fouled
              ? `Có mặt 1 — Phạm quy! Còn ${s.attemptsLeft} lần thử.`
              : `Tổng ${sumAll(s.dice)} < ${s.target}. Còn ${s.attemptsLeft} lần thử.`;
          }, () => ({ values: s.dice }));
        };
      } else {
        actionBarEl.innerHTML = `<button id="actFailDone" class="gold-btn px-6 py-2.5 rounded-xl text-sm">➡️ Chốt 0 điểm & Sang môn tiếp</button>`;
        document.getElementById("actFailDone").onclick = () => finalizeCurrentEvent(0, `hụt xà ${s.target}`);
      }
    }
    return;
  }

  // 6) 110m Hurdles & 10) 1500m
  if (id === "hurdles" || id === "1500m") {
    const is1500 = id === "1500m";
    const count = is1500 ? 8 : 5;
    const scoreFn = is1500 ? sumWithSixPenalty : sumAll;
    const curScore = s.dice.length ? scoreFn(s.dice) : 0;

    eventBadgesEl.innerHTML =
      badge("Gieo lại còn", s.rerollsLeft, s.rerollsLeft > 0 ? "gold" : "red") +
      badge("Điểm", s.dice.length ? curScore : "—", curScore < 0 ? "red" : "green");

    if (s.dice.length === 0) {
      diceArenaEl.innerHTML = `<div class="text-sm text-emerald-100/75 py-4">Bấm Gieo ${count} xí ngầu để bắt đầu!</div>`;
      actionBarEl.innerHTML = `<button id="actRoll" class="gold-btn px-5 py-2.5 rounded-xl text-sm">🎲 Gieo ${count} xí ngầu</button>`;
      document.getElementById("actRoll").onclick = () => {
        triggerRollEffect(() => {
          s.dice = rollDice(count);
          s.message = `Kết quả: ${scoreFn(s.dice)} điểm. Bạn còn ${s.rerollsLeft} lần gieo lại.`;
        }, () => ({ values: s.dice }));
      };
    } else {
      diceArenaEl.innerHTML = `<div class="flex items-center justify-center gap-2.5 flex-wrap">
        ${s.dice
          .map((v) =>
            dieCard(v, {
              size: is1500 ? 48 : 54,
              penalty: is1500 && v === 6,
              theme: is1500 && v === 6 ? "red" : "white",
              tag: is1500 && v === 6 ? "-6" : `+${v}`,
              tagColor: is1500 && v === 6 ? "text-dark-error" : "text-emerald-200",
            })
          )
          .join("")}
      </div>
      <div class="text-sm font-mono font-bold text-white">Tổng điểm hiện tại: ${curScore}</div>`;

      actionBarEl.innerHTML = `
        <button id="actReroll" ${s.rerollsLeft > 0 ? "" : "disabled"} class="felt-btn px-4 py-2.5 rounded-xl text-sm disabled:opacity-40">
          🔄 Gieo lại cả bộ (còn ${s.rerollsLeft})
        </button>
        <button id="actKeep" class="gold-btn px-5 py-2.5 rounded-xl text-sm">
          ${is1500 ? "🏁 Chốt 1500m & Kết thúc giải!" : "✅ Chốt điểm môn"}
        </button>`;
      document.getElementById("actReroll").onclick = () => {
        if (s.rerollsLeft <= 0) return;
        triggerRollEffect(() => {
          s.rerollsLeft--;
          s.dice = rollDice(count);
          s.message = `Gieo lại đạt ${scoreFn(s.dice)} điểm (còn ${s.rerollsLeft} lần gieo lại).`;
        }, () => ({ values: s.dice }));
      };
      document.getElementById("actKeep").onclick = () => finalizeCurrentEvent(curScore);
    }
    return;
  }

  // 7) Discus & 9) Javelin
  if (id === "discus" || id === "javelin") {
    const isEven = id === "discus";
    const count = isEven ? 5 : 6;
    const scoreFn = isEven ? sumEven : sumOdd;
    const best = Math.max(0, ...s.attempts.filter((v) => v !== null));

    eventBadgesEl.innerHTML =
      badge("Lượt", `${s.activeAttempt + 1} / 3`) +
      badge("Cao nhất", best, "green");

    eventMetaBarEl.innerHTML = `<div class="flex items-center gap-2 justify-center w-full">
      ${s.attempts
        .map((v, i) => `<div class="px-3 py-1 rounded-full text-xs font-mono font-bold border ${
          i === s.activeAttempt ? "border-gold bg-gold/20 text-gold" : v !== null ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200" : "border-white/15 bg-black/25 text-white/50"
        }">Lượt ${i + 1}: ${v === null ? "—" : v}</div>`)
        .join("")}
    </div>`;

    if (s.dice.length === 0) {
      diceArenaEl.innerHTML = `<div class="text-sm text-emerald-100/75 py-4">Lượt ${s.activeAttempt + 1}/3: Bấm Gieo ${count} xí ngầu (chỉ tính mặt ${isEven ? "chẵn 2,4,6" : "lẻ 1,3,5"})</div>`;
      actionBarEl.innerHTML = `<button id="actRoll" class="gold-btn px-5 py-2.5 rounded-xl text-sm">🎲 Gieo ${count} xí ngầu</button>`;
      document.getElementById("actRoll").onclick = () => {
        triggerRollEffect(() => {
          s.dice = rollDice(count);
          const sc = scoreFn(s.dice);
          s.message = `Lượt ${s.activeAttempt + 1} ghi được ${sc} điểm từ các mặt ${isEven ? "chẵn" : "lẻ"}.`;
        }, () => ({ values: s.dice }));
      };
    } else {
      const sc = scoreFn(s.dice);
      const isLast = s.activeAttempt === 2;
      diceArenaEl.innerHTML = `<div class="flex items-center justify-center gap-3 flex-wrap">
        ${s.dice
          .map((v) => {
            const valid = isEven ? v % 2 === 0 : v % 2 === 1;
            return dieCard(v, {
              keptGood: valid,
              dimmed: !valid,
              tag: valid ? `+${v}` : "LOẠI",
              tagColor: valid ? "text-emerald-300" : "text-white/50",
            });
          })
          .join("")}
      </div>
      <div class="text-sm font-mono font-bold text-emerald-200">Điểm lượt này: ${sc}</div>`;

      actionBarEl.innerHTML = `<button id="actNext" class="gold-btn px-5 py-2.5 rounded-xl text-sm">
        ${isLast ? "✅ Chốt & lấy cao nhất" : `➡️ Chốt lượt (${sc}) & sang lượt ${s.activeAttempt + 2}`}
      </button>`;
      document.getElementById("actNext").onclick = () => {
        s.attempts[s.activeAttempt] = sc;
        if (isLast) {
          finalizeCurrentEvent(Math.max(...s.attempts), `3 lượt: ${s.attempts.join("/")}`);
        } else {
          s.activeAttempt++;
          s.dice = [];
          s.message = `Lượt ${s.activeAttempt + 1}/3: Bấm Gieo ${count} xí ngầu!`;
          renderAll();
        }
      };
    }
  }
}

function renderAll() {
  modeSoloBtn.classList.toggle("active", mode === "solo");
  modeBotBtn.classList.toggle("active", mode === "bot");
  renderProgress();
  renderScoreboard();
  renderArena();
  renderFinish();
}

function resetGame(newMode = mode) {
  mode = newMode;
  currentEventIdx = 0;
  playerScores = Array(10).fill(null);
  botScores = Array(10).fill(null);
  logs = [];
  finished = false;
  evState = createEventState(0);
  decTray3d?.setHeld([]);
  decTray3d?.setValues([1, 2, 3, 4, 5, 6, 1, 2]);
  renderAll();
}

modeSoloBtn.addEventListener("click", () => resetGame("solo"));
modeBotBtn.addEventListener("click", () => resetGame("bot"));
resetBtn.addEventListener("click", () => resetGame(mode));
finishResetBtn.addEventListener("click", () => resetGame(mode));

rulesBtn.addEventListener("click", () => { rulesModal.hidden = false; });
closeRulesBtn.addEventListener("click", () => { rulesModal.hidden = true; });
closeRulesFooterBtn.addEventListener("click", () => { rulesModal.hidden = true; });
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) rulesModal.hidden = true;
});

async function init() {
  resetGame("solo");
  mountVipShell("lobby").catch(() => {});
}

init();
