import { isSfxMuted, setSfxMuted } from "/shared/game-fx.js";
import { upgradeSeatEmojiAvatars } from "./arena-avatars.js";
import { fireGoldBurst, flipCardContainer, playCardSnap, playChipClink } from "./arena-fx.js";

/**
 * Full-Stage ZingPlay VIP Card Arena HUD
 * - Floating top HUD + Rule/AI Settings Popover + Log Drawer
 * - Clean numeric-only card-count badges ("13", "8")
 * - Smooth conic countdown ring around active seat avatar
 * - Flying card animation from the active seat into the center trick
 * - Combo Callout flash + Round red "Xếp" button
 */
const ARENA_TABLE_SEL = ".tl-table, .tlmb-table, .sam-table, .phom-table, .tan-felt, .mb-table, .ba-tay-table, .poker-table, .xito-table, .lieng-table, .xidach-table";
const SORTABLE_TABLE_SEL = ".tl-table, .tlmb-table, .sam-table";

(function mountCardArenaHud() {
  const table = document.querySelector(ARENA_TABLE_SEL);
  if (!table || document.getElementById("hvArenaHud")) return;

  const pageTitle = document.title.split("|")[0].trim() || "Hoằng Viễn";

  const hud = document.createElement("header");
  hud.id = "hvArenaHud";
  hud.innerHTML = `
    <div class="hv-hud-left">
      <a href="/" class="hv-hud-pill" title="Về sảnh">
        <span class="material-symbols-outlined text-[16px]">arrow_back</span>
        <span class="hidden sm:inline">Sảnh</span>
      </a>
      <div class="hv-hud-pill hv-hud-title">${pageTitle}</div>
    </div>
    <div class="hv-hud-right">
      <button id="hvHudCfgBtn" type="button" class="hv-hud-pill hv-hud-icon" title="Chế độ & AI">
        <span class="material-symbols-outlined text-[18px]">tune</span>
      </button>
      <button id="hvHudLogBtn" type="button" class="hv-hud-pill hv-hud-icon" title="Nhật ký ván đấu">
        <span class="material-symbols-outlined text-[18px]">history</span>
      </button>
      <button id="hvHudRulesBtn" type="button" class="hv-hud-pill hv-hud-icon" title="Luật chơi">
        <span class="material-symbols-outlined text-[18px]">help</span>
      </button>
      <button id="hvHudRestartBtn" type="button" class="hv-hud-pill hv-hud-icon" title="Chơi lại">
        <span class="material-symbols-outlined text-[18px]">refresh</span>
      </button>
      <button id="hvHudSfxBtn" type="button" class="hv-hud-pill hv-hud-icon" title="Âm thanh">
        <span class="material-symbols-outlined text-[18px]">${isSfxMuted() ? "volume_off" : "volume_up"}</span>
      </button>
      <button id="hvHudFsBtn" type="button" class="hv-hud-pill hv-hud-icon" title="Toàn màn hình">
        <span class="material-symbols-outlined text-[18px]">fullscreen</span>
      </button>
    </div>
  `;
  document.body.appendChild(hud);

  const callout = document.createElement("div");
  callout.id = "hvArenaCallout";
  document.body.appendChild(callout);
  let calloutTimer = null;
  window.showArenaCallout = (text) => {
    if (!text) return;
    clearTimeout(calloutTimer);
    callout.textContent = text;
    callout.classList.add("is-show");
    calloutTimer = setTimeout(() => callout.classList.remove("is-show"), 1050);
    const up = String(text).toUpperCase();
    if (/CHẶT|TỨ QUÝ|SÂM|NHẤT|THẮNG|ĐÈ|POT/.test(up)) {
      fireGoldBurst(up.includes("NHẤT") || up.includes("THẮNG") || up.includes("ĐÔI HEO") ? "big" : "medium");
      playChipClink();
    } else if (/XẾP/.test(up)) {
      playCardSnap(1.18);
    }
  };

  const cfgDrawer = document.createElement("div");
  cfgDrawer.id = "hvArenaSettingsDrawer";
  cfgDrawer.hidden = true;
  document.body.appendChild(cfgDrawer);

  function renderCfgDrawer() {
    const aiBtns = Array.from(document.querySelectorAll("[data-ai]"));
    const ruleBtns = Array.from(document.querySelectorAll("[data-rule]"));
    const parts = [
      `<div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(250,204,21,0.25);padding-bottom:6px;">
        <span style="color:#facc15;font-weight:800;font-size:13px;">Cài đặt bàn chơi</span>
        <button id="hvCloseCfgDrawer" type="button" style="color:#d6d3d1;background:none;border:0;cursor:pointer;font-size:18px;line-height:1;">×</button>
      </div>`,
    ];
    if (aiBtns.length) {
      parts.push(`<div style="font-size:11px;color:#d6c5b8;font-weight:700;">Độ khó Bot AI</div>`);
      parts.push(
        `<div class="hv-cfg-group">${aiBtns
          .map(
            (b) =>
              `<button type="button" data-proxy-ai="${b.dataset.ai}" class="hv-cfg-chip ${b.classList.contains("active") ? "is-active" : ""}">${b.textContent.trim()}</button>`
          )
          .join("")}</div>`
      );
    }
    if (ruleBtns.length) {
      parts.push(`<div style="font-size:11px;color:#d6c5b8;font-weight:700;margin-top:4px;">Chế độ luật chơi</div>`);
      parts.push(
        `<div class="hv-cfg-group">${ruleBtns
          .map(
            (b) =>
              `<button type="button" data-proxy-rule="${b.dataset.rule}" class="hv-cfg-chip ${b.classList.contains("active") ? "is-active" : ""}">${b.textContent.trim()}</button>`
          )
          .join("")}</div>`
      );
    }
    cfgDrawer.innerHTML = parts.join("");
    cfgDrawer.querySelector("#hvCloseCfgDrawer")?.addEventListener("click", () => (cfgDrawer.hidden = true));
    cfgDrawer.querySelectorAll("[data-proxy-ai]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelector(`[data-ai="${btn.dataset.proxyAi}"]`)?.click();
        renderCfgDrawer();
      });
    });
    cfgDrawer.querySelectorAll("[data-proxy-rule]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelector(`[data-rule="${btn.dataset.proxyRule}"]`)?.click();
        renderCfgDrawer();
      });
    });
  }

  const logDrawer = document.createElement("div");
  logDrawer.id = "hvArenaLogDrawer";
  logDrawer.hidden = true;
  logDrawer.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(250,204,21,0.25);padding-bottom:6px;">
      <span style="color:#facc15;font-weight:800;font-size:13px;">Nhật ký ván đấu</span>
      <button id="hvCloseLogDrawer" type="button" style="color:#d6d3d1;background:none;border:0;cursor:pointer;font-size:18px;line-height:1;">×</button>
    </div>
    <div id="hvArenaLogBody"></div>
  `;
  document.body.appendChild(logDrawer);

  const srcLog = document.getElementById("roundLogList") || document.getElementById("logList");
  const drawerBody = logDrawer.querySelector("#hvArenaLogBody");

  hud.querySelector("#hvHudCfgBtn").addEventListener("click", () => {
    logDrawer.hidden = true;
    renderCfgDrawer();
    cfgDrawer.hidden = !cfgDrawer.hidden;
  });
  hud.querySelector("#hvHudLogBtn").addEventListener("click", () => {
    cfgDrawer.hidden = true;
    if (srcLog && drawerBody) drawerBody.innerHTML = srcLog.innerHTML;
    logDrawer.hidden = !logDrawer.hidden;
  });
  logDrawer.querySelector("#hvCloseLogDrawer").addEventListener("click", () => (logDrawer.hidden = true));

  hud.querySelector("#hvHudRulesBtn").addEventListener("click", () => document.getElementById("rulesBtn")?.click());
  hud.querySelector("#hvHudRestartBtn").addEventListener("click", () => {
    (document.getElementById("resetBtn") || document.getElementById("restartBtn"))?.click();
  });

  const sfxBtn = hud.querySelector("#hvHudSfxBtn");
  sfxBtn.addEventListener("click", () => {
    const nextMuted = !isSfxMuted();
    setSfxMuted(nextMuted);
    sfxBtn.innerHTML = `<span class="material-symbols-outlined text-[18px]">${nextMuted ? "volume_off" : "volume_up"}</span>`;
  });

  const fsBtn = hud.querySelector("#hvHudFsBtn");
  function syncFsIcon() {
    const isFs = Boolean(document.fullscreenElement || document.body.classList.contains("hv-table-fullscreen"));
    fsBtn.innerHTML = `<span class="material-symbols-outlined text-[18px]">${isFs ? "fullscreen_exit" : "fullscreen"}</span>`;
  }
  fsBtn.addEventListener("click", async () => {
    const active = Boolean(document.fullscreenElement || document.body.classList.contains("hv-table-fullscreen"));
    if (active) {
      document.body.classList.remove("hv-table-fullscreen");
      try { if (document.fullscreenElement) await document.exitFullscreen(); } catch (_) {}
      try { screen.orientation?.unlock?.(); } catch (_) {}
    } else {
      document.body.classList.add("hv-table-fullscreen");
      try {
        const el = document.documentElement;
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      } catch (_) {}
      try { if (screen.orientation?.lock) await screen.orientation.lock("landscape"); } catch (_) {}
    }
    syncFsIcon();
  });
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) document.body.classList.remove("hv-table-fullscreen");
    syncFsIcon();
  });

  if (table.matches(SORTABLE_TABLE_SEL) && !document.getElementById("hvArenaSortBtn")) {
    const sortBtn = document.createElement("button");
    sortBtn.id = "hvArenaSortBtn";
    sortBtn.type = "button";
    sortBtn.title = "Đổi kiểu xếp bài";
    sortBtn.textContent = "Xếp";
    table.appendChild(sortBtn);
    sortBtn.addEventListener("click", () => {
      const handEl = table.querySelector("#humanHand, #humanHandRow, #humanCardsRow");
      flipCardContainer(handEl, () => {
        document.dispatchEvent(new CustomEvent("hv:sort-hand"));
      });
    });
  }

  function syncSeatCounts() {
    table.querySelectorAll(".seat-panel > div:last-child > span.font-mono").forEach((el) => {
      const m = (el.textContent || "").match(/\d+/);
      el.setAttribute("data-hv-num", m ? m[0] : "");
    });
  }

  let activeSeatEl = null;
  let turnStartTs = 0;
  function tickTimer() {
    const cur = table.querySelector(".seat-panel.active-turn");
    if (cur !== activeSeatEl) {
      if (activeSeatEl) activeSeatEl.style.removeProperty("--hv-turn-deg");
      activeSeatEl = cur;
      turnStartTs = performance.now();
    }
    if (activeSeatEl) {
      const elapsed = (performance.now() - turnStartTs) / 1000;
      const pct = Math.max(0, 1 - elapsed / 15);
      activeSeatEl.style.setProperty("--hv-turn-deg", `${Math.round(pct * 360)}deg`);
    }
    requestAnimationFrame(tickTimer);
  }
  requestAnimationFrame(tickTimer);

  let lastSeatRect = null;
  function recordActiveSeatRect() {
    const cur = table.querySelector(".seat-panel.active-turn");
    if (cur) lastSeatRect = cur.getBoundingClientRect();
  }

  function spawnCardFlight(imgSrc) {
    const centerEl = table.querySelector("#centerCardsArea, #trickCardsArea, #centerCardsRow");
    if (!lastSeatRect || !centerEl || !imgSrc) return;
    playCardSnap(0.95 + Math.random() * 0.16);
    const dst = centerEl.getBoundingClientRect();
    const ghost = document.createElement("img");
    ghost.src = imgSrc;
    ghost.className = "hv-flying-card";
    ghost.style.left = `${lastSeatRect.left + lastSeatRect.width / 2 - 29}px`;
    ghost.style.top = `${lastSeatRect.top + lastSeatRect.height / 2 - 41}px`;
    ghost.style.transform = "scale(0.6) rotate(-18deg)";
    ghost.style.opacity = "0.95";
    document.body.appendChild(ghost);

    const dx = dst.left + dst.width / 2 - (lastSeatRect.left + lastSeatRect.width / 2);
    const dy = dst.top + dst.height / 2 - (lastSeatRect.top + lastSeatRect.height / 2);
    requestAnimationFrame(() => {
      ghost.style.transform = `translate(${dx}px, ${dy}px) scale(1) rotate(2deg)`;
      ghost.style.opacity = "0.15";
    });
    setTimeout(() => ghost.remove(), 380);
  }

  const botGrid = document.getElementById("botSeatsGrid");
  if (botGrid) {
    new MutationObserver(() => {
      syncSeatCounts();
      upgradeSeatEmojiAvatars(table);
      recordActiveSeatRect();
    }).observe(botGrid, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  }

  const trickEl = table.querySelector("#centerCardsArea, #trickCardsArea, #centerCardsRow");
  if (trickEl) {
    let lastTopSrc = "";
    new MutationObserver(() => {
      const topImg = trickEl.querySelector(".trick-stack-layer.is-top img");
      if (topImg && topImg.src && topImg.src !== lastTopSrc) {
        lastTopSrc = topImg.src;
        spawnCardFlight(topImg.src);
      }
    }).observe(trickEl, { childList: true, subtree: true });
  }

  syncSeatCounts();
  upgradeSeatEmojiAvatars(table);
  recordActiveSeatRect();
})();
