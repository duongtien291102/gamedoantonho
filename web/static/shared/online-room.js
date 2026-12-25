import { apiRequest } from "/shared/api.js";

/**
 * Shared Online 2P Room & Random Matchmaking Bar for all 12 Board Games.
 *
 * Usage:
 *   const online = createOnlineRoom({
 *     gameId: "nim",
 *     insertBeforeEl: document.querySelector(".vip-card"), // or pass hostEl
 *     onEnterOnline(seat, room) { ... },
 *     onRoomUpdate(room, seat) { ... }, // called when opponent joins or remote state changes
 *     onExitOnline() { ... },
 *     getState() { return serialize(state); },
 *   });
 */
export function createOnlineRoom(opts) {
  const { gameId, anchorEl, onEnterOnline, onRoomUpdate, onExitOnline } = opts;

  let active = false;
  let room = null;
  let seat = 0; // 1 or 2
  let lastAppliedVersion = 0;
  let pollTimer = null;
  let pushing = false;

  const panel = document.createElement("div");
  panel.id = "onlineRoomPanel";
  panel.className = "vip-card p-3.5 sm:p-4 border-gold/40 space-y-3";
  panel.hidden = true;
  panel.innerHTML = `
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <div class="flex items-center gap-2">
        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-dark-secondary-container text-dark-secondary border border-dark-secondary/40">2 NGƯỜI ONLINE</span>
        <span id="orStatusText" class="text-xs sm:text-sm font-semibold text-gold">Chọn ghép ngẫu nhiên, tạo mã hoặc nhập mã phòng</span>
      </div>
      <button id="orLeaveBtn" type="button" hidden class="px-3 py-1 rounded-full text-xs font-bold bg-tai/20 text-dark-error border border-tai/40 hover:bg-tai/30 transition">
        Rời phòng
      </button>
    </div>

    <div id="orLobbyControls" class="flex items-center gap-2 flex-wrap">
      <button id="orMatchmakeBtn" type="button" class="gold-btn px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">
        <span class="material-symbols-outlined text-[16px]">shuffle</span>
        Ghép ngẫu nhiên
      </button>
      <button id="orCreateBtn" type="button" class="felt-btn px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">
        <span class="material-symbols-outlined text-[16px]">add_box</span>
        Tạo mã phòng
      </button>
      <form id="orJoinForm" class="flex items-center gap-1.5 ml-auto flex-wrap">
        <input id="orCodeInput" type="text" maxlength="12" placeholder="Nhập mã phòng..."
          class="w-36 rounded-xl bg-dark-surface-container border border-gold/35 focus:border-gold text-xs font-mono uppercase px-3 py-2" />
        <button type="submit" class="px-3.5 py-2 rounded-xl text-xs font-bold bg-dark-surface-container border border-gold/45 hover:border-gold text-gold transition">
          Vào phòng
        </button>
      </form>
    </div>

    <div id="orActiveBar" hidden class="flex items-center justify-between gap-3 flex-wrap px-3 py-2 rounded-xl bg-dark-surface-container border border-gold/30 text-xs">
      <div class="flex items-center gap-2 flex-wrap">
        <span class="text-dark-on-surface-variant">Mã phòng:</span>
        <span id="orRoomCode" class="font-mono font-extrabold text-sm text-gold tracking-wider">------</span>
        <button id="orCopyBtn" type="button" class="px-2.5 py-1 rounded-lg bg-dark-surface-container-high border border-gold/30 hover:border-gold text-[11px] font-bold text-gold">
          Sao chép link
        </button>
      </div>
      <div id="orPlayersLabel" class="font-mono font-semibold text-dark-secondary">--</div>
    </div>
  `;

  if (anchorEl && anchorEl.parentNode) {
    anchorEl.parentNode.insertBefore(panel, anchorEl.nextSibling);
  }

  const statusTextEl = panel.querySelector("#orStatusText");
  const leaveBtn = panel.querySelector("#orLeaveBtn");
  const lobbyControls = panel.querySelector("#orLobbyControls");
  const matchmakeBtn = panel.querySelector("#orMatchmakeBtn");
  const createBtn = panel.querySelector("#orCreateBtn");
  const joinForm = panel.querySelector("#orJoinForm");
  const codeInput = panel.querySelector("#orCodeInput");
  const activeBar = panel.querySelector("#orActiveBar");
  const roomCodeEl = panel.querySelector("#orRoomCode");
  const copyBtn = panel.querySelector("#orCopyBtn");
  const playersLabelEl = panel.querySelector("#orPlayersLabel");

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function renderPanel() {
    if (!room) {
      lobbyControls.hidden = false;
      activeBar.hidden = true;
      leaveBtn.hidden = true;
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-gold";
      statusTextEl.textContent = "Chọn ghép ngẫu nhiên, tạo mã hoặc nhập mã phòng";
      return;
    }

    lobbyControls.hidden = true;
    activeBar.hidden = false;
    leaveBtn.hidden = false;
    roomCodeEl.textContent = room.code;

    const p1 = room.players?.[0] || "---";
    const p2 = room.players?.[1] || "Đang chờ...";
    playersLabelEl.textContent = `P1: ${p1}  vs  P2: ${p2}`;

    if (room.status === "waiting") {
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-gold animate-pulse";
      statusTextEl.textContent = `Đang chờ người chơi khác vào phòng ${room.code}... (Bạn là Người chơi ${seat})`;
    } else {
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-dark-secondary";
      statusTextEl.textContent = `Đã ghép đủ 2 người! Bạn là Người chơi ${seat}`;
    }
  }

  function applyRoomSnapshot(nextRoom, nextSeat, forceNotify = false) {
    const prevVersion = lastAppliedVersion;
    const prevStatus = room?.status;
    room = nextRoom;
    seat = nextSeat;
    renderPanel();

    const versionChanged = nextRoom.version !== prevVersion;
    const statusChanged = nextRoom.status !== prevStatus;
    if (versionChanged) {
      lastAppliedVersion = nextRoom.version;
    }

    if (forceNotify || versionChanged || statusChanged) {
      onRoomUpdate?.(room, seat, { versionChanged, statusChanged });
    }
  }

  async function pollOnce() {
    if (!active || !room || pushing) return;
    try {
      const res = await apiRequest(`/api/rooms/${encodeURIComponent(room.code)}`);
      if (res.room) {
        applyRoomSnapshot(res.room, res.seat);
      }
    } catch (err) {
      // Ignore transient poll errors
    }
  }

  function startPolling() {
    stopPolling();
    pollTimer = setInterval(pollOnce, 800);
  }

  async function enterRoomFlow(apiPath, body) {
    statusTextEl.className = "text-xs sm:text-sm font-semibold text-gold";
    statusTextEl.textContent = "Đang kết nối phòng...";
    try {
      const res = await apiRequest(apiPath, { method: "POST", body });
      active = true;
      lastAppliedVersion = res.room.version;
      room = res.room;
      seat = res.seat;
      renderPanel();
      startPolling();
      onEnterOnline?.(seat, room);
      onRoomUpdate?.(room, seat, { versionChanged: true, statusChanged: true });

      const url = new URL(window.location.href);
      url.searchParams.set("room", room.code);
      window.history.replaceState({}, "", url.toString());
    } catch (err) {
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-dark-error";
      statusTextEl.textContent = err.message;
    }
  }

  matchmakeBtn.addEventListener("click", () => enterRoomFlow("/api/rooms/matchmake", { gameId }));
  createBtn.addEventListener("click", () => enterRoomFlow("/api/rooms/create", { gameId }));
  joinForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const code = codeInput.value.trim().toUpperCase();
    if (!code) return;
    enterRoomFlow("/api/rooms/join", { gameId, code });
  });

  copyBtn.addEventListener("click", async () => {
    if (!room) return;
    const url = new URL(window.location.href);
    url.searchParams.set("room", room.code);
    await navigator.clipboard?.writeText(url.toString()).catch(() => {});
    copyBtn.textContent = "Đã chép!";
    setTimeout(() => {
      copyBtn.textContent = "Sao chép link";
    }, 1500);
  });

  leaveBtn.addEventListener("click", async () => {
    await leave();
  });

  async function leave() {
    stopPolling();
    const prevCode = room?.code;
    room = null;
    seat = 0;
    lastAppliedVersion = 0;
    active = false;
    renderPanel();
    const url = new URL(window.location.href);
    url.searchParams.delete("room");
    window.history.replaceState({}, "", url.toString());
    if (prevCode) {
      await apiRequest(`/api/rooms/${encodeURIComponent(prevCode)}/leave`, { method: "POST" }).catch(() => {});
    }
    onExitOnline?.();
  }

  async function pushState(serializedState) {
    if (!room) return;
    pushing = true;
    try {
      const res = await apiRequest(`/api/rooms/${encodeURIComponent(room.code)}/state`, {
        method: "POST",
        body: { version: room.version, state: serializedState },
      });
      room = res.room;
      lastAppliedVersion = res.room.version;
      renderPanel();
    } catch (err) {
      if (err.status === 409) {
        await pollOnce();
      } else {
        statusTextEl.className = "text-xs sm:text-sm font-semibold text-dark-error";
        statusTextEl.textContent = err.message;
      }
    } finally {
      pushing = false;
    }
  }

  function show() {
    panel.hidden = false;
    active = true;
    renderPanel();
  }

  function hide() {
    panel.hidden = true;
    if (room) {
      leave();
    } else {
      active = false;
      stopPolling();
    }
  }

  function autoJoinFromUrl() {
    const code = new URLSearchParams(window.location.search).get("room");
    if (code) {
      panel.hidden = false;
      active = true;
      codeInput.value = code.toUpperCase();
      enterRoomFlow("/api/rooms/join", { gameId, code: code.toUpperCase() });
      return true;
    }
    return false;
  }

  return {
    show,
    hide,
    leave,
    pushState,
    autoJoinFromUrl,
    isActive: () => active,
    isReady: () => Boolean(room && room.status === "playing"),
    getSeat: () => seat,
    getRoom: () => room,
  };
}
