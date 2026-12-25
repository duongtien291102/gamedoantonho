import { apiRequest, formatCoins, logout, requireSession } from "/shared/api.js";

const adminNameEl = document.getElementById("adminName");
const logoutBtn = document.getElementById("logoutBtn");
const topupForm = document.getElementById("topupForm");
const targetUserEl = document.getElementById("targetUser");
const amountInputEl = document.getElementById("amountInput");
const noteInputEl = document.getElementById("noteInput");
const topupBtn = document.getElementById("topupBtn");
const topupMsg = document.getElementById("topupMsg");
const usersBody = document.getElementById("usersBody");
const txBody = document.getElementById("txBody");

logoutBtn.addEventListener("click", () => logout());

document.querySelectorAll(".quick-amt").forEach((btn) => {
  btn.addEventListener("click", () => {
    amountInputEl.value = btn.dataset.amt;
  });
});

function renderUsers(users) {
  if (!users || users.length === 0) {
    usersBody.innerHTML = `<tr><td colspan="4" class="muted">Chưa có tài khoản nào.</td></tr>`;
    return;
  }
  usersBody.innerHTML = users
    .map(
      (u) => `
        <tr>
          <td><b>${u.username}</b></td>
          <td>${u.role === "admin" ? `<span class="badge">admin</span>` : "player"}</td>
          <td>${formatCoins(u.balance)}</td>
          <td><button class="btn select-user" data-user="${u.username}" type="button">Chọn nạp</button></td>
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
    txBody.innerHTML = `<tr><td colspan="5" class="muted">Chưa có giao dịch nạp xu nào.</td></tr>`;
    return;
  }
  txBody.innerHTML = txs
    .map(
      (tx) => `
        <tr>
          <td>#${tx.id}</td>
          <td><b>${tx.target}</b></td>
          <td class="status-ok">+${formatCoins(tx.amount)}</td>
          <td>${formatCoins(tx.balanceAfter)}</td>
          <td class="muted">${tx.note || "—"}</td>
        </tr>
      `
    )
    .join("");
}

async function refreshAll() {
  const [{ users }, { transactions }] = await Promise.all([
    apiRequest("/api/admin/users"),
    apiRequest("/api/admin/transactions"),
  ]);
  renderUsers(users);
  renderTxs(transactions);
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
    topupMsg.className = "status-ok";
    topupMsg.textContent = `Đã nạp +${formatCoins(res.amount)} cho ${res.username}. Số dư mới: ${formatCoins(res.balance)}.`;
    noteInputEl.value = "";
    await refreshAll();
  } catch (err) {
    topupMsg.className = "status-err";
    topupMsg.textContent = err.message;
  } finally {
    topupBtn.disabled = false;
  }
});

async function init() {
  const me = await requireSession("/login/");
  if (!me) return;
  if (me.role !== "admin") {
    window.location.href = "/";
    return;
  }
  adminNameEl.textContent = me.username;
  await refreshAll();
}

init().catch((err) => {
  topupMsg.className = "status-err";
  topupMsg.textContent = err.message;
});
