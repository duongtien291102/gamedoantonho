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
  spade: { symbol: "♠", color: "#1c1004", name: "Bích", isRed: false, code: "S" },
  heart: { symbol: "♥", color: "#dc2626", name: "Cơ", isRed: true, code: "H" },
  diamond: { symbol: "♦", color: "#dc2626", name: "Rô", isRed: true, code: "D" },
  club: { symbol: "♣", color: "#1c1004", name: "Chuồn", isRed: false, code: "C" },
  joker: { symbol: "★", color: "#7c3aed", name: "Joker", isRed: false, code: "JK" },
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

const RANK_FILE_MAP = {
  1: "A",
  2: "2",
  3: "3",
  4: "4",
  5: "5",
  6: "6",
  7: "7",
  8: "8",
  9: "9",
  10: "T",
  11: "J",
  12: "Q",
  13: "K",
};

/**
 * Resolve crisp local SVG asset path for any playing card.
 */
export function cardSvgPath(card, faceDown = false) {
  if (faceDown || !card) return "/assets/cards/BACK.svg";
  if (card.suit === "joker" || card.rank === 0) return "/assets/cards/JK.svg";
  const s = SUITS[card.suit];
  const r = RANK_FILE_MAP[card.rank];
  if (!s || !r) return "/assets/cards/BACK.svg";
  return `/assets/cards/${r}${s.code}.svg`;
}

/**
 * Create a standard 52-card deck (or with jokers).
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
 * Render a sleek paper-thin casino SVG playing card.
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
      ? "w-[50px] h-[70px]"
      : size === "lg"
      ? "w-[82px] h-[115px]"
      : "w-[64px] h-[90px]";

  const cls = [
    "playing-card card-svg-wrap",
    dims,
    selected ? "card-svg-selected" : "",
    playable ? "card-svg-playable" : "",
    disabled ? "opacity-45 cursor-not-allowed" : "",
    extraClass,
  ]
    .filter(Boolean)
    .join(" ");

  const src = cardSvgPath(card, faceDown);
  const s = card ? SUITS[card.suit] || SUITS.spade : SUITS.spade;
  const label = card ? card.label || RANK_LABELS[card.rank] || String(card.rank) : "";
  const title = faceDown ? "Lá bài úp" : `${label}${s.symbol}`;
  const badgeHtml = badge
    ? `<span class="absolute -top-2 -right-2 z-10 px-1.5 py-0.5 rounded-full bg-gold text-on-gold font-mono text-[9px] font-extrabold shadow">${badge}</span>`
    : "";

  return `
    <div class="${cls}" title="${title}">
      ${badgeHtml}
      <img src="${src}" alt="${title}" draggable="false" loading="eager" />
    </div>
  `;
}
