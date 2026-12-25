import { apiRequest, formatCoins } from "/shared/api.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";

const profileNameEl = document.getElementById("profileName");
const profileRoleEl = document.getElementById("profileRole");
const profileBalanceEl = document.getElementById("profileBalance");
const statRoundsEl = document.getElementById("statRounds");
const statWinRateEl = document.getElementById("statWinRate");
const statStreakEl = document.getElementById("statStreak");
const txListEl = document.getElementById("txList");

const openReqBtn = document.getElementById("openReqBtn");
const reqForm = document.getElementById("reqForm");
const cancelReqBtn = document.getElementById("cancelReqBtn");
const submitReqBtn = document.getElementById("submitReqBtn");
const reqAmountEl = document.getElementById("reqAmount");
const reqNoteEl = document.getElementById("reqNote");
const reqMsgEl = document.getElementById("reqMsg");

openReqBtn.addEventListener("click", () => {
  reqForm.hidden = false;
  reqMsgEl.textContent = "";
  reqAmountEl.focus();
});

cancelReqBtn.addEventListener("click", () => {
  reqForm.hidden = true;
});

reqForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  reqMsgEl.textContent = "";
  submitReqBtn.disabled = true;

  try {
    const res = await apiRequest("/api/wallet/request-topup", {
      method: "POST",
      body: {
        amount: Number(reqAmountEl.value),
        note: reqNoteEl.value.trim(),
      },
    });
    reqMsgEl.className = "text-xs text-dark-secondary font-semibold";
    reqMsgEl.textContent = `Đã gửi yêu cầu #${res.id} xin cấp +${formatCoins(res.amount)}. Vui lòng chờ Admin duyệt!`;
    reqNoteEl.value = "";
    reqForm.hidden = true;
  } catch (err) {
    reqMsgEl.className = "text-xs text-dark-error";
    reqMsgEl.textContent = err.message;
  } finally {
    submitReqBtn.disabled = false;
  }
});

async function init() {
  const me = await mountVipShell("profile");
  if (!me) return;

  const [profile, stats] = await Promise.all([
    apiRequest("/api/profile"),
    apiRequest("/api/games/doantonho/stats"),
  ]);

  profileNameEl.textContent = profile.username;
  profileRoleEl.textContent = `Vai trò: ${profile.role}`;
  profileBalanceEl.textContent = formatCoins(profile.balance);
  statRoundsEl.textContent = String(stats.totalRounds || 0);
  statWinRateEl.textContent = `${stats.winRate || 0}%`;
  statStreakEl.textContent = String(stats.bestStreak || 0);

  const txs = profile.transactions || [];
  if (txs.length === 0) {
    txListEl.innerHTML = `<div class="p-4 text-sm text-dark-on-surface-variant">Chưa có giao dịch nhận Xu từ Admin.</div>`;
    return;
  }
  txListEl.innerHTML = txs
    .map((tx) => {
      const dt = new Date(tx.createdAt).toLocaleString("vi-VN");
      return `
        <div class="p-4 flex items-center justify-between gap-3">
          <div>
            <div class="text-sm font-semibold">${escapeHtml(tx.note || "Admin cấp Xu")}</div>
            <div class="text-xs text-dark-on-surface-variant">${dt} • bởi ${escapeHtml(tx.admin)}</div>
          </div>
          <div class="font-mono font-bold text-sm text-dark-secondary">+${formatCoins(tx.amount)}</div>
        </div>
      `;
    })
    .join("");
}

init().catch((err) => {
  txListEl.innerHTML = `<div class="p-4 text-sm text-dark-error">${err.message}</div>`;
});
