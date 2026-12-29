import gsap from "https://cdn.jsdelivr.net/npm/gsap@3.12.7/index.js";

const MUTE_KEY = "hv_sfx_muted";
let sharedCtx = null;

export function isSfxMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch (_) {
    return false;
  }
}

export function setSfxMuted(muted) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch (_) {}
}

function getCtx() {
  if (isSfxMuted()) return null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedCtx) sharedCtx = new Ctx();
    if (sharedCtx.state === "suspended") sharedCtx.resume().catch(() => {});
    return sharedCtx;
  } catch (_) {
    return null;
  }
}

function tone(ctx, freq, startOffset, duration, gainPeak = 0.06, type = "sine") {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Play lightweight synthesized Web Audio SFX (zero mp3 downloads).
 */
export function playSfx(kind = "click") {
  const ctx = getCtx();
  if (!ctx) return;

  switch (kind) {
    case "roll":
      for (let i = 0; i < 5; i++) {
        tone(ctx, 180 + Math.random() * 190, i * 0.055, 0.05, 0.055, "triangle");
      }
      break;
    case "place":
      tone(ctx, 260, 0, 0.07, 0.07, "triangle");
      tone(ctx, 390, 0.025, 0.06, 0.04, "sine");
      break;
    case "capture":
      tone(ctx, 320, 0, 0.09, 0.08, "sawtooth");
      tone(ctx, 170, 0.06, 0.14, 0.07, "triangle");
      break;
    case "score":
      tone(ctx, 523.25, 0, 0.11, 0.06, "sine");
      tone(ctx, 659.25, 0.06, 0.16, 0.06, "sine");
      break;
    case "win":
      tone(ctx, 523.25, 0, 0.14, 0.07, "sine");
      tone(ctx, 659.25, 0.1, 0.14, 0.07, "sine");
      tone(ctx, 783.99, 0.2, 0.18, 0.075, "sine");
      tone(ctx, 1046.5, 0.31, 0.32, 0.08, "triangle");
      break;
    case "lose":
    case "alert":
      tone(ctx, 240, 0, 0.16, 0.07, "sawtooth");
      tone(ctx, 165, 0.12, 0.24, 0.06, "triangle");
      break;
    default:
      tone(ctx, 480, 0, 0.05, 0.04, "sine");
  }
}

export function haptic(pattern = 18) {
  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function" &&
      (!navigator.userActivation || navigator.userActivation.hasBeenActive)
    ) {
      navigator.vibrate(pattern);
    }
  } catch (_) {}
}

/**
 * Non-blocking helper to record win/loss/draw stats for a boardgame.
 */
export function recordGameResult(gameId, result, score = 0) {
  if (!gameId || !result) return;
  fetch("/api/stats/record", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gameId, result, score: Number(score) || 0 }),
  }).catch(() => {});
}

/**
 * GSAP staggered entrance animation for cards, tiles, or buttons.
 */
export function animateEntrance(target, opts = {}) {
  try {
    gsap.from(target, {
      y: opts.y ?? 14,
      opacity: 0,
      scale: opts.scale ?? 0.96,
      duration: opts.duration ?? 0.35,
      stagger: opts.stagger ?? 0.035,
      ease: opts.ease ?? "power3.out",
      clearProps: "transform,opacity",
    });
  } catch (_) {}
}

/**
 * Full-viewport lightweight canvas confetti burst that auto-removes itself.
 */
export function launchConfetti(opts = {}) {
  const count = opts.count || 80;
  const duration = opts.duration || 2300;
  const colors = opts.colors || ["#eab308", "#fef08a", "#34d399", "#fb7185", "#faf3eb", "#f59e0b"];

  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999;";
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }

  const pieces = Array.from({ length: count }, () => ({
    x: canvas.width * (0.2 + Math.random() * 0.6),
    y: canvas.height * 0.24,
    vx: (Math.random() - 0.5) * 13,
    vy: -6.5 - Math.random() * 9.5,
    w: 6 + Math.random() * 6,
    h: 4 + Math.random() * 6,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.28,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));

  const start = performance.now();
  function frame(now) {
    const t = now - start;
    if (t >= duration) {
      canvas.remove();
      return;
    }
    const alpha = Math.max(0, 1 - Math.max(0, (t - duration * 0.6) / (duration * 0.4)));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = alpha;
    for (const p of pieces) {
      p.vy += 0.28;
      p.vx *= 0.992;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/**
 * GSAP-powered floating toast banner for captures, Hot Dice, Farkle, Yahtzee, etc.
 */
export function showFxToast(text, kind = "gold") {
  const palette = {
    gold: "border-gold/70 bg-[#2a1d0c]/95 text-gold",
    emerald: "border-emerald-400/70 bg-[#082c21]/95 text-emerald-300",
    rose: "border-rose-400/70 bg-[#3a0d16]/95 text-rose-200",
  };
  const el = document.createElement("div");
  el.className = `fixed top-20 left-1/2 -translate-x-1/2 z-[9998] px-4 py-2 rounded-full border shadow-2xl font-display font-extrabold text-xs sm:text-sm tracking-wide pointer-events-none ${palette[kind] || palette.gold}`;
  el.textContent = text;
  document.body.appendChild(el);

  try {
    gsap.fromTo(
      el,
      { opacity: 0, y: -16, scale: 0.88 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.28,
        ease: "back.out(1.7)",
        onComplete: () => {
          gsap.to(el, {
            opacity: 0,
            y: -12,
            scale: 0.94,
            delay: 1.35,
            duration: 0.26,
            ease: "power2.in",
            onComplete: () => el.remove(),
          });
        },
      }
    );
  } catch (_) {
    setTimeout(() => el.remove(), 1700);
  }
}
