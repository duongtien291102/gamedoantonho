import { apiRequest, formatCoins } from "/shared/api.js";

const RPS_ICONS = {
  rock: "✊",
  paper: "✋",
  scissors: "✌️",
  picked: "🔒",
};

const RPS_NAMES = {
  rock: "Đấm",
  paper: "Lá",
  scissors: "Kéo",
  picked: "Đã chọn",
};

/**
 * Shared Online 2P Room UX:
 * - Pre-match desired bet + live open-rooms list
 * - Focused center modal during waiting / setup / finished (prevents dead clicks on board)
 * - 1-tap bet chips + "Đồng ý cược" button
 * - Visual Rock-Paper-Scissors face-off for Round 1, loser-first for Rematch
 * - Web Audio API notification chimes (muteable)
 */
export function createOnlineRoom(opts) {
  const { gameId, anchorEl, onEnterOnline, onRoomUpdate, onExitOnline } = opts;

  let active = false;
  let room = null;
  let seat = 0; // 1 or 2
  let lastAppliedVersion = 0;
  let pollTimer = null;
  let eventSource = null;
  let openListTimer = null;
  const sessionKey = `hv_room_${gameId}`;
  let pushing = false;
  let finishingSentForRound = 0;
  let desiredBet = 0;
  let desiredMaxPlayers = Number(opts.defaultMaxPlayers) || 2;
  if (desiredMaxPlayers < 2) desiredMaxPlayers = 2;
  if (desiredMaxPlayers > 4) desiredMaxPlayers = 4;
  let modalMinimized = false;
  let soundEnabled = localStorage.getItem("lxx_room_sound") !== "0";
  let audioCtx = null;

  function playChime(kind = "ping") {
    if (!soundEnabled) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});

      const now = audioCtx.currentTime;
      const seq =
        kind === "join"
          ? [523.25, 659.25]
          : kind === "start"
          ? [523.25, 659.25, 783.99]
          : kind === "win"
          ? [659.25, 783.99, 1046.5]
          : [587.33];

      seq.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.06, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.18);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.2);
      });
    } catch (_) {}
  }

  // Compact top bar inside page flow
  const panel = document.createElement("div");
  panel.id = "onlineRoomPanel";
  panel.className = "vip-card p-3.5 sm:p-4 border-gold/45 space-y-3";
  panel.hidden = true;
  panel.innerHTML = `
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <div class="flex items-center gap-2 flex-wrap">
        <span id="orModeBadge" class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-dark-secondary-container text-dark-secondary border border-dark-secondary/40">2-4 NGƯỜI ONLINE</span>
        <span id="orStatusText" class="text-xs sm:text-sm font-semibold text-gold">Chọn mức cược, ghép ngẫu nhiên hoặc vào bàn đang chờ</span>
      </div>
      <div class="flex items-center gap-2">
        <button id="orSoundBtn" type="button" title="Bật/tắt âm báo" class="px-2.5 py-1 rounded-full text-xs bg-dark-surface-container border border-gold/25 hover:border-gold">
          ${soundEnabled ? "🔊" : "🔇"}
        </button>
        <button id="orOpenModalBtn" type="button" hidden class="px-3 py-1 rounded-full text-xs font-bold bg-gold-container text-on-gold-container border border-gold/50 hover:bg-gold hover:text-on-gold transition">
          Mở bảng phòng
        </button>
        <button id="orLeaveBtn" type="button" hidden class="px-3 py-1 rounded-full text-xs font-bold bg-tai/20 text-dark-error border border-tai/40 hover:bg-tai/30 transition">
          Rời phòng
        </button>
      </div>
    </div>

    <!-- Pre-room Lobby: Desired Bet + Quick Match + Open Rooms -->
    <div id="orLobbyControls" class="space-y-3">
      <div class="flex items-center justify-between gap-3 flex-wrap p-3 rounded-xl bg-dark-surface-container border border-gold/25">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-xs font-bold text-gold">Số người:</span>
          <div class="flex items-center gap-1" id="orLobbyPlayersChips">
            <button type="button" data-lobby-max="2" class="or-lmax ${desiredMaxPlayers === 2 ? "active bg-gold text-on-gold font-bold" : "bg-dark-surface-container-high"} px-2.5 py-1 rounded-lg border border-gold/25 text-xs font-mono">2P</button>
            <button type="button" data-lobby-max="3" class="or-lmax ${desiredMaxPlayers === 3 ? "active bg-gold text-on-gold font-bold" : "bg-dark-surface-container-high"} px-2.5 py-1 rounded-lg border border-gold/25 text-xs font-mono">3P</button>
            <button type="button" data-lobby-max="4" class="or-lmax ${desiredMaxPlayers === 4 ? "active bg-gold text-on-gold font-bold" : "bg-dark-surface-container-high"} px-2.5 py-1 rounded-lg border border-gold/25 text-xs font-mono">4P</button>
          </div>
          <span class="text-xs font-bold text-gold ml-1">Cược:</span>
          <div class="flex items-center gap-1.5 flex-wrap" id="orLobbyBetChips">
            <button type="button" data-lobby-bet="0" class="or-lbet active px-2.5 py-1 rounded-lg bg-gold text-on-gold text-xs font-mono font-bold">Miễn phí</button>
            <button type="button" data-lobby-bet="500" class="or-lbet px-2.5 py-1 rounded-lg bg-dark-surface-container-high border border-gold/25 text-xs font-mono">500</button>
            <button type="button" data-lobby-bet="1000" class="or-lbet px-2.5 py-1 rounded-lg bg-dark-surface-container-high border border-gold/25 text-xs font-mono">1K</button>
            <button type="button" data-lobby-bet="5000" class="or-lbet px-2.5 py-1 rounded-lg bg-dark-surface-container-high border border-gold/25 text-xs font-mono">5K</button>
            <button type="button" data-lobby-bet="10000" class="or-lbet px-2.5 py-1 rounded-lg bg-dark-surface-container-high border border-gold/25 text-xs font-mono">10K</button>
          </div>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <button id="orMatchmakeBtn" type="button" class="gold-btn px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">
            <span class="material-symbols-outlined text-[16px]">shuffle</span>
            Ghép ngẫu nhiên
          </button>
          <button id="orCreateBtn" type="button" class="felt-btn px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">
            <span class="material-symbols-outlined text-[16px]">add_box</span>
            Tạo phòng riêng
          </button>
        </div>
      </div>

      <div class="flex items-center justify-between gap-3 flex-wrap">
        <div class="text-xs font-bold text-dark-on-surface-variant flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          <span>Bàn đang chờ người chơi (<span id="orOpenCount">0</span>)</span>
        </div>
        <form id="orJoinForm" class="flex items-center gap-1.5">
          <input id="orCodeInput" type="text" maxlength="12" placeholder="Nhập mã phòng..."
            class="w-36 rounded-xl bg-dark-surface-container border border-gold/35 focus:border-gold text-xs font-mono uppercase px-3 py-1.5" />
          <button type="submit" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-dark-surface-container border border-gold/45 hover:border-gold text-gold transition">
            Vào mã
          </button>
        </form>
      </div>

      <div id="orOpenList" class="grid grid-cols-1 sm:grid-cols-2 gap-2"></div>
    </div>

    <!-- Active In-Room Compact Strip -->
    <div id="orActiveBar" hidden class="flex items-center justify-between gap-3 flex-wrap px-3 py-2 rounded-xl bg-dark-surface-container border border-gold/30 text-xs">
      <div class="flex items-center gap-2 flex-wrap">
        <span class="text-dark-on-surface-variant">Phòng:</span>
        <span id="orRoomCode" class="font-mono font-extrabold text-sm text-gold tracking-wider">------</span>
        <button id="orCopyBtn" type="button" class="px-2 py-0.5 rounded-lg bg-dark-surface-container-high border border-gold/30 hover:border-gold text-[11px] font-bold text-gold">
          Sao chép link
        </button>
        <span id="orRpsCompactBadge" hidden class="px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold"></span>
      </div>
      <div id="orPlayersLabel" class="font-mono font-semibold text-dark-secondary">--</div>
    </div>
  `;

  // Centered Focused Modal for Waiting / Setup (Bet + RPS) / Finished
  const modal = document.createElement("div");
  modal.id = "onlineRoomModal";
  modal.className = "fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4";
  modal.hidden = true;
  modal.innerHTML = `
    <div class="vip-card w-full max-w-[540px] p-5 sm:p-6 border-gold/70 shadow-2xl space-y-4 relative">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-extrabold bg-gold-container text-on-gold-container border border-gold/50" id="ormCodePill">#------</span>
          <span class="text-xs font-bold text-dark-secondary" id="ormRoundLabel">Ván #1</span>
        </div>
        <div class="flex items-center gap-2">
          <button id="ormMinimizeBtn" type="button" class="px-2.5 py-1 rounded-lg bg-dark-surface-container border border-gold/25 hover:border-gold text-[11px] text-dark-on-surface-variant">
            Thu gọn
          </button>
          <button id="ormLeaveBtn" type="button" class="px-2.5 py-1 rounded-lg bg-tai/20 border border-tai/40 text-[11px] font-bold text-dark-error hover:bg-tai/30">
            Rời phòng
          </button>
        </div>
      </div>

      <!-- Waiting Body -->
      <div id="ormWaitingBody" hidden class="py-6 text-center space-y-4">
        <div class="w-14 h-14 mx-auto rounded-full bg-gold-container/60 border-2 border-gold/60 flex items-center justify-center text-2xl animate-pulse">
          ⏳
        </div>
        <div class="space-y-1">
          <h3 class="font-display font-extrabold text-lg text-gold">Đang chờ đối thủ vào bàn...</h3>
          <p class="text-xs text-dark-on-surface-variant">Chia sẻ mã phòng hoặc đường dẫn bên dưới cho bạn bè, hoặc chờ người chơi khác ghép ngẫu nhiên.</p>
        </div>
        <div class="flex items-center justify-center gap-2 flex-wrap">
          <span id="ormWaitCode" class="px-4 py-2 rounded-xl bg-dark-surface-container border border-gold/50 font-mono font-extrabold text-xl text-gold tracking-widest">------</span>
          <button id="ormCopyBtn" type="button" class="gold-btn px-4 py-2.5 rounded-xl text-xs">Sao chép link mời</button>
        </div>
        <div id="ormWaitBetBadge" class="text-xs font-mono text-dark-secondary">Mức cược phòng: 0 xu</div>
        <div id="ormWaitPlayersList" class="text-xs text-dark-on-surface-variant font-mono"></div>
        <button id="ormStartNowBtn" type="button" hidden class="felt-btn px-5 py-2.5 rounded-xl text-xs font-extrabold mx-auto">
          Bắt đầu ngay với số người hiện tại
        </button>
      </div>

      <!-- Setup Body (Bet + RPS) -->
      <div id="ormSetupBody" hidden class="space-y-4">
        <!-- Players header -->
        <div id="ormPlayersGrid" class="grid grid-cols-2 gap-2.5">
          <div id="ormCardP1" class="p-2.5 rounded-xl bg-dark-surface-container border border-gold/30 text-center">
            <div class="text-[11px] text-dark-on-surface-variant">Người chơi 1</div>
            <div id="ormNameP1" class="font-display font-bold text-sm text-gold truncate">--</div>
            <div id="ormReadyP1" class="text-[11px] font-mono mt-0.5">⏳ Đang chọn</div>
          </div>
          <div id="ormCardP2" class="p-2.5 rounded-xl bg-dark-surface-container border border-gold/30 text-center">
            <div class="text-[11px] text-dark-on-surface-variant">Người chơi 2</div>
            <div id="ormNameP2" class="font-display font-bold text-sm text-dark-secondary truncate">--</div>
            <div id="ormReadyP2" class="text-[11px] font-mono mt-0.5">⏳ Đang chọn</div>
          </div>
        </div>

        <!-- Step 1: 1-tap Bet -->
        <div class="p-3.5 rounded-xl bg-dark-surface-container-low border border-gold/30 space-y-2.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="text-xs font-bold text-gold">1. Chọn tiền cược 1 ván</span>
            <span id="ormBetBadge" class="font-mono text-xs font-extrabold text-dark-secondary">0 xu</span>
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" data-or-bet="0" class="orm-bchip px-2.5 py-1.5 rounded-lg bg-dark-surface-container border border-gold/30 hover:border-gold text-xs font-mono font-bold">0</button>
            <button type="button" data-or-bet="500" class="orm-bchip px-2.5 py-1.5 rounded-lg bg-dark-surface-container border border-gold/30 hover:border-gold text-xs font-mono font-bold">500</button>
            <button type="button" data-or-bet="1000" class="orm-bchip px-2.5 py-1.5 rounded-lg bg-dark-surface-container border border-gold/30 hover:border-gold text-xs font-mono font-bold">1K</button>
            <button type="button" data-or-bet="5000" class="orm-bchip px-2.5 py-1.5 rounded-lg bg-dark-surface-container border border-gold/30 hover:border-gold text-xs font-mono font-bold">5K</button>
            <button type="button" data-or-bet="10000" class="orm-bchip px-2.5 py-1.5 rounded-lg bg-dark-surface-container border border-gold/30 hover:border-gold text-xs font-mono font-bold">10K</button>
            <div class="flex items-center gap-1 ml-auto">
              <input id="ormBetInput" type="number" min="0" step="100" value="0"
                class="w-24 rounded-lg bg-dark-surface-container border border-gold/35 focus:border-gold font-mono text-xs font-bold px-2 py-1.5 text-gold" />
              <button id="ormSetBetBtn" type="button" class="px-2.5 py-1.5 rounded-lg bg-gold-container text-on-gold-container border border-gold/50 text-xs font-bold">Đặt</button>
            </div>
          </div>
          <button id="ormAgreeBetBtn" type="button" hidden class="felt-btn w-full py-2 rounded-xl text-xs font-extrabold">
            ✓ Đồng ý mức cược này
          </button>
        </div>

        <!-- Step 2: RPS Face-Off (Round 1) OR Loser-First Banner (Round 2+) -->
        <div id="ormRpsBox" class="p-3.5 rounded-xl bg-dark-surface-container-low border border-gold/30 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold text-gold">2. Oẳn Tù Tì chọn người đi trước</span>
            <span class="text-[11px] text-dark-on-surface-variant">Ai thắng đi trước</span>
          </div>
          <div class="grid grid-cols-3 items-center gap-2 text-center">
            <div class="p-2.5 rounded-xl bg-dark-surface-container border border-gold/25">
              <div class="text-[10px] text-dark-on-surface-variant">Bạn</div>
              <div id="ormRpsMine" class="text-2xl my-1">❓</div>
              <div id="ormRpsMineLabel" class="text-[11px] font-semibold text-gold">Chưa chọn</div>
            </div>
            <div class="font-display font-extrabold text-sm text-gold">VS</div>
            <div class="p-2.5 rounded-xl bg-dark-surface-container border border-gold/25">
              <div class="text-[10px] text-dark-on-surface-variant">Đối thủ</div>
              <div id="ormRpsOpp" class="text-2xl my-1">❓</div>
              <div id="ormRpsOppLabel" class="text-[11px] font-semibold text-dark-secondary">Đang chọn</div>
            </div>
          </div>
          <div id="ormRpsStatus" class="text-center text-xs font-semibold text-gold">Chọn Đấm, Lá hoặc Kéo!</div>
          <div class="grid grid-cols-3 gap-2">
            <button type="button" data-rps="rock" class="py-2.5 rounded-xl bg-dark-surface-container border border-gold/40 hover:border-gold hover:bg-dark-surface-container-high text-xs sm:text-sm font-bold transition">✊ Đấm</button>
            <button type="button" data-rps="paper" class="py-2.5 rounded-xl bg-dark-surface-container border border-gold/40 hover:border-gold hover:bg-dark-surface-container-high text-xs sm:text-sm font-bold transition">✋ Lá</button>
            <button type="button" data-rps="scissors" class="py-2.5 rounded-xl bg-dark-surface-container border border-gold/40 hover:border-gold hover:bg-dark-surface-container-high text-xs sm:text-sm font-bold transition">✌️ Kéo</button>
          </div>
        </div>

        <div id="ormFirstBanner" hidden class="p-3 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-center text-xs sm:text-sm font-bold text-emerald-200"></div>

        <button id="ormReadyBtn" type="button" class="gold-btn w-full py-3 rounded-xl text-sm font-extrabold">
          Sẵn sàng vào ván
        </button>
      </div>

      <!-- Finished Body -->
      <div id="ormFinishedBody" hidden class="py-4 text-center space-y-4">
        <div class="text-4xl" id="ormFinishEmoji">🏆</div>
        <h3 id="ormFinishTitle" class="font-display font-extrabold text-xl text-gold">Kết thúc ván!</h3>
        <p id="ormFinishSub" class="text-xs sm:text-sm text-dark-on-surface-variant">--</p>
        <div class="flex items-center gap-2.5">
          <button id="ormViewBoardBtn" type="button" class="flex-1 py-2.5 rounded-xl bg-dark-surface-container border border-gold/35 hover:border-gold text-xs font-bold">
            Xem lại bàn cờ
          </button>
          <button id="ormRematchBtn" type="button" class="flex-[2] gold-btn py-2.5 rounded-xl text-xs sm:text-sm font-extrabold">
            Chơi tiếp (Người thua đi trước)
          </button>
        </div>
      </div>
    </div>
  `;

  if (anchorEl && anchorEl.parentNode) {
    anchorEl.parentNode.insertBefore(panel, anchorEl.nextSibling);
    document.body.appendChild(modal);
  }

  const statusTextEl = panel.querySelector("#orStatusText");
  const soundBtn = panel.querySelector("#orSoundBtn");
  const openModalBtn = panel.querySelector("#orOpenModalBtn");
  const leaveBtn = panel.querySelector("#orLeaveBtn");
  const lobbyControls = panel.querySelector("#orLobbyControls");
  const matchmakeBtn = panel.querySelector("#orMatchmakeBtn");
  const createBtn = panel.querySelector("#orCreateBtn");
  const joinForm = panel.querySelector("#orJoinForm");
  const codeInput = panel.querySelector("#orCodeInput");
  const openCountEl = panel.querySelector("#orOpenCount");
  const openListEl = panel.querySelector("#orOpenList");
  const activeBar = panel.querySelector("#orActiveBar");
  const roomCodeEl = panel.querySelector("#orRoomCode");
  const copyBtn = panel.querySelector("#orCopyBtn");
  const rpsCompactBadge = panel.querySelector("#orRpsCompactBadge");
  const playersLabelEl = panel.querySelector("#orPlayersLabel");

  const ormCodePill = modal.querySelector("#ormCodePill");
  const ormRoundLabel = modal.querySelector("#ormRoundLabel");
  const ormMinimizeBtn = modal.querySelector("#ormMinimizeBtn");
  const ormLeaveBtn = modal.querySelector("#ormLeaveBtn");
  const ormWaitingBody = modal.querySelector("#ormWaitingBody");
  const ormWaitCode = modal.querySelector("#ormWaitCode");
  const ormCopyBtn = modal.querySelector("#ormCopyBtn");
  const ormWaitBetBadge = modal.querySelector("#ormWaitBetBadge");
  const ormWaitPlayersList = modal.querySelector("#ormWaitPlayersList");
  const ormStartNowBtn = modal.querySelector("#ormStartNowBtn");
  const ormPlayersGrid = modal.querySelector("#ormPlayersGrid");
  const ormSetupBody = modal.querySelector("#ormSetupBody");
  const ormNameP1 = modal.querySelector("#ormNameP1");
  const ormNameP2 = modal.querySelector("#ormNameP2");
  const ormReadyP1 = modal.querySelector("#ormReadyP1");
  const ormReadyP2 = modal.querySelector("#ormReadyP2");
  const ormBetBadge = modal.querySelector("#ormBetBadge");
  const ormBetInput = modal.querySelector("#ormBetInput");
  const ormSetBetBtn = modal.querySelector("#ormSetBetBtn");
  const ormAgreeBetBtn = modal.querySelector("#ormAgreeBetBtn");
  const ormRpsBox = modal.querySelector("#ormRpsBox");
  const ormRpsMine = modal.querySelector("#ormRpsMine");
  const ormRpsMineLabel = modal.querySelector("#ormRpsMineLabel");
  const ormRpsOpp = modal.querySelector("#ormRpsOpp");
  const ormRpsOppLabel = modal.querySelector("#ormRpsOppLabel");
  const ormRpsStatus = modal.querySelector("#ormRpsStatus");
  const ormFirstBanner = modal.querySelector("#ormFirstBanner");
  const ormReadyBtn = modal.querySelector("#ormReadyBtn");
  const ormFinishedBody = modal.querySelector("#ormFinishedBody");
  const ormFinishEmoji = modal.querySelector("#ormFinishEmoji");
  const ormFinishTitle = modal.querySelector("#ormFinishTitle");
  const ormFinishSub = modal.querySelector("#ormFinishSub");
  const ormViewBoardBtn = modal.querySelector("#ormViewBoardBtn");
  const ormRematchBtn = modal.querySelector("#ormRematchBtn");

  async function refreshBalance() {
    try {
      const me = await apiRequest("/api/auth/me");
      const balEl = document.getElementById("balance");
      if (balEl && me) balEl.textContent = formatCoins(me.balance);
    } catch (_) {}
  }

  async function fetchOpenRooms() {
    if (!active || room) return;
    try {
      const res = await apiRequest(`/api/rooms/open?gameId=${encodeURIComponent(gameId)}`);
      const list = res.rooms || [];
      openCountEl.textContent = String(list.length);
      if (list.length === 0) {
        openListEl.innerHTML = `<div class="col-span-full text-xs text-dark-on-surface-variant py-1">Chưa có bàn nào đang chờ — bấm "Ghép ngẫu nhiên" hoặc "Tạo phòng riêng" để mở bàn!</div>`;
        return;
      }
      openListEl.innerHTML = list
        .map(
          (r) => `
          <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-dark-surface-container border border-gold/30 text-xs">
            <div class="min-w-0">
              <div class="font-mono font-bold text-gold">#${r.code} • ${r.host}</div>
              <div class="text-[11px] text-dark-secondary">Cược: ${formatCoins(r.bet || 0)} • ${r.playerCount || 1}/${r.maxPlayers || 2} người</div>
            </div>
            <button type="button" data-join-code="${r.code}" class="gold-btn px-3 py-1.5 rounded-lg text-xs shrink-0">
              Vào chơi
            </button>
          </div>
        `
        )
        .join("");

      openListEl.querySelectorAll("[data-join-code]").forEach((btn) => {
        btn.addEventListener("click", () => {
          enterRoomFlow("/api/rooms/join", { gameId, code: btn.dataset.joinCode });
        });
      });
    } catch (_) {}
  }

  function startOpenListPolling() {
    stopOpenListPolling();
    fetchOpenRooms();
    openListTimer = setInterval(fetchOpenRooms, 3000);
  }

  function stopOpenListPolling() {
    if (openListTimer) {
      clearInterval(openListTimer);
      openListTimer = null;
    }
  }

  function stopPolling() {
    if (eventSource) {
      try { eventSource.close(); } catch (_) {}
      eventSource = null;
    }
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
      openModalBtn.hidden = true;
      modal.hidden = true;
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-gold";
      statusTextEl.textContent = "Chọn mức cược, ghép ngẫu nhiên hoặc vào bàn đang chờ";
      return;
    }

    lobbyControls.hidden = true;
    activeBar.hidden = false;
    leaveBtn.hidden = false;
    roomCodeEl.textContent = room.code;
    ormCodePill.textContent = `#${room.code}`;
    ormRoundLabel.textContent = `Ván #${(room.roundNum || 0) + (room.phase === "playing" || room.phase === "finished" ? 0 : 1)}`;

    const activeNames = (room.players || []).map((p, idx) => (p ? `P${idx + 1}: ${p}` : null)).filter(Boolean);
    const activeCount = room.playerCount || activeNames.length || 1;
    const maxP = room.maxPlayers || Math.max(2, (room.players || []).length);
    playersLabelEl.textContent = activeNames.join("  •  ") || "Đang chờ...";

    if (room.rpsResult) {
      rpsCompactBadge.hidden = false;
      rpsCompactBadge.textContent = room.rpsResult;
    } else {
      rpsCompactBadge.hidden = true;
    }

    const shouldShowModal = !modalMinimized && (room.phase === "waiting" || room.phase === "setup" || room.phase === "finished");
    modal.hidden = !shouldShowModal;
    openModalBtn.hidden = room.phase === "playing" || shouldShowModal;

    if (room.phase === "waiting" || room.status === "waiting") {
      ormWaitingBody.hidden = false;
      ormSetupBody.hidden = true;
      ormFinishedBody.hidden = true;
      ormWaitCode.textContent = room.code;
      ormWaitBetBadge.textContent = `Mức cược phòng: ${formatCoins(room.bet || 0)} • ${activeCount}/${maxP} người`;
      if (ormWaitPlayersList) {
        ormWaitPlayersList.textContent = activeNames.length ? `Trong phòng: ${activeNames.join(", ")}` : "";
      }
      if (ormStartNowBtn) {
        ormStartNowBtn.hidden = !(seat === 1 && maxP > 2 && activeCount >= 2);
      }
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-gold animate-pulse";
      statusTextEl.textContent = `Đang chờ thêm người chơi (${activeCount}/${maxP}) vào phòng ${room.code}...`;
      return;
    }

    if (room.phase === "setup") {
      ormWaitingBody.hidden = true;
      ormSetupBody.hidden = false;
      ormFinishedBody.hidden = true;
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-gold";
      statusTextEl.textContent = `Ván #${(room.roundNum || 0) + 1} — Chốt cược & người đi trước (Bạn là P${seat})`;

      if (ormPlayersGrid) {
        ormPlayersGrid.className = activeCount === 3 ? "grid grid-cols-3 gap-2" : "grid grid-cols-2 gap-2.5";
        const seatEntries = (room.players || [])
          .map((name, idx) => ({ seatNo: idx + 1, name, ready: Boolean(room.ready?.[idx]) }))
          .filter((e) => e.name);
        ormPlayersGrid.innerHTML = seatEntries
          .map(
            (e) => `
            <div class="p-2.5 rounded-xl bg-dark-surface-container border ${e.seatNo === seat ? "border-gold/70" : "border-gold/30"} text-center">
              <div class="text-[11px] text-dark-on-surface-variant">Người chơi ${e.seatNo}</div>
              <div class="font-display font-bold text-sm ${e.seatNo === 1 ? "text-gold" : "text-dark-secondary"} truncate">${e.name}${e.seatNo === seat ? " (Bạn)" : ""}</div>
              <div class="text-[11px] font-mono mt-0.5 ${e.ready ? "text-dark-secondary" : "text-dark-on-surface-variant"}">${e.ready ? "✓ Đã chốt cược" : "⏳ Chưa chốt"}</div>
            </div>`
          )
          .join("");
      }

      const betVal = room.bet || 0;
      ormBetBadge.textContent = formatCoins(betVal);
      if (document.activeElement !== ormBetInput) {
        ormBetInput.value = String(betVal);
      }
      modal.querySelectorAll(".orm-bchip").forEach((b) => {
        const activeChip = Number(b.dataset.orBet) === betVal;
        b.classList.toggle("bg-gold", activeChip);
        b.classList.toggle("text-on-gold", activeChip);
      });

      const myReady = Boolean(room.ready?.[seat - 1]);
      const anyOtherReady = (room.players || []).some((p, idx) => p && idx !== seat - 1 && room.ready?.[idx]);
      ormAgreeBetBtn.hidden = !(anyOtherReady && !myReady);
      ormAgreeBetBtn.textContent = `✓ Đồng ý mức cược ${formatCoins(betVal)}`;

      if (activeCount >= 3) {
        ormRpsBox.hidden = true;
        ormFirstBanner.hidden = false;
        if (room.firstSeat) {
          const firstName = room.players?.[room.firstSeat - 1] || `P${room.firstSeat}`;
          ormFirstBanner.textContent = room.rpsResult || `P${room.firstSeat} (${firstName}) được quyền đi trước!`;
        } else {
          ormFirstBanner.textContent = `Phòng ${activeCount} người: khi tất cả Sẵn sàng sẽ tự bốc thăm người đi trước!`;
        }
        ormReadyBtn.disabled = myReady;
        ormReadyBtn.textContent = myReady
          ? "Đã sẵn sàng — đang chờ người chơi khác..."
          : `Sẵn sàng vào ván (${formatCoins(betVal)})`;
        return;
      }

      if (!room.firstSeat) {
        ormRpsBox.hidden = false;
        ormFirstBanner.hidden = true;
        const myChoice = room.rps?.[seat - 1] || "";
        const oppChoice = room.rps?.[seat === 1 ? 1 : 0] || "";
        ormRpsMine.textContent = RPS_ICONS[myChoice] || "❓";
        ormRpsMineLabel.textContent = RPS_NAMES[myChoice] || "Chưa chọn";
        ormRpsOpp.textContent = RPS_ICONS[oppChoice] || "❓";
        ormRpsOppLabel.textContent = RPS_NAMES[oppChoice] || "Đang chọn";

        modal.querySelectorAll("[data-rps]").forEach((btn) => {
          btn.disabled = Boolean(myChoice);
          btn.classList.toggle("ring-2", btn.dataset.rps === myChoice);
          btn.classList.toggle("ring-gold", btn.dataset.rps === myChoice);
        });

        if (room.rpsResult) {
          ormRpsStatus.textContent = room.rpsResult;
        } else if (myChoice && !oppChoice) {
          ormRpsStatus.textContent = "Bạn đã chọn! Đang chờ đối thủ...";
        } else if (!myChoice && oppChoice) {
          ormRpsStatus.textContent = "Đối thủ đã chọn! Đến lượt bạn chọn Đấm/Lá/Kéo.";
        } else {
          ormRpsStatus.textContent = "Chọn Đấm, Lá hoặc Kéo — ai thắng đi trước!";
        }
      } else {
        ormRpsBox.hidden = true;
        ormFirstBanner.hidden = false;
        const firstName = room.players?.[room.firstSeat - 1] || `P${room.firstSeat}`;
        ormFirstBanner.textContent = room.rpsResult || `P${room.firstSeat} (${firstName}) được quyền đi trước!`;
      }

      ormReadyBtn.disabled = myReady || !room.firstSeat;
      ormReadyBtn.textContent = !room.firstSeat
        ? "Chờ kết quả Đấm / Lá / Kéo..."
        : myReady
        ? "Đã sẵn sàng — đang chờ đối thủ..."
        : `Sẵn sàng vào ván (${formatCoins(betVal)})`;
      return;
    }

    if (room.phase === "playing") {
      modal.hidden = true;
      openModalBtn.hidden = true;
      const firstName = room.players?.[room.firstSeat - 1] || `P${room.firstSeat}`;
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-dark-secondary";
      statusTextEl.textContent = `Ván #${room.roundNum || 1} • Cược: ${formatCoins(room.bet || 0)} • Đi trước: P${room.firstSeat} (${firstName}) • Bạn là P${seat}`;
      return;
    }

    if (room.phase === "finished") {
      ormWaitingBody.hidden = true;
      ormSetupBody.hidden = true;
      ormFinishedBody.hidden = false;
      const wSeat = room.winnerSeat;
      const bet = room.bet || 0;
      const lSeat = room.lastLoserSeat || (wSeat === 1 ? 2 : 1);

      if (wSeat === 0) {
        ormFinishEmoji.textContent = "🤝";
        ormFinishTitle.textContent = `Ván #${room.roundNum} Hòa!`;
        ormFinishSub.textContent = `Đã hoàn ${formatCoins(bet)} cho mỗi người. Ván sau P${lSeat} đi trước.`;
      } else if (wSeat === seat) {
        ormFinishEmoji.textContent = "🏆";
        ormFinishTitle.textContent = "Bạn đã thắng!";
        ormFinishSub.textContent = `${bet > 0 ? `Nhận thưởng +${formatCoins(bet * activeCount)}! ` : ""}Ván sau P${lSeat} (người thua / lượt kế) sẽ đi trước.`;
      } else {
        const wName = room.players?.[wSeat - 1] || `P${wSeat}`;
        ormFinishEmoji.textContent = "💀";
        ormFinishTitle.textContent = `P${wSeat} (${wName}) thắng!`;
        ormFinishSub.textContent = `Ván sau bạn (người thua) sẽ được quyền đi trước!`;
      }

      statusTextEl.className = "text-xs sm:text-sm font-semibold text-gold";
      statusTextEl.textContent = `Ván #${room.roundNum} đã kết thúc — bấm "Mở bảng phòng" để chơi tiếp!`;
    }
  }

  function applyRoomSnapshot(nextRoom, nextSeat, forceNotify = false) {
    const prevVersion = lastAppliedVersion;
    const prevStatus = room?.status;
    const prevPhase = room?.phase;
    room = nextRoom;
    seat = nextSeat;

    const versionChanged = nextRoom.version !== prevVersion;
    const statusChanged = nextRoom.status !== prevStatus;
    const phaseChanged = nextRoom.phase !== prevPhase;

    if (phaseChanged) {
      modalMinimized = false;
      if (prevPhase === "waiting" && nextRoom.phase === "setup") playChime("join");
      if (nextRoom.phase === "playing") playChime("start");
      if (nextRoom.phase === "finished") playChime("win");
    } else if (versionChanged && nextRoom.phase === "playing" && nextRoom.updatedBy && nextRoom.updatedBy !== nextRoom.players?.[seat - 1]) {
      playChime("ping");
    }

    renderPanel();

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

  function setFallbackPoll(ms) {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    pollTimer = setInterval(pollOnce, ms);
  }

  function startPolling() {
    stopPolling();
    if (room && typeof window.EventSource === "function") {
      try {
        const es = new EventSource(`/api/rooms/${encodeURIComponent(room.code)}/stream`);
        eventSource = es;
        es.onopen = () => {
          setFallbackPoll(8000);
        };
        es.onmessage = (ev) => {
          if (!active || !room || pushing) return;
          try {
            const payload = JSON.parse(ev.data);
            if (payload && payload.room) {
              applyRoomSnapshot(payload.room, payload.seat || seat);
            }
          } catch (_) {}
        };
        es.addEventListener("closed", () => {
          stopPolling();
        });
        es.onerror = () => {
          // Switch to fast polling immediately while browser reconnects SSE
          setFallbackPoll(1000);
        };
        setFallbackPoll(5000);
        return;
      } catch (_) {}
    }
    setFallbackPoll(1000);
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
      modalMinimized = false;
      finishingSentForRound = 0;
      lastAppliedVersion = res.room.version;
      room = res.room;
      seat = res.seat;
      stopOpenListPolling();
      renderPanel();
      startPolling();
      onEnterOnline?.(seat, room);
      onRoomUpdate?.(room, seat, { versionChanged: true, statusChanged: true, phaseChanged: true });

      const url = new URL(window.location.href);
      url.searchParams.set("room", room.code);
      window.history.replaceState({}, "", url.toString());
      try { sessionStorage.setItem(sessionKey, room.code); } catch (_) {}
    } catch (err) {
      try { sessionStorage.removeItem(sessionKey); } catch (_) {}
      statusTextEl.className = "text-xs sm:text-sm font-semibold text-dark-error";
      statusTextEl.textContent = err.message;
    }
  }

  // Lobby bet chip selector
  panel.querySelectorAll(".or-lbet").forEach((btn) => {
    btn.addEventListener("click", () => {
      desiredBet = Number(btn.dataset.lobbyBet) || 0;
      panel.querySelectorAll(".or-lbet").forEach((b) => {
        const on = b === btn;
        b.classList.toggle("active", on);
        b.classList.toggle("bg-gold", on);
        b.classList.toggle("text-on-gold", on);
        b.classList.toggle("font-bold", on);
        b.classList.toggle("bg-dark-surface-container-high", !on);
      });
    });
  });

  soundBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    localStorage.setItem("lxx_room_sound", soundEnabled ? "1" : "0");
    soundBtn.textContent = soundEnabled ? "🔊" : "🔇";
    if (soundEnabled) playChime("ping");
  });

  openModalBtn.addEventListener("click", () => {
    modalMinimized = false;
    renderPanel();
  });

  ormMinimizeBtn.addEventListener("click", () => {
    modalMinimized = true;
    renderPanel();
  });

  ormViewBoardBtn.addEventListener("click", () => {
    modalMinimized = true;
    renderPanel();
  });

  // Lobby max-players selector (2P / 3P / 4P)
  panel.querySelectorAll(".or-lmax").forEach((btn) => {
    btn.addEventListener("click", () => {
      desiredMaxPlayers = Number(btn.dataset.lobbyMax) || 2;
      panel.querySelectorAll(".or-lmax").forEach((b) => {
        const on = b === btn;
        b.classList.toggle("active", on);
        b.classList.toggle("bg-gold", on);
        b.classList.toggle("text-on-gold", on);
        b.classList.toggle("font-bold", on);
        b.classList.toggle("bg-dark-surface-container-high", !on);
      });
    });
  });

  if (ormStartNowBtn) {
    ormStartNowBtn.addEventListener("click", () => postRoomAction("/start"));
  }

  matchmakeBtn.addEventListener("click", () => enterRoomFlow("/api/rooms/matchmake", { gameId, bet: desiredBet, maxPlayers: desiredMaxPlayers }));
  createBtn.addEventListener("click", () => enterRoomFlow("/api/rooms/create", { gameId, bet: desiredBet, maxPlayers: desiredMaxPlayers }));
  joinForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const code = codeInput.value.trim().toUpperCase();
    if (!code) return;
    enterRoomFlow("/api/rooms/join", { gameId, code });
  });

  // 1-tap bet inside setup modal
  modal.querySelectorAll(".orm-bchip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = Number(btn.dataset.orBet) || 0;
      ormBetInput.value = String(val);
      postRoomAction("/bet", { bet: val });
    });
  });

  ormSetBetBtn.addEventListener("click", () => {
    const val = Math.max(0, Math.floor(Number(ormBetInput.value) || 0));
    postRoomAction("/bet", { bet: val });
  });

  ormAgreeBetBtn.addEventListener("click", () => {
    postRoomAction("/ready");
  });

  modal.querySelectorAll("[data-rps]").forEach((btn) => {
    btn.addEventListener("click", () => {
      postRoomAction("/rps", { choice: btn.dataset.rps });
    });
  });

  ormReadyBtn.addEventListener("click", () => {
    postRoomAction("/ready");
  });

  ormRematchBtn.addEventListener("click", () => {
    finishingSentForRound = 0;
    postRoomAction("/rematch");
  });

  const handleCopyLink = async (btn) => {
    if (!room) return;
    const url = new URL(window.location.href);
    url.searchParams.set("room", room.code);
    await navigator.clipboard?.writeText(url.toString()).catch(() => {});
    const old = btn.textContent;
    btn.textContent = "Đã chép!";
    setTimeout(() => {
      btn.textContent = old;
    }, 1500);
  };

  copyBtn.addEventListener("click", () => handleCopyLink(copyBtn));
  ormCopyBtn.addEventListener("click", () => handleCopyLink(ormCopyBtn));
  leaveBtn.addEventListener("click", () => leave());
  ormLeaveBtn.addEventListener("click", () => leave());

  async function leave() {
    stopPolling();
    const prevCode = room?.code;
    room = null;
    seat = 0;
    lastAppliedVersion = 0;
    finishingSentForRound = 0;
    modalMinimized = false;
    renderPanel();
    const url = new URL(window.location.href);
    url.searchParams.delete("room");
    window.history.replaceState({}, "", url.toString());
    try { sessionStorage.removeItem(sessionKey); } catch (_) {}
    if (prevCode) {
      await apiRequest(`/api/rooms/${encodeURIComponent(prevCode)}/leave`, { method: "POST" }).catch(() => {});
    }
    if (active) startOpenListPolling();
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
    if (!room) startOpenListPolling();
  }

  function hide() {
    panel.hidden = true;
    modal.hidden = true;
    stopOpenListPolling();
    if (room) {
      leave();
    } else {
      active = false;
      stopPolling();
    }
  }

  function autoJoinFromUrl() {
    let code = new URLSearchParams(window.location.search).get("room");
    if (!code) {
      try { code = sessionStorage.getItem(sessionKey); } catch (_) {}
    }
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
