const PIP_COORDS = {
  0: [],
  1: [[50, 50]],
  2: [[26, 26], [74, 74]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[26, 26], [74, 26], [26, 74], [74, 74]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[26, 24], [74, 24], [26, 50], [74, 50], [26, 76], [74, 76]],
};

const PIP_COLORS = {
  0: "#64748b",
  1: "#dc2626",
  2: "#059669",
  3: "#d97706",
  4: "#2563eb",
  5: "#7c3aed",
  6: "#1c1004",
};

/**
 * Create a full shuffled Double-Six domino set (28 tiles: [0|0]..[6|6]).
 */
export function createDoubleSixSet() {
  const tiles = [];
  let id = 0;
  for (let a = 0; a <= 6; a++) {
    for (let b = a; b <= 6; b++) {
      tiles.push({ id: id++, a, b });
    }
  }
  return tiles;
}

export function shuffleArray(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function halfSvg(val, size = 34) {
  const color = PIP_COLORS[val] || "#1c1004";
  const r = val === 1 ? 15 : 11;
  const pips = (PIP_COORDS[val] || [])
    .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" />`)
    .join("");
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" class="shrink-0 block">${pips}</svg>`;
}

/**
 * Render a Domino tile as crisp HTML string.
 * @param {{a:number, b:number}} tile
 * @param {{orientation?:"vertical"|"horizontal", faceDown?:boolean, size?:number, selected?:boolean, playable?:boolean, disabled?:boolean, highlight?:boolean, extraClass?:string}} opts
 */
export function renderDominoHtml(tile, opts = {}) {
  const {
    orientation = "vertical",
    faceDown = false,
    size = 30,
    selected = false,
    playable = false,
    disabled = false,
    highlight = false,
    extraClass = "",
  } = opts;

  const isHoriz = orientation === "horizontal";
  const cls = [
    "domino-tile inline-flex items-center justify-center rounded-lg border-2 select-none transition",
    isHoriz ? "flex-row" : "flex-col",
    faceDown
      ? "bg-felt-deep border-gold/50 text-gold"
      : "bg-[#fbf6ea] border-[#cbb794] text-[#1c1004] shadow-md",
    selected ? "ring-2 ring-gold -translate-y-1 border-gold shadow-lg" : "",
    playable ? "ring-2 ring-emerald-400/80 hover:-translate-y-0.5 cursor-pointer" : "",
    highlight ? "ring-2 ring-amber-400 shadow-lg" : "",
    disabled ? "opacity-45 cursor-not-allowed" : "",
    extraClass,
  ]
    .filter(Boolean)
    .join(" ");

  if (faceDown) {
    const w = isHoriz ? size * 2 + 6 : size + 4;
    const h = isHoriz ? size + 4 : size * 2 + 6;
    return `<div class="${cls}" style="width:${w}px;height:${h}px;"><span class="text-xs opacity-75">✦</span></div>`;
  }

  const divider = isHoriz
    ? `<div class="w-[1.5px] self-stretch bg-[#b89f78]/80 my-1"></div>`
    : `<div class="h-[1.5px] self-stretch bg-[#b89f78]/80 mx-1"></div>`;

  return `
    <div class="${cls}" title="[${tile.a}|${tile.b}]">
      <div class="p-0.5">${halfSvg(tile.a, size)}</div>
      ${divider}
      <div class="p-0.5">${halfSvg(tile.b, size)}</div>
    </div>
  `;
}
