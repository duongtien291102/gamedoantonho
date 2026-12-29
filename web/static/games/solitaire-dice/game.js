import { dieSvg, rollDice } from "/shared/dice-ui.js";
import { mountVipShell } from "/shared/shell.js";
import { createDiceTray3D } from "/shared/dice-3d.js";
import { haptic, launchConfetti, playSfx, showFxToast } from "/shared/game-fx.js";

const MULTIPLIERS = {
  2: 100,
  3: 70,
  4: 60,
  5: 50,
  6: 40,
  7: 30,
  8: 40,
  9: 50,
  10: 60,
  11: 70,
  12: 100,
};

const MAX_MARKS = 10;
const MAX_DISCARD_TYPES = 3;
const MAX_DISCARD_COUNT = 8;

const state = {
  marks: {}, // { 2..12: number (0..10) }
  discards: [], // [{ value: 1..6, count: 1..8 }]
  turn: 0,
  rolledDice: [], // [number] length 5
  // assignments[i] = null | "A" | "B" | "D"
  assignments: [],
  phase: "ready", // "ready" | "assigning" | "gameover"
};

const els = {
  grandTotalHeader: document.getElementById("grandTotalHeader"),
  grandTotalSheet: document.getElementById("grandTotalSheet"),
  turnBadge: document.getElementById("turnBadge"),
  discardSlots: document.getElementById("discardSlots"),
  discardRuleNote: document.getElementById("discardRuleNote"),
  rollStatusPill: document.getElementById("rollStatusPill"),
  discardAlert: document.getElementById("discardAlert"),
  rolledDiceRow: document.getElementById("rolledDiceRow"),
  slotPairABtn: document.getElementById("slotPairABtn"),
  slotPairBBtn: document.getElementById("slotPairBBtn"),
  slotDiscardBtn: document.getElementById("slotDiscardBtn"),
  slotPairADice: document.getElementById("slotPairADice"),
  slotPairBDice: document.getElementById("slotPairBDice"),
  slotDiscardDice: document.getElementById("slotDiscardDice"),
  slotPairASum: document.getElementById("slotPairASum"),
  slotPairBSum: document.getElementById("slotPairBSum"),
  slotDiscardSum: document.getElementById("slotDiscardSum"),
  rollBtn: document.getElementById("rollBtn"),
  clearAssignBtn: document.getElementById("clearAssignBtn"),
  confirmBtn: document.getElementById("confirmBtn"),
  suggestionCount: document.getElementById("suggestionCount"),
  suggestionsList: document.getElementById("suggestionsList"),
  scoreSheetRows: document.getElementById("scoreSheetRows"),
  filledRowsSummary: document.getElementById("filledRowsSummary"),
  rulesBtn: document.getElementById("rulesBtn"),
  resetBtn: document.getElementById("resetBtn"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
  gameOverModal: document.getElementById("gameOverModal"),
  endEmoji: document.getElementById("endEmoji"),
  endReason: document.getElementById("endReason"),
  endScore: document.getElementById("endScore"),
  endRank: document.getElementById("endRank"),
  closeEndBtn: document.getElementById("closeEndBtn"),
  playAgainModalBtn: document.getElementById("playAgainModalBtn"),
};

const sdDice3dHostEl = document.getElementById("sdDice3dHost");
let sdTray3d = null;
try {
  sdTray3d = createDiceTray3D(sdDice3dHostEl, { count: 5, values: [1, 2, 3, 4, 5] });
  if (!sdTray3d && sdDice3dHostEl) sdDice3dHostEl.hidden = true;
} catch (_) {
  sdTray3d = null;
  if (sdDice3dHostEl) sdDice3dHostEl.hidden = true;
}

function fmt(n) {
  return Number(n || 0).toLocaleString("vi-VN");
}

function fmtSigned(n) {
  if (n > 0) return `+${fmt(n)}`;
  if (n < 0) return `−${fmt(Math.abs(n))}`;
  return "0";
}

function scoreRow(sum, count) {
  if (count <= 0) return 0;
  if (count <= 4) return -200;
  if (count === 5) return 0;
  return (count - 5) * MULTIPLIERS[sum];
}

function getGrandTotal() {
  let total = 0;
  for (let s = 2; s <= 12; s += 1) {
    total += scoreRow(s, state.marks[s] || 0);
  }
  return total;
}

function registeredDiscardValues() {
  return new Set(state.discards.map((d) => d.value));
}

/**
 * Determine discard rules for the current rolledDice:
 * - If fewer than 3 distinct discard values are registered: any die can be discarded (counts toward slot).
 * - If 3 are registered and at least one rolled die matches them: MUST discard one of those matching values (+1 mark).
 * - If 3 are registered and NONE appear in the roll: may discard any die WITHOUT counting (+0 mark, free!).
 */
function getDiscardPolicy(dice = state.rolledDice) {
  const reg = registeredDiscardValues();
  if (state.discards.length < MAX_DISCARD_TYPES) {
    return { mode: "open", allowedValues: new Set([1, 2, 3, 4, 5, 6]), counts: true };
  }
  const matching = dice.filter((v) => reg.has(v));
  if (matching.length > 0) {
    return { mode: "must_match", allowedValues: new Set(matching), counts: true };
  }
  return { mode: "free", allowedValues: new Set([1, 2, 3, 4, 5, 6]), counts: false };
}

function getAssignmentInfo() {
  const aIdxs = [];
  const bIdxs = [];
  const dIdxs = [];
  state.assignments.forEach((role, idx) => {
    if (role === "A") aIdxs.push(idx);
    else if (role === "B") bIdxs.push(idx);
    else if (role === "D") dIdxs.push(idx);
  });

  const complete = aIdxs.length === 2 && bIdxs.length === 2 && dIdxs.length === 1;
  const sumA = aIdxs.length === 2 ? state.rolledDice[aIdxs[0]] + state.rolledDice[aIdxs[1]] : null;
  const sumB = bIdxs.length === 2 ? state.rolledDice[bIdxs[0]] + state.rolledDice[bIdxs[1]] : null;
  const discardVal = dIdxs.length === 1 ? state.rolledDice[dIdxs[0]] : null;
  const policy = getDiscardPolicy();
  const discardValid = discardVal !== null && policy.allowedValues.has(discardVal);

  return {
    aIdxs,
    bIdxs,
    dIdxs,
    sumA,
    sumB,
    discardVal,
    policy,
    complete,
    valid: complete && discardValid,
  };
}

/**
 * Generate all unique (by value pairs + discard value) valid partitions of the 5 rolled dice.
 */
function buildSuggestions() {
  if (state.rolledDice.length !== 5 || state.phase !== "assigning") return [];
  const dice = state.rolledDice;
  const policy = getDiscardPolicy(dice);
  const seen = new Set();
  const list = [];

  for (let dIdx = 0; dIdx < 5; dIdx += 1) {
    const dVal = dice[dIdx];
    const allowed = policy.allowedValues.has(dVal);
    const rem = [0, 1, 2, 3, 4].filter((i) => i !== dIdx);

    // 3 ways to pair the remaining 4 indices: (0,1)+(2,3), (0,2)+(1,3), (0,3)+(1,2)
    const splits = [
      [[rem[0], rem[1]], [rem[2], rem[3]]],
      [[rem[0], rem[2]], [rem[1], rem[3]]],
      [[rem[0], rem[3]], [rem[1], rem[2]]],
    ];

    for (const [p1, p2] of splits) {
      let s1 = dice[p1[0]] + dice[p1[1]];
      let s2 = dice[p2[0]] + dice[p2[1]];
      let aPair = p1;
      let bPair = p2;
      if (s1 > s2) {
        [s1, s2] = [s2, s1];
        [aPair, bPair] = [bPair, aPair];
      }
      const key = `${dVal}|${s1}|${s2}`;
      if (seen.has(key)) continue;
      seen.add(key);

      // Compute quick immediate delta score hint
      const simDelta = simulateDeltaScore(s1, s2);
      list.push({
        aPair,
        bPair,
        dIdx,
        sumA: s1,
        sumB: s2,
        dVal,
        allowed,
        countsDiscard: policy.counts,
        simDelta,
      });
    }
  }

  // Put valid options first, then prefer free discard / higher delta
  list.sort((x, y) => {
    if (x.allowed !== y.allowed) return x.allowed ? -1 : 1;
    if (y.simDelta !== x.simDelta) return y.simDelta - x.simDelta;
    return x.sumA - y.sumA;
  });

  return list;
}

function simulateDeltaScore(s1, s2) {
  const before = scoreRow(s1, state.marks[s1] || 0) + (s1 === s2 ? 0 : scoreRow(s2, state.marks[s2] || 0));
  if (s1 === s2) {
    const after = scoreRow(s1, Math.min(MAX_MARKS, (state.marks[s1] || 0) + 2));
    return after - before;
  }
  const after =
    scoreRow(s1, Math.min(MAX_MARKS, (state.marks[s1] || 0) + 1)) +
    scoreRow(s2, Math.min(MAX_MARKS, (state.marks[s2] || 0) + 1));
  return after - before;
}

function resetGame() {
  state.marks = {};
  for (let s = 2; s <= 12; s += 1) state.marks[s] = 0;
  state.discards = [];
  state.turn = 0;
  state.rolledDice = [];
  state.assignments = [];
  state.phase = "ready";
  sdTray3d?.setHeld([false, false, false, false, false]);
  els.gameOverModal.hidden = true;
  render();
}

function performRoll() {
  if (state.phase !== "ready") return;
  state.rolledDice = rollDice(5);
  state.assignments = [null, null, null, null, null];
  state.phase = "assigning";
  state.turn += 1;
  sdTray3d?.rollTo(state.rolledDice, { held: [false, false, false, false, false] });
  playSfx("roll");
  haptic(18);
  els.rolledDiceRow.classList.add("rolling");
  render();
  setTimeout(() => {
    els.rolledDiceRow.classList.remove("rolling");
  }, 340);
}

function handleDieClick(index) {
  if (state.phase !== "assigning") return;
  const current = state.assignments[index];
  if (current !== null) {
    state.assignments[index] = null;
    sdTray3d?.setHeld(state.assignments.map((r) => r !== null));
    playSfx("click");
    haptic(10);
    render();
    return;
  }

  const info = getAssignmentInfo();
  if (info.aIdxs.length < 2) {
    state.assignments[index] = "A";
  } else if (info.bIdxs.length < 2) {
    state.assignments[index] = "B";
  } else if (info.dIdxs.length < 1) {
    state.assignments[index] = "D";
  }
  sdTray3d?.setHeld(state.assignments.map((r) => r !== null));
  playSfx("click");
  haptic(10);
  render();
}

function clearAssignments() {
  if (state.phase !== "assigning") return;
  state.assignments = [null, null, null, null, null];
  sdTray3d?.setHeld([false, false, false, false, false]);
  render();
}

function applySuggestion(s) {
  if (!s.allowed || state.phase !== "assigning") return;
  const next = [null, null, null, null, null];
  next[s.aPair[0]] = "A";
  next[s.aPair[1]] = "A";
  next[s.bPair[0]] = "B";
  next[s.bPair[1]] = "B";
  next[s.dIdx] = "D";
  state.assignments = next;
  sdTray3d?.setHeld(state.assignments.map((r) => r !== null));
  playSfx("click");
  render();
}

function confirmMove() {
  if (state.phase !== "assigning") return;
  const info = getAssignmentInfo();
  if (!info.valid) return;

  const beforeTotal = getGrandTotal();

  // Apply Pair A and Pair B marks (capped at 10)
  state.marks[info.sumA] = Math.min(MAX_MARKS, (state.marks[info.sumA] || 0) + 1);
  state.marks[info.sumB] = Math.min(MAX_MARKS, (state.marks[info.sumB] || 0) + 1);

  const delta = getGrandTotal() - beforeTotal;
  if (delta > 0) {
    playSfx("score");
    showFxToast(`+${fmt(delta)} điểm!`, "emerald");
  } else {
    playSfx("place");
  }
  sdTray3d?.setHeld([false, false, false, false, false]);

  // Apply Discard rule
  let endedByValue = null;
  if (info.policy.counts) {
    let slot = state.discards.find((d) => d.value === info.discardVal);
    if (!slot) {
      slot = { value: info.discardVal, count: 0 };
      state.discards.push(slot);
    }
    slot.count += 1;
    if (slot.count >= MAX_DISCARD_COUNT) {
      endedByValue = slot.value;
    }
  }

  state.rolledDice = [];
  state.assignments = [];

  if (endedByValue !== null) {
    finishGame(endedByValue);
    return;
  }

  state.phase = "ready";
  render();
}

function getRankLabel(score) {
  if (score >= 1000) return "Huyền thoại Sid Sackson!";
  if (score >= 600) return "Bậc thầy ghép cặp!";
  if (score >= 300) return "Rất ấn tượng!";
  if (score >= 0) return "Khởi đầu vững chắc!";
  return "Thử chiến thuật tập trung ít hàng hơn nhé!";
}

function finishGame(endedByValue) {
  state.phase = "gameover";
  const total = getGrandTotal();
  playSfx("win");
  launchConfetti({ count: 90 });
  els.endEmoji.textContent = total >= 400 ? "🏆" : total >= 0 ? "🎯" : "🧩";
  els.endReason.textContent = `Mặt xí ngầu ${endedByValue} đã chạm mốc 8/8 dấu bỏ sau ${state.turn} lượt chơi.`;
  els.endScore.textContent = fmtSigned(total);
  els.endRank.textContent = getRankLabel(total);
  els.gameOverModal.hidden = false;
  render();
}

function renderDiscardSlots() {
  const html = [];
  for (let i = 0; i < MAX_DISCARD_TYPES; i += 1) {
    const slot = state.discards[i];
    if (!slot) {
      html.push(`
        <div class="rounded-xl bg-dark-surface-container-low border border-dashed border-gold/25 p-2.5 flex flex-col items-center justify-center gap-1.5 min-h-[92px]">
          <span class="text-[10px] uppercase tracking-wider text-dark-on-surface-variant">Ô trống ${i + 1}</span>
          <span class="text-xs text-dark-on-surface-variant/60">Chưa chốt</span>
        </div>
      `);
    } else {
      const pips = Array.from({ length: MAX_DISCARD_COUNT }, (_, idx) => {
        const filled = idx < slot.count;
        const danger = filled && slot.count >= 6;
        return `<div class="discard-pip ${filled ? (danger ? "danger" : "filled") : ""}"></div>`;
      }).join("");
      html.push(`
        <div class="rounded-xl bg-dark-surface-container border ${slot.count >= 6 ? "border-red-400/70" : "border-rose-400/40"} p-2.5 flex flex-col items-center gap-2">
          <div class="flex items-center gap-2">
            ${dieSvg(slot.value, { size: 30, theme: "red" })}
            <span class="font-mono font-extrabold text-sm ${slot.count >= 6 ? "text-red-300" : "text-rose-200"}">${slot.count}/${MAX_DISCARD_COUNT}</span>
          </div>
          <div class="w-full grid grid-cols-8 gap-0.5">${pips}</div>
        </div>
      `);
    }
  }
  els.discardSlots.innerHTML = html.join("");

  if (state.discards.length < MAX_DISCARD_TYPES) {
    els.discardRuleNote.textContent = `Còn ${MAX_DISCARD_TYPES - state.discards.length} ô bỏ trống. Bạn có thể chọn bất kỳ mặt nào để bỏ (mỗi mặt tối đa 8 dấu).`;
  } else {
    const vals = state.discards.map((d) => d.value).join(", ");
    els.discardRuleNote.innerHTML = `Đã đủ 3 mặt bỏ cố định: <strong class="text-rose-300">${vals}</strong>. Nếu lượt đổ có mặt này phải bỏ (+1 dấu); nếu không có sẽ được <strong class="text-emerald-300">bỏ miễn phí</strong>.`;
  }
}

function renderScoreSheet(info) {
  const previewHits = {};
  if (state.phase === "assigning" && info.sumA !== null) {
    previewHits[info.sumA] = (previewHits[info.sumA] || 0) + 1;
  }
  if (state.phase === "assigning" && info.sumB !== null) {
    previewHits[info.sumB] = (previewHits[info.sumB] || 0) + 1;
  }

  let openedRows = 0;
  const rows = [];
  for (let s = 2; s <= 12; s += 1) {
    const count = state.marks[s] || 0;
    if (count > 0) openedRows += 1;
    const hit = previewHits[s] || 0;
    const previewCount = Math.min(MAX_MARKS, count + hit);
    const val = scoreRow(s, count);
    const mult = MULTIPLIERS[s];

    const boxes = Array.from({ length: MAX_MARKS }, (_, i) => {
      const idx = i + 1;
      const isMilestone = idx === 5;
      if (idx <= count) {
        const cls = count <= 4 ? "filled-neg" : count === 5 ? "filled-zero" : "filled-pos";
        return `<div class="mark-box ${cls} ${isMilestone ? "milestone" : ""}">✓</div>`;
      }
      if (idx <= previewCount) {
        return `<div class="mark-box preview ${isMilestone ? "milestone" : ""}">+</div>`;
      }
      return `<div class="mark-box ${isMilestone ? "milestone" : ""}"></div>`;
    }).join("");

    const valCls =
      val > 0 ? "text-emerald-300" : val < 0 ? "text-red-400" : "text-dark-on-surface-variant";

    rows.push(`
      <div class="score-row ${hit > 0 ? "preview-hit" : ""}">
        <div class="font-display font-extrabold text-sm sm:text-base text-gold text-center">${s}</div>
        <div class="font-mono text-[11px] text-dark-on-surface-variant text-center">×${mult}</div>
        <div class="mark-grid">${boxes}</div>
        <div class="font-mono font-extrabold text-xs sm:text-sm text-right ${valCls}">${fmtSigned(val)}</div>
      </div>
    `);
  }

  els.scoreSheetRows.innerHTML = rows.join("");
  els.filledRowsSummary.textContent = `${openedRows}/11 hàng đã mở`;
}

function renderAssignmentZones(info) {
  const mini = (idxs, theme) =>
    idxs.map((i) => dieSvg(state.rolledDice[i], { size: 28, theme })).join("") ||
    `<span class="text-[11px] text-white/30">Trống</span>`;

  els.slotPairADice.innerHTML = mini(info.aIdxs, "gold");
  els.slotPairASum.textContent = info.sumA !== null ? `Tổng ${info.sumA}` : "—";

  els.slotPairBDice.innerHTML = mini(info.bIdxs, "green");
  els.slotPairBSum.textContent = info.sumB !== null ? `Tổng ${info.sumB}` : "—";

  els.slotDiscardDice.innerHTML = mini(info.dIdxs, "red");
  if (info.discardVal !== null) {
    if (!info.policy.allowedValues.has(info.discardVal)) {
      els.slotDiscardSum.textContent = "Sai luật!";
    } else if (!info.policy.counts) {
      els.slotDiscardSum.textContent = "Miễn phí!";
    } else {
      els.slotDiscardSum.textContent = `Bỏ ${info.discardVal} (+1)`;
    }
  } else {
    els.slotDiscardSum.textContent = "—";
  }
}

function renderSuggestions(info) {
  const suggestions = buildSuggestions();
  const validCount = suggestions.filter((s) => s.allowed).length;
  els.suggestionCount.textContent = `${validCount} cách hợp lệ`;

  if (!suggestions.length) {
    els.suggestionsList.innerHTML = `<div class="text-dark-on-surface-variant py-3 text-center">Đổ xí ngầu để xem các tổ hợp hợp lệ.</div>`;
    return;
  }

  const currentKey =
    info.complete && info.sumA !== null && info.sumB !== null
      ? `${info.discardVal}|${Math.min(info.sumA, info.sumB)}|${Math.max(info.sumA, info.sumB)}`
      : "";

  els.suggestionsList.innerHTML = suggestions
    .map((s, idx) => {
      const key = `${s.dVal}|${s.sumA}|${s.sumB}`;
      const isActive = key === currentKey;
      const badge = !s.allowed
        ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 font-bold">Không hợp lệ</span>`
        : !s.countsDiscard
          ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">Bỏ miễn phí</span>`
          : `<span class="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 font-bold">Bỏ ${s.dVal} (+1)</span>`;
      return `
        <button type="button" class="suggestion-btn flex items-center justify-between gap-2 ${isActive ? "active" : ""}" data-sug-idx="${idx}" ${s.allowed ? "" : "disabled"}>
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-mono font-bold text-gold">A:${s.sumA}</span>
            <span class="text-dark-on-surface-variant">•</span>
            <span class="font-mono font-bold text-emerald-300">B:${s.sumB}</span>
            <span class="text-dark-on-surface-variant">•</span>
            <span class="font-mono text-rose-300">Bỏ:${s.dVal}</span>
          </div>
          <div class="shrink-0">${badge}</div>
        </button>
      `;
    })
    .join("");

  els.suggestionsList.querySelectorAll("[data-sug-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      applySuggestion(suggestions[Number(btn.dataset.sugIdx)]);
    });
  });
}

function render() {
  const total = getGrandTotal();
  const totalText = fmtSigned(total);
  els.grandTotalHeader.textContent = totalText;
  els.grandTotalSheet.textContent = totalText;
  els.turnBadge.textContent = `Lượt ${state.turn}`;

  const info = getAssignmentInfo();
  renderDiscardSlots();
  renderScoreSheet(info);
  renderAssignmentZones(info);
  renderSuggestions(info);

  // Status & Discard Alert
  if (state.phase === "ready") {
    els.rollStatusPill.textContent = "Sẵn sàng đổ";
    els.discardAlert.hidden = true;
  } else if (state.phase === "gameover") {
    els.rollStatusPill.textContent = "Đã kết thúc";
    els.discardAlert.hidden = true;
  } else {
    els.rollStatusPill.textContent = "Đang ghép cặp";
    if (info.policy.mode === "must_match") {
      els.discardAlert.hidden = false;
      els.discardAlert.className = "rounded-xl px-3 py-2 text-xs font-semibold bg-rose-500/20 border border-rose-400/50 text-rose-200";
      els.discardAlert.textContent = `Bắt buộc bỏ 1 trong các mặt: ${[...info.policy.allowedValues].join(", ")} (đã có trong 3 ô bỏ).`;
    } else if (info.policy.mode === "free") {
      els.discardAlert.hidden = false;
      els.discardAlert.className = "rounded-xl px-3 py-2 text-xs font-semibold bg-emerald-500/20 border border-emerald-400/50 text-emerald-200";
      els.discardAlert.textContent = "Tuyệt vời! Không có mặt bỏ nào xuất hiện — bạn được bỏ BẤT KỲ viên nào MIỄN PHÍ (không tính dấu)!";
    } else {
      els.discardAlert.hidden = true;
    }
  }

  // Rolled dice row
  if (!state.rolledDice.length) {
    els.rolledDiceRow.innerHTML = `<span class="text-xs text-emerald-100/70">Bấm "Đổ 5 xí ngầu" để bắt đầu lượt mới.</span>`;
  } else {
    const size = window.innerWidth < 640 ? 48 : 54;
    els.rolledDiceRow.innerHTML = state.rolledDice
      .map((val, idx) => {
        const role = state.assignments[idx];
        const cls =
          role === "A" ? "role-a" : role === "B" ? "role-b" : role === "D" ? "role-d" : "";
        const tag =
          role === "A"
            ? `<span class="role-tag bg-amber-400 text-slate-950">A</span>`
            : role === "B"
              ? `<span class="role-tag bg-emerald-400 text-slate-950">B</span>`
              : role === "D"
                ? `<span class="role-tag bg-rose-400 text-slate-950">Bỏ</span>`
                : "";
        return `
          <button type="button" class="sd-die-btn ${cls}" data-die-idx="${idx}" aria-label="Xí ngầu mặt ${val}">
            ${dieSvg(val, { size, theme: "white" })}
            ${tag}
          </button>
        `;
      })
      .join("");

    els.rolledDiceRow.querySelectorAll("[data-die-idx]").forEach((btn) => {
      btn.addEventListener("click", () => handleDieClick(Number(btn.dataset.dieIdx)));
    });
  }

  // Action buttons
  els.rollBtn.hidden = state.phase !== "ready";
  els.clearAssignBtn.hidden = state.phase !== "assigning";
  els.confirmBtn.hidden = state.phase !== "assigning";
  els.confirmBtn.disabled = !info.valid;
}

function bindEvents() {
  els.rollBtn.addEventListener("click", performRoll);
  els.clearAssignBtn.addEventListener("click", clearAssignments);
  els.confirmBtn.addEventListener("click", confirmMove);
  els.resetBtn.addEventListener("click", resetGame);

  // Clicking zone clears that zone
  els.slotPairABtn.addEventListener("click", () => {
    if (state.phase !== "assigning") return;
    state.assignments = state.assignments.map((r) => (r === "A" ? null : r));
    render();
  });
  els.slotPairBBtn.addEventListener("click", () => {
    if (state.phase !== "assigning") return;
    state.assignments = state.assignments.map((r) => (r === "B" ? null : r));
    render();
  });
  els.slotDiscardBtn.addEventListener("click", () => {
    if (state.phase !== "assigning") return;
    state.assignments = state.assignments.map((r) => (r === "D" ? null : r));
    render();
  });

  const openRules = () => { els.rulesModal.hidden = false; };
  const closeRules = () => { els.rulesModal.hidden = true; };
  els.rulesBtn.addEventListener("click", openRules);
  els.closeRulesBtn.addEventListener("click", closeRules);
  els.closeRulesFooterBtn.addEventListener("click", closeRules);
  els.rulesModal.addEventListener("click", (e) => {
    if (e.target === els.rulesModal) closeRules();
  });

  els.closeEndBtn.addEventListener("click", () => {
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
