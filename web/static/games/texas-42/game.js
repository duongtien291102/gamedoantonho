import { formatCoins, logout, requireSession } from "/shared/api.js";
import { halfSvg, renderDominoHtml } from "/shared/domino-ui.js";
import {
  createMatchState,
  getLegalPlays,
  getTeam,
  isTrumpTile,
  placeBid,
  playTile,
  selectTrump,
  startNewHand,
} from "./engine.js";
import { chooseBotBid, chooseBotPlay, chooseBotTrump } from "./ai.js";

const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");

const modeBotBtn = document.getElementById("modeBotBtn");
const modePvpBtn = document.getElementById("modePvpBtn");
const rulesBtn = document.getElementById("rulesBtn");
const resetMatchBtn = document.getElementById("resetMatchBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const phaseDotEl = document.getElementById("phaseDot");
const phaseTitleEl = document.getElementById("phaseTitle");
const phaseSubtitleEl = document.getElementById("phaseSubtitle");
const trumpBadgeEl = document.getElementById("trumpBadge");
const trickBadgeEl = document.getElementById("trickBadge");

const biddingPanelEl = document.getElementById("biddingPanel");
const currentBidInfoEl = document.getElementById("currentBidInfo");
const bidGridEl = document.getElementById("bidGrid");
const bidTurnHintEl = document.getElementById("bidTurnHint");
const passBidBtn = document.getElementById("passBidBtn");

const trumpPanelEl = document.getElementById("trumpPanel");
const trumpPromptEl = document.getElementById("trumpPrompt");
const trumpOptionsEl = document.getElementById("trumpOptions");

const handOverPanelEl = document.getElementById("handOverPanel");
const handResultBadgeEl = document.getElementById("handResultBadge");
const handResultTitleEl = document.getElementById("handResultTitle");
const handResultDetailEl = document.getElementById("handResultDetail");
const nextHandBtn = document.getElementById("nextHandBtn");

const trickAreaEl = document.getElementById("trickArea");
const leadSuitLabelEl = document.getElementById("leadSuitLabel");

const activeTrayBadgeEl = document.getElementById("activeTrayBadge");
const activeTrayTitleEl = document.getElementById("activeTrayTitle");
const activeTrayHintEl = document.getElementById("activeTrayHint");
const seat0MetaEl = document.getElementById("seat0Meta");
const privacyGateEl = document.getElementById("privacyGate");
const privacyTextEl = document.getElementById("privacyText");
const revealHandBtn = document.getElementById("revealHandBtn");
const playerHandEl = document.getElementById("playerHand");

const contractBadgeEl = document.getElementById("contractBadge");
const teamAPointsEl = document.getElementById("teamAPoints");
const teamBPointsEl = document.getElementById("teamBPoints");
const teamAMarksEl = document.getElementById("teamAMarks");
const teamBMarksEl = document.getElementById("teamBMarks");
const teamATricksEl = document.getElementById("teamATricks");
const teamBTricksEl = document.getElementById("teamBTricks");
const lastTrickMetaEl = document.getElementById("lastTrickMeta");
const lastTrickTilesEl = document.getElementById("lastTrickTiles");
const logListEl = document.getElementById("logList");

if (logoutBtn) logoutBtn.addEventListener("click", () => logout());

let state = createMatchState("bot");
let botTimer = null;
let pvpRevealedPlayer = 0; // tracks which human player unlocked the privacy gate in PvP

function isBotPlayer(playerIdx) {
  return state.mode === "bot" && playerIdx !== 0;
}

function playerDisplayName(playerIdx) {
  const team = getTeam(playerIdx) === 0 ? "Đội A" : "Đội B";
  if (state.mode === "bot") {
    if (playerIdx === 0) return `Bạn (P1 • ${team})`;
    if (playerIdx === 2) return `Đồng đội Bot (P3 • ${team})`;
    if (playerIdx === 1) return `Bot Trái (P2 • ${team})`;
    return `Bot Phải (P4 • ${team})`;
  }
  return `Người chơi ${playerIdx + 1} (${team})`;
}

function shortPlayerLabel(playerIdx) {
  if (state.mode === "bot" && playerIdx === 0) return "Bạn (P1)";
  return `P${playerIdx + 1}`;
}

function clearBotTimer() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function scheduleBotIfNeeded() {
  clearBotTimer();
  if (state.phase === "hand_over") return;
  if (!isBotPlayer(state.currentPlayer)) return;

  botTimer = setTimeout(() => {
    botTimer = null;
    if (state.phase === "bidding") {
      const action = chooseBotBid(state, state.currentPlayer);
      const res = placeBid(state, state.currentPlayer, action);
      state = res.state;
      renderAll();
      scheduleBotIfNeeded();
    } else if (state.phase === "trump") {
      const trump = chooseBotTrump(state.hands[state.currentPlayer]);
      const res = selectTrump(state, state.currentPlayer, trump);
      state = res.state;
      renderAll();
      scheduleBotIfNeeded();
    } else if (state.phase === "playing") {
      const tileId = chooseBotPlay(state, state.currentPlayer);
      const res = playTile(state, state.currentPlayer, tileId);
      state = res.state;
      renderAll();
      scheduleBotIfNeeded();
    }
  }, 550);
}

function getTrayPlayerIndex() {
  if (state.mode === "bot") return 0;
  if (state.phase === "hand_over") return 0;
  return state.currentPlayer;
}

function needsPrivacyGate() {
  if (state.mode !== "pvp") return false;
  if (state.phase === "hand_over") return false;
  return pvpRevealedPlayer !== state.currentPlayer;
}

function renderSeats() {
  for (let p = 0; p < 4; p++) {
    const card = document.getElementById(`seat${p}Card`);
    if (card) {
      const isActive = state.phase !== "hand_over" && state.currentPlayer === p;
      card.classList.toggle("active-turn", isActive);
    }

    if (p === 0) continue; // bottom tray handled separately

    const nameEl = document.getElementById(`seat${p}Name`);
    const metaEl = document.getElementById(`seat${p}Meta`);
    const previewEl = document.getElementById(`seat${p}HandPreview`);

    if (nameEl) nameEl.textContent = playerDisplayName(p);

    const dealerTag = state.dealer === p ? " • Chia" : "";
    const bid = state.bids[p];
    const bidTag = bid
      ? bid.type === "pass"
        ? " • Pass"
        : ` • Thầu ${bid.amount}`
      : "";
    if (metaEl) {
      metaEl.textContent = `${state.hands[p].length} quân${dealerTag}${bidTag}`;
    }

    if (previewEl) {
      previewEl.innerHTML = state.hands[p]
        .map(() =>
          renderDominoHtml(
            { a: 0, b: 0 },
            { faceDown: true, size: 13, orientation: "vertical" }
          )
        )
        .join("");
    }
  }
}

function renderCenterPanels() {
  const isBidding = state.phase === "bidding";
  const isTrump = state.phase === "trump";
  const isHandOver = state.phase === "hand_over";
  const isPlaying = state.phase === "playing";

  biddingPanelEl.hidden = !isBidding;
  trumpPanelEl.hidden = !isTrump;
  handOverPanelEl.hidden = !isHandOver;
  trickAreaEl.hidden = !isPlaying;

  if (isBidding) {
    currentBidInfoEl.textContent =
      state.highestBid > 0
        ? `Thầu cao nhất: ${state.highestBid} (${shortPlayerLabel(state.bidWinner)})`
        : "Chưa có ai đấu giá";

    const humanTurn = !isBotPlayer(state.currentPlayer) && !needsPrivacyGate();
    const minBid = state.highestBid === 0 ? 30 : state.highestBid + 1;

    bidTurnHintEl.textContent = isBotPlayer(state.currentPlayer)
      ? `${shortPlayerLabel(state.currentPlayer)} đang suy nghĩ đấu giá...`
      : needsPrivacyGate()
      ? "Mở bài để xem quân trước khi đấu giá."
      : `Lượt ${shortPlayerLabel(state.currentPlayer)}: chọn từ ${minBid}–42 hoặc Bỏ lượt.`;

    let btns = "";
    for (let v = 30; v <= 42; v++) {
      const disabled = !humanTurn || v < minBid;
      btns += `<button type="button" data-bid="${v}" ${
        disabled ? "disabled" : ""
      } class="bid-btn px-2 py-1.5 rounded-lg font-mono text-xs font-bold bg-dark-surface-container border border-gold/30 text-gold">${v}</button>`;
    }
    bidGridEl.innerHTML = btns;
    passBidBtn.disabled = !humanTurn;
  }

  if (isTrump) {
    const humanTurn = !isBotPlayer(state.currentPlayer) && !needsPrivacyGate();
    trumpPromptEl.textContent = isBotPlayer(state.currentPlayer)
      ? `${shortPlayerLabel(state.currentPlayer)} đang chọn chất chủ...`
      : `${shortPlayerLabel(state.currentPlayer)} thắng thầu ${state.highestBid}đ — hãy chọn chất chủ (0–6):`;

    let html = "";
    for (let s = 0; s <= 6; s++) {
      html += `
        <button type="button" data-trump="${s}" ${
        !humanTurn ? "disabled" : ""
      } class="trump-chip-btn flex flex-col items-center justify-center gap-1 p-2 rounded-xl bg-[#fbf6ea] border-2 border-[#cbb794] text-[#1c1004] disabled:opacity-45 disabled:cursor-not-allowed">
          ${halfSvg(s, 26)}
          <span class="font-mono text-[11px] font-bold">${s}</span>
        </button>
      `;
    }
    trumpOptionsEl.innerHTML = html;
  }

  if (isHandOver) {
    const biddingTeam = getTeam(state.bidWinner);
    const biddingTeamName = biddingTeam === 0 ? "Đội A (P1 & P3)" : "Đội B (P2 & P4)";
    const winnerTeamName =
      state.handWinnerTeam === 0 ? "Đội A (P1 & P3)" : "Đội B (P2 & P4)";

    handResultBadgeEl.className =
      "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold " +
      (state.handWinnerTeam === 0
        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/50"
        : "bg-rose-500/20 text-rose-300 border border-rose-400/50");
    handResultBadgeEl.textContent = state.bidSuccess
      ? "HOÀN THÀNH THẦU"
      : "THUA THẦU";

    handResultTitleEl.textContent = `${winnerTeamName} thắng Ván ${state.handNumber}!`;
    handResultDetailEl.textContent = `${biddingTeamName} đấu ${state.highestBid}đ và ghi được ${state.teamPoints[biddingTeam]}đ (Đội A: ${state.teamPoints[0]}đ • Đội B: ${state.teamPoints[1]}đ).`;
  }

  if (isPlaying) {
    leadSuitLabelEl.innerHTML =
      state.leadSuit !== null
        ? `<div class="flex flex-col items-center gap-1"><span class="text-[10px] text-dark-on-surface-variant">Chất dẫn</span><div class="bg-[#fbf6ea] p-1 rounded border border-gold/50">${halfSvg(
            state.leadSuit,
            20
          )}</div></div>`
        : `<span class="text-[11px] text-gold">${shortPlayerLabel(
            state.currentPlayer
          )} mở lượt</span>`;

    for (let p = 0; p < 4; p++) {
      const slotEl = document.getElementById(`trickSlot${p}`);
      if (!slotEl) continue;
      const play = state.currentTrick.find((t) => t.player === p);
      if (play) {
        slotEl.innerHTML = `
          ${renderDominoHtml(play.tile, {
            size: 22,
            orientation: p === 1 || p === 3 ? "horizontal" : "vertical",
            highlight: isTrumpTile(play.tile, state.trump),
          })}
          <span class="text-[10px] font-mono text-dark-on-surface-variant mt-1">P${p + 1}</span>
        `;
      } else {
        slotEl.innerHTML = `<span class="text-[10px] text-dark-on-surface-variant/65 font-mono">P${p + 1}</span>`;
      }
    }
  }
}

function renderBottomHand() {
  const trayPlayer = getTrayPlayerIndex();
  const teamLabel = getTeam(trayPlayer) === 0 ? "Đội A" : "Đội B";
  activeTrayBadgeEl.textContent = `P${trayPlayer + 1}`;
  activeTrayBadgeEl.className =
    "w-7 h-7 rounded-full font-mono font-bold text-xs grid place-items-center border " +
    (getTeam(trayPlayer) === 0
      ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
      : "bg-rose-500/20 border-rose-400/50 text-rose-300");

  activeTrayTitleEl.textContent =
    state.mode === "bot"
      ? `Bài của bạn (P1 • ${teamLabel})`
      : `Bài của Người chơi ${trayPlayer + 1} (${teamLabel})`;

  const dealerTag = state.dealer === trayPlayer ? "Người chia bài • " : "";
  const bid = state.bids[trayPlayer];
  const bidTag = bid
    ? bid.type === "pass"
      ? "Đã Pass"
      : `Thầu ${bid.amount}`
    : "Chưa đấu giá";
  seat0MetaEl.textContent = `${dealerTag}${bidTag}`;

  if (needsPrivacyGate()) {
    privacyGateEl.hidden = false;
    privacyTextEl.textContent = `Chuyền máy cho Người chơi ${state.currentPlayer + 1} (${
      getTeam(state.currentPlayer) === 0 ? "Đội A" : "Đội B"
    })`;
    playerHandEl.innerHTML = "";
    activeTrayHintEl.textContent = "Đang ẩn bài để bảo mật cho lượt người chơi tiếp theo.";
    return;
  }

  privacyGateEl.hidden = true;

  const canPlay =
    state.phase === "playing" &&
    state.currentPlayer === trayPlayer &&
    !isBotPlayer(trayPlayer);

  const hand = state.hands[trayPlayer];
  const legalIds = canPlay
    ? new Set(
        getLegalPlays(hand, state.leadSuit, state.trump).map((t) => t.id)
      )
    : new Set();

  if (state.phase === "bidding") {
    activeTrayHintEl.textContent = "Xem bài trên tay và chọn mức đấu giá (30–42) hoặc Pass.";
  } else if (state.phase === "trump") {
    activeTrayHintEl.textContent = "Xem bài để chọn chất chủ phù hợp nhất.";
  } else if (canPlay) {
    activeTrayHintEl.textContent =
      state.leadSuit !== null
        ? `Đến lượt bạn đánh — phải theo chất [${state.leadSuit}] nếu có (viền xanh lá).`
        : "Bạn đi đầu lượt — chọn 1 quân bất kỳ để mở lượt.";
  } else if (state.phase === "playing") {
    activeTrayHintEl.textContent = `Đang chờ ${shortPlayerLabel(state.currentPlayer)} đánh...`;
  } else {
    activeTrayHintEl.textContent = "Ván đấu đã kết thúc.";
  }

  if (hand.length === 0) {
    playerHandEl.innerHTML =
      '<span class="text-xs text-dark-on-surface-variant">Đã đánh hết bài.</span>';
    return;
  }

  playerHandEl.innerHTML = hand
    .map((tile) => {
      const isLegal = legalIds.has(tile.id);
      const isTrump = state.trump !== null && isTrumpTile(tile, state.trump);
      const disabled = canPlay && !isLegal;
      return `
        <button type="button" data-tile-id="${tile.id}" ${
        !isLegal ? "disabled" : ""
      } class="relative group focus:outline-none">
          ${renderDominoHtml(tile, {
            size: 28,
            orientation: "vertical",
            playable: isLegal,
            disabled,
            highlight: isTrump && !disabled,
          })}
          ${
            isTrump
              ? '<span class="absolute -top-1.5 -right-1.5 px-1 rounded bg-gold text-on-gold text-[9px] font-extrabold leading-tight shadow">CHỦ</span>'
              : ""
          }
        </button>
      `;
    })
    .join("");
}

function renderSidebarAndHeader() {
  modeBotBtn.classList.toggle("active", state.mode === "bot");
  modePvpBtn.classList.toggle("active", state.mode === "pvp");

  if (state.phase === "bidding") {
    phaseTitleEl.textContent = `Ván ${state.handNumber} — Giai đoạn Đấu giá`;
    phaseSubtitleEl.textContent = `Lượt đấu giá của ${playerDisplayName(state.currentPlayer)}`;
    phaseDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
  } else if (state.phase === "trump") {
    phaseTitleEl.textContent = `Ván ${state.handNumber} — Chọn chất chủ`;
    phaseSubtitleEl.textContent = `${playerDisplayName(state.bidWinner)} thắng thầu ${state.highestBid}đ`;
    phaseDotEl.className = "w-3 h-3 rounded-full bg-gold animate-pulse";
  } else if (state.phase === "playing") {
    phaseTitleEl.textContent = `Ván ${state.handNumber} — Đánh bài (Lượt ${state.trickNumber}/7)`;
    phaseSubtitleEl.textContent = `Đến lượt ${playerDisplayName(state.currentPlayer)}`;
    phaseDotEl.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse";
  } else {
    phaseTitleEl.textContent = `Ván ${state.handNumber} — Tổng kết`;
    phaseSubtitleEl.textContent = `Đội ${state.handWinnerTeam === 0 ? "A" : "B"} giành chiến thắng ván này.`;
    phaseDotEl.className = "w-3 h-3 rounded-full bg-gold";
  }

  if (state.trump !== null) {
    trumpBadgeEl.innerHTML = `Chủ: <span class="bg-[#fbf6ea] p-0.5 rounded inline-flex">${halfSvg(
      state.trump,
      16
    )}</span> <span class="font-mono">(${state.trump})</span>`;
  } else {
    trumpBadgeEl.textContent = "Chủ: --";
  }

  trickBadgeEl.textContent = `Lượt: ${state.trickNumber}/7`;

  contractBadgeEl.textContent =
    state.bidWinner !== null
      ? `Thầu: ${state.highestBid}đ (P${state.bidWinner + 1})`
      : state.highestBid > 0
      ? `Đang đấu: ${state.highestBid}đ`
      : "Thầu: --";

  teamAPointsEl.textContent = String(state.teamPoints[0]);
  teamBPointsEl.textContent = String(state.teamPoints[1]);
  teamAMarksEl.textContent = String(state.teamMarks[0]);
  teamBMarksEl.textContent = String(state.teamMarks[1]);
  teamATricksEl.textContent = String(state.trickWins[0]);
  teamBTricksEl.textContent = String(state.trickWins[1]);

  if (state.lastTrick) {
    const lt = state.lastTrick;
    lastTrickMetaEl.textContent = `Lượt ${lt.trickNumber} • P${lt.winner + 1} (+${lt.points}đ)`;
    lastTrickTilesEl.innerHTML = lt.plays
      .map(
        (p) => `
      <div class="flex flex-col items-center gap-0.5">
        ${renderDominoHtml(p.tile, {
          size: 18,
          orientation: "vertical",
          highlight: p.player === lt.winner,
        })}
        <span class="text-[10px] font-mono ${
          p.player === lt.winner ? "text-emerald-300 font-bold" : "text-dark-on-surface-variant"
        }">P${p.player + 1}</span>
      </div>`
      )
      .join("");
  } else {
    lastTrickMetaEl.textContent = "Chưa có";
    lastTrickTilesEl.innerHTML =
      '<span class="text-xs text-dark-on-surface-variant">Chưa có lượt nào hoàn thành.</span>';
  }

  logListEl.innerHTML = state.logs
    .map(
      (line, idx) => `
      <div class="px-2.5 py-1.5 rounded-lg ${
        idx === 0
          ? "bg-gold/10 border border-gold/30 text-dark-on-surface"
          : "bg-dark-surface-container/50 text-dark-on-surface-variant"
      }">${line}</div>`
    )
    .join("");
}

function renderAll() {
  renderSeats();
  renderCenterPanels();
  renderBottomHand();
  renderSidebarAndHeader();
}

// Event bindings
modeBotBtn.addEventListener("click", () => {
  if (state.mode === "bot") return;
  clearBotTimer();
  state = createMatchState("bot");
  pvpRevealedPlayer = 0;
  renderAll();
  scheduleBotIfNeeded();
});

modePvpBtn.addEventListener("click", () => {
  if (state.mode === "pvp") return;
  clearBotTimer();
  state = createMatchState("pvp");
  pvpRevealedPlayer = state.currentPlayer;
  renderAll();
});

resetMatchBtn.addEventListener("click", () => {
  clearBotTimer();
  state = createMatchState(state.mode);
  pvpRevealedPlayer = state.currentPlayer;
  renderAll();
  scheduleBotIfNeeded();
});

nextHandBtn.addEventListener("click", () => {
  clearBotTimer();
  state = startNewHand(state);
  pvpRevealedPlayer = state.currentPlayer;
  renderAll();
  scheduleBotIfNeeded();
});

revealHandBtn.addEventListener("click", () => {
  pvpRevealedPlayer = state.currentPlayer;
  renderAll();
});

bidGridEl.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-bid]");
  if (!btn || btn.disabled) return;
  const amount = Number(btn.dataset.bid);
  const res = placeBid(state, state.currentPlayer, { type: "bid", amount });
  if (res.error) return;
  state = res.state;
  renderAll();
  scheduleBotIfNeeded();
});

passBidBtn.addEventListener("click", () => {
  const res = placeBid(state, state.currentPlayer, { type: "pass" });
  if (res.error) return;
  state = res.state;
  renderAll();
  scheduleBotIfNeeded();
});

trumpOptionsEl.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-trump]");
  if (!btn || btn.disabled) return;
  const suit = Number(btn.dataset.trump);
  const res = selectTrump(state, state.currentPlayer, suit);
  if (res.error) return;
  state = res.state;
  renderAll();
  scheduleBotIfNeeded();
});

playerHandEl.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-tile-id]");
  if (!btn || btn.disabled) return;
  const tileId = Number(btn.dataset.tileId);
  const res = playTile(state, state.currentPlayer, tileId);
  if (res.error) return;
  state = res.state;
  renderAll();
  scheduleBotIfNeeded();
});

// Rules modal
rulesBtn.addEventListener("click", () => {
  rulesModal.hidden = false;
});
closeRulesBtn.addEventListener("click", () => {
  rulesModal.hidden = true;
});
closeRulesFooterBtn.addEventListener("click", () => {
  rulesModal.hidden = true;
});
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) rulesModal.hidden = true;
});

async function init() {
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (userNameEl) userNameEl.textContent = me.username;
    if (balanceEl) balanceEl.textContent = formatCoins(me.balance);
    if (adminLinkEl) adminLinkEl.hidden = me.role !== "admin";
  } catch {
    // Allow offline preview if session endpoint unavailable
  }
  renderAll();
  scheduleBotIfNeeded();
}

init();
