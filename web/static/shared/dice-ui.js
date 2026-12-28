const DICE_PIPS = {
  1: [[50, 50]],
  2: [[26, 26], [74, 74]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[26, 26], [74, 26], [26, 74], [74, 74]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[26, 24], [74, 24], [26, 50], [74, 50], [26, 76], [74, 76]],
};

export const DICE_THEMES = {
  white: { bg: "#faf3eb", pip: "#1c1004", border: "#d6c5b8", pipOne: "#dc2626" },
  gold: { bg: "#eab308", pip: "#1c1004", border: "#fef08a", pipOne: "#991b1b" },
  red: { bg: "#dc2626", pip: "#ffffff", border: "#fca5a5", pipOne: "#ffffff" },
  yellow: { bg: "#f59e0b", pip: "#1c1004", border: "#fef08a", pipOne: "#1c1004" },
  green: { bg: "#059669", pip: "#ffffff", border: "#6ee7b7", pipOne: "#ffffff" },
  blue: { bg: "#2563eb", pip: "#ffffff", border: "#93c5fd", pipOne: "#ffffff" },
  orange: { bg: "#ea580c", pip: "#ffffff", border: "#fdba74", pipOne: "#ffffff" },
  purple: { bg: "#7c3aed", pip: "#ffffff", border: "#c4b5fd", pipOne: "#ffffff" },
  dark: { bg: "#291c17", pip: "#faf3eb", border: "#a38e7d", pipOne: "#f59e0b" },
};

export function rollDie() {
  return Math.floor(Math.random() * 6) + 1;
}

export function rollDice(count) {
  return Array.from({ length: count }, () => rollDie());
}

/**
 * Render an SVG 6-sided die face.
 */
export function dieSvg(value, opts = {}) {
  const v = Math.min(6, Math.max(1, Number(value) || 1));
  const size = opts.size || 52;
  const theme = DICE_THEMES[opts.theme || "white"] || DICE_THEMES.white;
  const bg = opts.bg || theme.bg;
  const border = opts.held || opts.selected ? "#eab308" : opts.border || theme.border;
  const strokeWidth = opts.held || opts.selected ? 7 : 4;
  const pipColor = opts.pipColor || (v === 1 && theme.pipOne ? theme.pipOne : theme.pip);
  const coords = DICE_PIPS[v] || [];
  const r = v === 1 ? 12 : 9.5;

  const pips = coords
    .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${pipColor}" />`)
    .join("");

  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-label="Xí ngầu ${v}" class="block shrink-0 drop-shadow-md">
    <rect x="4" y="4" width="92" height="92" rx="20" fill="${bg}" stroke="${border}" stroke-width="${strokeWidth}" />
    ${pips}
  </svg>`;
}

/**
 * Lightweight Web Audio rattle click for rolling dice (safe no-op if blocked).
 */
export function playDiceRollSound() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(190 + Math.random() * 140, now + i * 0.045);
      gain.gain.setValueAtTime(0.05, now + i * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.045);
    }
    setTimeout(() => ctx.close().catch(() => {}), 350);
  } catch (_) {}
}
