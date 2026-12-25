import { apiRequest, formatCoins, mountUserBar } from "/shared/api.js";
import { createDiceStage } from "./dice-stage.js";

const userEl = document.getElementById("userName");
const balanceEl = document.getElementById("balance");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");
const betInput = document.getElementById("betInput");
const btnSmall = document.getElementById("btnSmall");
const btnBig = document.getElementById("btnBig");
const statusText = document.getElementById("statusText");
const diceReadout = document.getElementById("diceReadout");
const historyList = document.getElementById("historyList");
const canvasHost = document.getElementById("diceCanvasHost");

let diceStage = null;
try {
  diceStage = createDiceStage(canvasHost);
} catch (err) {
  canvasHost.innerHTML = `<div style="display:grid;place-items:center;height:100%;" class="muted">WebGL không khả dụng (${err.message})</div>`;
}

document.querySelectorAll(".quick-bet").forEach((btn) => {
  btn.addEventListener("click", () => {
    betInput.value = btn.dataset.bet;
  });
});

function setBusy(busy) {
  btnSmall.disabled = busy;
  btnBig.disabled = busy;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function renderHistory(items) {
  if (!items || items.length === 0) {
    historyList.innerHTML = `<li class="muted">Chưa có ván chơi nào.</li>`;
    return;
  }

  historyList.innerHTML = items
    .map((item) => {
      const sideLabel = item.outcome === "to" ? "TO" : "NHỎ";
      const choiceLabel = item.choice === "to" ? "TO" : "NHỎ";
      const statusHtml = item.won
        ? `<span class="tag-win">+${formatCoins(item.payout - item.bet)}</span>`
        : `<span class="tag-lose">-${formatCoins(item.bet)}</span>`;
      return `
        <li class="history-item">
          <span>#${item.id} · Chọn <b>${choiceLabel}</b> · Ra [${item.dice.join(", ")}] = <b>${item.total} (${sideLabel})</b></span>
          ${statusHtml}
        </li>
      `;
    })
    .join("");
}

async function loadHistory() {
  const { history } = await apiRequest("/api/games/doantonho/history");
  renderHistory(history);
}

async function play(choice) {
  const bet = Number(betInput.value);
  if (!Number.isInteger(bet) || bet <= 0) {
    statusText.className = "result-banner lose";
    statusText.textContent = "Mức cược phải là số nguyên dương";
    return;
  }

  setBusy(true);
  statusText.className = "result-banner";
  statusText.textContent = "Đang tung xúc xắc 3D...";
  diceReadout.textContent = "Đang tung...";

  if (diceStage) {
    diceStage.startSpin();
  }

  try {
    const [res] = await Promise.all([
      apiRequest("/api/games/doantonho/play", {
        method: "POST",
        body: { choice, bet },
      }),
      sleep(450),
    ]);

    if (diceStage) {
      await diceStage.landOn(res.dice);
    }

    diceReadout.textContent = `Xúc xắc: ${res.dice.join(" · ")}  (Tổng ${res.total})`;
    balanceEl.textContent = formatCoins(res.balance);

    const outcomeLabel = res.outcome === "to" ? "TO" : "NHỎ";
    if (res.won) {
      statusText.className = "result-banner win";
      statusText.textContent = `Tổng ${res.total} (${outcomeLabel}) — Bạn thắng +${formatCoins(res.payout - res.bet)}!`;
    } else {
      statusText.className = "result-banner lose";
      statusText.textContent = `Tổng ${res.total} (${outcomeLabel}) — Tiếc quá, thua ${formatCoins(res.bet)}.`;
    }

    await loadHistory();
  } catch (err) {
    statusText.className = "result-banner lose";
    statusText.textContent = err.message;
  } finally {
    setBusy(false);
  }
}

btnSmall.addEventListener("click", () => play("nho"));
btnBig.addEventListener("click", () => play("to"));

async function init() {
  const me = await mountUserBar({ balanceEl, userEl, adminLinkEl, logoutBtn });
  if (!me) return;
  await loadHistory();
}

init().catch((err) => {
  statusText.className = "result-banner lose";
  statusText.textContent = err.message;
});
