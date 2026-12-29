import { haptic, isSfxMuted, playSfx, setSfxMuted } from "/shared/game-fx.js";

function ensureCardFx() {
  if (typeof document === "undefined") return;
  if (!document.getElementById("hv-tabletop-fx-css")) {
    const link = document.createElement("link");
    link.id = "hv-tabletop-fx-css";
    link.rel = "stylesheet";
    link.href = "/shared/tabletop-fx.css";
    document.head.appendChild(link);
  }
  if (!document.getElementById("hv-sfx-toggle")) {
    const btn = document.createElement("button");
    btn.id = "hv-sfx-toggle";
    btn.type = "button";
    btn.className = "hv-sfx-pill";
    btn.title = "Bật/tắt âm thanh hiệu ứng";
    btn.textContent = isSfxMuted() ? "🔇" : "🔊";
    btn.addEventListener("click", () => {
      const next = !isSfxMuted();
      setSfxMuted(next);
      btn.textContent = next ? "🔇" : "🔊";
      if (!next) playSfx("click");
    });
    document.body.appendChild(btn);
  }
  if (!window.__hvCardFxBound) {
    window.__hvCardFxBound = true;
    document.addEventListener("click", (e) => {
      const card = e.target.closest?.(".playing-card");
      if (!card || card.classList.contains("opacity-45")) return;
      playSfx("click");
      haptic(10);
    });
  }
}

export const SUITS = {
  spade: { symbol: "♠", color: "#1c1004", name: "Bích", isRed: false },
  heart: { symbol: "♥", color: "#dc2626", name: "Cơ", isRed: true },
  diamond: { symbol: "♦", color: "#dc2626", name: "Rô", isRed: true },
  club: { symbol: "♣", color: "#1c1004", name: "Chuồn", isRed: false },
  joker: { symbol: "★", color: "#7c3aed", name: "Joker", isRed: false },
};

export const RANK_LABELS = {
  1: "A",
  2: "2",
  3: "3",
  4: "4",
  5: "5",
  6: "6",
  7: "7",
  8: "8",
  9: "9",
  10: "10",
  11: "J",
  12: "Q",
  13: "K",
  0: "JK",
};

/**
 * Create a standard 52-card deck (or with jokers).
 * @param {{jokers?:number, suits?:string[], ranks?:number[]}} opts
 */
export function createDeck(opts = {}) {
  const {
    jokers = 0,
    suits = ["spade", "heart", "diamond", "club"],
    ranks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  } = opts;

  const deck = [];
  let id = 0;
  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({
        id: id++,
        suit,
        rank,
        label: RANK_LABELS[rank] || String(rank),
      });
    }
  }
  for (let j = 0; j < jokers; j++) {
    deck.push({ id: id++, suit: "joker", rank: 0, label: "JK" });
  }
  return deck;
}

export function shuffleCards(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Render a playing card as crisp HTML string.
 * @param {{suit:string, rank:number, label?:string}} card
 * @param {{size?:"sm"|"md"|"lg", faceDown?:boolean, selected?:boolean, playable?:boolean, disabled?:boolean, badge?:string, extraClass?:string}} opts
 */
export function renderCardHtml(card, opts = {}) {
  const {
    size = "md",
    faceDown = false,
    selected = false,
    playable = false,
    disabled = false,
    badge = "",
    extraClass = "",
  } = opts;

  ensureCardFx();

  const dims =
    size === "sm"
      ? "w-[46px] h-[66px] text-xs"
      : size === "lg"
      ? "w-[76px] h-[108px] text-base"
      : "w-[60px] h-[86px] text-sm";

  const cls = [
    "playing-card relative rounded-xl border-2 select-none transition flex flex-col justify-between p-1.5 shrink-0",
    dims,
    faceDown
      ? "card-3d-back text-gold"
      : "card-3d-front",
    selected ? "card-3d-selected ring-2 ring-gold" : "",
    playable ? "card-3d-playable ring-2 ring-emerald-400/80 cursor-pointer" : "",
    disabled ? "opacity-45 cursor-not-allowed" : "",
    extraClass,
  ]
    .filter(Boolean)
    .join(" ");

  if (faceDown) {
    return `
      <div class="${cls}">
        <div class="w-full h-full rounded-lg border border-gold/35 flex items-center justify-center">
          <span class="text-base opacity-80">✦</span>
        </div>
      </div>
    `;
  }

  const s = SUITS[card.suit] || SUITS.spade;
  const label = card.label || RANK_LABELS[card.rank] || String(card.rank);
  const badgeHtml = badge
    ? `<span class="absolute -top-2 -right-2 px-1.5 py-0.5 rounded-full bg-gold text-on-gold font-mono text-[9px] font-extrabold shadow">${badge}</span>`
    : "";

  return `
    <div class="${cls}" style="color:${s.color}" title="${label}${s.symbol}">
      ${badgeHtml}
      <div class="font-mono font-extrabold leading-none flex flex-col items-center self-start">
        <span>${label}</span>
        <span class="text-[0.8em]">${s.symbol}</span>
      </div>
      <div class="self-center text-[1.45em] leading-none">${s.symbol}</div>
      <div class="font-mono font-extrabold leading-none flex flex-col items-center self-end rotate-180">
        <span>${label}</span>
        <span class="text-[0.8em]">${s.symbol}</span>
      </div>
    </div>
  `;
}
