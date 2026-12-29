/**
 * Detailed luxury SVG VIP avatars replacing raw OS emojis across all card arenas.
 * Zero external image requests — encoded as lightweight SVG data URIs.
 */
const AVATARS = {
  fox: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <defs><radialGradient id="b" cx="35%" cy="25%" r="80%"><stop offset="0%" stop-color="#9a3412"/><stop offset="100%" stop-color="#2a0f08"/></radialGradient></defs>
    <circle cx="32" cy="32" r="32" fill="url(#b)"/>
    <path d="M16 14l10 10-7 8zM48 14L38 24l7 8z" fill="#ea580c" stroke="#fed7aa" stroke-width="1"/>
    <path d="M18 18l6 6-4 5zM46 18l-6 6 4 5z" fill="#451a03"/>
    <path d="M17 31c0-7 6.5-11 15-11s15 4 15 11c0 11-7 19-15 21-8-2-15-10-15-21z" fill="#f97316"/>
    <path d="M17 33c5 2 9 7 15 19-8-2-15-10-15-19zM47 33c-5 2-9 7-15 19 8-2 15-10 15-19z" fill="#fff7ed"/>
    <circle cx="25" cy="33" r="2.6" fill="#1c1008"/><circle cx="39" cy="33" r="2.6" fill="#1c1008"/>
    <circle cx="25.8" cy="32.2" r="0.9" fill="#fff"/><circle cx="39.8" cy="32.2" r="0.9" fill="#fff"/>
    <path d="M29 41l3 3 3-3z" fill="#1c1008"/>
  </svg>`,
  dragon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <defs><radialGradient id="b" cx="35%" cy="25%" r="80%"><stop offset="0%" stop-color="#059669"/><stop offset="100%" stop-color="#06221a"/></radialGradient></defs>
    <circle cx="32" cy="32" r="32" fill="url(#b)"/>
    <path d="M19 20l-6-8 10 3zM45 20l6-8-10 3z" fill="#fbbf24"/>
    <path d="M20 26c0-6 5-10 12-10s12 4 12 10l3 14c-1 8-7 13-15 13s-14-5-15-13z" fill="#10b981" stroke="#a7f3d0" stroke-width="1"/>
    <path d="M22 39c3 6 17 6 20 0-3 9-17 9-20 0z" fill="#fef3c7" opacity="0.85"/>
    <path d="M22 29l7 2-5 3zM42 29l-7 2 5 3z" fill="#064e3b"/>
    <circle cx="25" cy="31" r="2" fill="#fde047"/><circle cx="39" cy="31" r="2" fill="#fde047"/>
    <circle cx="28" cy="41" r="1.4" fill="#064e3b"/><circle cx="36" cy="41" r="1.4" fill="#064e3b"/>
  </svg>`,
  eagle: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <defs><radialGradient id="b" cx="35%" cy="25%" r="80%"><stop offset="0%" stop-color="#0284c7"/><stop offset="100%" stop-color="#0c1a2e"/></radialGradient></defs>
    <circle cx="32" cy="32" r="32" fill="url(#b)"/>
    <path d="M12 42c6-6 12-20 20-26 8 6 14 20 20 26-8 4-32 4-40 0z" fill="#e2e8f0" stroke="#94a3b8" stroke-width="0.8"/>
    <path d="M20 24l12-8 12 8-4 8H24z" fill="#f8fafc"/>
    <path d="M26 32l6 13 6-13-6-3z" fill="#f59e0b" stroke="#92400e" stroke-width="1"/>
    <path d="M21 29l8 2-6 3zM43 29l-8 2 6 3z" fill="#0f172a"/>
    <circle cx="25" cy="30" r="1.6" fill="#fef08a"/><circle cx="39" cy="30" r="1.6" fill="#fef08a"/>
  </svg>`,
  crown: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <defs><radialGradient id="b" cx="35%" cy="25%" r="80%"><stop offset="0%" stop-color="#b45309"/><stop offset="100%" stop-color="#1f1206"/></radialGradient></defs>
    <circle cx="32" cy="32" r="32" fill="url(#b)"/>
    <path d="M14 42l3-20 10 9 5-14 5 14 10-9 3 20z" fill="#facc15" stroke="#fef08a" stroke-width="1.2" stroke-linejoin="round"/>
    <rect x="14" y="42" width="36" height="5" rx="2.5" fill="#d97706"/>
    <circle cx="17" cy="20" r="2.5" fill="#fef08a"/><circle cx="32" cy="15" r="2.8" fill="#fef08a"/><circle cx="47" cy="20" r="2.5" fill="#fef08a"/>
  </svg>`,
};

const MATCHERS = [
  { key: "fox", words: ["🦊", "minh khôi", "minh anh", "minh quân"] },
  { key: "dragon", words: ["🐉", "ngọc linh", "bảo ngọc", "bích ngọc"] },
  { key: "eagle", words: ["🦅", "hải âu", "hoàng nam", "hoàng long", "trường giang"] },
  { key: "crown", words: ["👑", "bạn", "admin"] },
];

const uriCache = new Map();
function toUri(key) {
  if (!uriCache.has(key)) {
    uriCache.set(key, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(AVATARS[key] || AVATARS.crown)}`);
  }
  return uriCache.get(key);
}

export function resolveVipAvatar(labelOrEmoji = "") {
  const text = String(labelOrEmoji || "").toLowerCase();
  const hit = MATCHERS.find((m) => m.words.some((w) => text.includes(w)));
  return toUri(hit ? hit.key : "crown");
}

export function upgradeSeatEmojiAvatars(table) {
  if (!table) return;
  table.querySelectorAll(".seat-panel > div:first-child .w-8.h-8").forEach((el) => {
    if (el.dataset.hvAvatarUpgraded === "1") return;
    const raw = (el.textContent || "").trim();
    const seatText = el.closest(".seat-panel")?.textContent || raw;
    const img = document.createElement("img");
    img.src = resolveVipAvatar(`${raw} ${seatText}`);
    img.alt = "avatar";
    img.style.cssText = "width:100%;height:100%;border-radius:9999px;display:block;object-fit:cover;";
    el.textContent = "";
    el.appendChild(img);
    el.dataset.hvAvatarUpgraded = "1";
  });
}
