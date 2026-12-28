import { apiRequest, formatCoins } from "/shared/api.js";

/**
 * Shared Online 2P Room, Random Matchmaking, Bet Escrow, RPS First-Turn & Rematch Bar.
 */
export function createOnlineRoom(opts) {
  const { gameId, anchorEl, onEnterOnline, onRoomUpdate, onExitOnline } = opts;

  let active = false;
  let room = null;
  let seat = 0; // 1 or 2
  let lastAppliedVersion = 0;
  let pollTimer = null;
  let pushing = false;
  let finishingSentForRound = 0;

  const panel = document.createElement("div");
  panel.id = "onlineRoomPanel";
  panel.className = "vip-card p-3.5 sm:p-4 border-gold/45 space-y-3";
  panel.hidden = true;
  panel.innerHTML = `
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <div class="flex items-center gap-2 flex-wrap">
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

    <div id="orActiveBar" hidden class="space-y-3">
      <div class="flex items-center justify-between gap-3 flex-wrap px-3 py-2 rounded-xl bg-dark-surface-container border border-gold/30 text-xs">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-dark-on-surface-variant">Mã phòng:</span>
          <span id="orRoomCode" class="font-mono font-extrabold text-sm text-gold tracking-wider">------</span>
          <button id="orCopyBtn" type="button" class="px-2.5 py-1 rounded-lg bg-dark-surface-container-high border border-gold/30 hover:border-gold text-[11px] font-bold text-gold">
            Sao chép link
          </button>
        </div>
        <div id="orPlayersLabel" class="font-mono font-semibold text-dark-secondary">--</div>
      </div>

      <!-- Setup Box: Bet + Rock Paper Scissors + Ready -->
      <div id="orSetupBox" hidden class="p-3.5 rounded-xl bg-dark-surface-container-low border border-gold/35 space-y-3">
        <!-- Bet Row -->
        <div class="flex items-center justify-between gap-3 flex-wrap">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-bold text-gold">Cược 1 ván:</span>
            <input id="orBetInput" type="number" min="0" step="100" value="0"
              class="w-28 rounded-lg bg-dark-surface-container border border-gold/35 focus:border-gold font-mono text-xs font-bold px-2.5 py-1.5 text-gold" />
            <div class="flex items-center gap-1 flex-wrap">
              <button type="button" data-or-bet="0" class="px-2 py-1 rounded-lg bg-dark-surface-container border border-gold/25 hover:border-gold text-[11px] font-mono">0</button>
              <button type="button" data-or-bet="500" class="px-2 py-1 rounded-lg bg-dark-surface-container border border-gold/25 hover:border-gold text-[11px] font-mono">500</button>
              <button type="button" data-or-bet="1000" class="px-2 py-1 rounded-lg bg-dark-surface-container border border-gold/25 hover:border-gold text-[11px] font-mono">1K</button>
              <button type="button" data-or-bet="5000" class="px-2 py-1 rounded-lg bg-dark-surface-container border border-gold/25 hover:border-gold text-[11px] font-mono">5K</button>
              <button type="button" data-or-bet="10000" class="px-2 py-1 rounded-lg bg-dark-surface-container border border-gold/25 hover:border-gold text-[11px] font-mono">10K</button>
            </div>
            <button id="orSetBetBtn" type="button" class="px-3 py-1.5 rounded-lg bg-gold-container text-on-gold-container border border-gold/50 hover:bg-gold hover:text-on-gold text-xs font-bold transition">
              Áp dụng cược
            </button>
          </div>
          <div id="orCurrentBetLabel" class="font-mono text-xs font-bold text-dark-secondary">Mức cược: 0 xu</div>
        </div>

        <!-- RPS Box (Round 1 when firstSeat == 0) -->
        <div id="orRpsBox" class="p-3 rounded-xl bg-dark-surface-container border border-gold/25 flex items-center justify-between gap-3 flex-wrap">
          <div class="space-y-0.5">
            <div class="text-xs font-bold text-gold">Oẳn Tù Tì chọn người đi trước (Ván 1)</div>
            <div id="orRpsStatus" class="text-[11px] text-dark-on-surface-variant">Chọn Đấm, Lá hoặc Kéo — ai thắng sẽ đi trước!</div>
          </div>
          <div id="orRpsBtns" class="flex items-center gap-2">
            <button type="button" data-rps="rock" class="px-3 py-1.5 rounded-xl bg-dark-surface-container-high border border-gold/35 hover:border-gold text-xs font-bold transition">✊ Đấm</button>
            <button type="button" data-rps="paper" class="px-3 py-1.5 rounded-xl bg-dark-surface-container-high border border-gold/35 hover:border-gold text-xs font-bold transition">✋ Lá</button>
            <button type="button" data-rps="scissors" class="px-3 py-1.5 rounded-xl bg-dark-surface-container-high border border-gold/35 hover:border-gold text-xs font-bold transition">✌️ Kéo</button>
          </div>
        </div>

        <!-- First-Turn Notice (when firstSeat is decided) -->
        <div id="orFirstBanner" hidden class="px-3 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs font-semibold text-emerald-200"></div>

        <!-- Ready Status & Button -->
        <div class="flex items-center justify-between gap-3 flex-wrap">
          <div id="orReadyStatus" class="text-xs font-mono text-dark-on-surface-variant">P1: Chưa sẵn sàng • P2: Chưa sẵn sàng</div>
          <button id="orReadyBtn" type="button" class="gold-btn px-4 py-2 rounded-xl text-xs font-extrabold">
            Sẵn sàng vào ván
          </button>
        </div>
      </div>

      <!-- Finished Banner & Rematch -->
      <div id="orFinishedBox" hidden class="p-3 rounded-xl bg-gold-container/40 border border-gold/60 flex items-center justify-between gap-3 flex-wrap">
        <div id="orFinishedText" class="text-xs sm:text-sm font-bold text-gold">Ván đấu kết thúc!</div>
        <button id="orRematchBtn" type="button" class="gold-btn px-4 py-2 rounded-xl text-xs font-extrabold">
          Chơi tiếp (Người thua đi trước)
        </button>
      </div>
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

  const setupBox = panel.querySelector("#orSetupBox");
  const betInput = panel.querySelector("#orBetInput");
  const setBetBtn = panel.querySelector("#orSetBetBtn");
  const currentBetLabel = panel.querySelector("#orCurrentBetLabel");
  const rpsBox = panel.querySelector("#orRpsBox");
  const rpsStatus = panel.querySelector("#orRpsStatus");
  const rpsBtns = panel.querySelector("#orRpsBtns");
  const firstBanner = panel.querySelector("#orFirstBanner");
  const readyStatus = panel.querySelector("#orReadyStatus");
  const readyBtn = panel.querySelector("#orReadyBtn");

  const finishedBox = panel.querySelector("#orFinishedBox");
  const finishedText = panel.querySelector("#orFinishedText");
  const rematchBtn = panel.querySelector("#orRematchBtn");

  async function refreshBalance() {
    try {
      const me = await apiRequest("/api/auth/me");
      const balEl = document.getElementById("balance");
      if (balEl && me) balEl.textContent = formatCoins(me.balance);
    } catch (_) {}
  }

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

    if (room.phase === "waiting" || room.status === "waiting") {
      setupBox.hidden = true;
      finishedBox.hidden = true;
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-gold animate-pulse";
      statusTextEl.textContent = `Đang chờ người chơi khác vào phòng ${room.code}... (Bạn là Người chơi ${seat})`;
      return;
    }

    if (room.phase === "setup") {
      setupBox.hidden = false;
      finishedBox.hidden = true;
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-gold";
      statusTextEl.textContent = `Ván #${(room.roundNum || 0) + 1} — Đặt cược & chuẩn bị vào ván (Bạn là P${seat})`;

      if (document.activeElement !== betInput) {
        betInput.value = String(room.bet || 0);
      }
      currentBetLabel.textContent = `Mức cược đã chốt: ${formatCoins(room.bet || 0)}`;

      if (!room.firstSeat) {
        rpsBox.hidden = false;
        firstBanner.hidden = true;
        const myChoice = room.rps?.[seat - 1] || "";
        const oppChoice = room.rps?.[seat === 1 ? 1 : 0] || "";
        panel.querySelectorAll("[data-rps]").forEach((btn) => {
          btn.disabled = Boolean(myChoice);
          btn.classList.toggle("ring-2", btn.dataset.rps === myChoice);
          btn.classList.toggle("ring-gold", btn.dataset.rps === myChoice);
        });
        if (room.rpsResult) {
          rpsStatus.textContent = room.rpsResult;
        } else if (myChoice && !oppChoice) {
          rpsStatus.textContent = "Bạn đã chọn! Đang chờ đối thủ chọn Đấm/Lá/Kéo...";
        } else if (!myChoice && oppChoice) {
          rpsStatus.textContent = "Đối thủ đã chọn! Đến lượt bạn chọn Đấm, Lá hoặc Kéo.";
        } else {
          rpsStatus.textContent = "Chọn Đấm, Lá hoặc Kéo — ai thắng sẽ được đi trước!";
        }
      } else {
        rpsBox.hidden = true;
        firstBanner.hidden = false;
        const firstName = room.players?.[room.firstSeat - 1] || `P${room.firstSeat}`;
        firstBanner.textContent = room.rpsResult || `P${room.firstSeat} (${firstName}) được quyền đi trước!`;
      }

      const r1 = room.ready?.[0] ? "✓ Sẵn sàng" : "⏳ Chờ";
      const r2 = room.ready?.[1] ? "✓ Sẵn sàng" : "⏳ Chờ";
      readyStatus.textContent = `P1: ${r1}  •  P2: ${r2}`;
      const myReady = Boolean(room.ready?.[seat - 1]);
      readyBtn.disabled = myReady || !room.firstSeat;
      readyBtn.textContent = !room.firstSeat
        ? "Chờ kết quả Đấm/Lá/Kéo..."
        : myReady
        ? "Đã sẵn sàng (chờ đối thủ)"
        : `Sẵn sàng vào ván (${formatCoins(room.bet || 0)})`;
      return;
    }

    if (room.phase === "playing") {
      setupBox.hidden = true;
      finishedBox.hidden = true;
      const firstName = room.players?.[room.firstSeat - 1] || `P${room.firstSeat}`;
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-dark-secondary";
      statusTextEl.textContent = `Ván #${room.roundNum || 1} đang diễn ra • Cược: ${formatCoins(room.bet || 0)} • Đi trước: P${room.firstSeat} (${firstName}) • Bạn là P${seat}`;
      return;
    }

    if (room.phase === "finished") {
      setupBox.hidden = true;
      finishedBox.hidden = false;
      const wSeat = room.winnerSeat;
      const bet = room.bet || 0;
      if (wSeat === 0) {
        finishedText.textContent = `Ván #${room.roundNum} hòa! Đã hoàn ${formatCoins(bet)}.`;
      } else {
        const wName = room.players?.[wSeat - 1] || `P${wSeat}`;
        const lSeat = room.lastLoserSeat || (wSeat === 1 ? 2 : 1);
        finishedText.textContent = `P${wSeat} (${wName}) thắng${bet > 0 ? ` +${formatCoins(bet * 2)}` : ""}! Ván sau P${lSeat} đi trước.`;
      }
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-gold";
      statusTextEl.textContent = `Ván #${room.roundNum} đã kết thúc — bấm "Chơi tiếp" để đấu ván mới!`;
    }
  }

  function applyRoomSnapshot(nextRoom, nextSeat, forceNotify = false) {
    const prevVersion = lastAppliedVersion;
    const prevStatus = room?.status;
    const prevPhase = room?.phase;
    room = nextRoom;
    seat = nextSeat;
    renderPanel();

    const versionChanged = nextRoom.version !== prevVersion;
    const statusChanged = nextRoom.status !== prevStatus;
    const phaseChanged = nextRoom.phase !== prevPhase;
    if (versionChanged) {
      lastAppliedVersion = nextRoom.version;
    }

    if (phaseChanged && (nextRoom.phase === "playing" || nextRoom.phase === "finished")) {
      refreshBalance();
    }

    if (forceNotify || versionChanged || statusChanged || phaseChanged) {
      onRoomUpdate?.(room, seat, { versionChanged, statusChanged, phaseChanged });
    }
  }

  async function pollOnce() {
    if (!active || !room || pushing) return;
    try {
      const res = await apiRequest(`/api/rooms/${encodeURIComponent(room.code)}`);
      if (res.room) {
        applyRoomSnapshot(res.room, res.seat);
      }
    } catch (_) {}
  }

  function startPolling() {
    stopPolling();
    pollTimer = setInterval(pollOnce, 800);
  }

  async function postRoomAction(path, body = {}) {
    if (!room) return null;
    try {
      const res = await apiRequest(`/api/rooms/${encodeURIComponent(room.code)}${path}`, {
        method: "POST",
        body,
      });
      if (res.room) {
        applyRoomSnapshot(res.room, res.seat || seat, true);
      }
      return res;
    } catch (err) {
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-dark-error";
      statusTextEl.textContent = err.message;
      return null;
    }
  }

  async function enterRoomFlow(apiPath, body) {
    statusTextEl.className = "text-xs sm:text-sm font-semibold text-gold";
    statusTextEl.textContent = "Đang kết nối phòng...";
    try {
      const res = await apiRequest(apiPath, { method: "POST", body });
      active = true;
      finishingSentForRound = 0;
      lastAppliedVersion = res.room.version;
      room = res.room;
      seat = res.seat;
      renderPanel();
      startPolling();
      onEnterOnline?.(seat, room);
      onRoomUpdate?.(room, seat, { versionChanged: true, statusChanged: true, phaseChanged: true });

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

  panel.querySelectorAll("[data-or-bet]").forEach((btn) => {
    btn.addEventListener("click", () => {
      betInput.value = btn.dataset.orBet;
      postRoomAction("/bet", { bet: Number(btn.dataset.orBet) });
    });
  });

  setBetBtn.addEventListener("click", () => {
    const val = Math.max(0, Math.floor(Number(betInput.value) || 0));
    postRoomAction("/bet", { bet: val });
  });

  panel.querySelectorAll("[data-rps]").forEach((btn) => {
    btn.addEventListener("click", () => {
      postRoomAction("/rps", { choice: btn.dataset.rps });
    });
  });

  readyBtn.addEventListener("click", () => {
    postRoomAction("/ready");
  });

  rematchBtn.addEventListener("click", () => {
    finishingSentForRound = 0;
    postRoomAction("/rematch");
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
    finishingSentForRound = 0;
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
    if (!room || room.phase !== "playing") return;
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

  async function reportFinish(winnerSeat) {
    if (!room || room.phase !== "playing") return;
    const rNum = room.roundNum || 1;
    if (finishingSentForRound === rNum) return;
    finishingSentForRound = rNum;
    await postRoomAction("/finish", { winnerSeat });
  }

  async function requestRematch() {
    if (!room) return;
    finishingSentForRound = 0;
    await postRoomAction("/rematch");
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
    reportFinish,
    requestRematch,
    autoJoinFromUrl,
    isActive: () => active,
    isReady: () => Boolean(room && room.status === "playing" && room.phase === "playing"),
    getSeat: () => seat,
    getFirstSeat: () => (room?.firstSeat || 1),
    getRoom: () => room,
  };
}
