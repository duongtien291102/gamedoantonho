import { apiRequest } from "/shared/api.js";
import { mountVipShell } from "/shared/shell.js";

const questGrid = document.getElementById("questGrid");

async function init() {
  const me = await mountVipShell("quests");
  if (!me) return;

  const stats = await apiRequest("/api/games/doantonho/stats");
  const rounds = Math.min(stats.totalRounds, 5);
  const streak = Math.min(stats.bestStreak, 3);

  const quests = [
    {
      label: rounds >= 5 ? "Hoàn thành 5/5" : `Tiến độ ${rounds}/5`,
      labelCls: rounds >= 5 ? "text-dark-secondary" : "text-gold",
      title: "Chơi 5 phiên Boardgame",
      reward: "Thưởng gợi ý: +15.000 Xu ảo",
      cta: rounds >= 5 ? "Xin Admin nhận thưởng" : "Chơi thêm",
      href: rounds >= 5 ? "/profile/" : "/games/doantonho/",
      btnCls: rounds >= 5 ? "gold-btn" : "felt-btn",
    },
    {
      label: "Tiến độ 0/1",
      labelCls: "text-dark-on-surface-variant",
      title: "Vào phòng riêng cùng bạn",
      reward: "Thưởng gợi ý: +25.000 Xu ảo",
      cta: "Đi tới phòng riêng",
      href: "/rooms/",
      btnCls: "bg-dark-surface-container border border-gold/30 hover:border-gold text-dark-on-surface",
    },
    {
      label: streak >= 3 ? "Hoàn thành 3/3" : `Tiến độ ${streak}/3`,
      labelCls: streak >= 3 ? "text-dark-secondary" : "text-gold",
      title: "Thắng 3 phiên liên tiếp",
      reward: "Thưởng gợi ý: +50.000 Xu ảo",
      cta: streak >= 3 ? "Xin Admin nhận thưởng" : "Chơi thêm",
      href: streak >= 3 ? "/profile/" : "/games/doantonho/",
      btnCls: streak >= 3 ? "gold-btn" : "felt-btn",
    },
  ];

  questGrid.innerHTML = quests
    .map(
      (q) => `
        <article class="vip-card p-5 flex flex-col justify-between gap-5">
          <div class="space-y-1.5">
            <div class="text-xs font-bold ${q.labelCls}">${q.label}</div>
            <h3 class="font-display font-bold text-lg">${q.title}</h3>
            <p class="text-xs text-dark-on-surface-variant">${q.reward}</p>
          </div>
          <a href="${q.href}" class="${q.btnCls} w-full py-2.5 rounded-xl text-center text-sm font-bold transition">${q.cta}</a>
        </article>
      `
    )
    .join("");
}

init().catch((err) => {
  questGrid.innerHTML = `<div class="vip-card p-5 text-sm text-dark-error">${err.message}</div>`;
});
