import { apiRequest, formatCoins, requireSession } from "/shared/api.js";
import { escapeHtml } from "/shared/shell.js";
import { createDiceStage } from "./dice-stage.js";
import { betLabel, renderSicBoBoard, syncBoardBadges } from "./board.js";
import { flyChipToTarget, renderChipStack } from "./chips.js";

const params = new URLSearchParams(window.location.search);
const roomCode = params.get("room");
const mode = params.get("mode");

const tableTitleEl = document.getElementById("tableTitle");
const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const roundBadgeEl = document.getElementById("roundBadge");
const phaseBadgeEl = document.getElementById("phaseBadge");
const statusTextEl = document.getElementById("statusText");
const diceReadoutEl = document.getElementById("diceReadout");
const roadmapStripEl = document.getElementById("roadmapStrip");
const cardTaiEl = document.getElementById("cardTai");
const cardXiuEl = document.getElementById("cardXiu");
const taiMyBetEl = document.getElementById("taiMyBet");
const xiuMyBetEl = document.getElementById("xiuMyBet");
const taiChipStackEl = document.getElementById("taiChipStack");
const xiuChipStackEl = document.getElementById("xiuChipStack");
const confirmBetBtn = document.getElementById("confirmBetBtn");
const clearBetBtn = document.getElementById("clearBetBtn");
const repeatBetBtn = document.getElementById("repeatBetBtn");
const openBowlBtn = document.getElementById("openBowlBtn");
const chatMessagesEl = document.getElementById("chatMessages");
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");

if (roomCode) tableTitleEl.textContent = `PHÒNG RIÊNG #${roomCode.toUpperCase()}`;
else if (mode === "fast") tableTitleEl.textContent = "TÀI XỈU SIÊU TỐC 3D";
else if (mode === "vip") tableTitleEl.textContent = "BÀN ĐẠI GIA XU 3D";

let diceStage = null;
try {
  diceStage = createDiceStage(document.getElementById("diceCanvasHost"));
} catch (err) {
  document.getElementById("diceCanvasHost").innerHTML = `<div class="h-full grid place-items-center text-xs text-dark-on-surface-variant px-3 text-center">WebGL không khả dụng</div>`;
}

let currentUser = null;
let selectedChip = 10000;
let busy = false;
const bets = new Map();
const betChips = new Map();
let lastBets = [];
let lastBetChips = new Map();

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function totalBetAmount() {
  let sum = 0;
  for (const v of bets.values()) sum += v;
  return sum;
}

function syncBetUI() {
  syncBoardBadges(bets, betChips);
  const taiAmt = bets.get("tai") || 0;
  const xiuAmt = bets.get("xiu") || 0;
  const taiChips = betChips.get("tai") || [];
  const xiuChips = betChips.get("xiu") || [];
  renderChipStack(taiChipStackEl, taiChips, { size: "md", maxPerCol: 10, stepPx: 3 });
  renderChipStack(xiuChipStackEl, xiuChips, { size: "md", maxPerCol: 10, stepPx: 3 });
  cardTaiEl.classList.toggle("has-bet", taiAmt > 0);
  cardXiuEl.classList.toggle("has-bet", xiuAmt > 0);
  taiMyBetEl.textContent = taiAmt > 0 ? `Bạn đặt: ${formatCoins(taiAmt)} (${taiChips.length} xu)` : "Tổng 11 – 17 điểm";
  xiuMyBetEl.textContent = xiuAmt > 0 ? `Bạn đặt: ${formatCoins(xiuAmt)} (${xiuChips.length} xu)` : "Tổng 4 – 10 điểm";
  confirmBetBtn.textContent = `Xác nhận (${formatCoins(totalBetAmount())})`;
}

function addBet(type, targetEl = null) {
  if (busy) return;
  const avail = currentUser ? currentUser.balance : 0;
  if (totalBetAmount() + selectedChip > avail) {
    statusTextEl.className = "text-center text-xs sm:text-sm font-semibold text-dark-error min-h-[20px]";
    statusTextEl.textContent = `Số dư không đủ (còn ${formatCoins(avail)}). Hãy chọn chip nhỏ hơn hoặc nạp thêm xu.`;
    return;
  }
  bets.set(type, (bets.get(type) || 0) + selectedChip);
  const list = betChips.get(type) || [];
  list.push(selectedChip);
  betChips.set(type, list);

  const flyTarget =
    targetEl ||
    (type === "tai" ? taiChipStackEl : type === "xiu" ? xiuChipStackEl : document.querySelector(`.sicbo-cell[data-bet="${type}"]`));
  const flySize = targetEl && targetEl.classList.contains("sicbo-cell") ? "sm" : "md";
  flyChipToTarget(selectedChip, flyTarget, { size: flySize });

  syncBetUI();
  statusTextEl.className = "text-center text-xs sm:text-sm font-semibold text-gold min-h-[20px]";
  statusTextEl.textContent = `Đã đặt +${formatCoins(selectedChip)} vào cửa ${betLabel(type)}`;
}

renderSicBoBoard(document.getElementById("sicboBoardHost"), addBet);

document.querySelectorAll("[data-quick-bet]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const type = btn.dataset.quickBet;
    addBet(type, type === "tai" ? taiChipStackEl : xiuChipStackEl);
  });
});

function selectChip(amount) {
  selectedChip = amount;
  document.querySelectorAll(".chip-btn").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.chip) === amount);
  });
}

document.querySelectorAll(".chip-btn").forEach((btn) => {
  btn.addEventListener("click", () => selectChip(Number(btn.dataset.chip)));
});

clearBetBtn.addEventListener("click", () => {
  if (busy) return;
  bets.clear();
  betChips.clear();
  syncBetUI();
  statusTextEl.textContent = "Đã xóa các cửa cược đang chọn.";
});

repeatBetBtn.addEventListener("click", () => {
  if (busy || lastBets.length === 0) return;
  const avail = currentUser ? currentUser.balance : 0;
  const repeatTotal = lastBets.reduce((sum, b) => sum + b.amount, 0);
  if (repeatTotal > avail) {
    statusTextEl.className = "text-center text-xs sm:text-sm font-semibold text-dark-error min-h-[20px]";
    statusTextEl.textContent = `Số dư không đủ (còn ${formatCoins(avail)}). Hãy chọn chip nhỏ hơn hoặc nạp thêm xu.`;
    return;
  }
  bets.clear();
  betChips.clear();
  for (const b of lastBets) bets.set(b.type, b.amount);
  for (const [type, list] of lastBetChips.entries()) {
    const cloned = [...list];
    betChips.set(type, cloned);
    if (cloned.length > 0) {
      const target =
        type === "tai" ? taiChipStackEl : type === "xiu" ? xiuChipStackEl : document.querySelector(`.sicbo-cell[data-bet="${type}"]`);
      const size = type === "tai" || type === "xiu" ? "md" : "sm";
      flyChipToTarget(cloned[cloned.length - 1], target, { size });
    }
  }
  syncBetUI();
  statusTextEl.className = "text-center text-xs sm:text-sm font-semibold text-gold min-h-[20px]";
  statusTextEl.textContent = "Đã nạp lại cược phiên trước.";
});

function renderRoadmap(items) {
  if (!items || items.length === 0) {
    roadmapStripEl.innerHTML = `<span class="text-xs text-dark-on-surface-variant">Chưa có phiên nào</span>`;
    return;
  }
  const latest = items[0];
  roundBadgeEl.textContent = `Phiên #${latest.id}`;
  const seq = items.slice(0, 14).reverse();
  roadmapStripEl.innerHTML = seq
    .map((r) => {
      const triple = r.isTriple || (r.dice[0] === r.dice[1] && r.dice[1] === r.dice[2]);
      if (triple) return `<span title="#${r.id} Bão" class="w-6 h-6 rounded-full bg-gold text-on-gold text-[10px] font-extrabold grid place-items-center">B</span>`;
      if (r.outcome === "tai" || r.outcome === "to") return `<span title="#${r.id} Tài" class="w-6 h-6 rounded-full bg-tai text-white text-[10px] font-extrabold grid place-items-center">T</span>`;
      return `<span title="#${r.id} Xỉu" class="w-6 h-6 rounded-full bg-xiu text-white text-[10px] font-extrabold grid place-items-center">X</span>`;
    })
    .join("");
}

async function loadHistory() {
  const { history } = await apiRequest("/api/games/doantonho/history");
  renderRoadmap(history || []);
}

const CHAT_COLORS = ["text-dark-secondary", "text-gold", "text-dark-tertiary", "text-sky-300", "text-emerald-300"];
function renderChat(messages) {
  chatMessagesEl.innerHTML = (messages || [])
    .map((m, idx) => {
      const cls = m.username === currentUser?.username ? "text-white" : CHAT_COLORS[idx % CHAT_COLORS.length];
      return `<div><b class="${cls}">${escapeHtml(m.username)}:</b> <span class="text-dark-on-surface/90">${escapeHtml(m.message)}</span></div>`;
    })
    .join("");
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
}

async function loadChat() {
  const { messages } = await apiRequest("/api/games/doantonho/chat");
  renderChat(messages);
}

chatForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = chatInput.value.trim();
  if (!msg) return;
  chatInput.value = "";
  try {
    await apiRequest("/api/games/doantonho/chat", { method: "POST", body: { message: msg } });
    await loadChat();
  } catch (err) {
    statusTextEl.textContent = err.message;
  }
});

async function submitPlay() {
  if (busy) return;
  const payload = Array.from(bets.entries()).map(([type, amount]) => ({ type, amount }));
  if (payload.length === 0) {
    statusTextEl.className = "text-center text-xs sm:text-sm font-semibold text-dark-error min-h-[20px]";
    statusTextEl.textContent = "Bạn chưa chọn cửa cược nào! Bấm vào Tài/Xỉu hoặc ô bất kỳ trên bảng.";
    return;
  }

  const avail = currentUser ? currentUser.balance : 0;
  if (currentUser && totalBetAmount() > avail) {
    statusTextEl.className = "text-center text-xs sm:text-sm font-semibold text-dark-error min-h-[20px]";
    statusTextEl.textContent = `Số dư không đủ (còn ${formatCoins(avail)}). Hãy chọn chip nhỏ hơn hoặc nạp thêm xu.`;
    return;
  }

  busy = true;
  confirmBetBtn.disabled = true;
  openBowlBtn.disabled = true;
  phaseBadgeEl.innerHTML = `<span class="w-2 h-2 rounded-full bg-gold"></span> ĐANG MỞ BÁT`;
  statusTextEl.className = "text-center text-xs sm:text-sm font-semibold text-gold min-h-[20px]";
  statusTextEl.textContent = "Đang lắc xúc xắc 3D...";
  const prevReadout = diceReadoutEl.textContent;
  diceReadoutEl.textContent = "Đang tung...";

  if (diceStage) diceStage.startSpin();

  try {
    const [res] = await Promise.all([
      apiRequest("/api/games/doantonho/play", {
        method: "POST",
        body: { bets: payload },
      }),
      sleep(500),
    ]);

    if (diceStage) await diceStage.landOn(res.dice);

    lastBets = payload;
    lastBetChips = new Map();
    for (const [type, list] of betChips.entries()) {
      lastBetChips.set(type, [...list]);
    }
    bets.clear();
    betChips.clear();
    syncBetUI();

    const net = res.payout - res.totalBet;
    const outcomeLabel = res.isTriple
      ? `BÃO ${res.total}`
      : res.outcome === "tai"
      ? `TÀI ${res.total}`
      : `XỈU ${res.total}`;
    if (currentUser) currentUser.balance = res.balance;
    balanceEl.textContent = formatCoins(res.balance);
    diceReadoutEl.textContent = `Xúc xắc: ${res.dice.join(" · ")} (${outcomeLabel})`;
    statusTextEl.className = `text-center text-xs sm:text-sm font-semibold min-h-[20px] ${
      net > 0 ? "text-dark-secondary" : net === 0 ? "text-gold" : "text-dark-error"
    }`;
    statusTextEl.textContent =
      net > 0
        ? `Kết quả: ${outcomeLabel} — Thắng +${formatCoins(net)} (trả về ${formatCoins(res.payout)})`
        : net === 0
        ? `Kết quả: ${outcomeLabel} — Hòa vốn (trả về ${formatCoins(res.payout)})`
        : `Kết quả: ${outcomeLabel} — Lỗ -${formatCoins(-net)}${res.payout > 0 ? ` (trả về ${formatCoins(res.payout)})` : ""}`;

    await loadHistory();
  } catch (err) {
    if (diceStage) diceStage.stopSpin();
    diceReadoutEl.textContent = prevReadout;
    statusTextEl.className = "text-center text-xs sm:text-sm font-semibold text-dark-error min-h-[20px]";
    statusTextEl.textContent = err.message;
  } finally {
    busy = false;
    confirmBetBtn.disabled = false;
    openBowlBtn.disabled = false;
    phaseBadgeEl.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-400"></span> ĐANG MỞ CƯỢC`;
  }
}

confirmBetBtn.addEventListener("click", submitPlay);
openBowlBtn.addEventListener("click", submitPlay);

async function init() {
  currentUser = await requireSession("/login/");
  if (!currentUser) return;
  userNameEl.textContent = currentUser.username;
  balanceEl.textContent = formatCoins(currentUser.balance);
  adminLinkEl.hidden = currentUser.role !== "admin";

  const presetBet = Number(params.get("bet"));
  if (presetBet > 0) selectChip(presetBet);
  else if (currentUser.balance < 10000) selectChip(1000);

  await Promise.all([loadHistory(), loadChat()]);
  setInterval(() => loadChat().catch(() => {}), 8000);
}

init().catch((err) => {
  statusTextEl.textContent = err.message;
});
