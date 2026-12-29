import { mountCardTable, throwToButton } from "/shared/card-table-motion.js";
import { formatCoins, logout, requireSession } from "/shared/api.js";
import { renderCardHtml, SUITS } from "/shared/card-ui.js";
import { createOnlineRoom } from "/shared/online-room.js";
import { chooseBotAction } from "./ai.js";
import {
  cardName,
  createInitialState,
  getPlayableCardIds,
  ODD_POWER_LABELS,
  playCard,
  resolveFoxSwap,
  resolveWoodcutterDiscard,
  startNextRound,
} from "./engine.js";

mountCardTable({
  hand: "#selfHandRow", table: "#leadSlot, #followSlot, #decreeSlot", opponents: "#oppHandRow",
  offer(card, over, up) {
    const label = state.pending?.type === "fox_swap" ? "Đổi lá chủ"
      : state.pending?.type === "woodcutter_discard" ? "Bỏ một lá" : "Đánh bài";
    return throwToButton(label)(card, over, up);
  },
});

const els = {
  balance: document.getElementById("balance"),
  userName: document.getElementById("userName"),
  adminLink: document.getElementById("adminLink"),
  logoutBtn: document.getElementById("logoutBtn"),
  modeBotBtn: document.getElementById("modeBotBtn"),
  modePvpBtn: document.getElementById("modePvpBtn"),
  modeOnlineBtn: document.getElementById("modeOnlineBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  resetBtn: document.getElementById("resetBtn"),
  turnDot: document.getElementById("turnDot"),
  turnTitle: document.getElementById("turnTitle"),
  turnSubtitle: document.getElementById("turnSubtitle"),
  privacyToggleBtn: document.getElementById("privacyToggleBtn"),
  roundNumber: document.getElementById("roundNumber"),
  trickNumber: document.getElementById("trickNumber"),
  selfNameLabel: document.getElementById("selfNameLabel"),
  selfScore: document.getElementById("selfScore"),
  selfTricks: document.getElementById("selfTricks"),
  selfTreasure: document.getElementById("selfTreasure"),
  decreeInfo: document.getElementById("decreeInfo"),
  deckCount: document.getElementById("deckCount"),
  leaderBadge: document.getElementById("leaderBadge"),
  trickStatusNote: document.getElementById("trickStatusNote"),
  oppNameLabel: document.getElementById("oppNameLabel"),
  oppScore: document.getElementById("oppScore"),
  oppTricks: document.getElementById("oppTricks"),
  oppTreasure: document.getElementById("oppTreasure"),
  oppHandTitle: document.getElementById("oppHandTitle"),
  oppHandCount: document.getElementById("oppHandCount"),
  oppHandRow: document.getElementById("oppHandRow"),
  decreeSlot: document.getElementById("decreeSlot"),
  leadSlotLabel: document.getElementById("leadSlotLabel"),
  leadSlot: document.getElementById("leadSlot"),
  followSlotLabel: document.getElementById("followSlotLabel"),
  followSlot: document.getElementById("followSlot"),
  pendingBox: document.getElementById("pendingBox"),
  pendingTitle: document.getElementById("pendingTitle"),
  pendingDesc: document.getElementById("pendingDesc"),
  skipFoxBtn: document.getElementById("skipFoxBtn"),
  roundSummaryBox: document.getElementById("roundSummaryBox"),
  roundSummaryTitle: document.getElementById("roundSummaryTitle"),
  nextRoundBtn: document.getElementById("nextRoundBtn"),
  roundSummaryBody: document.getElementById("roundSummaryBody"),
  selfHandTitle: document.getElementById("selfHandTitle"),
  selfHandCount: document.getElementById("selfHandCount"),
  selfHandRow: document.getElementById("selfHandRow"),
  logCountBadge: document.getElementById("logCountBadge"),
  trickLogList: document.getElementById("trickLogList"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
};

if (els.logoutBtn) els.logoutBtn.addEventListener("click", () => logout());

let gameMode = "bot"; // "bot" | "pvp" | "online"
let state = createInitialState("bot");
let pvpRevealed = false;
let botTimer = null;
let botThinking = false;

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "fox-in-the-forest",
  anchorEl: els.modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    clearBotTimer();
    gameMode = "online";
    if (!room.state) {
      state = createInitialState("pvp", online.getFirstSeat());
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged, phaseChanged }) {
    if (room.state && versionChanged) {
      state = room.state;
      renderAll();
      if (room.phase === "playing" && state.winner !== null) {
        online.reportFinish(state.winner);
      }
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createInitialState("pvp", online.getFirstSeat());
      renderAll();
      online.pushState(state);
    } else if (phaseChanged && room.phase === "setup" && !room.state) {
      state = createInitialState("pvp", online.getFirstSeat());
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    if (gameMode === "online") {
      state = createInitialState("pvp");
      renderAll();
    }
  },
});

function clearBotTimer() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  botThinking = false;
}

function getActiveActor() {
  if (state.winner !== null || state.roundResult !== null) return null;
  if (state.pending) return state.pending.player;
  return state.currentPlayer;
}

function getPerspective() {
  if (isOnlineMode()) {
    const seat = online.getSeat() || 1;
    return { self: seat, opp: seat === 1 ? 2 : 1 };
  }
  if (gameMode === "pvp") {
    const actor = getActiveActor() || 1;
    return { self: actor, opp: actor === 1 ? 2 : 1 };
  }
  return { self: 1, opp: 2 };
}

function playerLabel(p) {
  if (p === 0) return "Hệ thống";
  if (isOnlineMode()) {
    const seat = online.getSeat();
    return p === seat ? `Bạn (P${p})` : `Đối thủ (P${p})`;
  }
  if (gameMode === "bot") return p === 1 ? "Bạn" : "Bot";
  return `Người ${p}`;
}

function canHumanAct() {
  if (state.winner !== null || state.roundResult !== null || botThinking) return false;
  const actor = getActiveActor();
  if (isOnlineMode()) return online.isReady() && actor === online.getSeat();
  if (gameMode === "bot") return actor === 1;
  return pvpRevealed;
}

function commitState(nextState) {
  const prevActor = getActiveActor();
  state = nextState;
  const nextActor = getActiveActor();
  if (gameMode === "pvp" && prevActor !== nextActor) {
    pvpRevealed = false;
  }
  renderAll();
  if (online.isActive()) {
    if (online.isReady()) {
      const winner = state.winner;
      online.pushState(state).then(() => {
        if (winner !== null && online.isReady()) {
          online.reportFinish(winner);
        }
      });
    }
  } else {
    maybeTriggerBot();
  }
}

function maybeTriggerBot() {
  if (gameMode !== "bot" || state.winner !== null || state.roundResult !== null) return;
  const actor = getActiveActor();
  if (actor !== 2) return;

  botThinking = true;
  renderStatus();

  botTimer = setTimeout(() => {
    botTimer = null;
    botThinking = false;
    if (state.winner !== null || state.roundResult !== null) {
      renderAll();
      return;
    }
    const act = chooseBotAction(state, 2);
    if (!act) {
      renderAll();
      return;
    }
    if (act.type === "play") state = playCard(state, 2, act.cardId);
    else if (act.type === "fox_swap") state = resolveFoxSwap(state, 2, act.cardId);
    else if (act.type === "woodcutter_discard") state = resolveWoodcutterDiscard(state, 2, act.cardId);

    renderAll();
    if (state.winner === null && state.roundResult === null && getActiveActor() === 2) {
      maybeTriggerBot();
    }
  }, 560);
}

function renderStatus() {
  els.modeBotBtn.classList.toggle("active", gameMode === "bot");
  els.modePvpBtn.classList.toggle("active", gameMode === "pvp");
  els.modeOnlineBtn.classList.toggle("active", gameMode === "online");
  els.roundNumber.textContent = String(state.roundNumber);
  els.trickNumber.textContent = String(state.trickNumber);

  const actor = getActiveActor();
  els.privacyToggleBtn.hidden = !(gameMode === "pvp" && actor !== null);
  if (!els.privacyToggleBtn.hidden) {
    els.privacyToggleBtn.textContent = pvpRevealed ? "Ẩn bài" : `Mở bài Người ${actor}`;
  }

  if (state.winner !== null) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-gold";
    els.turnTitle.textContent = `${playerLabel(state.winner).toUpperCase()} VÔ ĐỊCH!`;
    els.turnSubtitle.textContent = state.winReason;
    return;
  }

  if (isOnlineMode() && !online.isReady()) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    els.turnTitle.textContent = "Đang chờ đủ 2 người chơi...";
    els.turnSubtitle.textContent = "Ghép ngẫu nhiên, tạo phòng hoặc nhập mã phòng để bắt đầu.";
    return;
  }

  if (state.roundResult !== null) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-gold";
    els.turnTitle.textContent = `Kết thúc Ván ${state.roundResult.roundNumber}`;
    els.turnSubtitle.textContent = "Xem tổng kết điểm và bấm Sang ván tiếp theo.";
    return;
  }

  if (botThinking) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-ping";
    els.turnTitle.textContent = "Bot đang tính bài...";
    els.turnSubtitle.textContent = "Đang cân nhắc số lượt ăn và năng lực lá lẻ.";
    return;
  }

  if (gameMode === "pvp" && !pvpRevealed) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    els.turnTitle.textContent = `Chuyển máy cho Người ${actor}`;
    els.turnSubtitle.textContent = `Bấm "Mở bài Người ${actor}" để xem bài và ra quân.`;
    return;
  }

  const isMyTurn = canHumanAct();
  els.turnDot.className = `w-3 h-3 rounded-full ${isMyTurn ? "bg-emerald-400" : "bg-sky-400"} animate-pulse`;
  if (state.pending?.type === "fox_swap") {
    els.turnTitle.textContent = `Cáo (3): ${playerLabel(actor)} chọn đổi Sắc lệnh`;
    els.turnSubtitle.textContent = "Chọn 1 lá trên tay để đổi làm Sắc lệnh mới, hoặc bấm Giữ nguyên.";
  } else if (state.pending?.type === "woodcutter_discard") {
    els.turnTitle.textContent = `Tiều phu (5): ${playerLabel(actor)} úp 1 lá`;
    els.turnSubtitle.textContent = "Bạn vừa rút 1 lá — hãy chọn 1 lá trên tay để úp xuống đáy bộ bài.";
  } else {
    const phaseText = state.trick.leadCard === null ? "dẫn bài" : "đáp bài";
    els.turnTitle.textContent = `Lượt ${state.trickNumber}: ${playerLabel(actor)} ${phaseText}`;
    els.turnSubtitle.textContent = state.trick.leadCard?.rank === 11
      ? "Quân vương (11): Nếu có cùng chất, buộc phải đánh lá 1 hoặc lá lớn nhất của chất đó!"
      : state.trick.leadCard
        ? `Phải theo chất ${SUITS[state.trick.leadCard.suit]?.symbol || ""} nếu trên tay có.`
        : "Chạm hoặc vuốt một lá lên để dẫn lượt.";
  }
}

function renderArena() {
  const { self, opp } = getPerspective();
  const canAct = canHumanAct();

  els.selfNameLabel.textContent = playerLabel(self).toUpperCase();
  els.oppNameLabel.textContent = playerLabel(opp).toUpperCase();
  els.selfScore.textContent = String(state.scores[self]);
  els.oppScore.textContent = String(state.scores[opp]);
  els.selfTricks.textContent = String(state.tricksWon[self]);
  els.oppTricks.textContent = String(state.tricksWon[opp]);
  els.selfTreasure.textContent = String(state.roundTreasure[self]);
  els.oppTreasure.textContent = String(state.roundTreasure[opp]);

  const decSuit = SUITS[state.decree.suit];
  els.decreeInfo.innerHTML = `<span style="color:${decSuit.color === '#dc2626' ? '#fb7185' : '#fde047'}">${cardName(state.decree)} (${decSuit.name})</span>`;
  els.deckCount.textContent = String(state.deck.length);
  els.leaderBadge.textContent = playerLabel(state.trick.leader);
  els.trickStatusNote.textContent = state.trick.leadCard
    ? `Chất dẫn: ${SUITS[state.trick.leadCard.suit]?.name}`
    : "Chờ lá dẫn";

  // Opponent hand (face down)
  els.oppHandTitle.textContent = `Bài của ${playerLabel(opp)}`;
  els.oppHandCount.textContent = `${state.hands[opp].length} lá`;
  els.oppHandRow.innerHTML = state.hands[opp]
    .map((c) => renderCardHtml(c, { size: "sm", faceDown: true }))
    .join("") || `<span class="text-xs text-dark-on-surface-variant italic">Hết bài</span>`;

  // Decree card
  els.decreeSlot.innerHTML = renderCardHtml(state.decree, { size: "md", badge: "Chủ" });

  // Center Trick Cards (show current trick, or briefly show last trick if neither has played yet in current trick)
  const showLastTrick = state.trick.leadCard === null && state.trick.followCard === null && state.lastTrick !== null;
  if (showLastTrick) {
    const lt = state.lastTrick;
    const follower = lt.leader === 1 ? 2 : 1;
    els.leadSlotLabel.textContent = `${playerLabel(lt.leader)} (Dẫn)`;
    els.followSlotLabel.textContent = `${playerLabel(follower)} (Đáp)`;
    els.leadSlot.innerHTML = renderCardHtml(lt.lead, { size: "md", badge: ODD_POWER_LABELS[lt.lead.rank] || "" });
    els.followSlot.innerHTML = renderCardHtml(lt.follow, { size: "md", badge: ODD_POWER_LABELS[lt.follow.rank] || "" });
  } else {
    const follower = state.trick.leader === 1 ? 2 : 1;
    els.leadSlotLabel.textContent = `${playerLabel(state.trick.leader)} (Dẫn)`;
    els.followSlotLabel.textContent = `${playerLabel(follower)} (Đáp)`;
    els.leadSlot.innerHTML = state.trick.leadCard
      ? renderCardHtml(state.trick.leadCard, { size: "md", badge: ODD_POWER_LABELS[state.trick.leadCard.rank] || "" })
      : `<span class="text-[11px] text-dark-on-surface-variant">Trống</span>`;
    els.followSlot.innerHTML = state.trick.followCard
      ? renderCardHtml(state.trick.followCard, { size: "md", badge: ODD_POWER_LABELS[state.trick.followCard.rank] || "" })
      : `<span class="text-[11px] text-dark-on-surface-variant">Trống</span>`;
  }

  // Pending Special Box
  if (state.pending && canAct) {
    els.pendingBox.hidden = false;
    if (state.pending.type === "fox_swap") {
      els.pendingTitle.textContent = "Hiệu ứng Cáo (3): Đổi lá Sắc lệnh?";
      els.pendingDesc.textContent = "Bấm 1 lá trên tay để đưa lên làm lá Sắc lệnh mới (lá cũ sẽ về tay bạn), hoặc bấm Giữ nguyên.";
      els.skipFoxBtn.hidden = false;
    } else {
      els.pendingTitle.textContent = "Hiệu ứng Tiều phu (5): Úp 1 lá xuống đáy bộ bài";
      els.pendingDesc.textContent = "Bấm chọn 1 lá trên tay bạn để úp xuống đáy bộ bài.";
      els.skipFoxBtn.hidden = true;
    }
  } else {
    els.pendingBox.hidden = true;
    els.skipFoxBtn.hidden = true;
  }

  // Round Summary Box
  if (state.roundResult) {
    const rr = state.roundResult;
    els.roundSummaryBox.hidden = false;
    els.roundSummaryTitle.textContent = state.winner !== null
      ? `Ván ${rr.roundNumber} kết thúc — ${playerLabel(state.winner)} vô địch!`
      : `Tổng kết Ván ${rr.roundNumber}`;
    els.nextRoundBtn.hidden = state.winner !== null;
    els.roundSummaryBody.innerHTML = `
      <div class="p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/35 space-y-1">
        <div class="font-bold text-emerald-300">${playerLabel(1)}</div>
        <div>Ăn <strong>${rr.t1}</strong> lượt → ${rr.info1.label}</div>
        <div>Kho báu (7): +${rr.tr1}đ → <strong class="text-gold">Tổng +${rr.p1Total}đ</strong> (${state.scores[1]}/21đ)</div>
      </div>
      <div class="p-3 rounded-xl bg-amber-500/10 border border-amber-400/35 space-y-1">
        <div class="font-bold text-amber-300">${playerLabel(2)}</div>
        <div>Ăn <strong>${rr.t2}</strong> lượt → ${rr.info2.label}</div>
        <div>Kho báu (7): +${rr.tr2}đ → <strong class="text-gold">Tổng +${rr.p2Total}đ</strong> (${state.scores[2]}/21đ)</div>
      </div>
    `;
  } else {
    els.roundSummaryBox.hidden = true;
  }

  // Self Hand
  const hideSelf = gameMode === "pvp" && !pvpRevealed && state.winner === null && state.roundResult === null;
  const legalIds = canAct ? new Set(getPlayableCardIds(state, self)) : new Set();

  els.selfHandTitle.textContent = `BÀI CỦA ${playerLabel(self).toUpperCase()}`;
  els.selfHandCount.textContent = `${state.hands[self].length} lá`;
  els.selfHandRow.innerHTML = state.hands[self]
    .map((c) => {
      const playable = !hideSelf && canAct && legalIds.has(c.id);
      const disabled = hideSelf || !canAct || !legalIds.has(c.id);
      return `
        <button type="button" class="fox-hand-btn" data-card-id="${c.id}" ${disabled ? "disabled" : ""}>
          ${renderCardHtml(c, {
            size: "md",
            faceDown: hideSelf,
            playable,
            disabled: !hideSelf && canAct && !legalIds.has(c.id),
            badge: hideSelf ? "" : (ODD_POWER_LABELS[c.rank] || ""),
          })}
        </button>
      `;
    })
    .join("") || `<span class="text-xs text-dark-on-surface-variant italic">Hết bài</span>`;

  els.selfHandRow.querySelectorAll(".fox-hand-btn:not([disabled])").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!canHumanAct()) return;
      const cardId = Number(btn.dataset.cardId);
      if (state.pending?.type === "fox_swap") {
        commitState(resolveFoxSwap(state, self, cardId));
      } else if (state.pending?.type === "woodcutter_discard") {
        commitState(resolveWoodcutterDiscard(state, self, cardId));
      } else {
        commitState(playCard(state, self, cardId));
      }
    });
  });
}

function renderLogs() {
  els.logCountBadge.textContent = String(state.logs.length);
  els.trickLogList.innerHTML = state.logs
    .map((entry) => {
      const actor = playerLabel(entry.player);
      const badgeCls =
        entry.player === 1
          ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/40"
          : entry.player === 2
            ? "bg-amber-500/20 text-amber-300 border-amber-400/40"
            : "bg-gold/20 text-gold border-gold/40";
      return `
        <div class="px-3 py-2 rounded-xl bg-dark-surface-container-low border border-gold/15 flex items-start gap-2">
          <span class="px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${badgeCls}">${actor}</span>
          <span class="text-dark-on-surface leading-snug">${entry.text}</span>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderStatus();
  renderArena();
  renderLogs();
}

function resetGame(newMode = gameMode) {
  clearBotTimer();
  gameMode = newMode;
  pvpRevealed = false;
  state = createInitialState(newMode === "online" ? "pvp" : newMode);
  renderAll();
  if (online.isActive() && online.isReady()) {
    online.pushState(state);
  }
}

els.modeBotBtn.addEventListener("click", () => {
  online.hide();
  resetGame("bot");
});
els.modePvpBtn.addEventListener("click", () => {
  online.hide();
  resetGame("pvp");
});
els.modeOnlineBtn.addEventListener("click", () => {
  clearBotTimer();
  gameMode = "online";
  state = createInitialState("pvp");
  online.show();
  renderAll();
});
els.resetBtn.addEventListener("click", () => {
  if (online.isActive()) {
    const room = online.getRoom();
    if (room && (room.phase === "playing" || room.phase === "finished")) {
      online.requestRematch();
    }
    return;
  }
  resetGame(gameMode);
});
els.privacyToggleBtn.addEventListener("click", () => {
  pvpRevealed = !pvpRevealed;
  renderAll();
});
els.skipFoxBtn.addEventListener("click", () => {
  if (!canHumanAct() || state.pending?.type !== "fox_swap") return;
  const { self } = getPerspective();
  commitState(resolveFoxSwap(state, self, null));
});
els.nextRoundBtn.addEventListener("click", () => {
  if (!state.roundResult || state.winner !== null) return;
  if (isOnlineMode() && !online.isReady()) return;
  commitState(startNextRound(state));
});

els.rulesBtn.addEventListener("click", () => {
  els.rulesModal.hidden = false;
});
els.closeRulesBtn.addEventListener("click", () => {
  els.rulesModal.hidden = true;
});
els.closeRulesFooterBtn.addEventListener("click", () => {
  els.rulesModal.hidden = true;
});
els.rulesModal.addEventListener("click", (e) => {
  if (e.target === els.rulesModal) els.rulesModal.hidden = true;
});

async function init() {
  if (online.autoJoinFromUrl()) {
    gameMode = "online";
  }
  renderAll();
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (els.userName) els.userName.textContent = me.username;
    if (els.balance) els.balance.textContent = formatCoins(me.balance);
    if (els.adminLink) els.adminLink.hidden = me.role !== "admin";
  } catch {
    // Allow offline local play
  }
}

init();
