import { apiRequest, formatCoins } from "/shared/api.js";
import { mountVipShell } from "/shared/shell.js";

const taiPctEl = document.getElementById("taiPct");
const xiuPctEl = document.getElementById("xiuPct");
const taiBarEl = document.getElementById("taiBar");
const xiuBarEl = document.getElementById("xiuBar");
const statsMetaEl = document.getElementById("statsMeta");
const latestRoundLabel = document.getElementById("latestRoundLabel");
const roadmapGrid = document.getElementById("roadmapGrid");
const historyList = document.getElementById("historyList");

function renderRoadmap(points) {
  if (!points || points.length === 0) {
    roadmapGrid.innerHTML = `<p class="text-sm text-dark-on-surface-variant">Chưa có phiên nào. Vào <a href="/games/doantonho/" class="text-gold underline">bàn Boardgame</a> để bắt đầu!</p>`;
    return;
  }

  const latest = points[points.length - 1];
  latestRoundLabel.textContent = `Phiên #${latest.id}`;

  roadmapGrid.innerHTML = points
    .map((p, idx) => {
      const isLast = idx === points.length - 1;
      const ring = isLast ? "ring-2 ring-gold" : "";
      if (p.isTriple || p.outcome === "bao") {
        return `<span title="#${p.id} Bão (${p.total})" class="w-9 h-9 rounded-full bg-gold text-on-gold font-display font-extrabold text-xs grid place-items-center ${ring}">B</span>`;
      }
      if (p.outcome === "tai" || p.outcome === "to") {
        return `<span title="#${p.id} Tài (${p.total})" class="w-9 h-9 rounded-full bg-tai text-white font-display font-extrabold text-xs grid place-items-center ${ring}">T</span>`;
      }
      return `<span title="#${p.id} Xỉu (${p.total})" class="w-9 h-9 rounded-full bg-xiu text-white font-display font-extrabold text-xs grid place-items-center ${ring}">X</span>`;
    })
    .join("");
}

function renderHistory(items) {
  if (!items || items.length === 0) {
    historyList.innerHTML = `<div class="vip-card p-4 text-sm text-dark-on-surface-variant">Chưa có lịch sử phiên nào.</div>`;
    return;
  }
  historyList.innerHTML = items
    .map((r) => {
      const isTriple = r.isTriple || (r.dice[0] === r.dice[1] && r.dice[1] === r.dice[2]);
      const badgeCls = isTriple
        ? "bg-gold text-on-gold"
        : r.outcome === "tai" || r.outcome === "to"
        ? "bg-tai text-white"
        : "bg-xiu text-white";
      const badgeLabel = isTriple ? "BÃO" : r.outcome === "tai" || r.outcome === "to" ? "TÀI" : "XỈU";
      const time = new Date(r.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
      const winText = r.won
        ? `<span class="text-dark-secondary font-semibold">Bạn thắng +${formatCoins(r.payout - (r.totalBet || r.bet))}</span>`
        : `<span class="text-dark-error">-${formatCoins(r.totalBet || r.bet)}</span>`;

      return `
        <article class="vip-card p-4 flex items-center justify-between gap-3">
          <div class="space-y-1 text-sm">
            <div class="font-mono font-bold">#${r.id} &nbsp;•&nbsp; ${r.dice.join(" - ")}</div>
            <div class="text-xs text-dark-on-surface-variant">${time} • Tổng ${r.total} điểm • ${winText}</div>
          </div>
          <span class="px-3 py-1 rounded-full text-xs font-extrabold ${badgeCls}">${badgeLabel}</span>
        </article>
      `;
    })
    .join("");
}

async function init() {
  const me = await mountVipShell("history");
  if (!me) return;

  const [stats, hist] = await Promise.all([
    apiRequest("/api/games/doantonho/stats"),
    apiRequest("/api/games/doantonho/history"),
  ]);

  const txTotal = stats.taiCount + stats.xiuCount;
  const taiPct = txTotal > 0 ? Math.round((stats.taiCount * 100) / txTotal) : 50;
  const xiuPct = txTotal > 0 ? 100 - taiPct : 50;

  taiPctEl.textContent = `TÀI ${taiPct}%`;
  xiuPctEl.textContent = `XỈU ${xiuPct}%`;
  taiBarEl.style.width = `${taiPct}%`;
  xiuBarEl.style.width = `${xiuPct}%`;
  statsMetaEl.textContent = `Tổng ${stats.totalRounds} phiên • ${stats.taiCount} Tài • ${stats.xiuCount} Xỉu • ${stats.baoCount} Bão • Tỷ lệ thắng ${stats.winRate}%`;

  renderRoadmap(stats.roadmap);
  renderHistory(hist.history);
}

init().catch((err) => {
  historyList.innerHTML = `<div class="vip-card p-4 text-sm text-dark-error">${err.message}</div>`;
});
