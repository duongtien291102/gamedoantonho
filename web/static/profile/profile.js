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
const exportDataBtn = document.getElementById("exportDataBtn");
const deleteAccountBtn = document.getElementById("deleteAccountBtn");
const privacyMsgEl = document.getElementById("privacyMsg");
const changePwdForm = document.getElementById("changePwdForm");
const oldPwdEl = document.getElementById("oldPwd");
const newPwdEl = document.getElementById("newPwd");
const changePwdBtn = document.getElementById("changePwdBtn");
const pwdMsgEl = document.getElementById("pwdMsg");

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

  if (me.role === "admin" && deleteAccountBtn) {
    deleteAccountBtn.hidden = true;
  }

  changePwdForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    pwdMsgEl.textContent = "";
    changePwdBtn.disabled = true;
    try {
      await apiRequest("/api/auth/change-password", {
        method: "POST",
        body: {
          oldPassword: oldPwdEl.value,
          newPassword: newPwdEl.value,
        },
      });
      pwdMsgEl.className = "text-xs text-dark-secondary font-semibold";
      pwdMsgEl.textContent = "Đã cập nhật mật khẩu thành công.";
      oldPwdEl.value = "";
      newPwdEl.value = "";
    } catch (err) {
      pwdMsgEl.className = "text-xs text-dark-error";
      pwdMsgEl.textContent = err.message;
    } finally {
      changePwdBtn.disabled = false;
    }
  });

  exportDataBtn.addEventListener("click", async () => {
    privacyMsgEl.textContent = "";
    exportDataBtn.disabled = true;
    try {
      const [authMe, prof, st] = await Promise.all([
        apiRequest("/api/auth/me"),
        apiRequest("/api/profile"),
        apiRequest("/api/games/doantonho/stats"),
      ]);
      const payload = {
        exportedAt: new Date().toISOString(),
        account: authMe,
        profile: prof,
        stats: st,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `hoangvien-data-${authMe.username || "user"}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      privacyMsgEl.className = "text-xs text-dark-secondary";
      privacyMsgEl.textContent = "Đã tải xuống dữ liệu tài khoản.";
    } catch (err) {
      privacyMsgEl.className = "text-xs text-dark-error";
      privacyMsgEl.textContent = err.message;
    } finally {
      exportDataBtn.disabled = false;
    }
  });

  deleteAccountBtn.addEventListener("click", async () => {
    privacyMsgEl.textContent = "";
    const ok = window.confirm("Bạn chắc chắn muốn xóa tài khoản vĩnh viễn? Hành động này không thể hoàn tác.");
    if (!ok) return;
    deleteAccountBtn.disabled = true;
    try {
      await apiRequest("/api/auth/me", { method: "DELETE" });
      window.location.href = "/login/";
    } catch (err) {
      privacyMsgEl.className = "text-xs text-dark-error";
      privacyMsgEl.textContent = err.message;
      deleteAccountBtn.disabled = false;
    }
  });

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
