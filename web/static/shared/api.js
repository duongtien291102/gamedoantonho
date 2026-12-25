const PLAYER_KEY = "mini_game_player_id";

export function getPlayerId() {
  let id = localStorage.getItem(PLAYER_KEY);
  if (!id) {
    id = "p_" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(PLAYER_KEY, id);
  }
  return id;
}

export async function apiRequest(url, options = {}) {
  const headers = {
    "X-Player-ID": getPlayerId(),
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(url, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Lỗi HTTP ${res.status}`);
  }
  return data;
}

export function formatCoins(n) {
  return Number(n || 0).toLocaleString("vi-VN") + " xu";
}

export async function mountWallet(balanceEl, resetBtn) {
  const refresh = async () => {
    const data = await apiRequest("/api/wallet");
    balanceEl.textContent = formatCoins(data.balance);
    return data.balance;
  };

  if (resetBtn) {
    resetBtn.addEventListener("click", async () => {
      resetBtn.disabled = true;
      try {
        const data = await apiRequest("/api/wallet/reset", { method: "POST" });
        balanceEl.textContent = formatCoins(data.balance);
      } finally {
        resetBtn.disabled = false;
      }
    });
  }

  await refresh();
  return { refresh };
}
