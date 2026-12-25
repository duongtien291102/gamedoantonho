import { apiRequest, formatCoins, logout } from "/shared/api.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";

const logoutBtn = document.getElementById("logoutBtn");
const topupForm = document.getElementById("topupForm");
const targetUserEl = document.getElementById("targetUser");
const amountInputEl = document.getElementById("amountInput");
const noteInputEl = document.getElementById("noteInput");
const topupBtn = document.getElementById("topupBtn");
const topupMsg = document.getElementById("topupMsg");
const usersBody = document.getElementById("usersBody");
const txBody = document.getElementById("txBody");
const reqBody = document.getElementById("reqBody");

logoutBtn.addEventListener("click", () => logout());

document.querySelectorAll(".quick-amt").forEach((btn) => {
  btn.addEventListener("click", () => {
    amountInputEl.value = btn.dataset.amt;
  });
});

function renderUsers(users) {
  if (!users || users.length === 0) {
    usersBody.innerHTML = `<tr><td colspan="4" class="py-4 text-dark-on-surface-variant">Chưa có tài khoản nào.</td></tr>`;
    return;
  }
  usersBody.innerHTML = users
    .map(
      (u) => `
        <tr>
          <td class="py-2.5 pr-3 font-semibold">${escapeHtml(u.username)}</td>
          <td class="py-2.5 pr-3">${u.role === "admin" ? `<span class="px-2 py-0.5 rounded-full text-[11px] bg-gold-container text-gold font-bold">admin</span>` : "player"}</td>
          <td class="py-2.5 pr-3 font-mono text-gold">${formatCoins(u.balance)}</td>
          <td class="py-2.5 text-right"><button class="select-user px-3 py-1 rounded-lg text-xs bg-dark-surface-container border border-gold/30 hover:border-gold" data-user="${escapeHtml(u.username)}" type="button">Chọn</button></td>
        </tr>
      `
    )
    .join("");

  usersBody.querySelectorAll(".select-user").forEach((btn) => {
    btn.addEventListener("click", () => {
      targetUserEl.value = btn.dataset.user;
      amountInputEl.focus();
    });
  });
}

function renderTxs(txs) {
  if (!txs || txs.length === 0) {
    txBody.innerHTML = `<tr><td colspan="5" class="py-4 text-dark-on-surface-variant">Chưa có giao dịch nạp xu nào.</td></tr>`;
    return;
  }
  txBody.innerHTML = txs
    .map(
      (tx) => `
        <tr>
          <td class="py-2.5 pr-3 font-mono text-xs">#${tx.id}</td>
          <td class="py-2.5 pr-3 font-semibold">${escapeHtml(tx.target)}</td>
          <td class="py-2.5 pr-3 font-mono text-dark-secondary font-bold">+${formatCoins(tx.amount)}</td>
          <td class="py-2.5 pr-3 font-mono text-xs">${formatCoins(tx.balanceAfter)}</td>
          <td class="py-2.5 text-xs text-dark-on-surface-variant">${escapeHtml(tx.note || "—")}</td>
        </tr>
      `
    )
    .join("");
}

function renderRequests(reqs) {
  if (!reqs || reqs.length === 0) {
    reqBody.innerHTML = `<tr><td colspan="6" class="py-4 text-dark-on-surface-variant">Chưa có yêu cầu cấp xu nào.</td></tr>`;
    return;
  }
  reqBody.innerHTML = reqs
    .map((rq) => {
      const pending = rq.status === "pending";
      const badge = pending
        ? `<span class="px-2 py-0.5 rounded-full text-[11px] bg-amber-500/20 text-amber-300 font-bold">Chờ duyệt</span>`
        : `<span class="px-2 py-0.5 rounded-full text-[11px] bg-emerald-500/20 text-emerald-300 font-bold">Đã duyệt</span>`;
      const action = pending
        ? `<button type="button" class="approve-btn felt-btn px-3 py-1 rounded-lg text-xs" data-id="${rq.id}">Duyệt nạp ngay</button>`
        : `<span class="text-xs text-dark-on-surface-variant">Hoàn tất</span>`;
      return `
        <tr>
          <td class="py-2.5 pr-3 font-mono text-xs">#${rq.id}</td>
          <td class="py-2.5 pr-3 font-semibold">${escapeHtml(rq.username)}</td>
          <td class="py-2.5 pr-3 font-mono text-gold font-bold">+${formatCoins(rq.amount)}</td>
          <td class="py-2.5 pr-3 text-xs text-dark-on-surface-variant">${escapeHtml(rq.note || "—")}</td>
          <td class="py-2.5 pr-3">${badge}</td>
          <td class="py-2.5 text-right">${action}</td>
        </tr>
      `;
    })
    .join("");

  reqBody.querySelectorAll(".approve-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        const res = await apiRequest(`/api/admin/requests/${btn.dataset.id}/approve`, { method: "POST" });
        topupMsg.className = "text-xs text-dark-secondary font-semibold";
        topupMsg.textContent = `Đã duyệt yêu cầu #${res.request.id}, số dư mới của ${res.request.username}: ${formatCoins(res.balance)}.`;
        await refreshAll();
      } catch (err) {
        topupMsg.className = "text-xs text-dark-error";
        topupMsg.textContent = err.message;
        btn.disabled = false;
      }
    });
  });
}

async function refreshAll() {
  const [{ users }, { transactions }, { requests }] = await Promise.all([
    apiRequest("/api/admin/users"),
    apiRequest("/api/admin/transactions"),
    apiRequest("/api/admin/requests"),
  ]);
  renderUsers(users);
  renderTxs(transactions);
  renderRequests(requests);
}

topupForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  topupMsg.textContent = "";
  topupBtn.disabled = true;

  try {
    const res = await apiRequest("/api/admin/topup", {
      method: "POST",
      body: {
        username: targetUserEl.value.trim(),
        amount: Number(amountInputEl.value),
        note: noteInputEl.value.trim(),
      },
    });
    topupMsg.className = "text-xs text-dark-secondary font-semibold";
    topupMsg.textContent = `Đã nạp +${formatCoins(res.amount)} cho ${res.username}. Số dư mới: ${formatCoins(res.balance)}.`;
    noteInputEl.value = "";
    await refreshAll();
  } catch (err) {
    topupMsg.className = "text-xs text-dark-error";
    topupMsg.textContent = err.message;
  } finally {
    topupBtn.disabled = false;
  }
});

async function init() {
  const me = await mountVipShell("admin");
  if (!me) return;
  if (me.role !== "admin") {
    window.location.href = "/";
    return;
  }
  await refreshAll();
}

init().catch((err) => {
  topupMsg.className = "text-xs text-dark-error";
  topupMsg.textContent = err.message;
});
