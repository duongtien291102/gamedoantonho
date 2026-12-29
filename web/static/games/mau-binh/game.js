import { mountCardTable } from "/shared/card-table-motion.js";
import { cardSvgPath, createDeck, renderCardHtml, shuffleCards } from "/shared/card-ui.js";
import {
  haptic,
  launchConfetti,
  playSfx,
  recordGameResult,
  showFxToast,
} from "/shared/game-fx.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";
import {
  CHI_KEYS,
  CHI_LABELS,
  computeAllComparisons,
  evaluateArrangement,
  fmtSigned,
  sortDesc,
} from "./rules.js";
import { autoArrange } from "./ai.js";

const resetDealMotion = mountCardTable({
  hand: "#humanBoard", opponents: "#botSeatsGrid", edgeScroll: true,
  offer(card, over) {
    const source = card.closest("[data-chi]");
    const target = over.closest("#humanBoard [data-chi]");
    if (state.phase !== "arranging" || !target || !source || target === source) return;
    return { label: "Đổi hai lá", target, run() {
      state.selected = { chi: source.dataset.chi, idx: Number(source.dataset.idx) };
      handleCardClick(target.dataset.chi, Number(target.dataset.idx));
    } };
  },
});

const BOT_NAMES = ["Bắc", "Đông", "Tây"];
const BOT_AVATARS = ["🂠", "🃟", "🂿"];

const state = {
  aiLevel: "medium",
  round: 1,
  phase: "arranging", // arranging | revealing | done
  revealStep: -1, // 0=front, 1=middle, 2=back, 3=summary
  totalChi: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  selected: null, // { chi, idx }
  lungWarned: false,
  timers: [],
  logs: [],
  players: [], // 0=human, 1..3=bots
  lastComparison: null,
};

function clearTimers() {
  for (const t of state.timers) clearTimeout(t);
  state.timers = [];
}

function schedule(fn, ms) {
  const t = setTimeout(fn, ms);
  state.timers.push(t);
  return t;
}

function addLog(text, kind = "normal") {
  const stamp = `V${state.round}`;
  state.logs.unshift({ stamp, text, kind });
  if (state.logs.length > 40) state.logs.pop();
  renderLogs();
}

function renderLogs() {
  const list = document.getElementById("roundLogList");
  const badge = document.getElementById("logCountBadge");
  badge.textContent = `${state.logs.length} dòng`;
  if (!state.logs.length) {
    list.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có diễn biến nào.</div>`;
    return;
  }
  list.innerHTML = state.logs
    .map((l) => {
      const cls =
        l.kind === "win" ? "log-win" : l.kind === "lose" ? "log-lose" : l.kind === "special" ? "log-special" : "";
      return `
        <div class="log-entry ${cls}">
          <span class="font-mono text-[10px] text-gold font-bold mr-1.5">[${escapeHtml(l.stamp)}]</span>
          <span class="text-dark-on-surface/95">${escapeHtml(l.text)}</span>
        </div>
      `;
    })
    .join("");
}

function badgeClassForEval(ev, isFront = false) {
  if (!ev) return "tier-low";
  if (ev.tier >= 6 || (isFront && ev.tier === 3)) return "tier-high";
  if (ev.tier >= 3 || (isFront && ev.tier === 1)) return "tier-mid";
  return "tier-low";
}

function setDeltaChip(el, val, visible = true) {
  if (!el) return;
  el.hidden = !visible;
  if (!visible) return;
  el.textContent = `${fmtSigned(val)} chi`;
  el.className = `delta-chip ${val > 0 ? "pos" : val < 0 ? "neg" : ""}`;
}

function renderStats() {
  document.getElementById("totalChiStat").textContent = fmtSigned(state.totalChi);
  document.getElementById("roundNumberStat").textContent = `Ván #${state.round}`;
  document.getElementById("recordStat").textContent = `${state.wins}T • ${state.losses}B • ${state.draws}H`;

  const hEval = evaluateArrangement(state.players[0]);
  const validityEl = document.getElementById("handValidityStat");
  if (hEval.special) {
    validityEl.textContent = `Tới trắng: ${hEval.special.name}`;
    validityEl.className = "font-display font-extrabold text-xs sm:text-sm text-amber-300 truncate";
  } else if (hEval.isLung) {
    validityEl.textContent = "BINH LỦNG!";
    validityEl.className = "font-display font-extrabold text-xs sm:text-sm text-rose-400 truncate";
  } else {
    validityEl.textContent = "Hợp lệ";
    validityEl.className = "font-display font-extrabold text-xs sm:text-sm text-emerald-300 truncate";
  }
}

function renderBotSeats() {
  const grid = document.getElementById("botSeatsGrid");
  const comp = state.lastComparison;

  grid.innerHTML = [1, 2, 3]
    .map((idx) => {
      const bot = state.players[idx];
      const bComp = comp ? comp.perBot[idx - 1] : null;
      const done = state.phase === "done";
      const revealing = state.phase === "revealing";

      let seatCls = "bot-seat rounded-2xl p-3 space-y-2";
      if (done && bComp) {
        if (bComp.total > 0) seatCls += " bot-win";
        else if (bComp.total < 0) seatCls += " bot-lose";
        if (Math.abs(bComp.sapBonus) > 0) seatCls += " bot-sap";
      }

      const showSpecial = (done || (revealing && comp?.hasSpecial)) && bComp?.eval.special;
      const botHeaderChip = done && bComp
        ? `<span class="delta-chip ${bComp.total > 0 ? "pos" : bComp.total < 0 ? "neg" : ""}">${fmtSigned(bComp.total)}</span>`
        : showSpecial
        ? `<span class="special-chip">Tới trắng</span>`
        : `<span class="text-[10px] font-mono text-dark-on-surface-variant">13 lá</span>`;

      const chiBlocks = CHI_KEYS.map((k, kIdx) => {
        const revealed = done || (revealing && (state.revealStep >= kIdx || comp?.hasSpecial));
        const activeNow = revealing && state.revealStep === kIdx && !comp?.hasSpecial;
        let blockCls = "bot-chi-block";
        if (activeNow) blockCls += " chi-active";
        else if (revealed && bComp && !comp?.hasSpecial && !bComp.eval.isLung) {
          if (bComp.chiOutcome[k] === "win") blockCls += " chi-win";
          else if (bComp.chiOutcome[k] === "lose") blockCls += " chi-lose";
        }

        const evalLabel = revealed && bComp ? bComp.eval[k].name : "Đang úp";
        const deltaHtml = revealed && bComp && !comp?.hasSpecial && bComp.chiDelta[k] !== 0
          ? `<span class="font-mono text-[10px] font-extrabold ${bComp.chiDelta[k] > 0 ? "text-emerald-300" : "text-rose-300"}">${fmtSigned(bComp.chiDelta[k])}</span>`
          : "";

        const miniCards = bot[k]
          .map((c) => {
            const src = cardSvgPath(c, !revealed);
            const title = revealed ? `${c.label}` : "Úp";
            return `<div class="bot-mini-card-svg"><img src="${src}" alt="${title}" draggable="false" /></div>`;
          })
          .join("");

        return `
          <div class="${blockCls}">
            <div class="flex items-center justify-between gap-1 text-[10px]">
              <span class="font-bold text-gold/90">${CHI_LABELS[k]}</span>
              <div class="flex items-center gap-1 min-w-0">
                <span class="text-dark-on-surface-variant truncate">${escapeHtml(evalLabel)}</span>
                ${deltaHtml}
              </div>
            </div>
            <div class="bot-mini-row">${miniCards}</div>
          </div>
        `;
      }).join("");

      const noteHtml = done && bComp?.specialNote
        ? `<div class="text-[10px] font-bold text-center ${bComp.total >= 0 ? "text-emerald-300" : "text-rose-300"}">${escapeHtml(bComp.specialNote)}</div>`
        : done && bComp?.eval.isLung
        ? `<div class="text-[10px] font-bold text-center text-rose-300">BINH LỦNG!</div>`
        : "";

      return `
        <div class="${seatCls}">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-7 h-7 rounded-full bg-dark-surface-container border border-gold/40 grid place-items-center text-sm shrink-0">${BOT_AVATARS[idx - 1]}</span>
              <div class="min-w-0">
                <div class="font-display font-extrabold text-xs text-dark-on-surface truncate">Bot ${escapeHtml(bot.name)}</div>
                <div class="text-[10px] text-dark-on-surface-variant">${state.phase === "arranging" ? "Đã xếp xong" : done ? "Đã so bài" : "Đang mở bài..."}</div>
              </div>
            </div>
            ${botHeaderChip}
          </div>
          <div class="space-y-1.5">${chiBlocks}</div>
          ${noteHtml}
        </div>
      `;
    })
    .join("");
}

function renderHumanBoard() {
  const human = state.players[0];
  const ev = evaluateArrangement(human);
  const comp = state.lastComparison;
  const locked = state.phase !== "arranging";

  // Badges
  const lungBadge = document.getElementById("lungBadge");
  const validBadge = document.getElementById("validBadge");
  const specialBadge = document.getElementById("specialBadge");

  if (ev.special) {
    specialBadge.hidden = false;
    specialBadge.textContent = `TỚI TRẮNG: ${ev.special.name.toUpperCase()}`;
  } else {
    specialBadge.hidden = true;
  }

  lungBadge.hidden = !ev.isLung;
  validBadge.hidden = ev.isLung || Boolean(ev.special);

  // Action buttons
  const autoBtn = document.getElementById("autoArrangeBtn");
  const compareBtn = document.getElementById("compareBtn");
  const nextBtn = document.getElementById("nextRoundBtn");
  autoBtn.hidden = locked;
  compareBtn.hidden = locked;
  autoBtn.disabled = locked;
  compareBtn.disabled = locked;
  nextBtn.hidden = state.phase !== "done";

  // Round delta chip
  setDeltaChip(document.getElementById("humanRoundDelta"), comp ? comp.totalDelta : 0, state.phase === "done" && Boolean(comp));

  // Status banner when arranging
  if (state.phase === "arranging") {
    const headline = document.getElementById("statusHeadline");
    const subtext = document.getElementById("statusSubtext");
    if (ev.special) {
      headline.textContent = `Tới trắng! (${ev.special.name})`;
      subtext.textContent = `Bạn sở hữu ${ev.special.name} (+${ev.special.bonus} chi/nhà). Bấm "So bài" ngay để ăn trắng!`;
    } else if (ev.isLung) {
      const reasons = [];
      if (ev.frontOverMid) reasons.push("Chi đầu đang mạnh hơn Chi giữa");
      if (ev.midOverBack) reasons.push("Chi giữa đang mạnh hơn Chi cuối");
      headline.textContent = "Binh lủng · " + reasons.join(" · ");
      subtext.textContent = "Đổi chỗ hai lá hoặc chọn Xếp tự động.";
    } else if (state.selected) {
      const selCard = human[state.selected.chi][state.selected.idx];
      headline.textContent = `Đang chọn lá ${selCard.label} ở ${CHI_LABELS[state.selected.chi]}`;
      subtext.textContent = "Nhấn vào lá bài thứ 2 ở bất kỳ chi nào để đổi chỗ.";
    } else {
      headline.textContent = "Kéo một lá lên lá khác để đổi chỗ";
      subtext.textContent = "Kéo một lá lên lá khác hoặc chạm hai lá để đổi chỗ. Chi cuối ≥ chi giữa ≥ chi đầu.";
    }
  }

  // Render each chi row
  const chiIds = {
    front: { wrap: "chiFrontWrap", row: "chiFrontRow", evalEl: "chiFrontEval", deltaEl: "chiFrontDelta" },
    middle: { wrap: "chiMiddleWrap", row: "chiMiddleRow", evalEl: "chiMiddleEval", deltaEl: "chiMiddleDelta" },
    back: { wrap: "chiBackWrap", row: "chiBackRow", evalEl: "chiBackEval", deltaEl: "chiBackDelta" },
  };

  CHI_KEYS.forEach((k, kIdx) => {
    const ids = chiIds[k];
    const wrap = document.getElementById(ids.wrap);
    const row = document.getElementById(ids.row);
    const evalEl = document.getElementById(ids.evalEl);
    const deltaEl = document.getElementById(ids.deltaEl);

    const hasErr = (k === "front" && ev.frontOverMid) || (k === "middle" && (ev.frontOverMid || ev.midOverBack)) || (k === "back" && ev.midOverBack);
    const isRevealingNow = state.phase === "revealing" && state.revealStep === kIdx && !comp?.hasSpecial;

    wrap.classList.toggle("chi-error", hasErr);
    wrap.classList.toggle("chi-active-reveal", isRevealingNow);

    evalEl.textContent = ev[k].name;
    evalEl.className = `hand-badge ${badgeClassForEval(ev[k], k === "front")}`;

    const showDelta =
      comp &&
      !comp.hasSpecial &&
      (state.phase === "done" || (state.phase === "revealing" && state.revealStep >= kIdx));
    setDeltaChip(deltaEl, showDelta ? comp.chiTotals[k] : 0, Boolean(showDelta));

    row.innerHTML = human[k]
      .map((card, idx) => {
        const isSel = state.selected && state.selected.chi === k && state.selected.idx === idx;
        const html = renderCardHtml(card, {
          size: "md",
          selected: isSel,
          extraClass: locked ? "is-locked" : "",
        });
        return `<div class="inline-block" data-chi="${k}" data-idx="${idx}">${html}</div>`;
      })
      .join("");

    if (!locked) {
      row.querySelectorAll("[data-chi]").forEach((node) => {
        node.addEventListener("click", () => handleCardClick(node.dataset.chi, Number(node.dataset.idx)));
      });
    }
  });
}

function renderSummaryBox() {
  const box = document.getElementById("roundSummaryBox");
  const comp = state.lastComparison;
  if (state.phase !== "done" || !comp) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const titleEl = document.getElementById("summaryTitle");
  const chipEl = document.getElementById("summaryScoreChip");
  const detailsEl = document.getElementById("summaryDetails");

  if (comp.isSapLang) titleEl.textContent = "SẬP LÀNG! Bạn hạ gục cả 3 nhà!";
  else if (comp.totalDelta > 0) titleEl.textContent = "Chiến thắng ván đấu!";
  else if (comp.totalDelta < 0) titleEl.textContent = "Chưa may mắn ván này";
  else titleEl.textContent = "Hòa chi ván này";

  setDeltaChip(chipEl, comp.totalDelta, true);

  detailsEl.innerHTML = comp.perBot
    .map((b) => {
      const cls = b.total > 0 ? "border-emerald-400/45 bg-emerald-500/10" : b.total < 0 ? "border-rose-400/45 bg-rose-500/10" : "border-gold/25 bg-dark-surface-container";
      const sub = b.specialNote || `Đầu ${fmtSigned(b.chiDelta.front)} • Giữa ${fmtSigned(b.chiDelta.middle)} • Cuối ${fmtSigned(b.chiDelta.back)}`;
      return `
        <div class="rounded-xl border p-2.5 ${cls}">
          <div class="flex items-center justify-between gap-2 font-bold">
            <span>vs Bot ${escapeHtml(b.name)}</span>
            <span class="font-mono ${b.total > 0 ? "text-emerald-300" : b.total < 0 ? "text-rose-300" : "text-dark-on-surface"}">${fmtSigned(b.total)}</span>
          </div>
          <div class="text-[11px] text-dark-on-surface-variant mt-0.5">${escapeHtml(sub)}</div>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderStats();
  renderBotSeats();
  renderHumanBoard();
  renderSummaryBox();
}

function handleCardClick(chi, idx) {
  if (state.phase !== "arranging") return;
  state.lungWarned = false;

  if (!state.selected) {
    state.selected = { chi, idx };
    playSfx("click");
    haptic(10);
    renderHumanBoard();
    return;
  }

  if (state.selected.chi === chi && state.selected.idx === idx) {
    state.selected = null;
    renderHumanBoard();
    return;
  }

  // Swap the two cards
  const human = state.players[0];
  const a = state.selected;
  const tmp = human[a.chi][a.idx];
  human[a.chi][a.idx] = human[chi][idx];
  human[chi][idx] = tmp;
  state.selected = null;

  playSfx("place");
  haptic(14);
  renderStats();
  renderHumanBoard();
}

function handleAutoArrange() {
  if (state.phase !== "arranging") return;
  const human = state.players[0];
  const all13 = [...human.front, ...human.middle, ...human.back];
  const arranged = autoArrange(all13, "hard");
  human.front = arranged.front;
  human.middle = arranged.middle;
  human.back = arranged.back;
  state.selected = null;
  state.lungWarned = false;

  playSfx("score");
  showFxToast("Đã xếp tối ưu 3 chi!", "emerald");
  renderAll();
}

function finishComparison(comp) {
  state.phase = "done";
  state.revealStep = 3;
  state.totalChi += comp.totalDelta;

  let result = "draw";
  if (comp.totalDelta > 0) {
    state.wins++;
    result = "win";
    playSfx("win");
    launchConfetti({ count: comp.isSapLang ? 130 : 85 });
    document.getElementById("statusHeadline").textContent = comp.isSapLang
      ? "SẬP LÀNG! Chiến thắng tuyệt đối!"
      : `Kết thúc so bài — Bạn thắng ${fmtSigned(comp.totalDelta)} chi!`;
  } else if (comp.totalDelta < 0) {
    state.losses++;
    result = "loss";
    playSfx("lose");
    document.getElementById("statusHeadline").textContent = `Kết thúc so bài — Bạn thua ${comp.totalDelta} chi.`;
  } else {
    state.draws++;
    playSfx("score");
    document.getElementById("statusHeadline").textContent = "Kết thúc so bài — Hòa!";
  }

  document.getElementById("statusSubtext").textContent = "Bấm \"Ván tiếp theo\" để chia 13 lá mới.";
  addLog(
    `Kết quả: ${fmtSigned(comp.totalDelta)} chi (${comp.perBot.map((b) => `${b.name} ${fmtSigned(b.total)}`).join(", ")})`,
    comp.isSapLang || comp.hasSpecial ? "special" : comp.totalDelta > 0 ? "win" : comp.totalDelta < 0 ? "lose" : "normal"
  );

  recordGameResult("mau-binh", result, comp.totalDelta);
  renderAll();
}

function handleCompare() {
  if (state.phase !== "arranging") return;
  const hEval = evaluateArrangement(state.players[0]);

  if (hEval.isLung && !hEval.special && !state.lungWarned) {
    state.lungWarned = true;
    playSfx("alert");
    showFxToast("Bài đang BINH LỦNG! Bấm 'Xếp tự động' hoặc bấm 'So bài' lần nữa.", "rose");
    return;
  }

  state.selected = null;
  const comp = computeAllComparisons(state.players);
  state.lastComparison = comp;
  state.phase = "revealing";

  if (comp.hasSpecial) {
    state.revealStep = 2;
    document.getElementById("statusHeadline").textContent = "MẬU BINH TỚI TRẮNG!";
    document.getElementById("statusSubtext").textContent = "Đang tổng kết điểm tới trắng...";
    playSfx("win");
    renderAll();
    schedule(() => finishComparison(comp), 1100);
    return;
  }

  const steps = [
    { idx: 0, label: "Bước 1/3: Đang so Chi đầu (3 lá)...", key: "front" },
    { idx: 1, label: "Bước 2/3: Đang so Chi giữa (5 lá)...", key: "middle" },
    { idx: 2, label: "Bước 3/3: Đang so Chi cuối (5 lá)...", key: "back" },
  ];

  steps.forEach((step, i) => {
    schedule(() => {
      state.revealStep = step.idx;
      const d = comp.chiTotals[step.key];
      document.getElementById("statusHeadline").textContent = step.label;
      document.getElementById("statusSubtext").textContent = `Kết quả ${CHI_LABELS[step.key]}: ${fmtSigned(d)} chi.`;
      playSfx(d > 0 ? "score" : d < 0 ? "capture" : "click");
      renderAll();
    }, i * 850);
  });

  schedule(() => finishComparison(comp), steps.length * 850 + 250);
}

function dealNewRound(resetSession = false) {
  clearTimers();
  if (resetSession) {
    state.round = 1;
    state.totalChi = 0;
    state.wins = 0;
    state.losses = 0;
    state.draws = 0;
    state.logs = [];
    renderLogs();
  } else {
    state.round++;
  }

  state.phase = "arranging";
  state.revealStep = -1;
  state.selected = null;
  state.lungWarned = false;
  state.lastComparison = null;

  const deck = shuffleCards(createDeck());
  state.players = [];

  for (let i = 0; i < 4; i++) {
    const cards = sortDesc(deck.slice(i * 13, (i + 1) * 13));
    if (i === 0) {
      // Deal straight sorted into 3-5-5 so player can inspect & swap freely
      state.players.push({
        name: "Bạn",
        front: cards.slice(10, 13),
        middle: cards.slice(5, 10),
        back: cards.slice(0, 5),
      });
    } else {
      const arranged = autoArrange(cards, state.aiLevel);
      state.players.push({
        name: BOT_NAMES[i - 1],
        front: arranged.front,
        middle: arranged.middle,
        back: arranged.back,
      });
    }
  }

  playSfx("place");
  renderAll();
  resetDealMotion();

  const hEval = evaluateArrangement(state.players[0]);
  if (hEval.special) {
    showFxToast(`TỚI TRẮNG: ${hEval.special.name}!`, "gold");
  }
}

function bindEvents() {
  document.getElementById("autoArrangeBtn").addEventListener("click", handleAutoArrange);
  document.getElementById("compareBtn").addEventListener("click", handleCompare);
  document.getElementById("nextRoundBtn").addEventListener("click", () => dealNewRound(false));
  document.getElementById("replayBtn").addEventListener("click", () => dealNewRound(true));

  // AI difficulty pills
  document.querySelectorAll("[data-ai]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-ai]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.aiLevel = btn.dataset.ai;
      showFxToast(`Độ khó Bot: ${btn.textContent.trim()}`, "gold");
    });
  });

  // Rules modal
  const modal = document.getElementById("rulesModal");
  const openModal = () => { modal.hidden = false; };
  const closeModal = () => { modal.hidden = true; };
  document.getElementById("rulesBtn").addEventListener("click", openModal);
  document.getElementById("closeRulesBtn").addEventListener("click", closeModal);
  document.getElementById("closeRulesFooterBtn").addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
}

async function init() {
  const me = await mountVipShell("lobby");
  if (me?.username) {
    document.getElementById("humanSeatName").textContent = `${me.username} (13 lá)`;
  }
  bindEvents();
  dealNewRound(true);
}

init();
