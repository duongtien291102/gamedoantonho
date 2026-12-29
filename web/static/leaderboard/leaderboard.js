import { apiRequest, formatCoins } from "/shared/api.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";

const podiumEl = document.getElementById("podium");
const rankListEl = document.getElementById("rankList");
const gameStatsSelect = document.getElementById("gameStatsSelect");
const gameStatsBody = document.getElementById("gameStatsBody");

const AVATARS = ["/assets/avatar-2.jpg", "/assets/avatar-3.jpg", "/assets/avatar-default.jpg"];
const gameNameMap = new Map();

async function loadGameOptions() {
  if (!gameStatsSelect) return;
  try {
    const { games } = await apiRequest("/api/games");
    const playable = (games || []).filter((g) => g.id && g.id !== "wheel");
    playable.sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id), "vi"));
    for (const g of playable) {
      gameNameMap.set(g.id, g.name || g.id);
    }
    const current = gameStatsSelect.value;
    gameStatsSelect.innerHTML = [
      `<option value="">Tất cả game (${playable.length})</option>`,
      ...playable.map((g) => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.name || g.id)}</option>`),
    ].join("");
    if (current && gameNameMap.has(current)) gameStatsSelect.value = current;
  } catch (_) {}
}

function podiumCard(entry, rank, style) {
  if (!entry) return `<div></div>`;
  const avatar = AVATARS[(rank - 1) % AVATARS.length];
  return `
    <article class="vip-card p-6 text-center space-y-3 ${style.card}">
      <div class="font-mono font-extrabold ${style.rankCls}">#${rank}</div>
      ${rank === 1 ? `<span class="material-symbols-outlined text-gold text-[28px]">workspace_premium</span>` : ""}
      <img src="${avatar}" alt="${escapeHtml(entry.username)}" class="${style.img} mx-auto rounded-full object-cover border-4 ${style.ring}" />
      <div class="font-display font-bold text-lg truncate">${escapeHtml(entry.username)}</div>
      <div class="font-mono font-extrabold ${style.balCls}">${formatCoins(entry.balance)}</div>
    </article>
  `;
}

async function init() {
  const me = await mountVipShell("leaderboard");
  if (!me) return;

  loadGameOptions();
  const { leaderboard } = await apiRequest("/api/leaderboard");
  const list = leaderboard || [];

  const first = list[0];
  const second = list[1];
  const third = list[2];

  podiumEl.innerHTML = [
    podiumCard(second, 2, {
      card: "border-emerald-400/50 order-2 md:order-1",
      rankCls: "text-dark-secondary text-sm",
      img: "w-16 h-16",
      ring: "border-dark-secondary",
      balCls: "text-dark-secondary text-lg",
    }),
    podiumCard(first, 1, {
      card: "border-gold bg-gold-container/35 md:py-8 order-1 md:order-2 shadow-xl",
      rankCls: "text-gold text-base",
      img: "w-20 h-20",
      ring: "border-gold",
      balCls: "text-gold text-2xl",
    }),
    podiumCard(third, 3, {
      card: "border-amber-600/50 order-3",
      rankCls: "text-amber-400 text-sm",
      img: "w-16 h-16",
      ring: "border-amber-500",
      balCls: "text-amber-300 text-lg",
    }),
  ].join("");

  const rest = list.slice(3);
  if (rest.length === 0) {
    rankListEl.innerHTML = `<div class="p-4 text-sm text-dark-on-surface-variant text-center">${list.length === 0 ? "Chưa có dữ liệu xếp hạng." : "Mới có Top " + list.length + " cao thủ."}</div>`;
    return;
  }

  rankListEl.innerHTML = rest
    .map((u, idx) => {
      const rank = String(idx + 4).padStart(2, "0");
      return `
        <div class="px-5 py-3.5 flex items-center justify-between gap-3">
          <div class="flex items-center gap-4">
            <span class="font-mono text-sm text-dark-on-surface-variant w-7">${rank}</span>
            <span class="font-bold text-sm">${escapeHtml(u.username)}</span>
          </div>
          <span class="font-mono font-bold text-sm text-gold">${formatCoins(u.balance)}</span>
        </div>
      `;
    })
    .join("");
}

async function loadGameStats(gameId = "") {
  if (!gameStatsBody) return;
  try {
    const q = gameId ? `?gameId=${encodeURIComponent(gameId)}` : "";
    const { leaderboard } = await apiRequest(`/api/stats/leaderboard${q}`);
    const rows = leaderboard || [];
    if (!rows.length) {
      gameStatsBody.innerHTML = `<tr><td colspan="7" class="py-4 text-center text-xs text-dark-on-surface-variant">Chưa có dữ liệu trận đấu cho mục này.</td></tr>`;
      return;
    }
    gameStatsBody.innerHTML = rows
      .map(
        (r, i) => `
          <tr>
            <td class="py-2.5 pr-3 font-mono text-dark-on-surface-variant">${String(i + 1).padStart(2, "0")}</td>
            <td class="py-2.5 pr-3 font-bold">${escapeHtml(r.username)}</td>
            <td class="py-2.5 pr-3 text-xs text-gold font-mono">${escapeHtml(gameNameMap.get(r.gameId) || r.gameId)}</td>
            <td class="py-2.5 pr-3 text-right font-mono font-bold text-dark-secondary">${r.wins || 0}</td>
            <td class="py-2.5 pr-3 text-right font-mono text-rose-300">${r.losses || 0}</td>
            <td class="py-2.5 pr-3 text-right font-mono text-dark-on-surface-variant">${r.draws || 0}</td>
            <td class="py-2.5 text-right font-mono font-bold text-gold">${r.bestScore || 0}</td>
          </tr>
        `
      )
      .join("");
  } catch (err) {
    gameStatsBody.innerHTML = `<tr><td colspan="7" class="py-4 text-center text-xs text-dark-error">${escapeHtml(err.message)}</td></tr>`;
  }
}

init().catch((err) => {
  rankListEl.innerHTML = `<div class="p-4 text-sm text-dark-error text-center">${err.message}</div>`;
});

if (gameStatsSelect) {
  gameStatsSelect.addEventListener("change", () => loadGameStats(gameStatsSelect.value));
}
loadGameStats("");
