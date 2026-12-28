import { formatCoins, logout, requireSession } from "/shared/api.js";
import { renderDominoHtml } from "/shared/domino-ui.js";
import {
  autoCollectFoundations,
  canMoveRunToColumn,
  canSendTileToFoundation,
  createFoundationHeaders,
  dealFreeCellState,
  getAllValidMoves,
  getFoundationTotal,
  getMaxMovableStartIndex,
  isMovableRun,
  moveTableauRun,
  moveTileToFoundation,
  restartSameDeal,
  TOTAL_TABLEAU_TILES,
  undoMove,
} from "./engine.js";
import { findBestHint } from "./ai.js";

const balanceEl = document.getElementById("balance");
const userNameEl = document.getElementById("userName");
const adminLinkEl = document.getElementById("adminLink");
const logoutBtn = document.getElementById("logoutBtn");

const undoBtn = document.getElementById("undoBtn");
const hintBtn = document.getElementById("hintBtn");
const autoFoundationBtn = document.getElementById("autoFoundationBtn");
const restartDealBtn = document.getElementById("restartDealBtn");
const rulesBtn = document.getElementById("rulesBtn");
const resetBtn = document.getElementById("resetBtn");

const rulesModal = document.getElementById("rulesModal");
const closeRulesBtn = document.getElementById("closeRulesBtn");
const closeRulesFooterBtn = document.getElementById("closeRulesFooterBtn");

const statusDotEl = document.getElementById("statusDot");
const statusTitleEl = document.getElementById("statusTitle");
const statusSubtitleEl = document.getElementById("statusSubtitle");
const foundationCountEl = document.getElementById("foundationCount");
const moveCountEl = document.getElementById("moveCount");

const calloutBannerEl = document.getElementById("calloutBanner");
const calloutTextEl = document.getElementById("calloutText");
const dismissCalloutBtn = document.getElementById("dismissCalloutBtn");

const boardGridEl = document.getElementById("boardGrid");
const selectionInfoEl = document.getElementById("selectionInfo");

if (logoutBtn) logoutBtn.addEventListener("click", () => logout());

const FOUNDATION_HEADERS = createFoundationHeaders();

let state = dealFreeCellState();
let selection = null; // { col: number, startIndex: number } | null
let activeHint = null; // hint object from ai.js | null
let calloutMessage = "";

function clearSelectionAndHint() {
  selection = null;
  activeHint = null;
}

function getSelectedRun() {
  if (!selection) return null;
  const col = state.columns[selection.col];
  if (!col || selection.startIndex >= col.length) return null;
  return col.slice(selection.startIndex);
}

function isFoundationReadyForSelection(foundationIdx) {
  const run = getSelectedRun();
  if (!run || run.length !== 1) return false;
  const tile = run[0];
  return tile.a === foundationIdx && canSendTileToFoundation(tile, state.foundations);
}

function isColumnValidTarget(targetColIdx) {
  const run = getSelectedRun();
  if (!run || selection.col === targetColIdx) return false;
  return canMoveRunToColumn(run, state.columns[targetColIdx]);
}

function hasAnyAutoCollectable() {
  return state.columns.some(
    (col) => col.length > 0 && canSendTileToFoundation(col[col.length - 1], state.foundations)
  );
}

function renderStatus() {
  const collected = getFoundationTotal(state.foundations);
  foundationCountEl.textContent = String(collected);
  moveCountEl.textContent = String(state.moves);
  undoBtn.disabled = state.undoStack.length === 0;
  autoFoundationBtn.disabled = state.won || !hasAnyAutoCollectable();

  const validMoves = getAllValidMoves(state);

  if (state.won) {
    statusDotEl.className = "w-3 h-3 rounded-full bg-gold";
    statusTitleEl.textContent = `Chiến thắng! Hoàn thành trong ${state.moves} nước!`;
    statusSubtitleEl.textContent =
      "Toàn bộ 21 quân Domino đã được xếp gọn gàng về 7 cột nền [0|0]–[6|0].";
  } else if (validMoves.length === 0) {
    statusDotEl.className = "w-3 h-3 rounded-full bg-rose-400";
    statusTitleEl.textContent = "Hết nước đi hợp lệ";
    statusSubtitleEl.textContent =
      "Hãy bấm Hoàn tác (Undo) để quay lại, hoặc Xếp lại ván này / Chơi lại.";
  } else {
    statusDotEl.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse";
    statusTitleEl.textContent = `Đang chơi — Còn ${TOTAL_TABLEAU_TILES - collected} quân trên bàn`;
    statusSubtitleEl.textContent =
      "Bấm chọn quân (hoặc chuỗi giảm dần theo số dưới) rồi chọn cột đích hoặc cột nền [k|0].";
  }

  const run = getSelectedRun();
  if (run) {
    selectionInfoEl.textContent =
      run.length === 1
        ? `Đang chọn: [${run[0].a}|${run[0].b}] (Cột ${selection.col})`
        : `Đang chọn chuỗi ${run.length} quân từ [${run[0].a}|${run[0].b}] (Cột ${selection.col})`;
  } else {
    selectionInfoEl.textContent = "Chưa chọn quân nào";
  }

  if (calloutMessage) {
    calloutBannerEl.hidden = false;
    calloutTextEl.textContent = calloutMessage;
  } else {
    calloutBannerEl.hidden = true;
  }
}

function renderBoard() {
  let html = "";

  for (let c = 0; c < 7; c++) {
    const headerTile = FOUNDATION_HEADERS[c];
    const currentLevel = state.foundations[c];
    const stack = state.foundationStacks[c];
    const isComplete = currentLevel === c;
    const isFoundReady = isFoundationReadyForSelection(c);
    const isHintFoundTarget =
      activeHint && activeHint.type === "foundation" && activeHint.tile.a === c;

    const topCollectedTile = stack.length > 0 ? stack[stack.length - 1] : null;

    const col = state.columns[c];
    const minMovable = getMaxMovableStartIndex(col);
    const isColTarget = isColumnValidTarget(c);
    const isHintColTarget =
      activeHint && activeHint.type === "tableau" && activeHint.toCol === c;

    // Foundation area above [k|0] + fixed [k|0] header
    const foundationHtml = `
      <div data-foundation-col="${c}" class="foundation-box p-2 flex flex-col items-center gap-1.5 ${
        isFoundReady ? "foundation-ready" : ""
      } ${isComplete ? "foundation-complete" : ""} ${
        isHintFoundTarget ? "hint-target" : ""
      }">
        <div class="w-full flex items-center justify-between text-[10px] font-mono">
          <span class="text-dark-on-surface-variant">Nền ${c}</span>
          <span class="${
            isComplete ? "text-gold font-bold" : "text-emerald-300"
          }">${currentLevel}/${c}</span>
        </div>

        <!-- Above [k|0]: ascending slot -->
        <div class="min-h-[54px] flex items-center justify-center">
          ${
            c === 0
              ? '<span class="text-[11px] font-bold text-gold px-2 py-1 rounded-full bg-gold/15 border border-gold/40">✓ Xong</span>'
              : topCollectedTile
              ? renderDominoHtml(topCollectedTile, {
                  size: 20,
                  orientation: "vertical",
                  highlight: isComplete,
                })
              : `<div class="w-[28px] h-[48px] rounded-md border border-dashed border-gold/30 grid place-items-center text-[10px] font-mono text-gold/55">+${
                  c >= 1 ? "1" : ""
                }</div>`
          }
        </div>

        <!-- Fixed [k|0] header tile -->
        <div class="opacity-95" title="Cột nền [${c}|0]">
          ${renderDominoHtml(headerTile, { size: 19, orientation: "vertical" })}
        </div>
      </div>
    `;

    // Tableau column
    let tilesHtml = "";
    if (col.length === 0) {
      tilesHtml = `
        <div class="flex-1 min-h-[140px] flex flex-col items-center justify-center text-center text-[11px] text-dark-on-surface-variant/65 px-1">
          <span>Cột ${c} trống</span>
          ${
            isColTarget
              ? '<span class="mt-1 text-emerald-300 font-bold">Đặt vào đây</span>'
              : ""
          }
        </div>
      `;
    } else {
      tilesHtml = col
        .map((tile, idx) => {
          const isBottom = idx === col.length - 1;
          const movable = idx >= minMovable;
          const isSelected =
            selection && selection.col === c && idx >= selection.startIndex;
          const canQuickFoundation =
            isBottom && canSendTileToFoundation(tile, state.foundations);

          const isHintSource =
            activeHint &&
            activeHint.fromCol === c &&
            (activeHint.type === "foundation"
              ? isBottom
              : idx >= activeHint.startIndex);

          return `
            <div class="tableau-stack-item relative flex flex-col items-center">
              <button
                type="button"
                data-col="${c}"
                data-idx="${idx}"
                class="tableau-tile-btn focus:outline-none ${
                  isHintSource ? "hint-pulse" : ""
                }"
              >
                ${renderDominoHtml(tile, {
                  size: 24,
                  orientation: "vertical",
                  selected: Boolean(isSelected),
                  playable: movable && !isSelected && !selection,
                  highlight: canQuickFoundation && !isSelected,
                  disabled: !movable && !isColTarget,
                })}
              </button>
              ${
                canQuickFoundation
                  ? `<button type="button" data-quick-foundation="${c}" title="Thu về nền [${tile.a}|0]" class="mt-1 px-2 py-0.5 rounded-full bg-emerald-600/90 hover:bg-emerald-500 text-white text-[10px] font-bold shadow border border-emerald-300/60 transition">↑ Nền [${tile.a}|0]</button>`
                  : ""
              }
            </div>
          `;
        })
        .join("");
    }

    html += `
      <div class="flex flex-col gap-2.5">
        ${foundationHtml}
        <div
          data-tableau-col="${c}"
          class="freecell-col flex-1 min-h-[260px] p-2 flex flex-col items-center ${
            isColTarget ? "valid-target" : ""
          } ${isHintColTarget ? "hint-target" : ""}"
        >
          <div class="text-[10px] font-mono text-dark-on-surface-variant mb-1.5">Cột ${c}</div>
          ${tilesHtml}
        </div>
      </div>
    `;
  }

  boardGridEl.innerHTML = html;
}

function renderAll() {
  renderStatus();
  renderBoard();
}

function handleTableauClick(colIdx, tileIdx) {
  if (state.won) return;

  // If something is already selected
  if (selection) {
    // Clicking the same selected head deselects
    if (selection.col === colIdx && selection.startIndex === tileIdx) {
      selection = null;
      renderAll();
      return;
    }

    // If clicking a valid target column, move run there
    if (selection.col !== colIdx && isColumnValidTarget(colIdx)) {
      const res = moveTableauRun(state, selection.col, selection.startIndex, colIdx);
      if (!res.error) {
        state = res.state;
        clearSelectionAndHint();
        calloutMessage = "";
        renderAll();
        return;
      }
    }
  }

  // Otherwise try selecting this tile/run if movable
  const col = state.columns[colIdx];
  if (tileIdx !== null && isMovableRun(col, tileIdx)) {
    selection = { col: colIdx, startIndex: tileIdx };
    activeHint = null;
    renderAll();
  } else if (selection) {
    selection = null;
    renderAll();
  }
}

boardGridEl.addEventListener("click", (e) => {
  const quickBtn = e.target.closest("[data-quick-foundation]");
  if (quickBtn) {
    e.stopPropagation();
    const fromCol = Number(quickBtn.dataset.quickFoundation);
    const res = moveTileToFoundation(state, fromCol);
    if (!res.error) {
      state = res.state;
      clearSelectionAndHint();
      calloutMessage = state.won ? "Chúc mừng! Bạn đã hoàn thành toàn bộ 21 quân về nền!" : "";
      renderAll();
    }
    return;
  }

  const foundBox = e.target.closest("[data-foundation-col]");
  if (foundBox) {
    const fCol = Number(foundBox.dataset.foundationCol);
    if (selection && isFoundationReadyForSelection(fCol)) {
      const res = moveTileToFoundation(state, selection.col);
      if (!res.error) {
        state = res.state;
        clearSelectionAndHint();
        calloutMessage = state.won ? "Chúc mừng! Bạn đã hoàn thành toàn bộ 21 quân về nền!" : "";
        renderAll();
      }
    }
    return;
  }

  const tileBtn = e.target.closest("[data-col][data-idx]");
  if (tileBtn) {
    const colIdx = Number(tileBtn.dataset.col);
    const tileIdx = Number(tileBtn.dataset.idx);
    handleTableauClick(colIdx, tileIdx);
    return;
  }

  const colBox = e.target.closest("[data-tableau-col]");
  if (colBox) {
    const colIdx = Number(colBox.dataset.tableauCol);
    handleTableauClick(colIdx, null);
  }
});

boardGridEl.addEventListener("dblclick", (e) => {
  const tileBtn = e.target.closest("[data-col][data-idx]");
  if (!tileBtn) return;
  const colIdx = Number(tileBtn.dataset.col);
  const tileIdx = Number(tileBtn.dataset.idx);
  const col = state.columns[colIdx];
  if (!col || tileIdx !== col.length - 1) return;

  const res = moveTileToFoundation(state, colIdx);
  if (!res.error) {
    state = res.state;
    clearSelectionAndHint();
    calloutMessage = state.won ? "Chúc mừng! Bạn đã hoàn thành toàn bộ 21 quân về nền!" : "";
    renderAll();
  }
});

undoBtn.addEventListener("click", () => {
  const res = undoMove(state);
  if (!res.error) {
    state = res.state;
    clearSelectionAndHint();
    calloutMessage = "";
    renderAll();
  }
});

autoFoundationBtn.addEventListener("click", () => {
  const res = autoCollectFoundations(state);
  if (res.movedCount > 0) {
    state = res.state;
    clearSelectionAndHint();
    calloutMessage = state.won
      ? `Đã tự động thu ${res.movedCount} quân về nền — CHIẾN THẮNG!`
      : `Đã tự động thu ${res.movedCount} quân về cột nền.`;
    renderAll();
  }
});

hintBtn.addEventListener("click", () => {
  selection = null;
  const hint = findBestHint(state);
  if (!hint) {
    activeHint = null;
    calloutMessage = "Không tìm thấy nước đi khả dụng. Hãy thử Hoàn tác (Undo) hoặc Xếp lại ván.";
  } else {
    activeHint = hint;
    calloutMessage = `Gợi ý: ${hint.reason}`;
  }
  renderAll();
});

dismissCalloutBtn.addEventListener("click", () => {
  calloutMessage = "";
  activeHint = null;
  renderAll();
});

restartDealBtn.addEventListener("click", () => {
  state = restartSameDeal(state);
  clearSelectionAndHint();
  calloutMessage = "Đã xếp lại đúng ván bài ban đầu.";
  renderAll();
});

resetBtn.addEventListener("click", () => {
  state = dealFreeCellState();
  clearSelectionAndHint();
  calloutMessage = "";
  renderAll();
});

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
}

init();
