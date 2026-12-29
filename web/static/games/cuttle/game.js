import { mountCardTable, throwToButton } from "/shared/card-table-motion.js";
import { formatCoins, logout, requireSession } from "/shared/api.js";
import { renderCardHtml } from "/shared/card-ui.js";
import { createOnlineRoom } from "/shared/online-room.js";
import { chooseBotMove } from "./ai.js";
import {
  canPlayCardAnyWay,
  canScuttle,
  cardName,
  createInitialState,
  discardPendingCard,
  drawCard,
  getPlayerStats,
  getValidBounceTargets,
  getValidJackTargets,
  getValidRoyalTargets,
  isTargetProtected,
  passTurn,
  playHandCard,
  resolveSeven,
} from "./engine.js";

mountCardTable({
  hand: "#selfHandRow", opponents: "#oppHandRow",
  table: "#selfPointField, #selfRoyalField, #oppPointField, #oppRoyalField, #pendingChoices",
  deck: "#drawDeckBtn", edgeScroll: true,
  offer(card, over, up) {
    if (!canHumanAct()) return;
    const button = card.closest("button");
    if (state.pending?.type === "discard") return throwToButton("Bỏ bài")(card, over, up);
    if (state.pending || targetMode) return;
    const id = Number(button.dataset.cardId);
    const { self } = getPerspective();
    const chosen = state.hands[self].find(c => c.id === id);
    if (!chosen) return;
    const target = over.closest("#selfPointField, #selfRoyalField");
    if (target) {
      const points = target === els.selfPointField;
      if (points ? chosen.rank > 10 : ![8, 12, 13].includes(chosen.rank)) return;
      return { label: points ? "Hạ điểm" : "Hạ hoàng gia", target,
        run: () => commitState(playHandCard(state, self, id, { kind: points ? "point" : "royal" })) };
    }
    if (up && selectedCardId !== id) return { label: "Chọn hành động", run: () => button.click() };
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
  turnNumber: document.getElementById("turnNumber"),
  oppNameBadge: document.getElementById("oppNameBadge"),
  oppGlassesTag: document.getElementById("oppGlassesTag"),
  oppQueenTag: document.getElementById("oppQueenTag"),
  oppPoints: document.getElementById("oppPoints"),
  oppTarget: document.getElementById("oppTarget"),
  oppHandRow: document.getElementById("oppHandRow"),
  oppPointCount: document.getElementById("oppPointCount"),
  oppPointField: document.getElementById("oppPointField"),
  oppRoyalCount: document.getElementById("oppRoyalCount"),
  oppRoyalField: document.getElementById("oppRoyalField"),
  drawDeckBtn: document.getElementById("drawDeckBtn"),
  drawBtnLabel: document.getElementById("drawBtnLabel"),
  deckCount: document.getElementById("deckCount"),
  scrapViewBtn: document.getElementById("scrapViewBtn"),
  scrapCount: document.getElementById("scrapCount"),
  centerStatusBox: document.getElementById("centerStatusBox"),
  pendingPanel: document.getElementById("pendingPanel"),
  pendingTitle: document.getElementById("pendingTitle"),
  pendingDesc: document.getElementById("pendingDesc"),
  pendingChoices: document.getElementById("pendingChoices"),
  pendingCancelBtn: document.getElementById("pendingCancelBtn"),
  selfPointCount: document.getElementById("selfPointCount"),
  selfPointField: document.getElementById("selfPointField"),
  selfRoyalCount: document.getElementById("selfRoyalCount"),
  selfRoyalField: document.getElementById("selfRoyalField"),
  selfNameBadge: document.getElementById("selfNameBadge"),
  selfQueenTag: document.getElementById("selfQueenTag"),
  selfPoints: document.getElementById("selfPoints"),
  selfTarget: document.getElementById("selfTarget"),
  selfHandRow: document.getElementById("selfHandRow"),
  selectedCardInfo: document.getElementById("selectedCardInfo"),
  cardActionButtons: document.getElementById("cardActionButtons"),
  logCountBadge: document.getElementById("logCountBadge"),
  gameLogList: document.getElementById("gameLogList"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
  scrapModal: document.getElementById("scrapModal"),
  closeScrapBtn: document.getElementById("closeScrapBtn"),
  scrapModalList: document.getElementById("scrapModalList"),
};

if (els.logoutBtn) els.logoutBtn.addEventListener("click", () => logout());

let gameMode = "bot"; // "bot" | "pvp" | "online"
let state = createInitialState("bot");
let selectedCardId = null;
let targetMode = null; // null | { kind: "scuttle" | "two" | "nine" | "jack" | "three", cardId, fromSeven?: boolean }
let pvpRevealed = false;
let botTimer = null;
let botThinking = false;

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "cuttle",
  anchorEl: els.modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    clearBotTimer();
    gameMode = "online";
    selectedCardId = null;
    targetMode = null;
    if (!room.state) {
      state = createInitialState("pvp", online.getFirstSeat());
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged, phaseChanged }) {
    if (room.state && versionChanged) {
      state = room.state;
      selectedCardId = null;
      targetMode = null;
      renderAll();
      if (room.phase === "playing" && state.winner !== null) {
        online.reportFinish(state.winner);
      }
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createInitialState("pvp", online.getFirstSeat());
      selectedCardId = null;
      targetMode = null;
      renderAll();
      online.pushState(state);
    } else if (phaseChanged && room.phase === "setup" && !room.state) {
      state = createInitialState("pvp", online.getFirstSeat());
      selectedCardId = null;
      targetMode = null;
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    selectedCardId = null;
    targetMode = null;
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

function getPerspective() {
  if (isOnlineMode()) {
    const seat = online.getSeat() || 1;
    return { self: seat, opp: seat === 1 ? 2 : 1 };
  }
  if (gameMode === "pvp") {
    const actor = state.pending ? state.pending.player : state.currentPlayer;
    return { self: actor, opp: actor === 1 ? 2 : 1 };
  }
  return { self: 1, opp: 2 };
}

function getActiveActor() {
  if (state.winner !== null) return null;
  if (state.pending) return state.pending.player;
  return state.currentPlayer;
}

function canHumanAct() {
  if (state.winner !== null || botThinking) return false;
  const actor = getActiveActor();
  if (isOnlineMode()) {
    return online.isReady() && actor === online.getSeat();
  }
  if (gameMode === "bot") {
    return actor === 1;
  }
  return pvpRevealed;
}

function playerLabel(p) {
  if (p === 0) return "Hệ thống";
  if (isOnlineMode()) {
    const seat = online.getSeat();
    return p === seat ? `Bạn (P${p})` : `Đối thủ (P${p})`;
  }
  if (gameMode === "bot") {
    return p === 1 ? "Bạn" : "Bot";
  }
  return `Người ${p}`;
}

function cardDescription(card) {
  if (!card) return "";
  switch (card.rank) {
    case 1: return `${cardName(card)} — Điểm: 1 | Hiệu ứng: Hủy toàn bộ bài Điểm trên sân`;
    case 2: return `${cardName(card)} — Điểm: 2 | Hiệu ứng: Phá 1 lá Hoàng gia`;
    case 3: return `${cardName(card)} — Điểm: 3 | Hiệu ứng: Hồi sinh 1 lá từ Bãi bỏ`;
    case 4: return `${cardName(card)} — Điểm: 4 | Hiệu ứng: Đối thủ bỏ 2 lá`;
    case 5: return `${cardName(card)} — Điểm: 5 | Hiệu ứng: Rút 2 lá`;
    case 6: return `${cardName(card)} — Điểm: 6 | Hiệu ứng: Hủy toàn bộ Hoàng gia`;
    case 7: return `${cardName(card)} — Điểm: 7 | Hiệu ứng: Lật & đánh lá đầu bộ bài`;
    case 8: return `${cardName(card)} — Điểm: 8 | Hoàng gia: Kính soi bài đối thủ`;
    case 9: return `${cardName(card)} — Điểm: 9 | Hiệu ứng: Đẩy 1 lá trên sân về tay`;
    case 10: return `${cardName(card)} — Điểm: 10 (chỉ đánh Điểm hoặc Đè bài)`;
    case 11: return `${cardName(card)} — Hoàng gia: Cướp 1 lá Điểm của đối thủ`;
    case 12: return `${cardName(card)} — Hoàng gia: Khiên bảo vệ các lá khác khỏi 2, 9, J`;
    case 13: return `${cardName(card)} — Hoàng gia: Giảm mốc điểm thắng`;
    default: return cardName(card);
  }
}

function commitState(nextState) {
  state = nextState;
  selectedCardId = null;
  targetMode = null;
  if (gameMode === "pvp") {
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
  if (gameMode !== "bot" || state.winner !== null) return;
  const actor = getActiveActor();
  if (actor !== 2) return;

  botThinking = true;
  renderStatus();

  botTimer = setTimeout(() => {
    botTimer = null;
    botThinking = false;
    if (state.winner !== null) {
      renderAll();
      return;
    }
    const move = chooseBotMove(state, 2);
    if (!move) {
      renderAll();
      return;
    }
    let next = state;
    if (move.type === "draw") next = drawCard(state, 2);
    else if (move.type === "pass") next = passTurn(state, 2);
    else if (move.type === "play") next = playHandCard(state, 2, move.cardId, move.action);
    else if (move.type === "discard") next = discardPendingCard(state, 2, move.cardId);
    else if (move.type === "seven") next = resolveSeven(state, 2, move.action);

    state = next;
    renderAll();
    if (state.winner === null && getActiveActor() === 2) {
      maybeTriggerBot();
    }
  }, 620);
}

function renderStatus() {
  els.modeBotBtn.classList.toggle("active", gameMode === "bot");
  els.modePvpBtn.classList.toggle("active", gameMode === "pvp");
  els.modeOnlineBtn.classList.toggle("active", gameMode === "online");
  els.turnNumber.textContent = String(state.turnNumber);

  const actor = getActiveActor();
  els.privacyToggleBtn.hidden = !(gameMode === "pvp" && state.winner === null);
  if (!els.privacyToggleBtn.hidden) {
    els.privacyToggleBtn.textContent = pvpRevealed ? "Ẩn bài hiện tại" : `Mở bài Người ${actor}`;
  }

  if (state.winner !== null) {
    const winText = state.winner === 0 ? "HÒA!" : `${playerLabel(state.winner).toUpperCase()} THẮNG!`;
    els.turnDot.className = `w-3 h-3 rounded-full ${state.winner === 0 ? "bg-amber-400" : "bg-gold"}`;
    els.turnTitle.textContent = winText;
    els.turnSubtitle.textContent = state.winReason;
    return;
  }

  if (isOnlineMode() && !online.isReady()) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    els.turnTitle.textContent = "Đang chờ đủ 2 người chơi...";
    els.turnSubtitle.textContent = "Ghép ngẫu nhiên, tạo phòng hoặc nhập mã phòng để bắt đầu.";
    return;
  }

  if (botThinking) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-ping";
    els.turnTitle.textContent = "Bot đang suy nghĩ...";
    els.turnSubtitle.textContent = "Đang phân tích nước đi Cuttle.";
    return;
  }

  if (gameMode === "pvp" && !pvpRevealed) {
    els.turnDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    els.turnTitle.textContent = `Chuyển máy cho Người ${actor}`;
    els.turnSubtitle.textContent = state.pending?.type === "discard"
      ? `Người ${actor} cần bỏ ${state.pending.remaining} lá. Bấm "Mở bài Người ${actor}" để thực hiện.`
      : `Bấm "Mở bài Người ${actor}" để xem bài và thực hiện lượt.`;
    return;
  }

  const isMyTurn = canHumanAct();
  els.turnDot.className = `w-3 h-3 rounded-full ${isMyTurn ? "bg-emerald-400" : "bg-sky-400"} animate-pulse`;
  if (state.pending?.type === "discard") {
    els.turnTitle.textContent = `${playerLabel(actor)} phải bỏ ${state.pending.remaining} lá`;
    els.turnSubtitle.textContent = isMyTurn ? "Bấm trực tiếp vào lá bài trên tay để bỏ vào Bãi bỏ." : "Đang chờ đối thủ bỏ bài.";
  } else if (state.pending?.type === "seven") {
    els.turnTitle.textContent = `${playerLabel(actor)} đang xử lý lá lật từ bộ bài (7)`;
    els.turnSubtitle.textContent = isMyTurn ? "Chọn cách đánh lá vừa lật bên dưới." : "Đang chờ đối thủ xử lý lá 7.";
  } else {
    els.turnTitle.textContent = isMyTurn ? `Lượt của ${playerLabel(actor)}` : `Lượt của ${playerLabel(actor)}`;
    els.turnSubtitle.textContent = isMyTurn ? "Rút 1 lá hoặc chọn 1 lá trên tay để đánh." : "Vui lòng chờ đối thủ đi.";
  }
}

function renderFieldsAndHands() {
  const { self, opp } = getPerspective();
  const selfStats = getPlayerStats(state, self);
  const oppStats = getPlayerStats(state, opp);
  const canAct = canHumanAct();

  els.selfNameBadge.textContent = playerLabel(self);
  els.oppNameBadge.textContent = playerLabel(opp);
  els.selfPoints.textContent = String(selfStats.points);
  els.selfTarget.textContent = String(selfStats.target);
  els.oppPoints.textContent = String(oppStats.points);
  els.oppTarget.textContent = String(oppStats.target);
  els.selfQueenTag.hidden = !selfStats.hasQueen;
  els.oppQueenTag.hidden = !oppStats.hasQueen;
  els.oppGlassesTag.hidden = !selfStats.hasGlasses;

  els.deckCount.textContent = String(state.deck.length);
  els.scrapCount.textContent = String(state.scrap.length);
  els.drawBtnLabel.textContent = state.deck.length > 0 ? "Rút 1 lá" : "Qua lượt";
  els.drawDeckBtn.disabled = !canAct || state.pending !== null || targetMode !== null;

  // Opponent Hand
  const showOppCards = selfStats.hasGlasses && (gameMode !== "pvp" || pvpRevealed);
  els.oppHandRow.innerHTML = state.hands[opp]
    .map((c) => renderCardHtml(c, { size: "sm", faceDown: !showOppCards }))
    .join("") || `<span class="text-xs text-dark-on-surface-variant italic">Hết bài trên tay</span>`;

  // Render Point Fields
  renderPointField(els.oppPointField, els.oppPointCount, opp, canAct);
  renderPointField(els.selfPointField, els.selfPointCount, self, canAct);

  // Render Royal Fields
  renderRoyalField(els.oppRoyalField, els.oppRoyalCount, opp, canAct);
  renderRoyalField(els.selfRoyalField, els.selfRoyalCount, self, canAct);

  // Render Self Hand
  const hideSelfHand = gameMode === "pvp" && !pvpRevealed && state.winner === null;
  const selfHand = state.hands[self];
  if (selfHand.length === 0) {
    els.selfHandRow.innerHTML = `<span class="text-xs text-dark-on-surface-variant italic">Không còn lá nào trên tay</span>`;
  } else {
    els.selfHandRow.innerHTML = selfHand
      .map((card) => {
        const isSelected = selectedCardId === card.id;
        const isDiscardMode = canAct && state.pending?.type === "discard";
        return `
          <button type="button" class="hand-card-btn shrink-0" data-card-id="${card.id}" ${hideSelfHand ? "disabled" : ""}>
            ${renderCardHtml(card, {
              size: "md",
              faceDown: hideSelfHand,
              selected: isSelected,
              playable: (canAct && !state.pending && !targetMode) || isDiscardMode,
            })}
          </button>
        `;
      })
      .join("");

    els.selfHandRow.querySelectorAll(".hand-card-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!canHumanAct()) return;
        const cardId = Number(btn.dataset.cardId);
        if (state.pending?.type === "discard") {
          commitState(discardPendingCard(state, self, cardId));
          return;
        }
        if (state.pending) return;
        targetMode = null;
        selectedCardId = selectedCardId === cardId ? null : cardId;
        renderAll();
      });
    });
  }
}

function renderPointField(container, countEl, owner, canAct) {
  const { self, opp } = getPerspective();
  const items = state.fields[owner].points;
  countEl.textContent = `${items.length} lá`;
  if (items.length === 0) {
    container.innerHTML = `<span class="text-[11px] text-dark-on-surface-variant/70 italic">Trống</span>`;
    return;
  }

  const handCard = selectedCardId !== null
    ? state.hands[self].find((c) => c.id === selectedCardId)
    : state.pending?.type === "seven"
      ? state.pending.card
      : null;

  container.innerHTML = items
    .map((item, idx) => {
      const protectedByQ = isTargetProtected(state, owner, "point", idx);
      let isTargetable = false;
      let targetRole = "";

      if (canAct && targetMode) {
        if (targetMode.kind === "scuttle" && owner === opp && handCard && canScuttle(handCard, item.card)) {
          isTargetable = true;
          targetRole = "scuttle";
        } else if (targetMode.kind === "jack" && owner === opp && !protectedByQ) {
          isTargetable = true;
          targetRole = "jack";
        } else if (targetMode.kind === "nine" && !protectedByQ) {
          isTargetable = true;
          targetRole = "point";
        }
      }

      const jacksHtml = item.jacks.length > 0
        ? `<div class="jack-stack">${item.jacks
            .map((j, jIdx) => {
              const isTop = jIdx === item.jacks.length - 1;
              const jackTargetable = canAct && isTop && (targetMode?.kind === "two" || targetMode?.kind === "nine") && !isTargetProtected(state, owner, "jack", idx);
              return `<button type="button" class="jack-chip px-1.5 py-0.5 rounded bg-amber-500/25 border ${jackTargetable ? "border-gold ring-2 ring-gold cursor-pointer" : "border-gold/40"} font-mono text-[10px] font-bold text-gold" data-owner="${owner}" data-index="${idx}" data-zone="jack" ${jackTargetable ? "" : "disabled"}>J:${cardName(j.card)}</button>`;
            })
            .join("")}</div>`
        : "";

      return `
        <div class="card-wrap ${isTargetable ? "target-highlight" : ""} ${protectedByQ ? "protected-card" : ""}">
          <button type="button" class="point-field-btn" data-owner="${owner}" data-index="${idx}" data-role="${targetRole}" ${isTargetable ? "" : "disabled"}>
            ${renderCardHtml(item.card, {
              size: "sm",
              badge: `${item.card.rank}đ`,
              playable: isTargetable,
            })}
          </button>
          ${jacksHtml}
        </div>
      `;
    })
    .join("");

  container.querySelectorAll(".point-field-btn:not([disabled])").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.index);
      const role = btn.dataset.role;
      handleTargetPick({ owner: Number(btn.dataset.owner), zone: role === "jack" ? "point" : role, index: idx });
    });
  });

  container.querySelectorAll(".jack-chip:not([disabled])").forEach((btn) => {
    btn.addEventListener("click", () => {
      handleTargetPick({ owner: Number(btn.dataset.owner), zone: "jack", index: Number(btn.dataset.index) });
    });
  });
}

function renderRoyalField(container, countEl, owner, canAct) {
  const royals = state.fields[owner].royals;
  countEl.textContent = `${royals.length} lá`;
  if (royals.length === 0) {
    container.innerHTML = `<span class="text-[11px] text-dark-on-surface-variant/70 italic">Trống</span>`;
    return;
  }

  container.innerHTML = royals
    .map((card, idx) => {
      const protectedByQ = isTargetProtected(state, owner, "royal", idx);
      const isTargetable = canAct && (targetMode?.kind === "two" || targetMode?.kind === "nine") && !protectedByQ;
      const badge = card.rank === 8 ? "Kính" : card.rank === 12 ? "Khiên" : card.rank === 13 ? "Vua" : "";
      return `
        <div class="card-wrap ${isTargetable ? "target-highlight" : ""} ${protectedByQ ? "protected-card" : ""}">
          <button type="button" class="royal-field-btn" data-owner="${owner}" data-index="${idx}" ${isTargetable ? "" : "disabled"}>
            ${renderCardHtml(card, { size: "sm", badge, playable: isTargetable })}
          </button>
        </div>
      `;
    })
    .join("");

  container.querySelectorAll(".royal-field-btn:not([disabled])").forEach((btn) => {
    btn.addEventListener("click", () => {
      handleTargetPick({ owner: Number(btn.dataset.owner), zone: "royal", index: Number(btn.dataset.index) });
    });
  });
}

function handleTargetPick(target) {
  if (!targetMode) return;
  const { self } = getPerspective();
  let action = null;
  if (targetMode.kind === "scuttle") {
    action = { kind: "scuttle", targetIndex: target.index };
  } else if (targetMode.kind === "jack") {
    action = { kind: "royal", targetIndex: target.index };
  } else if (targetMode.kind === "two" || targetMode.kind === "nine") {
    action = { kind: "oneoff", target };
  }
  if (!action) return;

  if (targetMode.fromSeven) {
    commitState(resolveSeven(state, self, action));
  } else {
    commitState(playHandCard(state, self, targetMode.cardId, action));
  }
}

function renderPendingAndActionDock() {
  const { self, opp } = getPerspective();
  const canAct = canHumanAct();

  // Pending Panel
  if (state.pending && canAct) {
    els.pendingPanel.hidden = false;
    els.pendingChoices.innerHTML = "";
    els.pendingCancelBtn.hidden = !targetMode;

    if (state.pending.type === "discard") {
      els.pendingTitle.textContent = `Bị ép bỏ ${state.pending.remaining} lá (Hiệu ứng lá 4)`;
      els.pendingDesc.textContent = "Bấm trực tiếp vào các lá trên tay bạn để bỏ vào Bãi bỏ.";
    } else if (state.pending.type === "seven") {
      const card = state.pending.card;
      els.pendingTitle.textContent = `Lá lật từ bộ bài: ${cardName(card)}`;
      els.pendingDesc.textContent = targetMode
        ? "Hãy bấm chọn mục tiêu sáng viền vàng trên sân."
        : cardDescription(card);

      const cardWrap = document.createElement("div");
      cardWrap.className = "mr-2";
      cardWrap.innerHTML = renderCardHtml(card, { size: "sm" });
      els.pendingChoices.appendChild(cardWrap);

      const actions = buildActionsForCard(card, self, opp, true);
      if (actions.length === 0) {
        const scrapBtn = document.createElement("button");
        scrapBtn.type = "button";
        scrapBtn.className = "px-3.5 py-2 rounded-xl text-xs font-bold bg-tai/25 border border-tai/50 text-dark-error";
        scrapBtn.textContent = "Bỏ vào Bãi bỏ (không đánh được)";
        scrapBtn.addEventListener("click", () => commitState(resolveSeven(state, self, { kind: "scrap" })));
        els.pendingChoices.appendChild(scrapBtn);
      } else {
        actions.forEach((act) => els.pendingChoices.appendChild(act));
      }
    }
  } else if (targetMode?.kind === "three") {
    els.pendingPanel.hidden = false;
    els.pendingCancelBtn.hidden = false;
    els.pendingTitle.textContent = "Chọn 1 lá từ Bãi bỏ để hồi sinh (Hiệu ứng lá 3)";
    els.pendingDesc.textContent = "Lá được chọn sẽ trở về tay bạn.";
    els.pendingChoices.innerHTML = state.scrap
      .map(
        (c) => `
        <button type="button" class="revive-choice-btn" data-scrap-id="${c.id}">
          ${renderCardHtml(c, { size: "sm", playable: true })}
        </button>
      `
      )
      .join("");
    els.pendingChoices.querySelectorAll(".revive-choice-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const scrapCardId = Number(btn.dataset.scrapId);
        if (targetMode.fromSeven) {
          commitState(resolveSeven(state, self, { kind: "oneoff", scrapCardId }));
        } else {
          commitState(playHandCard(state, self, targetMode.cardId, { kind: "oneoff", scrapCardId }));
        }
      });
    });
  } else {
    els.pendingPanel.hidden = true;
    els.pendingCancelBtn.hidden = true;
  }

  // Action Dock for selected card in hand
  els.cardActionButtons.innerHTML = "";
  if (!canAct || state.pending) {
    els.selectedCardInfo.textContent = state.pending
      ? "Hoàn tất hiệu ứng đang chờ trước khi chọn lá khác."
      : "Chưa đến lượt thao tác.";
    return;
  }

  if (targetMode && targetMode.kind !== "three") {
    els.selectedCardInfo.innerHTML = `<span class="text-gold font-bold">Đang chọn mục tiêu trên sân...</span> Bấm vào lá có viền sáng.`;
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "px-3.5 py-2 rounded-xl text-xs font-bold bg-dark-surface-container border border-gold/35 text-dark-on-surface";
    cancelBtn.textContent = "Hủy chọn mục tiêu";
    cancelBtn.addEventListener("click", () => {
      targetMode = null;
      renderAll();
    });
    els.cardActionButtons.appendChild(cancelBtn);
    return;
  }

  const card = state.hands[self].find((c) => c.id === selectedCardId);
  if (!card) {
    els.selectedCardInfo.textContent = "Kéo lá vào ô điểm hoặc ô hoàng gia của bạn. Chạm lá để xem các cách đánh khác.";
    return;
  }

  els.selectedCardInfo.innerHTML = `<strong class="text-gold">${cardDescription(card)}</strong>`;
  const buttons = buildActionsForCard(card, self, opp, false);
  buttons.forEach((b) => els.cardActionButtons.appendChild(b));
}

function buildActionsForCard(card, self, opp, fromSeven) {
  const btns = [];
  const commitOrSeven = (action) => {
    if (fromSeven) commitState(resolveSeven(state, self, action));
    else commitState(playHandCard(state, self, card.id, action));
  };

  // Point play (A..10)
  if (card.rank <= 10) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "felt-btn px-3.5 py-2 rounded-xl text-xs";
    b.textContent = `Hạ lấy ${card.rank} điểm`;
    b.addEventListener("click", () => commitOrSeven({ kind: "point" }));
    btns.push(b);

    const scuttleTargets = state.fields[opp].points.filter((item) => canScuttle(card, item.card));
    if (scuttleTargets.length > 0) {
      const sb = document.createElement("button");
      sb.type = "button";
      sb.className = "px-3.5 py-2 rounded-xl text-xs font-bold bg-tai/25 border border-tai/55 text-dark-error hover:bg-tai/35";
      sb.textContent = `Đè bài (${scuttleTargets.length} mục tiêu)`;
      sb.addEventListener("click", () => {
        targetMode = { kind: "scuttle", cardId: card.id, fromSeven };
        renderAll();
      });
      btns.push(sb);
    }
  }

  // One-Offs
  if (card.rank === 1 || card.rank === 4 || card.rank === 5 || card.rank === 6 || card.rank === 7) {
    const labels = {
      1: "Hiệu ứng A: Hủy hết Điểm",
      4: "Hiệu ứng 4: Đối thủ bỏ 2 lá",
      5: "Hiệu ứng 5: Rút 2 lá",
      6: "Hiệu ứng 6: Hủy hết Hoàng gia",
      7: "Hiệu ứng 7: Lật đỉnh bộ bài",
    };
    const disabled =
      (card.rank === 5 && state.deck.length === 0) ||
      (card.rank === 7 && state.deck.length === 0);
    if (!disabled) {
      const ob = document.createElement("button");
      ob.type = "button";
      ob.className = "gold-btn px-3.5 py-2 rounded-xl text-xs";
      ob.textContent = labels[card.rank];
      ob.addEventListener("click", () => commitOrSeven({ kind: "oneoff" }));
      btns.push(ob);
    }
  }

  if (card.rank === 2 && getValidRoyalTargets(state, true).length > 0) {
    const b2 = document.createElement("button");
    b2.type = "button";
    b2.className = "gold-btn px-3.5 py-2 rounded-xl text-xs";
    b2.textContent = "Hiệu ứng 2: Phá 1 Hoàng gia";
    b2.addEventListener("click", () => {
      targetMode = { kind: "two", cardId: card.id, fromSeven };
      renderAll();
    });
    btns.push(b2);
  }

  if (card.rank === 3 && state.scrap.length > 0) {
    const b3 = document.createElement("button");
    b3.type = "button";
    b3.className = "gold-btn px-3.5 py-2 rounded-xl text-xs";
    b3.textContent = "Hiệu ứng 3: Hồi sinh từ Bãi bỏ";
    b3.addEventListener("click", () => {
      targetMode = { kind: "three", cardId: card.id, fromSeven };
      renderAll();
    });
    btns.push(b3);
  }

  if (card.rank === 9 && getValidBounceTargets(state).length > 0) {
    const b9 = document.createElement("button");
    b9.type = "button";
    b9.className = "gold-btn px-3.5 py-2 rounded-xl text-xs";
    b9.textContent = "Hiệu ứng 9: Đẩy 1 lá về tay";
    b9.addEventListener("click", () => {
      targetMode = { kind: "nine", cardId: card.id, fromSeven };
      renderAll();
    });
    btns.push(b9);
  }

  // Royals
  if (card.rank === 8 || card.rank === 12 || card.rank === 13) {
    const roleLabel = card.rank === 8 ? "Hạ 8 (Kính soi bài)" : card.rank === 12 ? "Hạ Q (Khiên bảo vệ)" : "Hạ K (Giảm mốc thắng)";
    const rb = document.createElement("button");
    rb.type = "button";
    rb.className = "gold-btn px-3.5 py-2 rounded-xl text-xs";
    rb.textContent = roleLabel;
    rb.addEventListener("click", () => commitOrSeven({ kind: "royal" }));
    btns.push(rb);
  }

  if (card.rank === 11 && getValidJackTargets(state, self).length > 0) {
    const jb = document.createElement("button");
    jb.type = "button";
    jb.className = "gold-btn px-3.5 py-2 rounded-xl text-xs";
    jb.textContent = "Hạ J: Cướp 1 lá Điểm";
    jb.addEventListener("click", () => {
      targetMode = { kind: "jack", cardId: card.id, fromSeven };
      renderAll();
    });
    btns.push(jb);
  }

  return btns;
}

function renderLogs() {
  els.logCountBadge.textContent = String(state.logs.length);
  els.gameLogList.innerHTML = state.logs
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
  renderFieldsAndHands();
  renderPendingAndActionDock();
  renderLogs();
  els.centerStatusBox.textContent = targetMode
    ? "Đang chờ chọn mục tiêu trên sân (hoặc bấm Hủy)."
    : state.deck.length === 0
      ? "Bộ bài đã hết — có thể bấm Qua lượt nếu không đánh bài."
      : `Bộ bài chung còn ${state.deck.length} lá.`;
}

function resetGame(newMode = gameMode) {
  clearBotTimer();
  gameMode = newMode;
  selectedCardId = null;
  targetMode = null;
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
  selectedCardId = null;
  targetMode = null;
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
  selectedCardId = null;
  targetMode = null;
  renderAll();
});
els.drawDeckBtn.addEventListener("click", () => {
  if (!canHumanAct() || state.pending || targetMode) return;
  const { self } = getPerspective();
  if (state.deck.length > 0) commitState(drawCard(state, self));
  else commitState(passTurn(state, self));
});
els.pendingCancelBtn.addEventListener("click", () => {
  targetMode = null;
  renderAll();
});

els.scrapViewBtn.addEventListener("click", () => {
  els.scrapModalList.innerHTML = state.scrap.length
    ? state.scrap.map((c) => renderCardHtml(c, { size: "sm" })).join("")
    : `<span class="text-xs text-dark-on-surface-variant">Bãi bỏ hiện đang trống.</span>`;
  els.scrapModal.hidden = false;
});
els.closeScrapBtn.addEventListener("click", () => {
  els.scrapModal.hidden = true;
});
els.scrapModal.addEventListener("click", (e) => {
  if (e.target === els.scrapModal) els.scrapModal.hidden = true;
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
    // Allow local play if offline
  }
}

init();
