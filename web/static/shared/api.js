export async function apiRequest(url, options = {}) {
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Lỗi HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export function formatCoins(n) {
  return Number(n || 0).toLocaleString("vi-VN") + " xu";
}

export async function requireSession(redirectTo = "/login/") {
  try {
    return await apiRequest("/api/auth/me");
  } catch (err) {
    if (err.status === 401) {
      window.location.href = redirectTo;
      return null;
    }
    throw err;
  }
}

export async function logout() {
  await apiRequest("/api/auth/logout", { method: "POST" });
  window.location.href = "/login/";
}

export async function mountUserBar({ balanceEl, userEl, adminLinkEl, logoutBtn }) {
  const me = await requireSession();
  if (!me) return null;

  if (userEl) userEl.textContent = me.username;
  if (balanceEl) balanceEl.textContent = formatCoins(me.balance);
  if (adminLinkEl) {
    adminLinkEl.hidden = me.role !== "admin";
  }
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => logout());
  }

  return me;
}
