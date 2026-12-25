import { formatCoins } from "/shared/api.js";
import { mountVipShell } from "/shared/shell.js";

const hostNameEl = document.getElementById("hostName");
const activeRoomCodeEl = document.getElementById("activeRoomCode");
const copyCodeBtn = document.getElementById("copyCodeBtn");
const copyLabel = document.getElementById("copyLabel");
const inviteBtn = document.getElementById("inviteBtn");
const openRoomBtn = document.getElementById("openRoomBtn");
const roomInfoEl = document.getElementById("roomInfo");
const joinForm = document.getElementById("joinForm");
const joinCodeInput = document.getElementById("joinCodeInput");
const selectedBetText = document.getElementById("selectedBetText");
const roundTimeSelect = document.getElementById("roundTimeSelect");
const createRoomBtn = document.getElementById("createRoomBtn");

let selectedBet = 5000;

document.querySelectorAll(".chip-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".chip-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedBet = Number(btn.dataset.bet);
    selectedBetText.textContent = formatCoins(selectedBet);
  });
});

const copyCurrentCode = async () => {
  const code = activeRoomCodeEl.textContent.trim();
  await navigator.clipboard?.writeText(code).catch(() => {});
  copyLabel.textContent = `Đã chép ${code}`;
  setTimeout(() => {
    copyLabel.textContent = "Sao chép mã";
  }, 1800);
};

copyCodeBtn.addEventListener("click", copyCurrentCode);
inviteBtn.addEventListener("click", copyCurrentCode);

joinForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const code = joinCodeInput.value.trim().toUpperCase() || "LXX-204";
  window.location.href = `/games/doantonho/?room=${encodeURIComponent(code)}`;
});

createRoomBtn.addEventListener("click", () => {
  const code = "LXX-" + Math.floor(100 + Math.random() * 900);
  const secs = roundTimeSelect.value;
  activeRoomCodeEl.textContent = code;
  roomInfoEl.textContent = `Cược gợi ý: ${formatCoins(selectedBet)} • ${secs} giây / phiên`;
  openRoomBtn.href = `/games/doantonho/?room=${encodeURIComponent(code)}&bet=${selectedBet}`;
});

mountVipShell("rooms").then((me) => {
  if (me && hostNameEl) hostNameEl.textContent = me.username;
});
