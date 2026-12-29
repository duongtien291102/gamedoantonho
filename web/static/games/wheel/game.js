import { apiRequest, formatCoins } from "/shared/api.js";
import { escapeHtml, mountVipShell, setShellBalance } from "/shared/shell.js";

const wheelSvg = document.getElementById("wheelSvg");
const spinBtn = document.getElementById("spinBtn");
const spinCenterBtn = document.getElementById("spinCenterBtn");
const freeStatusBadge = document.getElementById("freeStatusBadge");
const resultBox = document.getElementById("resultBox");
const resultTitle = document.getElementById("resultTitle");
const resultDesc = document.getElementById("resultDesc");
const resultVoucher = document.getElementById("resultVoucher");
const prizeLegend = document.getElementById("prizeLegend");
const myClaimsList = document.getElementById("myClaimsList");
const recentSpinsList = document.getElementById("recentSpinsList");

let prizes = [];
let freeAvailable = false;
let spinCost = 2000;
let spinning = false;
let currentRotation = 0;

function polarToCartesian(r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: r * Math.cos(rad), y: r * Math.sin(rad) };
}

function slicePath(r, startAngle, endAngle) {
  const start = polarToCartesian(r, startAngle);
  const end = polarToCartesian(r, endAngle);
  const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
  return `M 0 0 L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

function shortWheelText(p) {
  switch (p.id) {
    case "cash_10k":
      return ["10K"];
    case "miss":
      return ["MAY MẮN", "LẦN SAU"];
    case "tuvi_free":
      return ["XEM TỬ VI", "FREE 1 LẦN"];
    case "coin_1k":
      return ["+1.000", "XU"];
    case "coin_5k":
      return ["+5.000", "XU"];
    case "coin_10k":
      return ["+10.000", "XU"];
    default:
      return [p.label];
  }
}

function renderWheel(list) {
  const count = list.length || 6;
  const sliceDeg = 360 / count;
  const parts = [];

  list.forEach((p, idx) => {
    const startAngle = idx * sliceDeg;
    const endAngle = startAngle + sliceDeg;
    const midAngle = startAngle + sliceDeg / 2;
    const lines = shortWheelText(p);

    parts.push(`<path d="${slicePath(192, startAngle, endAngle)}" fill="${p.color}" stroke="#eab308" stroke-width="2.5" />`);
    const textPos = polarToCartesian(118, midAngle);
    const tspanHtml = lines
      .map((line, i) => `<tspan x="0" dy="${i === 0 ? "-0.2em" : "1.25em"}">${escapeHtml(line)}</tspan>`)
      .join("");
    parts.push(`
      <g transform="translate(${textPos.x.toFixed(2)}, ${textPos.y.toFixed(2)}) rotate(${midAngle})">
        <text text-anchor="middle" fill="#ffffff" font-family="Be Vietnam Pro, sans-serif" font-weight="800" font-size="14" style="text-shadow:0 2px 4px rgba(0,0,0,0.75)">
          ${tspanHtml}
        </text>
      </g>
    `);
  });

  // Decorative outer pegs
  for (let i = 0; i < count * 2; i++) {
    const pt = polarToCartesian(184, i * (360 / (count * 2)));
    parts.push(`<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4" fill="#fef08a" />`);
  }

  wheelSvg.innerHTML = parts.join("");
}

function renderStatus(data) {
  prizes = data.prizes || [];
  freeAvailable = Boolean(data.freeAvailable);
  spinCost = Number(data.spinCost || 2000);

  if (wheelSvg.innerHTML.trim() === "") {
    renderWheel(prizes);
  }

  setShellBalance(data.balance);

  if (freeAvailable) {
    freeStatusBadge.className = "px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-950/70 text-emerald-300 border border-emerald-500/40";
    freeStatusBadge.textContent = "Còn 1 lượt FREE hôm nay";
    spinBtn.textContent = "QUAY MIỄN PHÍ NGAY";
  } else {
    freeStatusBadge.className = "px-3 py-1.5 rounded-full text-xs font-bold bg-dark-surface-container text-gold border border-gold/35";
    freeStatusBadge.textContent = `Đã dùng lượt Free • ${formatCoins(spinCost)}/lượt`;
    spinBtn.textContent = `QUAY THÊM (${formatCoins(spinCost)})`;
  }

  const totalWeight = prizes.reduce((s, p) => s + (p.weight || 0), 0) || 100;
  prizeLegend.innerHTML = prizes
    .map((p) => {
      const pct = Math.round(((p.weight || 0) * 100) / totalWeight);
      return `
        <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-dark-surface-container border border-gold/25">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-3 h-3 rounded-full shrink-0" style="background:${p.color}"></span>
            <span class="font-semibold truncate">${escapeHtml(p.label)}</span>
          </div>
          <span class="font-mono text-[11px] text-dark-on-surface-variant shrink-0">${pct}%</span>
        </div>
      `;
    })
    .join("");

  const claims = data.myClaims || [];
  myClaimsList.innerHTML =
    claims.length === 0
      ? `<div class="text-dark-on-surface-variant">Chưa trúng giải đặc biệt nào.</div>`
      : claims
          .map(
            (c) => `
          <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-dark-surface-container border border-gold/30">
            <div class="min-w-0">
              <div class="font-bold text-gold">${escapeHtml(c.prizeLabel)}</div>
              <div class="font-mono text-[11px] text-dark-on-surface-variant flex items-center gap-1.5 flex-wrap">
                <span>Mã: <b class="text-white select-all">${escapeHtml(c.voucherCode)}</b></span>
                ${
                  c.prizeType === "tuvi"
                    ? `<a href="https://tuvi.hoangvien.io.vn/account#redeem-gift-code" target="_blank" rel="noopener" class="text-gold underline hover:text-yellow-300">Nhập tại Tử Vi →</a>`
                    : ""
                }
              </div>
            </div>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
              c.status === "delivered"
                ? "bg-emerald-950/70 text-emerald-300 border border-emerald-500/40"
                : "bg-amber-500/20 text-amber-300 border border-amber-400/40"
            }">
              ${c.status === "delivered" ? "Sẵn sàng" : "Chờ trao"}
            </span>
          </div>
        `
          )
          .join("");

  const spins = data.recentSpins || [];
  recentSpinsList.innerHTML =
    spins.length === 0
      ? `<div class="text-dark-on-surface-variant">Bạn chưa quay lượt nào.</div>`
      : spins
          .map(
            (s) => `
          <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-dark-surface-container-low border border-dark-outline-variant/60">
            <span class="font-semibold ${s.prizeType === "miss" ? "text-dark-on-surface-variant" : "text-gold"}">${escapeHtml(s.prizeLabel)}</span>
            <span class="font-mono text-[11px] text-dark-on-surface-variant">${s.usedFree ? "Free" : `-${formatCoins(s.cost)}`}</span>
          </div>
        `
          )
          .join("");
}

function showSpinResult(rec) {
  resultBox.hidden = false;
  resultVoucher.hidden = true;

  if (rec.prizeType === "miss") {
    resultTitle.className = "font-display font-extrabold text-lg text-dark-on-surface-variant";
    resultTitle.textContent = "Chúc bạn may mắn lần sau!";
    resultDesc.textContent = "Đừng nản chí, thử lại lượt tiếp theo nhé.";
  } else if (rec.prizeType === "coins") {
    resultTitle.className = "font-display font-extrabold text-lg text-dark-secondary";
    resultTitle.textContent = `Chúc mừng! Bạn trúng ${rec.prizeLabel}`;
    resultDesc.textContent = "Xu đã được cộng trực tiếp vào tài khoản của bạn.";
  } else if (rec.prizeType === "cash") {
    resultTitle.className = "font-display font-extrabold text-lg text-gold";
    resultTitle.textContent = "TRÚNG ĐỘC ĐẮC: 10K!";
    resultDesc.textContent = "Chụp màn hình hoặc gửi mã bên dưới cho Admin để nhận giải 10K.";
    resultVoucher.hidden = false;
    resultVoucher.textContent = rec.voucherCode;
  } else if (rec.prizeType === "tuvi") {
    resultTitle.className = "font-display font-extrabold text-lg text-gold";
    resultTitle.textContent = "Chúc mừng! Xem 1 lá tử vi Free 1 lần";
    resultDesc.innerHTML =
      rec.status === "delivered"
        ? `Mã đã được kích hoạt từ <b>Tử Vi Hoằng Viễn</b> (hạn 3 tháng, 1 lượt). <a href="https://tuvi.hoangvien.io.vn/account#redeem-gift-code" target="_blank" rel="noopener" class="text-gold underline font-bold">Mở trang nhập mã →</a>`
        : `Gửi mã bên dưới cho Admin hoặc nhập tại <a href="https://tuvi.hoangvien.io.vn/account#redeem-gift-code" target="_blank" rel="noopener" class="text-gold underline font-bold">Tử Vi Hoằng Viễn →</a>`;
    resultVoucher.hidden = false;
    resultVoucher.textContent = rec.voucherCode;
  }
}

async function doSpin() {
  if (spinning || prizes.length === 0) return;
  spinning = true;
  spinBtn.disabled = true;
  spinCenterBtn.disabled = true;
  resultBox.hidden = true;

  try {
    const res = await apiRequest("/api/games/wheel/spin", { method: "POST" });
    const rec = res.record;
    const count = prizes.length;
    const sliceDeg = 360 / count;
    // Target angle so slice `rec.prizeIndex` lands under top pointer (0 deg)
    const centerOfSlice = rec.prizeIndex * sliceDeg + sliceDeg / 2;
    const jitter = (Math.random() - 0.5) * (sliceDeg * 0.45);
    const targetMod = (360 - centerOfSlice + jitter + 360) % 360;
    const currentMod = ((currentRotation % 360) + 360) % 360;
    const delta = (targetMod - currentMod + 360) % 360;
    currentRotation += 5 * 360 + delta;

    wheelSvg.style.transform = `rotate(${currentRotation}deg)`;

    await new Promise((r) => setTimeout(r, 4300));
    showSpinResult(rec);
    const fresh = await apiRequest("/api/games/wheel/status");
    renderStatus(fresh);
  } catch (err) {
    resultBox.hidden = false;
    resultTitle.className = "font-display font-extrabold text-base text-dark-error";
    resultTitle.textContent = "Không thể quay";
    resultDesc.textContent = err.message;
  } finally {
    spinning = false;
    spinBtn.disabled = false;
    spinCenterBtn.disabled = false;
  }
}

spinBtn.addEventListener("click", doSpin);
spinCenterBtn.addEventListener("click", doSpin);

async function init() {
  const me = await mountVipShell("wheel");
  if (!me) return;
  const status = await apiRequest("/api/games/wheel/status");
  renderStatus(status);
}

init().catch((err) => {
  freeStatusBadge.textContent = err.message;
});
