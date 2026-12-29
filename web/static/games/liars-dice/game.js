import { mountVipShell, escapeHtml } from "/shared/shell.js";
import { dieSvg, rollDice, playDiceRollSound } from "/shared/dice-ui.js";
import { createDiceTray3D } from "/shared/dice-3d.js";
import { haptic, launchConfetti, playSfx, showFxToast } from "/shared/game-fx.js";

const BOT_NAMES = [
  { id: "bot1", name: "Hoàng Long", avatar: "L", theme: "blue" },
  { id: "bot2", name: "Ngọc Mai", avatar: "M", theme: "green" },
  { id: "bot3", name: "Thiên Bảo", avatar: "B", theme: "purple" },
];

const state = {
  players: [],
  round: 1,
  phase: "playing", // "playing" | "revealed" | "gameover"
  turnIdx: 0,
  currentBid: null, // { qty, face, playerIdx }
  selectedFace: 2,
  selectedQty: 1,
  logs: [],
  lastLoserIdx: -1,
  botThinkTimer: null,
  rolling: false,
};

const el = {
  roundNumber: document.getElementById("roundNumber"),
  totalDiceCount: document.getElementById("totalDiceCount"),
  turnDot: document.getElementById("turnDot"),
  turnTitle: document.getElementById("turnTitle"),
  turnSub: document.getElementById("turnSub"),
  currentBidBox: document.getElementById("currentBidBox"),
  currentBidText: document.getElementById("currentBidText"),
  currentBidDie: document.getElementById("currentBidDie"),
  revealBanner: document.getElementById("revealBanner"),
  revealTitle: document.getElementById("revealTitle"),
  revealDetail: document.getElementById("revealDetail"),
  nextRoundBtn: document.getElementById("nextRoundBtn"),
  botsSeatsGrid: document.getElementById("botsSeatsGrid"),
  playerSeatCard: document.getElementById("playerSeatCard"),
  playerNameLabel: document.getElementById("playerNameLabel"),
  playerDiceLabel: document.getElementById("playerDiceLabel"),
  playerLastAction: document.getElementById("playerLastAction"),
  playerDiceRow: document.getElementById("playerDiceRow"),
  controlsCard: document.getElementById("controlsCard"),
  bidValidHint: document.getElementById("bidValidHint"),
  qtyDecBtn: document.getElementById("qtyDecBtn"),
  qtyIncBtn: document.getElementById("qtyIncBtn"),
  qtyInput: document.getElementById("qtyInput"),
  facePickerRow: document.getElementById("facePickerRow"),
  raiseBidBtn: document.getElementById("raiseBidBtn"),
  challengeBtn: document.getElementById("challengeBtn"),
  historyLog: document.getElementById("historyLog"),
  logCount: document.getElementById("logCount"),
  resetBtn: document.getElementById("resetBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  okRulesBtn: document.getElementById("okRulesBtn"),
  gameOverModal: document.getElementById("gameOverModal"),
  gameOverIcon: document.getElementById("gameOverIcon"),
  gameOverTitle: document.getElementById("gameOverTitle"),
  gameOverSub: document.getElementById("gameOverSub"),
  closeGameOverBtn: document.getElementById("closeGameOverBtn"),
  playAgainModalBtn: document.getElementById("playAgainModalBtn"),
};

function clearBotTimer() {
  if (state.botThinkTimer) {
    clearTimeout(state.botThinkTimer);
    state.botThinkTimer = null;
  }
}

function totalDiceInPlay() {
  return state.players.reduce((sum, p) => sum + p.diceCount, 0);
}

function alivePlayers() {
  return state.players.filter((p) => p.diceCount > 0);
}

function nextAliveIndex(fromIdx) {
  for (let step = 1; step <= state.players.length; step++) {
    const idx = (fromIdx + step) % state.players.length;
    if (state.players[idx].diceCount > 0) return idx;
  }
  return fromIdx;
}

function isValidBid(qty, face) {
  const total = totalDiceInPlay();
  if (!Number.isInteger(qty) || qty < 1 || qty > total) return false;
  if (!Number.isInteger(face) || face < 1 || face > 6) return false;
  if (!state.currentBid) return true;
  if (qty > state.currentBid.qty) return true;
  if (qty === state.currentBid.qty && face > state.currentBid.face) return true;
  return false;
}

function getMinimumNextBid() {
  if (!state.currentBid) return { qty: 1, face: 2 };
  if (state.currentBid.face < 6) {
    return { qty: state.currentBid.qty, face: state.currentBid.face + 1 };
  }
  return { qty: Math.min(totalDiceInPlay(), state.currentBid.qty + 1), face: 1 };
}

function addLog(text, tone = "normal") {
  state.logs.unshift({ text, tone, round: state.round });
  if (state.logs.length > 60) state.logs.pop();
  renderLogs();
}

function renderLogs() {
  el.logCount.textContent = `${state.logs.length} mục`;
  if (state.logs.length === 0) {
    el.historyLog.innerHTML = `<div class="text-dark-on-surface-variant/70 text-center py-8">Chưa có hành động nào.</div>`;
    return;
  }
  const toneClass = {
    normal: "bg-dark-surface-container border-gold/15 text-dark-on-surface-variant",
    bid: "bg-dark-surface-container border-gold/30 text-dark-on-surface",
    challenge: "bg-tai/15 border-tai/45 text-dark-error",
    round: "bg-gold-container/40 border-gold/45 text-on-gold-container font-bold",
    win: "bg-emerald-500/15 border-emerald-400/50 text-emerald-300 font-bold",
  };
  el.historyLog.innerHTML = state.logs
    .map(
      (item) => `
      <div class="rounded-xl px-3 py-2 border ${toneClass[item.tone] || toneClass.normal}">
        <span class="font-mono text-[10px] opacity-70 mr-1">[V${item.round}]</span>
        ${item.text}
      </div>`
    )
    .join("");
}

let ldTray3d = null;
try {
  ldTray3d = createDiceTray3D(document.getElementById("ldDice3dHost"), { count: 5, values: [1, 2, 3, 4, 5] });
  if (!ldTray3d) {
    const host = document.getElementById("ldDice3dHost");
    if (host) host.hidden = true;
  }
} catch (_) {
  ldTray3d = null;
}

function rollAllRoundDice() {
  state.players.forEach((p) => {
    p.dice = p.diceCount > 0 ? rollDice(p.diceCount) : [];
    p.lastAction = "";
  });
  state.rolling = true;
  playSfx("roll");
  haptic(18);
  const myDice = state.players[0]?.dice || [];
  ldTray3d?.rollTo(myDice);
  setTimeout(() => {
    state.rolling = false;
    renderAll();
  }, 260);
}

function renderSeats() {
  const revealed = state.phase === "revealed" || state.phase === "gameover";
  const matchFace = revealed && state.currentBid ? state.currentBid.face : null;

  // Render 3 bots
  el.botsSeatsGrid.innerHTML = state.players
    .slice(1)
    .map((bot, i) => {
      const realIdx = i + 1;
      const isTurn = state.phase === "playing" && state.turnIdx === realIdx;
      const isLoser = revealed && state.lastLoserIdx === realIdx;
      const cls = [
        "seat-card p-3.5 space-y-2.5",
        isTurn ? "active-turn" : "",
        bot.diceCount === 0 ? "eliminated" : "",
        isLoser ? "loser-flash" : "",
      ]
        .filter(Boolean)
        .join(" ");

      let diceHtml = "";
      if (bot.diceCount === 0) {
        diceHtml = `<span class="text-xs text-dark-on-surface-variant italic">Đã bị loại</span>`;
      } else if (revealed) {
        diceHtml = bot.dice
          .map((v) => {
            const matched = matchFace !== null && v === matchFace;
            return `<span class="die-reveal-wrap ${matched ? "match-gold" : "dimmed"}">${dieSvg(v, {
              size: 36,
              theme: matched ? "gold" : "white",
              held: matched,
            })}</span>`;
          })
          .join("");
      } else {
        diceHtml = bot.dice
          .map(() => `<span class="dice-cup" title="Xí ngầu ẩn dưới chén">?</span>`)
          .join("");
      }

      return `
        <article class="${cls}">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-7 h-7 rounded-full bg-dark-surface-container border border-gold/45 font-display font-extrabold text-xs text-gold grid place-items-center shrink-0">${escapeHtml(bot.avatar)}</span>
              <div class="min-w-0">
                <div class="font-display font-bold text-xs sm:text-sm text-dark-on-surface truncate">${escapeHtml(bot.name)}</div>
                <div class="text-[11px] text-dark-on-surface-variant font-mono">${bot.diceCount} viên</div>
              </div>
            </div>
            ${isTurn ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gold text-on-gold">Đang nghĩ</span>` : ""}
          </div>
          <div class="flex items-center gap-1.5 flex-wrap min-h-[44px]">${diceHtml}</div>
          <div class="text-[11px] font-mono text-gold min-h-[16px] truncate">${escapeHtml(bot.lastAction || "")}</div>
        </article>
      `;
    })
    .join("");

  // Render player seat
  const player = state.players[0];
  const isPlayerTurn = state.phase === "playing" && state.turnIdx === 0;
  const playerIsLoser = revealed && state.lastLoserIdx === 0;
  el.playerSeatCard.className = [
    "seat-card p-4 space-y-3",
    isPlayerTurn ? "active-turn" : "",
    player.diceCount === 0 ? "eliminated" : "",
    playerIsLoser ? "loser-flash" : "",
  ]
    .filter(Boolean)
    .join(" ");

  el.playerNameLabel.textContent = player.name;
  el.playerDiceLabel.textContent =
    player.diceCount > 0 ? `${player.diceCount} xí ngầu (chỉ bạn thấy)` : "Bạn đã bị loại";
  el.playerLastAction.textContent = player.lastAction || "";

  if (player.diceCount === 0) {
    el.playerDiceRow.innerHTML = `<span class="text-xs text-dark-on-surface-variant italic">Hết xí ngầu — đang xem các Bot đấu tiếp.</span>`;
  } else {
    el.playerDiceRow.innerHTML = player.dice
      .map((v) => {
        const matched = revealed && matchFace !== null && v === matchFace;
        const wrapCls = revealed
          ? `die-reveal-wrap ${matched ? "match-gold" : "dimmed"}`
          : `die-reveal-wrap ${state.rolling ? "die-rolling" : ""}`;
        return `<span class="${wrapCls}">${dieSvg(v, {
          size: 48,
          theme: matched ? "gold" : "white",
          held: matched,
        })}</span>`;
      })
      .join("");
  }
}

function renderControls() {
  const isPlayerTurn =
    state.phase === "playing" && state.turnIdx === 0 && state.players[0].diceCount > 0;
  const total = totalDiceInPlay();

  el.qtyInput.max = String(Math.max(1, total));
  if (state.selectedQty > total) state.selectedQty = total;
  if (state.selectedQty < 1) state.selectedQty = 1;
  el.qtyInput.value = String(state.selectedQty);

  // Face buttons
  el.facePickerRow.innerHTML = [1, 2, 3, 4, 5, 6]
    .map((face) => {
      const selected = state.selectedFace === face;
      return `
        <button type="button" data-pick-face="${face}" ${isPlayerTurn ? "" : "disabled"}
          class="face-pick-btn ${selected ? "selected" : ""}" aria-label="Mặt ${face}">
          ${dieSvg(face, { size: 34, theme: selected ? "gold" : "white", held: selected })}
        </button>
      `;
    })
    .join("");

  el.facePickerRow.querySelectorAll("[data-pick-face]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedFace = Number(btn.dataset.pickFace);
      renderControls();
    });
  });

  const valid = isValidBid(state.selectedQty, state.selectedFace);
  el.qtyDecBtn.disabled = !isPlayerTurn || state.selectedQty <= 1;
  el.qtyIncBtn.disabled = !isPlayerTurn || state.selectedQty >= total;
  el.qtyInput.disabled = !isPlayerTurn;
  el.raiseBidBtn.disabled = !isPlayerTurn || !valid;
  el.challengeBtn.disabled = !isPlayerTurn || !state.currentBid;

  if (!isPlayerTurn) {
    el.bidValidHint.textContent =
      state.phase === "playing"
        ? `Đang chờ ${state.players[state.turnIdx]?.name || "Bot"}...`
        : "Đã kết thúc lượt đặt cược";
  } else if (!state.currentBid) {
    el.bidValidHint.textContent = "Đặt cược mở màn: chọn số lượng (1–" + total + ") và mặt (1–6)";
  } else if (valid) {
    el.bidValidHint.textContent = `Hợp lệ: nâng lên ${state.selectedQty} viên mặt ${state.selectedFace}`;
  } else {
    el.bidValidHint.textContent = `Phải lớn hơn ${state.currentBid.qty} viên mặt ${state.currentBid.face}`;
  }
}

function renderHeaderAndBid() {
  const total = totalDiceInPlay();
  el.roundNumber.textContent = String(state.round);
  el.totalDiceCount.textContent = String(total);

  if (state.currentBid) {
    const bidder = state.players[state.currentBid.playerIdx];
    el.currentBidText.textContent = `${state.currentBid.qty} ×`;
    el.currentBidDie.innerHTML = dieSvg(state.currentBid.face, { size: 30, theme: "gold", held: true });
    el.currentBidBox.title = `${bidder.name} đặt ${state.currentBid.qty} viên mặt ${state.currentBid.face}`;
  } else {
    el.currentBidText.textContent = "Chưa có";
    el.currentBidDie.innerHTML = "";
  }

  if (state.phase === "playing") {
    const active = state.players[state.turnIdx];
    el.turnDot.className =
      state.turnIdx === 0
        ? "w-3 h-3 rounded-full bg-emerald-400 animate-pulse"
        : "w-3 h-3 rounded-full bg-gold animate-pulse";
    el.turnTitle.textContent =
      state.turnIdx === 0 ? "Lượt của bạn!" : `Lượt của ${active.name}`;
    el.turnSub.textContent = state.currentBid
      ? "Nâng giá đặt cược hoặc nhấn Tố nói dối! (LIAR!) để mở chén."
      : "Đưa ra mức đặt cược đầu tiên của vòng này!";
    el.revealBanner.hidden = true;
  } else if (state.phase === "revealed") {
    el.turnDot.className = "w-3 h-3 rounded-full bg-tai";
    el.turnTitle.textContent = "Đã mở toàn bộ chén!";
    el.turnSub.textContent = "Các viên xí ngầu khớp mặt đặt cược được viền vàng nổi bật.";
    el.revealBanner.hidden = false;
  } else {
    el.turnDot.className = "w-3 h-3 rounded-full bg-emerald-400";
    el.turnTitle.textContent = "Trận đấu kết thúc!";
    el.revealBanner.hidden = false;
    el.nextRoundBtn.hidden = true;
  }
}

function renderAll() {
  renderHeaderAndBid();
  renderSeats();
  renderControls();
}

function applyBid(playerIdx, qty, face) {
  const player = state.players[playerIdx];
  state.currentBid = { qty, face, playerIdx };
  player.lastAction = `Đặt: ${qty} viên mặt ${face}`;
  el.currentBidBox.classList.remove("bid-banner-pulse");
  void el.currentBidBox.offsetWidth;
  el.currentBidBox.classList.add("bid-banner-pulse");
  addLog(
    `<strong>${escapeHtml(player.name)}</strong> đặt cược <strong>${qty} viên mặt ${face}</strong>.`,
    "bid"
  );

  // Sync player picker to next valid minimum bid
  const minNext = getMinimumNextBid();
  state.selectedQty = minNext.qty;
  state.selectedFace = minNext.face;

  state.turnIdx = nextAliveIndex(playerIdx);
  renderAll();
  scheduleBotIfNeeded();
}

function resolveChallenge(challengerIdx) {
  clearBotTimer();
  const bid = state.currentBid;
  if (!bid) return;
  const challenger = state.players[challengerIdx];
  const bidder = state.players[bid.playerIdx];

  // Count ALL matching dice (no wild 1s)
  let actualCount = 0;
  for (const p of state.players) {
    for (const v of p.dice) {
      if (v === bid.face) actualCount++;
    }
  }

  const bidSuccess = actualCount >= bid.qty;
  const loserIdx = bidSuccess ? challengerIdx : bid.playerIdx;
  const loser = state.players[loserIdx];

  state.lastLoserIdx = loserIdx;
  challenger.lastAction = `Tố ${bidder.name} nói dối!`;
  loser.diceCount = Math.max(0, loser.diceCount - 1);

  const summaryMsg = `Có tổng cộng <strong>${actualCount}</strong> viên mặt <strong>${bid.face}</strong> (cược: ${bid.qty}). ${
    bidSuccess
      ? `<strong>${escapeHtml(challenger.name)}</strong> tố sai → mất 1 viên!`
      : `<strong>${escapeHtml(bidder.name)}</strong> nói dối → mất 1 viên!`
  }`;

  addLog(
    `<strong>${escapeHtml(challenger.name)}</strong> tố <strong>${escapeHtml(bidder.name)}</strong>! ${summaryMsg}`,
    "challenge"
  );

  el.revealTitle.textContent = bidSuccess
    ? `TỐ SAI! ${challenger.name} mất 1 xí ngầu`
    : `BẮT QUẢ TANG NÓI DỐI! ${bidder.name} mất 1 xí ngầu`;
  el.revealDetail.innerHTML = `Thực tế trên bàn có <strong>${actualCount} viên mặt ${bid.face}</strong> (mức đặt cược là ${bid.qty} viên). ${
    loser.diceCount === 0 ? `${escapeHtml(loser.name)} đã bị loại!` : `${escapeHtml(loser.name)} còn ${loser.diceCount} viên.`
  }`;

  state.phase = "revealed";
  el.nextRoundBtn.hidden = false;
  playSfx(bidSuccess ? "capture" : "score");
  showFxToast(
    bidSuccess ? `TỐ SAI! ${challenger.name} -1 viên` : `BẮT QUẢ TANG! ${bidder.name} -1 viên`,
    bidSuccess ? "rose" : "emerald"
  );

  // Check game over
  const survivors = alivePlayers();
  if (survivors.length === 1) {
    state.phase = "gameover";
    const winner = survivors[0];
    const isPlayerWin = winner.id === "player";
    if (isPlayerWin) {
      playSfx("win");
      launchConfetti({ count: 95 });
    } else {
      playSfx("lose");
    }
    addLog(`🏆 <strong>${escapeHtml(winner.name)}</strong> là người sống sót cuối cùng và chiến thắng!`, "win");
    el.gameOverIcon.textContent = isPlayerWin ? "🏆" : "🎭";
    el.gameOverTitle.textContent = isPlayerWin ? "BẠN CHIẾN THẮNG!" : `${winner.name} chiến thắng!`;
    el.gameOverSub.textContent = isPlayerWin
      ? "Quá bản lĩnh! Bạn đã đọc vị và loại hết cả 3 Bot trên bàn."
      : `Bạn đã dừng bước trước ${winner.name}. Thử phục thù ván mới nhé!`;
    el.gameOverModal.hidden = false;
  }

  renderAll();
}

function startNextRound() {
  if (state.phase !== "revealed") return;
  const survivors = alivePlayers();
  if (survivors.length <= 1) return;

  state.round++;
  state.currentBid = null;
  state.phase = "playing";
  state.selectedQty = 1;
  state.selectedFace = 2;

  // Starter is previous loser if still alive, else next alive
  if (state.lastLoserIdx >= 0 && state.players[state.lastLoserIdx].diceCount > 0) {
    state.turnIdx = state.lastLoserIdx;
  } else {
    state.turnIdx = nextAliveIndex(Math.max(0, state.lastLoserIdx));
  }
  state.lastLoserIdx = -1;

  rollAllRoundDice();
  addLog(`— Bắt đầu Vòng ${state.round} (${totalDiceInPlay()} viên xí ngầu trên bàn) —`, "round");
  renderAll();
  scheduleBotIfNeeded();
}

function scheduleBotIfNeeded() {
  clearBotTimer();
  if (state.phase !== "playing") return;
  const active = state.players[state.turnIdx];
  if (!active || active.id === "player" || active.diceCount === 0) return;

  state.botThinkTimer = setTimeout(() => botTakeTurn(state.turnIdx), 950 + Math.random() * 650);
}

function botTakeTurn(botIdx) {
  if (state.phase !== "playing" || state.turnIdx !== botIdx) return;
  const bot = state.players[botIdx];
  const total = totalDiceInPlay();
  const otherDice = total - bot.diceCount;

  // Count bot's own dice faces
  const ownCounts = [0, 0, 0, 0, 0, 0, 0];
  for (const v of bot.dice) ownCounts[v]++;

  if (state.currentBid) {
    const bid = state.currentBid;
    const expectedTotal = ownCounts[bid.face] + otherDice / 6;
    const overshoot = bid.qty - expectedTotal;
    // Challenge chance scales with how improbable the bid is (no wild 1s)
    let challengeProb = 0;
    if (overshoot >= 2.2) challengeProb = 0.9;
    else if (overshoot >= 1.4) challengeProb = 0.65;
    else if (overshoot >= 0.7) challengeProb = 0.35;
    else if (overshoot >= 0.2) challengeProb = 0.14;
    if (bid.qty >= total * 0.65) challengeProb = Math.max(challengeProb, 0.88);

    if (Math.random() < challengeProb) {
      resolveChallenge(botIdx);
      return;
    }
  }

  // Pick best face bot holds
  let bestFace = 1;
  let bestScore = -1;
  for (let f = 1; f <= 6; f++) {
    const score = ownCounts[f] + Math.random() * 0.4;
    if (score > bestScore) {
      bestScore = score;
      bestFace = f;
    }
  }

  let newQty = 1;
  let newFace = bestFace;

  if (!state.currentBid) {
    newQty = Math.max(1, Math.min(total, ownCounts[bestFace] + Math.floor(otherDice / 8)));
  } else {
    const cur = state.currentBid;
    if (bestFace > cur.face && Math.random() < 0.55) {
      newQty = cur.qty;
      newFace = bestFace;
    } else if (cur.face < 6 && Math.random() < 0.45) {
      newQty = cur.qty;
      newFace = cur.face + 1;
    } else {
      newQty = Math.min(total, cur.qty + 1);
      newFace = bestFace;
    }
    if (!isValidBid(newQty, newFace)) {
      const minNext = getMinimumNextBid();
      newQty = minNext.qty;
      newFace = minNext.face;
    }
  }

  if (!isValidBid(newQty, newFace)) {
    resolveChallenge(botIdx);
    return;
  }

  applyBid(botIdx, newQty, newFace);
}

function initGame(playerName = "Bạn") {
  clearBotTimer();
  state.players = [
    { id: "player", name: playerName, avatar: "B", theme: "gold", diceCount: 5, dice: [], lastAction: "" },
    ...BOT_NAMES.map((b) => ({ ...b, diceCount: 5, dice: [], lastAction: "" })),
  ];
  state.round = 1;
  state.phase = "playing";
  state.turnIdx = 0;
  state.currentBid = null;
  state.selectedQty = 1;
  state.selectedFace = 2;
  state.lastLoserIdx = -1;
  state.logs = [];
  el.gameOverModal.hidden = true;
  el.nextRoundBtn.hidden = false;

  rollAllRoundDice();
  addLog("— Bắt đầu ván mới: 4 người × 5 xí ngầu (không tính số 1 vạn năng) —", "round");
  renderAll();
}

function bindEvents() {
  el.qtyDecBtn.addEventListener("click", () => {
    state.selectedQty = Math.max(1, state.selectedQty - 1);
    renderControls();
  });
  el.qtyIncBtn.addEventListener("click", () => {
    state.selectedQty = Math.min(totalDiceInPlay(), state.selectedQty + 1);
    renderControls();
  });
  el.qtyInput.addEventListener("input", () => {
    const val = Number.parseInt(el.qtyInput.value, 10);
    if (!Number.isNaN(val)) {
      state.selectedQty = Math.max(1, Math.min(totalDiceInPlay(), val));
      renderControls();
    }
  });

  el.raiseBidBtn.addEventListener("click", () => {
    if (state.phase !== "playing" || state.turnIdx !== 0) return;
    if (!isValidBid(state.selectedQty, state.selectedFace)) return;
    applyBid(0, state.selectedQty, state.selectedFace);
  });

  el.challengeBtn.addEventListener("click", () => {
    if (state.phase !== "playing" || state.turnIdx !== 0 || !state.currentBid) return;
    resolveChallenge(0);
  });

  el.nextRoundBtn.addEventListener("click", startNextRound);

  el.resetBtn.addEventListener("click", () => initGame(state.players[0]?.name || "Bạn"));
  el.playAgainModalBtn.addEventListener("click", () => initGame(state.players[0]?.name || "Bạn"));
  el.closeGameOverBtn.addEventListener("click", () => {
    el.gameOverModal.hidden = true;
  });

  el.rulesBtn.addEventListener("click", () => {
    el.rulesModal.hidden = false;
  });
  el.closeRulesBtn.addEventListener("click", () => {
    el.rulesModal.hidden = true;
  });
  el.okRulesBtn.addEventListener("click", () => {
    el.rulesModal.hidden = true;
  });
}

(async function init() {
  bindEvents();
  initGame("Bạn");
  const me = await mountVipShell("lobby");
  if (me && me.username && state.players[0]) {
    state.players[0].name = me.username;
    renderSeats();
  }
})();
