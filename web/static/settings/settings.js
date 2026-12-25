import { logout } from "/shared/api.js";
import { mountVipShell } from "/shared/shell.js";

const toggleListEl = document.getElementById("toggleList");
const logoutBtn = document.getElementById("logoutBtn");

logoutBtn.addEventListener("click", () => logout());

const PREFS = [
  { key: "lxx_sound_dice", label: "Âm thanh lắc xúc xắc 3D", icon: "volume_up", def: true },
  { key: "lxx_sound_bgm", label: "Nhạc nền sảnh VIP", icon: "music_note", def: false },
  { key: "lxx_fx_reveal", label: "Hiệu ứng mở bát lộng lẫy", icon: "auto_awesome", def: true },
];

function getPref(p) {
  const raw = localStorage.getItem(p.key);
  return raw === null ? p.def : raw === "1";
}

function render() {
  toggleListEl.innerHTML = PREFS.map((p) => {
    const on = getPref(p);
    const pillCls = on
      ? "bg-felt text-emerald-200 border border-emerald-400/50"
      : "bg-dark-surface-container text-dark-on-surface-variant border border-dark-outline-variant";
    return `
      <div class="px-5 py-4 flex items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <span class="material-symbols-outlined text-gold text-[20px]">${p.icon}</span>
          <span class="text-sm font-medium">${p.label}</span>
        </div>
        <button type="button" data-key="${p.key}" class="pref-btn px-3.5 py-1 rounded-full text-xs font-bold ${pillCls}">
          ${on ? "Đang bật" : "Đang tắt"}
        </button>
      </div>
    `;
  }).join("");

  toggleListEl.querySelectorAll(".pref-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = PREFS.find((x) => x.key === btn.dataset.key);
      localStorage.setItem(p.key, getPref(p) ? "0" : "1");
      render();
    });
  });
}

mountVipShell("settings").then(() => render());
