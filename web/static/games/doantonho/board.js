import { renderChipStack } from "./chips.js";

const PIPS = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

export function dieSvg(val, size = 18) {
  const color = val === 1 || val === 4 ? "#dc2626" : "#1c1004";
  const r = val === 1 ? 15 : 11;
  const circles = (PIPS[val] || PIPS[1])
    .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" />`)
    .join("");
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" class="inline-block shrink-0 rounded-[3px] bg-white border border-stone-400 shadow-sm">${circles}</svg>`;
}

const TOTAL_ODDS_LABEL = {
  4: "60:1", 5: "30:1", 6: "18:1", 7: "12:1", 8: "8:1", 9: "6:1",
  10: "6:1", 11: "6:1", 12: "6:1", 13: "8:1", 14: "12:1", 15: "18:1", 16: "30:1", 17: "60:1",
};

const PAIRS = [
  [1, 2], [1, 3], [1, 4], [1, 5], [1, 6],
  [2, 3], [2, 4], [2, 5], [2, 6],
  [3, 4], [3, 5], [3, 6],
  [4, 5], [4, 6], [5, 6],
];

const FACE_NAMES = ["", "Một", "Hai", "Ba", "Bốn", "Năm", "Sáu"];

export const BET_LABELS = {
  tai: "TÀI (11–17)",
  xiu: "XỈU (4–10)",
  chan: "CHẴN",
  le: "LẺ",
  bao_any: "BÃO BẤT KỲ",
};

export function betLabel(type) {
  if (BET_LABELS[type]) return BET_LABELS[type];
  if (type.startsWith("triple_")) return `BỘ BA ${type.slice(7)}-${type.slice(7)}-${type.slice(7)}`;
  if (type.startsWith("double_")) return `CẶP ĐÔI ${type.slice(7)}-${type.slice(7)}`;
  if (type.startsWith("total_")) return `TỔNG ${type.slice(6)}`;
  if (type.startsWith("pair_")) return `2 MẶT ${type.slice(5).replace("_", "-")}`;
  if (type.startsWith("single_")) return `ĐƠN/ĐÔI/BA ${FACE_NAMES[Number(type.slice(7))] || type.slice(7)}`;
  return type;
}

function cellHtml(betType, inner, extraCls = "") {
  return `<button type="button" class="sicbo-cell ${extraCls}" data-bet="${betType}">${inner}<span class="cell-chip-stack" aria-hidden="true"></span><span class="cell-badge" hidden></span></button>`;
}

export function renderSicBoBoard(hostEl, onPick) {
  const doublesLeft = [1, 2, 3]
    .map((n) => cellHtml(`double_${n}`, `${dieSvg(n, 16)}${dieSvg(n, 16)}<span class="odds">10:1</span>`, "flex-col gap-0.5 py-1.5"))
    .join("");
  const doublesRight = [4, 5, 6]
    .map((n) => cellHtml(`double_${n}`, `${dieSvg(n, 16)}${dieSvg(n, 16)}<span class="odds">10:1</span>`, "flex-col gap-0.5 py-1.5"))
    .join("");

  const triples = [1, 2, 3, 4, 5, 6]
    .map((n) =>
      cellHtml(
        `triple_${n}`,
        `<span class="flex gap-0.5">${dieSvg(n, 12)}${dieSvg(n, 12)}${dieSvg(n, 12)}</span>`,
        "py-1 px-0.5"
      )
    )
    .join("");

  const totals = Array.from({ length: 14 }, (_, i) => i + 4)
    .map((sum) =>
      cellHtml(
        `total_${sum}`,
        `<span class="font-display font-extrabold text-sm sm:text-base leading-none">${sum}</span><span class="odds">${TOTAL_ODDS_LABEL[sum]}</span>`,
        "flex-col py-2"
      )
    )
    .join("");

  const pairs = PAIRS.map(([a, b]) =>
    cellHtml(`pair_${a}_${b}`, `${dieSvg(a, 14)}${dieSvg(b, 14)}`, "flex-col gap-0.5 py-1.5")
  ).join("");

  const singles = [1, 2, 3, 4, 5, 6]
    .map((n) =>
      cellHtml(
        `single_${n}`,
        `<span class="inline-flex items-center gap-1 font-display font-bold text-xs sm:text-sm">${FACE_NAMES[n]} ${dieSvg(n, 16)}</span>`,
        "py-2"
      )
    )
    .join("");

  hostEl.innerHTML = `
    <div class="sicbo-board rounded-xl overflow-hidden border-2 border-gold/70 shadow-lg select-none">
      <!-- Row 1: Xiu, Le, Double 1-3, Triples, Bao, Double 4-6, Chan, Tai -->
      <div class="grid grid-cols-12">
        ${cellHtml("xiu", `<span class="font-display font-extrabold text-sm sm:text-base text-xiu">Xỉu</span><span class="odds">4–10 • 1:1</span>`, "col-span-2 flex-col py-2")}
        ${cellHtml("le", `<span class="font-display font-bold text-sm">Lẻ</span><span class="odds">1:1</span>`, "col-span-1 flex-col py-2")}
        <div class="col-span-2 grid grid-cols-3">${doublesLeft}</div>
        <div class="col-span-2 grid grid-rows-3">
          <div class="grid grid-cols-3">${triples.split("</button>").slice(0, 3).map((s) => (s ? s + "</button>" : "")).join("")}</div>
          <div class="grid grid-cols-3">${triples.split("</button>").slice(3, 6).map((s) => (s ? s + "</button>" : "")).join("")}</div>
          ${cellHtml("bao_any", `<span class="font-display font-extrabold text-xs text-tai">BÃO 30:1</span>`, "py-1")}
        </div>
        <div class="col-span-2 grid grid-cols-3">${doublesRight}</div>
        ${cellHtml("chan", `<span class="font-display font-bold text-sm">Chẵn</span><span class="odds">1:1</span>`, "col-span-1 flex-col py-2")}
        ${cellHtml("tai", `<span class="font-display font-extrabold text-sm sm:text-base text-tai">Tài</span><span class="odds">11–17 • 1:1</span>`, "col-span-2 flex-col py-2")}
      </div>

      <!-- Row 2: Totals 4..17 -->
      <div class="grid grid-cols-7 sm:grid-cols-14" style="grid-template-columns: repeat(14, minmax(0, 1fr));">
        ${totals}
      </div>

      <!-- Row 3: 15 Pairs -->
      <div class="grid" style="grid-template-columns: 44px repeat(15, minmax(0, 1fr));">
        <div class="sicbo-label flex flex-col items-center justify-center text-[10px] font-bold leading-tight text-center px-1">
          <span>2 mặt</span><span class="text-tai">5:1</span>
        </div>
        ${pairs}
      </div>

      <!-- Row 4: Singles 1..6 -->
      <div class="grid grid-cols-6">
        ${singles}
      </div>
      <div class="sicbo-footer text-center text-[10px] sm:text-xs font-bold py-1 tracking-wide">
        1:1 trên ĐƠN &nbsp;•&nbsp; 2:1 trên GẤP ĐÔI &nbsp;•&nbsp; 3:1 trên GẤP BA
      </div>
    </div>
  `;

  hostEl.querySelectorAll(".sicbo-cell").forEach((btn) => {
    btn.addEventListener("click", () => onPick(btn.dataset.bet, btn));
  });
}

export function syncBoardBadges(betsMap, betChipsMap) {
  document.querySelectorAll(".sicbo-cell").forEach((btn) => {
    const type = btn.dataset.bet;
    const amt = betsMap.get(type) || 0;
    const badge = btn.querySelector(".cell-badge");
    const stackEl = btn.querySelector(".cell-chip-stack");
    btn.classList.toggle("has-bet", amt > 0);
    if (badge) {
      badge.hidden = amt <= 0;
      badge.textContent = amt >= 1000 ? `${(amt / 1000).toFixed(amt % 1000 === 0 ? 0 : 1)}K` : String(amt);
    }
    if (stackEl) {
      renderChipStack(stackEl, betChipsMap?.get(type) || [], { size: "sm", maxPerCol: 8, stepPx: 2 });
    }
  });
}
