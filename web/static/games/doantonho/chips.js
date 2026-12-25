export const CHIP_META = {
  1000: { cls: "chip-1k", label: "1K" },
  5000: { cls: "chip-5k", label: "5K" },
  10000: { cls: "chip-10k", label: "10K" },
  50000: { cls: "chip-50k", label: "50K" },
  100000: { cls: "chip-100k", label: "100K" },
};

export function chipMeta(amount) {
  return (
    CHIP_META[amount] || {
      cls: "chip-1k",
      label: amount >= 1000 ? `${amount / 1000}K` : String(amount),
    }
  );
}

/**
 * Render exact per-denomination chip stacks without ever merging denominations.
 * e.g., ten 1K chips render as ten 1K chips stacked in a column, never one 10K chip.
 */
export function renderChipStack(container, chips, opts = {}) {
  if (!container) return;
  if (!chips || chips.length === 0) {
    container.innerHTML = "";
    return;
  }

  const { size = "md", maxPerCol = 10, stepPx = 3 } = opts;
  const basePx = size === "sm" ? 22 : 34;
  const sizeCls = size === "sm" ? "sm" : "";

  const cols = [];
  for (let i = 0; i < chips.length; i += maxPerCol) {
    cols.push(chips.slice(i, i + maxPerCol));
  }

  container.innerHTML = cols
    .map((col) => {
      const colHeight = basePx + (col.length - 1) * stepPx;
      const items = col
        .map((amt, idx) => {
          const meta = chipMeta(amt);
          return `<span class="placed-chip ${sizeCls} ${meta.cls}" style="bottom:${idx * stepPx}px; z-index:${idx + 1}">${meta.label}</span>`;
        })
        .join("");
      return `<div class="chip-stack-col ${sizeCls}" style="height:${colHeight}px">${items}</div>`;
    })
    .join("");
}

/**
 * Animate a poker chip flying from the selected denomination button to the bet target.
 */
export function flyChipToTarget(amount, targetEl, opts = {}) {
  if (!targetEl) return;
  const sourceEl =
    document.querySelector(`.chip-btn[data-chip="${amount}"]`) ||
    document.querySelector(".chip-btn.active");
  if (!sourceEl) return;

  const { size = "md" } = opts;
  const px = size === "sm" ? 22 : 34;
  const meta = chipMeta(amount);
  const from = sourceEl.getBoundingClientRect();
  const to = targetEl.getBoundingClientRect();

  const el = document.createElement("div");
  el.className = `flying-chip placed-chip ${size === "sm" ? "sm" : ""} ${meta.cls}`;
  el.textContent = meta.label;
  el.style.left = `${from.left + from.width / 2 - px / 2}px`;
  el.style.top = `${from.top + from.height / 2 - px / 2}px`;
  document.body.appendChild(el);

  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);

  if (typeof el.animate === "function") {
    const anim = el.animate(
      [
        { transform: "translate(0, 0) scale(1.25)", opacity: 0.95 },
        {
          transform: `translate(${dx * 0.55}px, ${dy * 0.55 - 28}px) scale(1.1)`,
          opacity: 1,
          offset: 0.55,
        },
        { transform: `translate(${dx}px, ${dy}px) scale(1)`, opacity: 1 },
      ],
      {
        duration: 280,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "forwards",
      }
    );
    anim.onfinish = () => el.remove();
  }
  setTimeout(() => el.remove(), 360);
}
