import { mountCardTable, throwToButton } from "/shared/card-table-motion.js";
import { formatCoins, logout, requireSession } from "/shared/api.js";
import { renderCardHtml } from "/shared/card-ui.js";
import { createOnlineRoom } from "/shared/online-room.js";
import {
  ACTION_META,
  ROLES,
  chooseInfluenceToLose,
  commitExchange,
  createCoupState,
  getActiveDecisionPlayerId,
  getAliveOpponentsClockwise,
  getAllowedActions,
  getAllowedBlockRoles,
  getPlayer,
  isAlive,
  performAction,
  respondBlock,
  respondBlockChallenge,
  respondChallenge,
} from "./engine.js";
import { chooseBotDecision } from "./ai.js";

mountCardTable({
  hand: "#myCardsRow, #exchangeCardsRow, #loseCardsRow", opponents: "#playersGrid",
  offer(card, over, up) {
    if (card.closest("#exchangeCardsRow")) return throwToButton("Chọn lá giữ lại")(card, over, up);
    if (card.closest("#loseCardsRow")) return throwToButton("Mất ảnh hưởng")(card, over, up);
  },
});

const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");

const modeBotBtn = document.getElementById("modeBotBtn");
const modePvpBtn = document.getElementById("modePvpBtn");
const modeOnlineBtn = document.getElementById("modeOnlineBtn");
const playerCountWrap = document.getElementById("playerCountWrap");
const resetBtn = document.getElementById("resetBtn");
const rulesBtn = document.getElementById("rulesBtn");
const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const turnDotEl = document.getElementById("turnDot");
const turnTitleEl = document.getElementById("turnTitle");
const turnSubtitleEl = document.getElementById("turnSubtitle");
const courtDeckBadgeEl = document.getElementById("courtDeckBadge");

const playersGridEl = document.getElementById("playersGrid");
const passVeilEl = document.getElementById("passVeil");
const passVeilTitleEl = document.getElementById("passVeilTitle");
const revealMaskBtn = document.getElementById("revealMaskBtn");

const decisionPanelEl = document.getElementById("decisionPanel");
const decisionHeaderEl = document.getElementById("decisionHeader");
const targetPickerWrapEl = document.getElementById("targetPickerWrap");
const targetButtonsEl = document.getElementById("targetButtons");
const actionButtonsWrapEl = document.getElementById("actionButtonsWrap");
const exchangePanelEl = document.getElementById("exchangePanel");
const exchangeHintEl = document.getElementById("exchangeHint");
const exchangeCardsRowEl = document.getElementById("exchangeCardsRow");
const confirmExchangeBtn = document.getElementById("confirmExchangeBtn");
const losePanelEl = document.getElementById("losePanel");
const loseCardsRowEl = document.getElementById("loseCardsRow");

const myHandPanelEl = document.getElementById("myHandPanel");
const myHandTitleEl = document.getElementById("myHandTitle");
const myCardsRowEl = document.getElementById("myCardsRow");
const logsListEl = document.getElementById("logsList");

if (logoutBtn) logoutBtn.addEventListener("click", () => logout());

let gameMode = "bot"; // "bot" | "pvp" | "online"
let playerCount = 4;
let state = createCoupState({ mode: "bot", playerCount });
let selectedTargetId = null;
let selectedExchangeIds = new Set();
let revealedPvpPlayerId = 1;
let botTimer = null;

function clearBotTimer() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function isOnlineMode() {
  return gameMode === "online" || online.isActive();
}

const online = createOnlineRoom({
  gameId: "coup",
  anchorEl: modeOnlineBtn.closest(".vip-card"),
  onEnterOnline(_seat, room) {
    clearBotTimer();
    gameMode = "online";
    selectedTargetId = null;
    selectedExchangeIds.clear();
    if (!room.state) {
      state = createCoupState({ mode: "pvp", playerCount: 2, firstPlayerId: online.getFirstSeat() });
    }
    renderAll();
  },
  onRoomUpdate(room, seat, { versionChanged, phaseChanged }) {
    if (room.state && versionChanged) {
      state = room.state;
      selectedTargetId = null;
      selectedExchangeIds.clear();
      renderAll();
      if (room.phase === "playing" && state.phase === "game_over") {
        online.reportFinish(state.winnerId || 0);
      }
    } else if (online.isActive() && room.phase === "playing" && !room.state && seat === 1) {
      state = createCoupState({ mode: "pvp", playerCount: 2, firstPlayerId: online.getFirstSeat() });
      selectedTargetId = null;
      selectedExchangeIds.clear();
      renderAll();
      online.pushState(state);
    } else if (phaseChanged && room.phase === "setup" && !room.state) {
      state = createCoupState({ mode: "pvp", playerCount: 2, firstPlayerId: online.getFirstSeat() });
      selectedTargetId = null;
      selectedExchangeIds.clear();
      renderAll();
    } else {
      renderAll();
    }
  },
  onExitOnline() {
    if (gameMode === "online") {
      resetGame("bot");
    }
  },
});

async function syncOnlineIfNeeded() {
  if (isOnlineMode() && online.isReady()) {
    await online.pushState(state);
    if (state.phase === "game_over" && online.isReady()) {
      await online.reportFinish(state.winnerId || 0);
    }
  }
}

function getViewerId() {
  if (isOnlineMode()) return online.getSeat() || 1;
  if (state.mode === "bot") return 1;
  return getActiveDecisionPlayerId(state) || state.currentPlayerId;
}

function scheduleBotIfNeeded() {
  clearBotTimer();
  if (isOnlineMode() || state.mode !== "bot" || state.phase === "game_over") return;

  const activeId = getActiveDecisionPlayerId(state);
  const activePlayer = getPlayer(state, activeId);
  if (!activePlayer || !activePlayer.isBot) return;

  botTimer = setTimeout(() => {
    const decision = chooseBotDecision(state, activeId);
    if (!decision) return;
    if (decision.kind === "action") {
      performAction(state, activeId, decision.actionType, decision.targetId);
    } else if (decision.kind === "challenge") {
      respondChallenge(state, activeId, decision.value);
    } else if (decision.kind === "block") {
      respondBlock(state, activeId, decision.role);
    } else if (decision.kind === "block_challenge") {
      respondBlockChallenge(state, activeId, decision.value);
    } else if (decision.kind === "lose") {
      chooseInfluenceToLose(state, activeId, decision.cardId);
    } else if (decision.kind === "exchange") {
      commitExchange(state, activeId, decision.keepIds);
    }
    renderAll();
    scheduleBotIfNeeded();
  }, 750);
}

function renderAll() {
  modeBotBtn.classList.toggle("active", gameMode === "bot");
  modePvpBtn.classList.toggle("active", gameMode === "pvp");
  modeOnlineBtn.classList.toggle("active", gameMode === "online");
  playerCountWrap.hidden = isOnlineMode();

  document.querySelectorAll(".count-pill").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.count) === playerCount);
  });

  courtDeckBadgeEl.textContent = `Bộ bài Triều đình: ${state.deck.length} lá`;

  const activeId = getActiveDecisionPlayerId(state);
  const activePlayer = getPlayer(state, activeId);
  const viewerId = getViewerId();
  const viewer = getPlayer(state, viewerId);

  // Banner
  if (state.phase === "game_over") {
    const win = getPlayer(state, state.winnerId);
    turnDotEl.className = "w-3 h-3 rounded-full bg-emerald-400";
    turnTitleEl.textContent = `🏆 ${win?.name || "Người thắng"} CHIẾN THẮNG!`;
    turnSubtitleEl.textContent = "Bấm Chơi lại để mở ván mới.";
  } else if (isOnlineMode() && !online.isReady()) {
    turnDotEl.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    turnTitleEl.textContent = "Đang chờ đủ 2 người chơi Online...";
    turnSubtitleEl.textContent = "Tạo mã, nhập mã hoặc ghép ngẫu nhiên.";
  } else {
    const humanTurn = isOnlineMode()
      ? activeId === online.getSeat()
      : !activePlayer?.isBot;
    turnDotEl.className = humanTurn
      ? "w-3 h-3 rounded-full bg-emerald-400 animate-pulse"
      : "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    turnTitleEl.textContent = `Lượt ${state.turnNumber}: ${activePlayer?.name || ""}`;
    if (state.phase === "action") {
      turnSubtitleEl.textContent = activePlayer?.coins >= 10
        ? "Có ≥10 xu — Bắt buộc phải Đảo chính (Coup)!"
        : "Chọn hành động chung hoặc tuyên bố nhân vật.";
    } else if (state.phase === "await_challenge") {
      const act = state.pendingAction;
      turnSubtitleEl.textContent = `${getPlayer(state, act.actorId).name} tuyên bố [${ROLES[act.claimedRole].short}] — Bắt bài hay Cho qua?`;
    } else if (state.phase === "await_block") {
      turnSubtitleEl.textContent = `Có thể dùng nhân vật để Chặn hành động này hoặc Cho qua.`;
    } else if (state.phase === "await_block_challenge") {
      const blk = state.pendingBlock;
      turnSubtitleEl.textContent = `${getPlayer(state, blk.blockerId).name} chặn bằng [${ROLES[blk.blockRole].short}] — Bắt bài chặn hay Cho qua?`;
    } else if (state.phase === "lose_influence") {
      turnSubtitleEl.textContent = `${activePlayer?.name} phải chọn 1 lá ảnh hưởng để lật bỏ.`;
    } else if (state.phase === "exchange_pick") {
      turnSubtitleEl.textContent = `${activePlayer?.name} đang chọn giữ lại bài Ambassador.`;
    }
  }

  // Players grid
  playersGridEl.innerHTML = "";
  for (const p of state.players) {
    const alive = isAlive(p);
    const isCurrent = p.id === state.currentPlayerId && state.phase !== "game_over";
    const isActing = p.id === activeId && state.phase !== "game_over";

    const cardEl = document.createElement("div");
    cardEl.className = [
      "rounded-xl p-3 border transition space-y-2",
      !alive
        ? "opacity-45 border-dark-outline-variant bg-black/20"
        : isActing
        ? "border-gold bg-gold-container/20 shadow-lg"
        : isCurrent
        ? "border-emerald-400/60 bg-black/30"
        : "border-gold/25 bg-black/25",
    ].join(" ");

    const showSecret =
      state.phase === "game_over" ||
      (!isOnlineMode() && state.mode === "bot" && p.id === 1) ||
      (isOnlineMode() && p.id === online.getSeat());

    const cardsHtml = p.cards
      .map((c) => {
        const revealed = c.revealed || showSecret;
        return renderCardHtml(c, {
          size: "sm",
          faceDown: !revealed,
          badge: revealed ? ROLES[c.role].short : "",
          disabled: c.revealed,
        });
      })
      .join("");

    cardEl.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="font-display font-bold text-xs sm:text-sm ${alive ? "text-dark-on-surface" : "line-through text-dark-on-surface-variant"}">
          ${p.name} ${isActing ? "•" : ""}
        </span>
        <span class="px-2 py-0.5 rounded-full bg-gold-container/70 border border-gold/40 font-mono text-[11px] font-bold text-gold">
          ${p.coins} xu
        </span>
      </div>
      <div class="flex items-center gap-2">${cardsHtml}</div>
    `;
    playersGridEl.appendChild(cardEl);
  }

  // Pass & Play Privacy Veil
  const needsVeil =
    !isOnlineMode() &&
    state.mode === "pvp" &&
    state.phase !== "game_over" &&
    activeId !== null &&
    activeId !== revealedPvpPlayerId;

  passVeilEl.hidden = !needsVeil;
  if (needsVeil && activePlayer) {
    passVeilTitleEl.textContent = `Chuyền máy cho ${activePlayer.name}`;
  }

  const canInteract =
    !needsVeil &&
    state.phase !== "game_over" &&
    activeId !== null &&
    (!isOnlineMode() || (online.isReady() && activeId === online.getSeat())) &&
    !activePlayer?.isBot;

  decisionPanelEl.hidden = needsVeil || state.phase === "game_over" || !canInteract;
  myHandPanelEl.hidden = needsVeil || !viewer;

  // Render viewer's secret hand
  if (viewer && !needsVeil) {
    myHandTitleEl.textContent = `Bài bí mật của ${viewer.name} (${viewer.coins} xu)`;
    myCardsRowEl.innerHTML = viewer.cards
      .map((c) =>
        renderCardHtml(c, {
          size: "md",
          badge: ROLES[c.role].short,
          disabled: c.revealed,
        })
      )
      .join("");
  }

  // Decision controls
  targetPickerWrapEl.hidden = true;
  actionButtonsWrapEl.innerHTML = "";
  exchangePanelEl.hidden = true;
  losePanelEl.hidden = true;

  if (canInteract) {
    if (state.phase === "action") {
      decisionHeaderEl.textContent = `${activePlayer.name}: Chọn hành động`;
      const opps = getAliveOpponentsClockwise(state, activeId).map((id) => getPlayer(state, id));
      if (!selectedTargetId || !opps.some((o) => o.id === selectedTargetId)) {
        selectedTargetId = opps[0]?.id ?? null;
      }

      targetPickerWrapEl.hidden = opps.length === 0;
      targetButtonsEl.innerHTML = "";
      opps.forEach((o) => {
        const tBtn = document.createElement("button");
        tBtn.type = "button";
        tBtn.className = [
          "target-pill px-3 py-1 rounded-lg text-xs font-bold border border-gold/30 bg-dark-surface-container transition",
          o.id === selectedTargetId ? "active" : "",
        ].join(" ");
        tBtn.textContent = `${o.name} (${o.coins} xu)`;
        tBtn.addEventListener("click", () => {
          selectedTargetId = o.id;
          renderAll();
        });
        targetButtonsEl.appendChild(tBtn);
      });

      const allowed = getAllowedActions(state, activeId);
      Object.values(ACTION_META).forEach((meta) => {
        const enabled = allowed.includes(meta.key);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.disabled = !enabled;
        btn.className = [
          "px-3 py-2.5 rounded-xl text-xs font-bold border text-left transition",
          meta.key === "coup" || meta.key === "assassinate"
            ? "bg-tai/20 border-tai/50 text-dark-error hover:bg-tai/35"
            : meta.role
            ? "bg-gold-container/40 border-gold/45 text-gold hover:border-gold"
            : "bg-dark-surface-container border-gold/25 text-dark-on-surface hover:border-gold",
          !enabled ? "opacity-35 cursor-not-allowed" : "",
        ].join(" ");
        btn.innerHTML = `
          <div>${meta.label}</div>
          <div class="text-[10px] font-normal opacity-80">${meta.role ? `Cần ${ROLES[meta.role].short} (hoặc nói dối)` : "Không cần vai"}</div>
        `;
        btn.addEventListener("click", () => {
          if (performAction(state, activeId, meta.key, meta.needsTarget ? selectedTargetId : null)) {
            renderAll();
            syncOnlineIfNeeded();
            scheduleBotIfNeeded();
          }
        });
        actionButtonsWrapEl.appendChild(btn);
      });
    } else if (state.phase === "await_challenge") {
      const act = state.pendingAction;
      const actor = getPlayer(state, act.actorId);
      decisionHeaderEl.textContent = `${activePlayer.name}: ${actor.name} tuyên bố [${ROLES[act.claimedRole].short}]!`;
      actionButtonsWrapEl.appendChild(
        makeReactBtn("Bắt bài! (Challenge)", "bg-tai/30 border-tai text-dark-error hover:bg-tai/45", () => {
          respondChallenge(state, activeId, true);
          renderAll();
          syncOnlineIfNeeded();
          scheduleBotIfNeeded();
        })
      );
      actionButtonsWrapEl.appendChild(
        makeReactBtn("Cho qua", "bg-dark-surface-container border-gold/30 text-dark-on-surface hover:border-gold", () => {
          respondChallenge(state, activeId, false);
          renderAll();
          syncOnlineIfNeeded();
          scheduleBotIfNeeded();
        })
      );
    } else if (state.phase === "await_block") {
      const act = state.pendingAction;
      const roles = getAllowedBlockRoles(act.type);
      decisionHeaderEl.textContent = `${activePlayer.name}: Có muốn Chặn hành động này không?`;
      roles.forEach((r) => {
        actionButtonsWrapEl.appendChild(
          makeReactBtn(`Chặn bằng ${ROLES[r].short}`, "bg-gold-container/60 border-gold text-gold hover:brightness-110", () => {
            respondBlock(state, activeId, r);
            renderAll();
            syncOnlineIfNeeded();
            scheduleBotIfNeeded();
          })
        );
      });
      actionButtonsWrapEl.appendChild(
        makeReactBtn("Không chặn (Cho qua)", "bg-dark-surface-container border-gold/30 text-dark-on-surface hover:border-gold", () => {
          respondBlock(state, activeId, null);
          renderAll();
          syncOnlineIfNeeded();
          scheduleBotIfNeeded();
        })
      );
    } else if (state.phase === "await_block_challenge") {
      const blk = state.pendingBlock;
      const blocker = getPlayer(state, blk.blockerId);
      decisionHeaderEl.textContent = `${activePlayer.name}: ${blocker.name} chặn bằng [${ROLES[blk.blockRole].short}]!`;
      actionButtonsWrapEl.appendChild(
        makeReactBtn("Bắt bài chặn!", "bg-tai/30 border-tai text-dark-error hover:bg-tai/45", () => {
          respondBlockChallenge(state, activeId, true);
          renderAll();
          syncOnlineIfNeeded();
          scheduleBotIfNeeded();
        })
      );
      actionButtonsWrapEl.appendChild(
        makeReactBtn("Chấp nhận bị chặn", "bg-dark-surface-container border-gold/30 text-dark-on-surface hover:border-gold", () => {
          respondBlockChallenge(state, activeId, false);
          renderAll();
          syncOnlineIfNeeded();
          scheduleBotIfNeeded();
        })
      );
    } else if (state.phase === "lose_influence") {
      decisionHeaderEl.textContent = `${activePlayer.name}: Chọn 1 lá để mất`;
      losePanelEl.hidden = false;
      loseCardsRowEl.innerHTML = "";
      activePlayer.cards
        .filter((c) => !c.revealed)
        .forEach((c) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "bg-transparent border-0 p-0";
          btn.innerHTML = renderCardHtml(c, { size: "md", playable: true, badge: ROLES[c.role].short });
          btn.addEventListener("click", () => {
            chooseInfluenceToLose(state, activeId, c.id);
            renderAll();
            syncOnlineIfNeeded();
            scheduleBotIfNeeded();
          });
          loseCardsRowEl.appendChild(btn);
        });
    } else if (state.phase === "exchange_pick") {
      const ctx = state.exchangeContext;
      decisionHeaderEl.textContent = `${activePlayer.name}: Đổi bài Ambassador`;
      exchangePanelEl.hidden = false;
      exchangeHintEl.textContent = `Chọn đúng ${ctx.keepCount} lá muốn giữ lại (đã chọn ${selectedExchangeIds.size}/${ctx.keepCount}):`;
      exchangeCardsRowEl.innerHTML = "";
      ctx.pool.forEach((c) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "bg-transparent border-0 p-0";
        btn.innerHTML = renderCardHtml(c, {
          size: "md",
          selected: selectedExchangeIds.has(c.id),
          badge: ROLES[c.role].short,
        });
        btn.addEventListener("click", () => {
          if (selectedExchangeIds.has(c.id)) selectedExchangeIds.delete(c.id);
          else if (selectedExchangeIds.size < ctx.keepCount) selectedExchangeIds.add(c.id);
          renderAll();
        });
        exchangeCardsRowEl.appendChild(btn);
      });
      confirmExchangeBtn.disabled = selectedExchangeIds.size !== ctx.keepCount;
    }
  }

  // Logs
  logsListEl.innerHTML = state.logs
    .map(
      (l) => `
      <div class="px-3 py-2 rounded-xl bg-dark-surface-container border border-gold/15">
        <span class="font-mono text-[10px] text-gold font-bold mr-1.5">[L${l.turn}]</span>
        <span class="text-dark-on-surface">${l.text}</span>
      </div>`
    )
    .join("");
}

function makeReactBtn(label, extraCls, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `px-3.5 py-2.5 rounded-xl text-xs font-bold border transition ${extraCls}`;
  btn.textContent = label;
  btn.addEventListener("click", onClick);
  return btn;
}

function resetGame(nextMode = gameMode, nextCount = playerCount) {
  clearBotTimer();
  gameMode = nextMode;
  playerCount = nextMode === "online" ? 2 : nextCount;
  selectedTargetId = null;
  selectedExchangeIds.clear();
  revealedPvpPlayerId = 1;
  state = createCoupState({
    mode: nextMode === "online" ? "pvp" : nextMode,
    playerCount,
  });
  renderAll();
  syncOnlineIfNeeded();
  scheduleBotIfNeeded();
}

confirmExchangeBtn.addEventListener("click", () => {
  const activeId = getActiveDecisionPlayerId(state);
  if (commitExchange(state, activeId, Array.from(selectedExchangeIds))) {
    selectedExchangeIds.clear();
    renderAll();
    syncOnlineIfNeeded();
    scheduleBotIfNeeded();
  }
});

revealMaskBtn.addEventListener("click", () => {
  revealedPvpPlayerId = getActiveDecisionPlayerId(state) || state.currentPlayerId;
  renderAll();
});

modeBotBtn.addEventListener("click", () => {
  online.hide();
  resetGame("bot", playerCount);
});
modePvpBtn.addEventListener("click", () => {
  online.hide();
  resetGame("pvp", playerCount);
});
modeOnlineBtn.addEventListener("click", () => {
  clearBotTimer();
  gameMode = "online";
  playerCount = 2;
  selectedTargetId = null;
  selectedExchangeIds.clear();
  state = createCoupState({ mode: "pvp", playerCount: 2 });
  online.show();
  renderAll();
});

document.querySelectorAll(".count-pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    const cnt = Number(btn.dataset.count);
    resetGame(gameMode, cnt);
  });
});

resetBtn.addEventListener("click", () => {
  if (online.isActive()) {
    const room = online.getRoom();
    if (room && (room.phase === "playing" || room.phase === "finished")) {
      online.requestRematch();
    }
    return;
  }
  resetGame(gameMode, playerCount);
});

rulesBtn.addEventListener("click", () => (rulesModal.hidden = false));
closeRulesBtn.addEventListener("click", () => (rulesModal.hidden = true));
closeRulesFooterBtn.addEventListener("click", () => (rulesModal.hidden = true));
rulesModal.addEventListener("click", (e) => {
  if (e.target === rulesModal) rulesModal.hidden = true;
});

async function init() {
  if (online.autoJoinFromUrl()) {
    gameMode = "online";
    playerCount = 2;
  }
  renderAll();
  scheduleBotIfNeeded();
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (userNameEl) userNameEl.textContent = me.username;
    if (balanceEl) balanceEl.textContent = formatCoins(me.balance);
    if (adminLinkEl) adminLinkEl.hidden = me.role !== "admin";
  } catch {
    // Allow local UI rendering
  }
}

init();
