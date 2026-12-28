import { formatCoins, logout, requireSession } from "/shared/api.js";

const NAV_ITEMS = [
  { id: "lobby", label: "Sảnh trực tuyến", href: "/", icon: "casino" },
  { id: "wheel", label: "Vòng quay may mắn", href: "/games/wheel/", icon: "redeem" },
  { id: "rooms", label: "Phòng riêng", href: "/rooms/", icon: "groups" },
  { id: "history", label: "Soi cầu & Lịch sử", href: "/history/", icon: "bar_chart" },
  { id: "quests", label: "Nhiệm vụ & Quà", href: "/quests/", icon: "redeem" },
  { id: "leaderboard", label: "Bảng xếp hạng", href: "/leaderboard/", icon: "emoji_events" },
  { id: "profile", label: "Hồ sơ & Cấp xu", href: "/profile/", icon: "person" },
  { id: "settings", label: "Luật chơi & Cài đặt", href: "/settings/", icon: "settings" },
];

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function mountVipShell(activeNav = "lobby") {
  const me = await requireSession("/login/");
  if (!me) return null;

  const host = document.getElementById("vipShell");
  if (!host) return me;

  const navHtml = NAV_ITEMS.map((item) => {
    const active = item.id === activeNav;
    const cls = active
      ? "gold-btn px-3.5 py-2 rounded-full text-xs sm:text-sm inline-flex items-center gap-1.5 whitespace-nowrap"
      : "bg-dark-surface-container hover:bg-dark-surface-container-high text-dark-on-surface-variant hover:text-dark-on-surface border border-gold/25 px-3.5 py-2 rounded-full text-xs sm:text-sm inline-flex items-center gap-1.5 whitespace-nowrap transition";
    return `
      <a href="${item.href}" class="${cls}">
        <span class="material-symbols-outlined text-[16px]">${item.icon}</span>
        <span>${item.label}</span>
      </a>
    `;
  }).join("");

  const adminBadge =
    me.role === "admin"
      ? `<a href="/admin/" class="px-3 py-1.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-400/50 hover:bg-amber-500/30 whitespace-nowrap">Admin</a>`
      : "";

  host.innerHTML = `
    <header class="w-full bg-dark-surface-dim/95 border-b border-gold/30 sticky top-0 z-30 backdrop-blur">
      <div class="max-w-[1360px] mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3 flex-wrap">
        <a href="/" class="flex items-center gap-2.5 shrink-0">
          <img src="/assets/table-bowl.jpg" alt="Hoằng Viễn" class="w-10 h-10 rounded-lg object-cover border border-gold/60" />
          <div class="leading-tight">
            <div class="font-display font-extrabold text-sm sm:text-base text-gold tracking-wide">HOẰNG VIỄN 弘遠</div>
            <div class="text-[10px] sm:text-[11px] text-dark-on-surface-variant tracking-wider uppercase">Cổng game Boardgame VIP</div>
          </div>
        </a>

        <div class="hidden xl:flex flex-1 max-w-md mx-2 px-3 py-1.5 rounded-full bg-dark-surface-container border border-gold/25 items-center gap-2 text-xs text-dark-on-surface-variant truncate">
          <span class="material-symbols-outlined text-gold text-[16px] shrink-0">campaign</span>
          <span class="truncate">Chào mừng đến Hoằng Viễn • Xu ảo do Admin cấp • Chơi vui có trách nhiệm</span>
        </div>

        <div class="flex items-center gap-2 sm:gap-2.5">
          <a href="/leaderboard/" title="Bảng xếp hạng" class="hidden sm:inline-flex w-9 h-9 rounded-full bg-dark-surface-container border border-gold/30 items-center justify-center text-gold hover:border-gold">
            <span class="material-symbols-outlined text-[18px]">emoji_events</span>
          </a>
          <a href="/quests/" title="Nhiệm vụ & Quà" class="hidden sm:inline-flex w-9 h-9 rounded-full bg-dark-surface-container border border-gold/30 items-center justify-center text-gold hover:border-gold">
            <span class="material-symbols-outlined text-[18px]">redeem</span>
          </a>
          <div class="px-3.5 py-1.5 rounded-full bg-gold-container/70 border border-gold/60 font-mono font-bold text-xs sm:text-sm text-on-gold-container flex items-center gap-1.5 whitespace-nowrap">
            <span class="material-symbols-outlined text-gold text-[16px]">monetization_on</span>
            <span id="balance">${formatCoins(me.balance)}</span>
          </div>
          ${adminBadge}
          <a href="/profile/" class="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full bg-dark-surface-container border border-gold/30 hover:border-gold">
            <img src="/assets/avatar-default.jpg" alt="${escapeHtml(me.username)}" class="w-7 h-7 rounded-full object-cover border border-gold/50" />
            <span class="text-xs sm:text-sm font-semibold max-w-[100px] truncate" id="userName">${escapeHtml(me.username)}</span>
          </a>
          <button id="shellLogoutBtn" type="button" title="Đăng xuất" class="px-3 py-1.5 rounded-full bg-dark-surface-container hover:bg-tai/20 text-dark-on-surface-variant hover:text-dark-error border border-gold/25 hover:border-tai/60 text-xs font-bold inline-flex items-center gap-1 transition whitespace-nowrap">
            <span class="material-symbols-outlined text-[15px]">logout</span>
            <span class="hidden sm:inline">Đăng xuất</span>
          </button>
        </div>
      </div>

      <nav class="max-w-[1360px] mx-auto px-4 sm:px-6 pb-3 flex items-center gap-2 overflow-x-auto">
        ${navHtml}
      </nav>
    </header>
  `;

  const logoutBtn = document.getElementById("shellLogoutBtn");
  if (logoutBtn) logoutBtn.addEventListener("click", () => logout());

  return me;
}

export function setShellBalance(balance) {
  const el = document.getElementById("balance");
  if (el) el.textContent = formatCoins(balance);
}
