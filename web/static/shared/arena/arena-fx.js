import { isSfxMuted } from "/shared/game-fx.js";

/**
 * Enhanced Arena FX Layer:
 * 1. GSAP Flip for smooth 60fps card-sort & reflow transitions
 * 2. canvas-confetti for golden VIP victory & big-combo bursts
 * 3. Howler-ready tactile card-snap & ceramic-chip SFX (Web Audio filtered noise — zero 404s)
 */

let gsapLib = null;
let flipPlugin = null;
let confettiFn = null;
let audioCtx = null;

async function ensureLibs() {
  if (!gsapLib) {
    try {
      const [{ default: gsap }, { Flip }] = await Promise.all([
        import("https://cdn.jsdelivr.net/npm/gsap@3.12.7/index.js"),
        import("https://cdn.jsdelivr.net/npm/gsap@3.12.7/Flip.js"),
      ]);
      gsap.registerPlugin(Flip);
      gsapLib = gsap;
      flipPlugin = Flip;
    } catch (_) {
      // Offline/CDN fallback: silently degrade
    }
  }
  if (!confettiFn) {
    try {
      const mod = await import("https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/+esm");
      confettiFn = mod.default || mod;
    } catch (_) {
      // Silently degrade
    }
  }
}

// Warm up asynchronously after initial paint so table never blocks
setTimeout(() => { ensureLibs(); }, 180);

function getAudioCtx() {
  if (isSfxMuted()) return null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch (_) {
    return null;
  }
}

/** Realistic crisp card slap / snap onto felt table using bandpass noise */
export function playCardSnap(pitchScale = 1) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const dur = 0.065;
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const env = Math.pow(1 - i / data.length, 2.8);
    data[i] = (Math.random() * 2 - 1) * env;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(1650 * pitchScale, now);
  filter.Q.setValueAtTime(1.1, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.22, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(now);
}

/** Ceramic poker chip clink */
export function playChipClink() {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  [2150, 3280].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now + i * 0.02);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.075, now + i * 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.02 + 0.07);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now + i * 0.02);
    osc.stop(now + i * 0.02 + 0.08);
  });
}

/** Golden VIP confetti burst for big combos / wins */
export function fireGoldBurst(intensity = "medium") {
  if (!confettiFn) {
    ensureLibs().then(() => {
      if (confettiFn) fireGoldBurst(intensity);
    });
    return;
  }
  const count = intensity === "big" ? 110 : 48;
  confettiFn({
    particleCount: count,
    spread: intensity === "big" ? 80 : 52,
    startVelocity: intensity === "big" ? 38 : 26,
    origin: { y: 0.56 },
    colors: ["#fde047", "#f59e0b", "#fef3c7", "#34d399", "#fb7185"],
    scalar: 0.9,
    disableForReducedMotion: true,
  });
}

/** Smooth GSAP Flip animation around a DOM mutation callback (e.g., sorting hand) */
export function flipCardContainer(container, mutateFn) {
  if (!container || typeof mutateFn !== "function") return;
  if (!flipPlugin || !gsapLib) {
    mutateFn();
    return;
  }
  const cards = container.querySelectorAll(".playing-card");
  if (!cards.length) {
    mutateFn();
    return;
  }
  // Assign stable flip keys by card image src so GSAP matches old -> new positions
  cards.forEach((el) => {
    const src = el.querySelector("img")?.getAttribute("src") || el.dataset.cardId || "";
    if (src) el.dataset.flipId = src;
  });
  const state = flipPlugin.getState(cards, { props: "transform" });
  mutateFn();
  const nextCards = container.querySelectorAll(".playing-card");
  nextCards.forEach((el) => {
    const src = el.querySelector("img")?.getAttribute("src") || el.dataset.cardId || "";
    if (src) el.dataset.flipId = src;
  });
  flipPlugin.from(state, {
    duration: 0.34,
    ease: "power2.out",
    absolute: false,
    simple: true,
    stagger: 0.012,
  });
}

/** Subtle deal fan-in using GSAP */
export function animateDealCards(container) {
  if (!container || !gsapLib) return;
  const cards = container.querySelectorAll(".playing-card");
  if (!cards.length) return;
  gsapLib.fromTo(
    cards,
    { y: -32, opacity: 0, scale: 0.92 },
    { y: 0, opacity: 1, scale: 1, duration: 0.28, stagger: 0.024, ease: "power2.out", clearProps: "opacity,scale" }
  );
  playCardSnap(1.12);
}
