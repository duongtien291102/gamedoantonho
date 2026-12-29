import { mountCardTable } from "/shared/card-table-motion.js";
import { formatCoins, logout, requireSession } from "/shared/api.js";
import { SUITS, renderCardHtml } from "/shared/card-ui.js";
import { chooseAiDefend, chooseAiPlay, getHumanHint } from "./ai.js";
import {
  applyDefendDiscard,
  applyPlayCards,
  applyUseSoloJester,
  cardDisplay,
  createInitialState,
  getCardValue,
  getEffectiveEnemyAtk,
  getHandTotalValue,
  isValidPlay,
  previewPlayEffect,
} from "./engine.js";

mountCardTable({
  hand: "#playerHandRow", table: "#playedCardsRow, #bossCardSlot",
  multi: true,
  offer(card, over, up) {
    if (!up || !isHumanTurn()) return;
    return { label: state.phase === "defend" ? "Đỡ đòn" : "Tấn công", run() {
      if (!card.classList.contains("card-svg-selected")) {
        selectedIds.clear();
        card.closest("button").click();
      }
      els.confirmActionBtn.click();
    } };
  },
});

const els = {
  balance: document.getElementById("balance"),
  userName: document.getElementById("userName"),
  adminLink: document.getElementById("adminLink"),
  logoutBtn: document.getElementById("logoutBtn"),

  modeBtns: Array.from(document.querySelectorAll("[data-pcount]")),
  hintBtn: document.getElementById("hintBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  resetBtn: document.getElementById("resetBtn"),

  statusDot: document.getElementById("statusDot"),
  statusTitle: document.getElementById("statusTitle"),
  statusSubtitle: document.getElementById("statusSubtitle"),
  royalsProgress: document.getElementById("royalsProgress"),
  tavernCount: document.getElementById("tavernCount"),
  discardCount: document.getElementById("discardCount"),

  bossCardSlot: document.getElementById("bossCardSlot"),
  castleRemaining: document.getElementById("castleRemaining"),
  bossTitle: document.getElementById("bossTitle"),
  bossImmunity: document.getElementById("bossImmunity"),
  bossAtkDisplay: document.getElementById("bossAtkDisplay"),
  bossShieldDisplay: document.getElementById("bossShieldDisplay"),
  bossHpText: document.getElementById("bossHpText"),
  bossHpBar: document.getElementById("bossHpBar"),
  playedCardsRow: document.getElementById("playedCardsRow"),
  alliesRow: document.getElementById("alliesRow"),

  hintBox: document.getElementById("hintBox"),
  hintText: document.getElementById("hintText"),
  closeHintBtn: document.getElementById("closeHintBtn"),

  handTitle: document.getElementById("handTitle"),
  handTotalBadge: document.getElementById("handTotalBadge"),
  jesterWrap: document.getElementById("jesterWrap"),
  useJesterBtn: document.getElementById("useJesterBtn"),
  jesterCount: document.getElementById("jesterCount"),
  playerHandRow: document.getElementById("playerHandRow"),
  selectionInfo: document.getElementById("selectionInfo"),
  clearSelBtn: document.getElementById("clearSelBtn"),
  confirmActionBtn: document.getElementById("confirmActionBtn"),
  confirmActionLabel: document.getElementById("confirmActionLabel"),

  logCountBadge: document.getElementById("logCountBadge"),
  combatLogList: document.getElementById("combatLogList"),

  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
};

if (els.logoutBtn) els.logoutBtn.addEventListener("click", () => logout());

let playerCount = 1;
let state = createInitialState(playerCount);
let selectedIds = new Set();
let hintCardIds = new Set();
let aiTimer = null;

function clearAiTimer() {
  if (aiTimer) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
}

function isHumanTurn() {
  return state.status === "playing" && state.currentPlayer === 0;
}

function renderStatus() {
  els.royalsProgress.textContent = `${state.defeatedRoyals.length}/12`;
  els.tavernCount.textContent = String(state.tavernDeck.length);
  els.discardCount.textContent = String(state.discardPile.length);

  if (state.status === "won") {
    els.statusDot.className = "w-3 h-3 rounded-full bg-gold";
    els.statusTitle.textContent = "CHIẾN THẮNG HOÀN HẢO! ĐÃ HẠ 12/12 HOÀNG GIA!";
    els.statusSubtitle.textContent = state.endReason;
    return;
  }

  if (state.status === "lost") {
    els.statusDot.className = "w-3 h-3 rounded-full bg-tai";
    els.statusTitle.textContent = "THẤT BẠI — ĐỘI HÌNH BỊ ĐÁNH BẠI!";
    els.statusSubtitle.textContent = state.endReason;
    return;
  }

  const active = state.players[state.currentPlayer];
  if (active.isAI) {
    els.statusDot.className = "w-3 h-3 rounded-full bg-amber-400 animate-pulse";
    els.statusTitle.textContent =
      state.phase === "defend"
        ? `${active.name} đang chọn bài đỡ đòn (${state.pendingDefenseAtk} ATK)...`
        : `Lượt của ${active.name}...`;
    els.statusSubtitle.textContent = "Đồng đội AI đang phối hợp tấn công quân Hoàng gia.";
    return;
  }

  if (state.phase === "defend") {
    els.statusDot.className = "w-3 h-3 rounded-full bg-tai animate-pulse";
    els.statusTitle.textContent = `PHÒNG THỦ! Cần bỏ bài tổng ≥ ${state.pendingDefenseAtk} điểm`;
    els.statusSubtitle.textContent = `Hoàng gia phản công ${state.pendingDefenseAtk} sát thương. Chọn bài để bỏ rồi bấm Chặn đòn.`;
  } else {
    els.statusDot.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse";
    els.statusTitle.textContent = "Lượt của bạn — Ra bài tấn công";
    els.statusSubtitle.textContent =
      "Đánh 1 lá, bộ cùng số (tổng ≤ 10), hoặc A + 1 lá bất kỳ.";
  }
}

function renderBoss() {
  const enemy = state.currentEnemy;
  if (!enemy) {
    els.bossCardSlot.innerHTML = `<div class="w-[76px] h-[108px] rounded-xl border-2 border-gold bg-gold-container/50 grid place-items-center text-3xl">🏆</div>`;
    els.castleRemaining.textContent = "Đã hạ sạch Lâu đài!";
    els.bossTitle.textContent = "TOÀN THẮNG";
    els.bossImmunity.textContent = "12/12 Hoàng gia đã đầu hàng";
    els.bossAtkDisplay.textContent = "0";
    els.bossShieldDisplay.textContent = "0";
    els.bossHpText.textContent = "0 / 0";
    els.bossHpBar.style.width = "0%";
  } else {
    const s = SUITS[enemy.card.suit] || SUITS.spade;
    const rankName =
      enemy.card.rank === 11 ? "J (Kỵ sĩ)" : enemy.card.rank === 12 ? "Q (Hoàng hậu)" : "K (Quốc vương)";
    els.bossCardSlot.innerHTML = renderCardHtml(enemy.card, { size: "lg" });
    els.castleRemaining.textContent = `Còn ${state.castleDeck.length} Hoàng gia phía sau`;
    els.bossTitle.textContent = `${rankName} ${s.name} ${s.symbol}`;
    els.bossImmunity.textContent = enemy.immunityDisabled
      ? "✨ Đã bị Joker phá miễn nhiễm chất!"
      : `🛡️ Miễn nhiễm năng lực chất ${s.symbol} (${s.name})`;

    const effAtk = getEffectiveEnemyAtk(enemy);
    els.bossAtkDisplay.textContent = String(effAtk);
    els.bossShieldDisplay.textContent = String(enemy.shield);
    els.bossHpText.textContent = `${Math.max(0, enemy.hp)} / ${enemy.maxHp}`;
    const pct = Math.max(0, Math.min(100, (enemy.hp / enemy.maxHp) * 100));
    els.bossHpBar.style.width = `${pct}%`;
  }

  if (state.playedAgainstEnemy.length === 0) {
    els.playedCardsRow.innerHTML = `<span class="text-xs text-dark-on-surface-variant">Chưa có lá nào đánh lên quân này.</span>`;
  } else {
    els.playedCardsRow.innerHTML = state.playedAgainstEnemy
      .map((c) => renderCardHtml(c, { size: "sm" }))
      .join("");
  }

  // Allies row for Co-op 2-4P
  if (state.playerCount === 1) {
    els.alliesRow.hidden = true;
  } else {
    els.alliesRow.hidden = false;
    els.alliesRow.innerHTML = state.players
      .slice(1)
      .map((ally) => {
        const isTurn = state.status === "playing" && state.currentPlayer === ally.id;
        return `
          <div class="rounded-xl px-3 py-2 border ${
            isTurn
              ? "border-gold bg-gold-container/30"
              : "border-gold/20 bg-black/25"
          } flex items-center justify-between gap-2 text-xs">
            <div>
              <div class="font-bold ${isTurn ? "text-gold" : "text-emerald-100"}">${ally.name}</div>
              <div class="font-mono text-[11px] text-dark-on-surface-variant">${ally.hand.length}/${state.maxHand} lá · ${getHandTotalValue(ally.hand)}đ</div>
            </div>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-mono ${
              isTurn ? "bg-gold text-on-gold font-bold" : "bg-black/40 text-dark-on-surface-variant"
            }">${isTurn ? "Đang đi" : "Chờ"}</span>
          </div>
        `;
      })
      .join("");
  }
}

function renderHandAndActions() {
  const human = state.players[0];
  const canInteract = isHumanTurn();
  const handTotal = getHandTotalValue(human.hand);

  els.handTitle.textContent = `Bài trên tay bạn (${human.hand.length}/${state.maxHand})`;
  els.handTotalBadge.textContent = `Tổng điểm tay: ${handTotal}`;

  // Solo Jester button
  if (state.playerCount === 1) {
    els.jesterWrap.hidden = false;
    els.jesterCount.textContent = String(state.jesterTokens);
    els.useJesterBtn.disabled = !(
      canInteract &&
      state.phase === "play" &&
      state.jesterTokens > 0
    );
  } else {
    els.jesterWrap.hidden = true;
  }

  els.playerHandRow.innerHTML = "";
  if (human.hand.length === 0) {
    els.playerHandRow.innerHTML = `<span class="text-xs text-dark-on-surface-variant">Bạn không còn lá nào trên tay.</span>`;
  } else {
    for (const card of human.hand) {
      const btn = document.createElement("button");
      btn.type = "button";
      const isSelected = selectedIds.has(card.id);
      const isHint = hintCardIds.has(card.id);
      btn.disabled = !canInteract;
      btn.className = `hand-card-btn ${isHint ? "hint-glow" : ""}`;
      const valBadge =
        card.rank >= 11 ? `${getCardValue(card)}đ` : card.suit === "joker" ? "JK" : "";
      btn.innerHTML = renderCardHtml(card, {
        size: "md",
        selected: isSelected,
        playable: canInteract && !isSelected,
        disabled: !canInteract,
        badge: valBadge,
      });
      if (canInteract) {
        btn.addEventListener("click", () => {
          if (selectedIds.has(card.id)) {
            selectedIds.delete(card.id);
          } else {
            selectedIds.add(card.id);
          }
          renderHandAndActions();
        });
      }
      els.playerHandRow.appendChild(btn);
    }
  }

  const chosen = human.hand.filter((c) => selectedIds.has(c.id));
  els.clearSelBtn.disabled = !canInteract || chosen.length === 0;
  els.hintBtn.disabled = !canInteract;

  if (!canInteract) {
    els.confirmActionBtn.disabled = true;
    els.selectionInfo.textContent =
      state.status === "playing" ? "Đang chờ đồng đội AI hành động..." : "Trận đấu đã kết thúc.";
    els.confirmActionLabel.textContent = state.phase === "defend" ? "Chặn đòn" : "Đánh bài";
    return;
  }

  if (state.phase === "defend") {
    const defSum = getHandTotalValue(chosen);
    const needed = state.pendingDefenseAtk;
    els.confirmActionLabel.textContent = `Bỏ bài chặn đòn (${defSum}/${needed})`;
    if (chosen.length === 0) {
      els.selectionInfo.textContent = `Chọn các lá bài có tổng điểm ≥ ${needed} để đỡ đòn.`;
      els.confirmActionBtn.disabled = true;
    } else if (defSum < needed) {
      els.selectionInfo.innerHTML = `<span class="text-dark-error font-semibold">Đã chọn ${chosen.map(cardDisplay).join(" + ")} (${defSum}đ) — còn thiếu ${needed - defSum}đ!</span>`;
      els.confirmActionBtn.disabled = true;
    } else {
      els.selectionInfo.innerHTML = `<span class="text-emerald-300 font-semibold">Hợp lệ! Bỏ ${chosen.map(cardDisplay).join(" + ")} (${defSum} ≥ ${needed}đ).</span>`;
      els.confirmActionBtn.disabled = false;
    }
    return;
  }

  // Play phase
  els.confirmActionLabel.textContent = "Đánh bài";
  if (chosen.length === 0) {
    els.selectionInfo.textContent = "Vuốt lên để đánh một lá hoặc cả bộ đã chọn. Có thể ghép các lá cùng số (≤ 10đ) hoặc A với một lá khác.";
    els.confirmActionBtn.disabled = true;
    return;
  }

  const check = isValidPlay(chosen);
  if (!check.valid) {
    els.selectionInfo.innerHTML = `<span class="text-dark-error font-semibold">${check.reason}</span>`;
    els.confirmActionBtn.disabled = true;
    return;
  }

  const eff = previewPlayEffect(state, chosen);
  if (eff.isJoker) {
    els.selectionInfo.innerHTML = `<span class="text-purple-300 font-semibold">🃏 Joker: phá miễn nhiễm chất của Boss & qua lượt an toàn!</span>`;
  } else {
    const tags = [];
    if (eff.heal > 0) tags.push(`♥ Hồi ${eff.heal}`);
    if (eff.draw > 0) tags.push(`♦ Rút ${eff.draw}`);
    if (eff.activeSuits.includes("club")) tags.push(`♣ x2`);
    if (eff.shield > 0) tags.push(`♠ -${eff.shield} ATK`);
    if (eff.immuneSuits.length > 0) {
      tags.push(`Miễn nhiễm ${eff.immuneSuits.map((s) => SUITS[s].symbol).join(",")}`);
    }
    els.selectionInfo.innerHTML = `<span class="text-emerald-300 font-semibold">${chosen.map(cardDisplay).join(" + ")} → ${eff.damage} sát thương</span>${
      tags.length ? ` <span class="text-gold">(${tags.join(" · ")})</span>` : ""
    }`;
  }
  els.confirmActionBtn.disabled = false;
}

function renderLogs() {
  els.logCountBadge.textContent = `${state.logs.length} sự kiện`;
  els.combatLogList.innerHTML = [...state.logs]
    .reverse()
    .map((entry) => {
      const cls =
        entry.tone === "gold"
          ? "border-gold/45 bg-gold-container/25 text-on-gold-container"
          : entry.tone === "danger"
          ? "border-tai/50 bg-tai/20 text-dark-error"
          : entry.tone === "purple"
          ? "border-purple-400/45 bg-purple-950/35 text-purple-200"
          : "border-gold/20 bg-dark-surface-container text-dark-on-surface";
      return `<div class="p-2.5 rounded-xl border ${cls} leading-relaxed">${entry.text}</div>`;
    })
    .join("");
}

function renderAll() {
  renderStatus();
  renderBoss();
  renderHandAndActions();
  renderLogs();
  scheduleAiIfNeeded();
}

function scheduleAiIfNeeded() {
  clearAiTimer();
  if (state.status !== "playing") return;
  const active = state.players[state.currentPlayer];
  if (!active || !active.isAI) return;

  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (state.phase === "defend") {
      const ids = chooseAiDefend(active.hand, state.pendingDefenseAtk);
      state = applyDefendDiscard(state, ids);
    } else {
      const ids = chooseAiPlay(state, state.currentPlayer);
      state = applyPlayCards(state, ids);
    }
    selectedIds.clear();
    hintCardIds.clear();
    els.hintBox.hidden = true;
    renderAll();
  }, 650);
}

function resetGame(nextCount = playerCount) {
  clearAiTimer();
  playerCount = nextCount;
  els.modeBtns.forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.pcount) === playerCount);
  });
  state = createInitialState(playerCount);
  selectedIds.clear();
  hintCardIds.clear();
  els.hintBox.hidden = true;
  renderAll();
}

// Event Listeners
els.modeBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    resetGame(Number(btn.dataset.pcount));
  });
});

els.resetBtn.addEventListener("click", () => resetGame(playerCount));

els.clearSelBtn.addEventListener("click", () => {
  selectedIds.clear();
  renderHandAndActions();
});

els.useJesterBtn.addEventListener("click", () => {
  if (!isHumanTurn() || state.phase !== "play") return;
  selectedIds.clear();
  hintCardIds.clear();
  els.hintBox.hidden = true;
  state = applyUseSoloJester(state);
  renderAll();
});

els.confirmActionBtn.addEventListener("click", () => {
  if (!isHumanTurn()) return;
  const ids = [...selectedIds];
  selectedIds.clear();
  hintCardIds.clear();
  els.hintBox.hidden = true;
  if (state.phase === "defend") {
    state = applyDefendDiscard(state, ids);
  } else {
    state = applyPlayCards(state, ids);
  }
  renderAll();
});

els.hintBtn.addEventListener("click", () => {
  if (!isHumanTurn()) return;
  const hint = getHumanHint(state);
  if (!hint) return;
  hintCardIds = new Set(hint.cardIds);
  if (hint.cardIds.length > 0) {
    selectedIds = new Set(hint.cardIds);
  }
  els.hintText.textContent = hint.message;
  els.hintBox.hidden = false;
  renderHandAndActions();
});

els.closeHintBtn.addEventListener("click", () => {
  els.hintBox.hidden = true;
  hintCardIds.clear();
  renderHandAndActions();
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
  renderAll();
  try {
    const me = await requireSession("/login/");
    if (!me) return;
    if (els.userName) els.userName.textContent = me.username;
    if (els.balance) els.balance.textContent = formatCoins(me.balance);
    if (els.adminLink) els.adminLink.hidden = me.role !== "admin";
  } catch {
    // Allow offline/local play if auth check fails
  }
}

init();
