import { mountVipShell } from "/shared/shell.js";
import { dieSvg, rollDice, playDiceRollSound } from "/shared/dice-ui.js";
import { createDiceTray3D } from "/shared/dice-3d.js";
import { haptic, launchConfetti, playSfx, showFxToast } from "/shared/game-fx.js";

const GRID = 6;
const TOTAL_TURNS = 30; // 36 - 5 mountains - 1 mine = 30 buildable cells

// Directions: 0 = North, 1 = East, 2 = South, 3 = West
const DR = [-1, 0, 1, 0];
const DC = [0, 1, 0, -1];
const OPP = [2, 3, 0, 1];

// 6 Track Types (base rotation = 0)
// `groups` defines topologically connected port sets on this tile.
const TILE_DEFS = {
  1: { name: "Cua 90°", short: "1. Cua", groups: [[0, 1]] },
  2: { name: "Đường thẳng", short: "2. Thẳng", groups: [[0, 2]] },
  3: { name: "Cua kép", short: "3. Cua kép", groups: [[0, 1], [2, 3]] },
  4: { name: "Cầu vượt giao cắt", short: "4. Giao cắt", groups: [[0, 2], [1, 3]] },
  5: { name: "Ngã ba chữ Y", short: "5. Ngã ba", groups: [[0, 1, 3]] },
  6: { name: "Thẳng có nhánh rẽ", short: "6. Nhánh rẽ", groups: [[0, 1, 2]] },
};

const el = {
  modeBotBtn: document.getElementById("modeBotBtn"),
  modeSoloBtn: document.getElementById("modeSoloBtn"),
  rulesBtn: document.getElementById("rulesBtn"),
  rulesModal: document.getElementById("rulesModal"),
  closeRulesBtn: document.getElementById("closeRulesBtn"),
  closeRulesFooterBtn: document.getElementById("closeRulesFooterBtn"),
  resetBtn: document.getElementById("resetBtn"),
  playAgainBannerBtn: document.getElementById("playAgainBannerBtn"),
  statusDot: document.getElementById("statusDot"),
  statusTitle: document.getElementById("statusTitle"),
  statusSubtitle: document.getElementById("statusSubtitle"),
  turnBadge: document.getElementById("turnBadge"),
  scoreBadge: document.getElementById("scoreBadge"),
  botScoreBadge: document.getElementById("botScoreBadge"),
  gameOverBanner: document.getElementById("gameOverBanner"),
  gameOverTitle: document.getElementById("gameOverTitle"),
  gameOverSummary: document.getElementById("gameOverSummary"),
  railsGrid: document.getElementById("railsGrid"),
  rollBtn: document.getElementById("rollBtn"),
  whiteDieBox: document.getElementById("whiteDieBox"),
  whiteDieDesc: document.getElementById("whiteDieDesc"),
  orangeDieBox: document.getElementById("orangeDieBox"),
  orangeDieDesc: document.getElementById("orangeDieDesc"),
  tilePreviewBox: document.getElementById("tilePreviewBox"),
  tileName: document.getElementById("tileName"),
  tileRotText: document.getElementById("tileRotText"),
  rotateBtn: document.getElementById("rotateBtn"),
  liveTotalScore: document.getElementById("liveTotalScore"),
  scoreBreakdown: document.getElementById("scoreBreakdown"),
  stationLinks: document.getElementById("stationLinks"),
  trackLegend: document.getElementById("trackLegend"),
  hintLabel: document.getElementById("hintLabel"),
};

let state = null;

const railsDice3dHostEl = document.getElementById("railsDice3dHost");
let railsTray3d = null;
try {
  railsTray3d = createDiceTray3D(railsDice3dHostEl, {
    count: 2,
    colors: ["white", "orange"],
    values: [1, 1],
  });
  if (!railsTray3d && railsDice3dHostEl) railsDice3dHostEl.hidden = true;
} catch (_) {
  railsTray3d = null;
  if (railsDice3dHostEl) railsDice3dHostEl.hidden = true;
}

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createEmptyBoard() {
  return Array.from({ length: GRID }, () => Array(GRID).fill(null));
}

function generateMap() {
  // 4 Stations around outside edges (1: Top, 2: Right, 3: Bottom, 4: Left)
  const stations = [
    { id: 1, edge: "top", r: 0, c: randInt(1, 4), port: 0 },
    { id: 2, edge: "right", r: randInt(1, 4), c: GRID - 1, port: 1 },
    { id: 3, edge: "bottom", r: GRID - 1, c: randInt(1, 4), port: 2 },
    { id: 4, edge: "left", r: randInt(1, 4), c: 0, port: 3 },
  ];

  const stationCells = new Set(stations.map((s) => `${s.r}:${s.c}`));

  // 5 Mountains on 5 distinct rows (avoid directly covering station entrance cells when possible)
  const chosenRows = shuffle([0, 1, 2, 3, 4, 5]).slice(0, 5);
  const mountains = [];
  for (const r of chosenRows) {
    let candidates = [0, 1, 2, 3, 4, 5].filter((c) => !stationCells.has(`${r}:${c}`));
    if (candidates.length === 0) candidates = [0, 1, 2, 3, 4, 5];
    const c = candidates[randInt(0, candidates.length - 1)];
    mountains.push({ r, c });
  }
  const mountainSet = new Set(mountains.map((m) => `${m.r}:${m.c}`));

  // 1 Mine orthogonally adjacent to at least one mountain
  const mineCandidates = [];
  for (const m of mountains) {
    for (let d = 0; d < 4; d++) {
      const nr = m.r + DR[d];
      const nc = m.c + DC[d];
      if (nr < 0 || nr >= GRID || nc < 0 || nc >= GRID) continue;
      const key = `${nr}:${nc}`;
      if (!mountainSet.has(key) && !stationCells.has(key)) {
        mineCandidates.push({ r: nr, c: nc });
      }
    }
  }
  const mine =
    mineCandidates.length > 0
      ? mineCandidates[randInt(0, mineCandidates.length - 1)]
      : { r: 2, c: 2 };

  const occupied = new Set([...mountainSet, `${mine.r}:${mine.c}`]);

  // 1 Bonus Star on an empty buildable cell
  const emptyForStar = [];
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const key = `${r}:${c}`;
      if (!occupied.has(key)) emptyForStar.push({ r, c });
    }
  }
  const star = emptyForStar[randInt(0, emptyForStar.length - 1)];

  return { stations, mountains, mine, star };
}

function createInitialState(mode) {
  const map = generateMap();
  const board = createEmptyBoard();
  const botBoard = createEmptyBoard();

  for (const m of map.mountains) {
    board[m.r][m.c] = { kind: "mountain" };
    botBoard[m.r][m.c] = { kind: "mountain" };
  }
  board[map.mine.r][map.mine.c] = { kind: "mine" };
  botBoard[map.mine.r][map.mine.c] = { kind: "mine" };

  return {
    mode, // "bot" | "solo"
    map,
    board,
    botBoard,
    turn: 1,
    placedCount: 0,
    phase: "need-roll", // "need-roll" | "place" | "gameover"
    whiteDie: null,
    orangeDie: null,
    rotation: 0, // 0, 1, 2, 3 (90 deg clockwise steps)
    lastPlaced: null,
    rollingAnim: false,
  };
}

function rotateGroups(type, rot) {
  const def = TILE_DEFS[type];
  return def.groups.map((g) => g.map((p) => (p + rot) % 4));
}

function getValidCells(board, whiteDie) {
  if (!whiteDie) return [];
  const targetIdx = whiteDie - 1;
  const inRowOrCol = [];
  const allEmpty = [];

  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      if (board[r][c] === null) {
        allEmpty.push({ r, c });
        if (r === targetIdx || c === targetIdx) {
          inRowOrCol.push({ r, c });
        }
      }
    }
  }
  return inRowOrCol.length > 0 ? inRowOrCol : allEmpty;
}

// Graph Traversal & Scoring
function analyzeNetwork(board, map) {
  // Build Union-Find over tile port-groups + stations + mine
  const parent = new Map();
  function find(x) {
    if (!parent.has(x)) parent.set(x, x);
    let cur = x;
    while (parent.get(cur) !== cur) cur = parent.get(cur);
    let fix = x;
    while (parent.get(fix) !== cur) {
      const next = parent.get(fix);
      parent.set(fix, cur);
      fix = next;
    }
    return cur;
  }
  function union(a, b) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  }

  // Register stations & mine
  for (const s of map.stations) find(`S:${s.id}`);
  find("MINE");

  // Map each cell's port -> group node id
  const portNode = (r, c, port) => {
    const cell = board[r][c];
    if (!cell || cell.kind !== "tile") return null;
    const groups = rotateGroups(cell.type, cell.rot);
    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      if (groups[gIdx].includes(port)) {
        const id = `T:${r}:${c}:${gIdx}`;
        find(id);
        return id;
      }
    }
    return null;
  };

  // Connect adjacent tiles
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const cell = board[r][c];
      if (!cell || cell.kind !== "tile") continue;
      for (let d = 0; d < 4; d++) {
        const myNode = portNode(r, c, d);
        if (!myNode) continue;
        const nr = r + DR[d];
        const nc = c + DC[d];
        if (nr < 0 || nr >= GRID || nc < 0 || nc >= GRID) continue;
        const neighbor = board[nr][nc];
        if (!neighbor) continue;
        if (neighbor.kind === "mine") {
          union(myNode, "MINE");
        } else if (neighbor.kind === "tile") {
          const otherNode = portNode(nr, nc, OPP[d]);
          if (otherNode) union(myNode, otherNode);
        }
      }
    }
  }

  // Connect stations to adjacent edge cells
  for (const s of map.stations) {
    const node = portNode(s.r, s.c, s.port);
    if (node) union(`S:${s.id}`, node);
  }

  // Group tiles by component root
  const compTiles = new Map();
  const compStations = new Map();
  const mineRoot = find("MINE");

  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const cell = board[r][c];
      if (!cell || cell.kind !== "tile") continue;
      const groups = rotateGroups(cell.type, cell.rot);
      for (let gIdx = 0; gIdx < groups.length; gIdx++) {
        const root = find(`T:${r}:${c}:${gIdx}`);
        if (!compTiles.has(root)) compTiles.set(root, new Set());
        compTiles.get(root).add(`${r}:${c}`);
      }
    }
  }

  for (const s of map.stations) {
    const root = find(`S:${s.id}`);
    if (!compStations.has(root)) compStations.set(root, []);
    compStations.get(root).push(s.id);
  }

  // 1. Station pairs connected (+5 per pair)
  let connectedPairs = 0;
  const stationPairs = [];
  for (let i = 0; i < map.stations.length; i++) {
    for (let j = i + 1; j < map.stations.length; j++) {
      const a = map.stations[i].id;
      const b = map.stations[j].id;
      const linked = find(`S:${a}`) === find(`S:${b}`);
      if (linked) {
        connectedPairs += 1;
        stationPairs.push(`${a}–${b}`);
      }
    }
  }
  const stationPairPoints = connectedPairs * 5;

  // 2. Stations connected to Mine (+4 per station)
  const mineStations = map.stations
    .filter((s) => find(`S:${s.id}`) === mineRoot)
    .map((s) => s.id);
  const minePoints = mineStations.length * 4;

  // 3. Bonus Star cell
  let starConnected = false;
  let starPlaced = false;
  const starCell = board[map.star.r][map.star.c];
  if (starCell && starCell.kind === "tile") {
    starPlaced = true;
    const groups = rotateGroups(starCell.type, starCell.rot);
    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      const root = find(`T:${map.star.r}:${map.star.c}:${gIdx}`);
      if (compStations.has(root)) {
        starConnected = true;
        break;
      }
    }
  }
  const starPoints = starConnected ? 6 : starPlaced ? 2 : 0;

  // 4. Longest connected rail component (+1 per unique tile)
  let longestNetwork = 0;
  const stationConnectedCells = new Set();
  const connectedStationIds = new Set();

  for (const [root, tilesSet] of compTiles.entries()) {
    if (tilesSet.size > longestNetwork) longestNetwork = tilesSet.size;
    if (compStations.has(root)) {
      for (const k of tilesSet) stationConnectedCells.add(k);
      if (compStations.get(root).length >= 2 || root === mineRoot) {
        for (const sid of compStations.get(root)) connectedStationIds.add(sid);
      }
    }
  }
  const longestPoints = longestNetwork;

  const total = stationPairPoints + minePoints + starPoints + longestPoints;

  return {
    total,
    connectedPairs,
    stationPairs,
    stationPairPoints,
    mineStations,
    minePoints,
    starPlaced,
    starConnected,
    starPoints,
    longestNetwork,
    longestPoints,
    stationConnectedCells,
    connectedStationIds,
    mineHasConnection: mineStations.length > 0,
  };
}

// Bot places using the exact same dice roll each turn
function botPlaceTile(whiteDie, orangeDie) {
  const valid = getValidCells(state.botBoard, whiteDie);
  if (valid.length === 0) return;

  let bestMove = null;
  let bestScore = -999;

  for (const pos of valid) {
    for (let rot = 0; rot < 4; rot++) {
      state.botBoard[pos.r][pos.c] = { kind: "tile", type: orangeDie, rot };
      const net = analyzeNetwork(state.botBoard, state.map);
      // Small heuristic bonus for open ports pointing inside or toward stations/mine
      let bonus = 0;
      const groups = rotateGroups(orangeDie, rot);
      for (const g of groups) {
        for (const p of g) {
          const nr = pos.r + DR[p];
          const nc = pos.c + DC[p];
          if (nr < 0 || nr >= GRID || nc < 0 || nc >= GRID) {
            const isStation = state.map.stations.some(
              (s) => s.r === pos.r && s.c === pos.c && s.port === p
            );
            bonus += isStation ? 4 : -1.2;
          } else if (state.botBoard[nr][nc]?.kind === "mountain") {
            bonus -= 0.8;
          } else if (state.botBoard[nr][nc]?.kind === "mine") {
            bonus += 2.5;
          }
        }
      }
      const total = net.total + bonus + Math.random() * 0.25;
      if (total > bestScore) {
        bestScore = total;
        bestMove = { r: pos.r, c: pos.c, rot };
      }
      state.botBoard[pos.r][pos.c] = null;
    }
  }

  if (bestMove) {
    state.botBoard[bestMove.r][bestMove.c] = {
      kind: "tile",
      type: orangeDie,
      rot: bestMove.rot,
    };
  }
}

// Crisp SVG Track Renderer
function railTileSvg(type, rot = 0, opts = {}) {
  const isGhost = Boolean(opts.ghost);
  const strokeMain = isGhost ? "#fde047" : "#e7e5e4";
  const strokeRail = isGhost ? "#facc15" : "#d6d3d1";
  const strokeTie = isGhost ? "rgba(250,204,21,0.55)" : "#785334";
  const bridgeBg = "#2b211a";

  let paths = "";
  if (type === 1) {
    // 90° Curve N–E
    paths = `
      <path d="M50 0 Q50 50 100 50" fill="none" stroke="${strokeTie}" stroke-width="24" stroke-dasharray="5 7" />
      <path d="M43 0 Q43 57 100 57" fill="none" stroke="${strokeRail}" stroke-width="4" />
      <path d="M57 0 Q57 43 100 43" fill="none" stroke="${strokeRail}" stroke-width="4" />
    `;
  } else if (type === 2) {
    // Straight N–S
    paths = `
      <line x1="50" y1="0" x2="50" y2="100" stroke="${strokeTie}" stroke-width="24" stroke-dasharray="5 7" />
      <line x1="43" y1="0" x2="43" y2="100" stroke="${strokeRail}" stroke-width="4" />
      <line x1="57" y1="0" x2="57" y2="100" stroke="${strokeRail}" stroke-width="4" />
    `;
  } else if (type === 3) {
    // Double Curve: N–E and S–W (separate!)
    paths = `
      <path d="M50 0 Q50 50 100 50" fill="none" stroke="${strokeTie}" stroke-width="22" stroke-dasharray="5 7" />
      <path d="M43 0 Q43 57 100 57" fill="none" stroke="${strokeRail}" stroke-width="3.6" />
      <path d="M57 0 Q57 43 100 43" fill="none" stroke="${strokeRail}" stroke-width="3.6" />

      <path d="M50 100 Q50 50 0 50" fill="none" stroke="${strokeTie}" stroke-width="22" stroke-dasharray="5 7" />
      <path d="M57 100 Q57 43 0 43" fill="none" stroke="${strokeRail}" stroke-width="3.6" />
      <path d="M43 100 Q43 57 0 57" fill="none" stroke="${strokeRail}" stroke-width="3.6" />
    `;
  } else if (type === 4) {
    // Crossing / Overpass: N–S & E–W separate
    paths = `
      <line x1="0" y1="50" x2="100" y2="50" stroke="${strokeTie}" stroke-width="22" stroke-dasharray="5 7" />
      <line x1="0" y1="43" x2="100" y2="43" stroke="${strokeRail}" stroke-width="3.6" />
      <line x1="0" y1="57" x2="100" y2="57" stroke="${strokeRail}" stroke-width="3.6" />

      <rect x="35" y="0" width="30" height="100" fill="${bridgeBg}" opacity="${isGhost ? 0.35 : 0.92}" />
      <line x1="50" y1="0" x2="50" y2="100" stroke="${strokeTie}" stroke-width="22" stroke-dasharray="5 7" />
      <line x1="43" y1="0" x2="43" y2="100" stroke="${strokeMain}" stroke-width="4" />
      <line x1="57" y1="0" x2="57" y2="100" stroke="${strokeMain}" stroke-width="4" />
    `;
  } else if (type === 5) {
    // Y-junction / 3-way switch: N–E–W
    paths = `
      <line x1="0" y1="50" x2="100" y2="50" stroke="${strokeTie}" stroke-width="22" stroke-dasharray="5 7" />
      <path d="M50 0 Q50 50 100 50" fill="none" stroke="${strokeTie}" stroke-width="20" stroke-dasharray="5 7" />
      <path d="M50 0 Q50 50 0 50" fill="none" stroke="${strokeTie}" stroke-width="20" stroke-dasharray="5 7" />
      <line x1="0" y1="57" x2="100" y2="57" stroke="${strokeRail}" stroke-width="3.6" />
      <path d="M0 43 Q43 43 43 0" fill="none" stroke="${strokeRail}" stroke-width="3.6" />
      <path d="M100 43 Q57 43 57 0" fill="none" stroke="${strokeRail}" stroke-width="3.6" />
      <circle cx="50" cy="48" r="4" fill="#facc15" />
    `;
  } else if (type === 6) {
    // Straight N–S with branch to E
    paths = `
      <line x1="50" y1="0" x2="50" y2="100" stroke="${strokeTie}" stroke-width="22" stroke-dasharray="5 7" />
      <path d="M50 0 Q50 50 100 50" fill="none" stroke="${strokeTie}" stroke-width="20" stroke-dasharray="5 7" />
      <line x1="43" y1="0" x2="43" y2="100" stroke="${strokeRail}" stroke-width="3.6" />
      <line x1="57" y1="0" x2="57" y2="100" stroke="${strokeRail}" stroke-width="3.6" />
      <path d="M57 0 Q57 43 100 43" fill="none" stroke="${strokeMain}" stroke-width="3.6" />
      <path d="M50 58 Q68 57 100 57" fill="none" stroke="${strokeMain}" stroke-width="3.6" />
      <circle cx="50" cy="50" r="4" fill="#facc15" />
    `;
  }

  return `<svg viewBox="0 0 100 100" class="w-full h-full block" aria-hidden="true">
    <g transform="rotate(${rot * 90} 50 50)">
      ${paths}
    </g>
  </svg>`;
}

function mountainSvg() {
  return `<svg viewBox="0 0 100 100" class="w-full h-full block" aria-label="Núi">
    <polygon points="10,82 40,26 68,82" fill="#57534e" />
    <polygon points="35,82 65,18 94,82" fill="#78716c" />
    <polygon points="65,18 55,40 65,36 74,40" fill="#e7e5e4" />
    <polygon points="40,26 32,42 40,39 48,42" fill="#d6d3d1" />
  </svg>`;
}

function mineSvg() {
  return `<svg viewBox="0 0 100 100" class="w-full h-full block" aria-label="Mỏ quặng">
    <path d="M18 82 L18 46 Q50 14 82 46 L82 82 Z" fill="#78350f" stroke="#f59e0b" stroke-width="4" />
    <path d="M30 82 L30 52 Q50 32 70 52 L70 82 Z" fill="#0c0a09" />
    <polygon points="44,62 50,52 58,60 54,70 42,69" fill="#facc15" />
    <circle cx="62" cy="70" r="4" fill="#fde047" />
  </svg>`;
}

function handleRoll() {
  if (state.phase !== "need-roll") return;
  const [w, o] = rollDice(2);
  state.whiteDie = w;
  state.orangeDie = o;
  state.rotation = 0;
  state.phase = "place";
  state.rollingAnim = true;
  railsTray3d?.rollTo([w, o]);
  playSfx("roll");
  haptic(18);
  render();
  setTimeout(() => {
    state.rollingAnim = false;
    renderDicePanel();
  }, 420);
}

function handleRotate() {
  if (state.phase !== "place") return;
  state.rotation = (state.rotation + 1) % 4;
  playSfx("click");
  renderDicePanel();
  renderBoard();
}

function handleCellClick(r, c) {
  if (state.phase !== "place") return;
  const valid = getValidCells(state.board, state.whiteDie);
  if (!valid.some((v) => v.r === r && v.c === c)) return;

  state.board[r][c] = { kind: "tile", type: state.orangeDie, rot: state.rotation };
  state.lastPlaced = { r, c };
  state.placedCount += 1;
  playSfx("place");
  haptic(12);

  if (state.mode === "bot") {
    botPlaceTile(state.whiteDie, state.orangeDie);
  }

  if (state.placedCount >= TOTAL_TURNS) {
    state.phase = "gameover";
    playSfx("win");
    launchConfetti({ count: 90 });
    showFxToast("Hoàn thành 30 lượt xây đường sắt!", "gold");
  } else {
    state.turn += 1;
    state.phase = "need-roll";
    state.whiteDie = null;
    state.orangeDie = null;
  }

  render();
}

function renderDicePanel() {
  const animCls = state.rollingAnim ? "rolling-die" : "";
  el.whiteDieBox.className = animCls;
  el.orangeDieBox.className = animCls;
  el.whiteDieBox.innerHTML = dieSvg(state.whiteDie || 1, {
    theme: "white",
    size: 52,
    border: state.whiteDie ? "#eab308" : "#6b5d54",
  });
  el.orangeDieBox.innerHTML = dieSvg(state.orangeDie || 1, {
    theme: "orange",
    size: 52,
    border: state.orangeDie ? "#eab308" : "#9a3412",
  });

  if (state.whiteDie) {
    const valid = getValidCells(state.board, state.whiteDie);
    const inRC = valid.some(
      (v) => v.r === state.whiteDie - 1 || v.c === state.whiteDie - 1
    );
    el.whiteDieDesc.textContent = inRC
      ? `Hàng ${state.whiteDie} hoặc Cột ${state.whiteDie}`
      : `Hàng/Cột ${state.whiteDie} kín → Tự do!`;
  } else {
    el.whiteDieDesc.textContent = "—";
  }

  if (state.orangeDie) {
    el.orangeDieDesc.textContent = TILE_DEFS[state.orangeDie].name;
    el.tilePreviewBox.innerHTML = railTileSvg(state.orangeDie, state.rotation);
    el.tileName.textContent = TILE_DEFS[state.orangeDie].name;
    el.tileRotText.textContent = `Góc xoay: ${state.rotation * 90}°`;
    el.rotateBtn.disabled = false;
  } else {
    el.tilePreviewBox.innerHTML = `<span class="text-xs text-dark-on-surface-variant font-mono">?</span>`;
    el.tileName.textContent =
      state.phase === "gameover" ? "Đã hoàn thành" : "Chưa tung";
    el.tileRotText.textContent = "Góc xoay: 0°";
    el.rotateBtn.disabled = true;
  }

  el.rollBtn.disabled = state.phase !== "need-roll";
}

function renderBoard() {
  const net = analyzeNetwork(state.board, state.map);
  const validCells =
    state.phase === "place" ? getValidCells(state.board, state.whiteDie) : [];
  const validSet = new Set(validCells.map((v) => `${v.r}:${v.c}`));
  const targetIdx = state.phase === "place" && state.whiteDie ? state.whiteDie - 1 : -1;

  const findStation = (edge, idx) =>
    state.map.stations.find((s) => {
      if (s.edge !== edge) return false;
      return edge === "top" || edge === "bottom" ? s.c === idx : s.r === idx;
    });

  let html = "";

  // Top edge row
  html += `<div class="r-corner"></div>`;
  for (let c = 0; c < GRID; c++) {
    const st = findStation("top", c);
    const hl = c === targetIdx ? "hl" : "";
    if (st) {
      const conn = net.connectedStationIds.has(st.id) ? "connected" : "";
      html += `<div class="r-edge ${hl}">
        <span class="station-badge ${conn}" title="Nhà ga ${st.id}">${st.id}</span>
      </div>`;
    } else {
      html += `<div class="r-edge ${hl}">${c + 1}</div>`;
    }
  }
  html += `<div class="r-corner"></div>`;

  // 6 Main Rows
  for (let r = 0; r < GRID; r++) {
    const leftSt = findStation("left", r);
    const hlRow = r === targetIdx ? "hl" : "";
    if (leftSt) {
      const conn = net.connectedStationIds.has(leftSt.id) ? "connected" : "";
      html += `<div class="r-edge ${hlRow}">
        <span class="station-badge ${conn}" title="Nhà ga ${leftSt.id}">${leftSt.id}</span>
      </div>`;
    } else {
      html += `<div class="r-edge ${hlRow}">${r + 1}</div>`;
    }

    for (let c = 0; c < GRID; c++) {
      const key = `${r}:${c}`;
      const cell = state.board[r][c];
      const isStar = state.map.star.r === r && state.map.star.c === c;
      const isValid = validSet.has(key);
      const isLast =
        state.lastPlaced && state.lastPlaced.r === r && state.lastPlaced.c === c;

      if (cell && cell.kind === "mountain") {
        html += `<div class="r-cell mountain" title="Núi (không thể xây ray)">${mountainSvg()}</div>`;
      } else if (cell && cell.kind === "mine") {
        html += `<div class="r-cell mine ${net.mineHasConnection ? "connected" : ""}" title="Mỏ quặng (+4đ mỗi nhà ga nối tới)">${mineSvg()}</div>`;
      } else if (cell && cell.kind === "tile") {
        const inNet = net.stationConnectedCells.has(key);
        html += `<div class="r-cell placed ${inNet ? "in-network" : ""} ${
          isLast ? "last-placed" : ""
        }" title="Hàng ${r + 1}, Cột ${c + 1} • ${TILE_DEFS[cell.type].name}">
          ${railTileSvg(cell.type, cell.rot)}
          ${isStar ? `<span class="r-star-corner" title="Ô sao thưởng">⭐</span>` : ""}
        </div>`;
      } else {
        const ghost =
          isValid && state.orangeDie
            ? `<div class="ghost-layer">${railTileSvg(state.orangeDie, state.rotation, { ghost: true })}</div>`
            : "";
        html += `<button type="button" data-cell="${r}:${c}" class="r-cell ${
          isValid ? "valid" : ""
        } ${isStar ? "star-empty" : ""}" ${isValid ? "" : "disabled"} title="Hàng ${r + 1}, Cột ${c + 1}${isStar ? " • Ô ngôi sao thưởng" : ""}">
          ${isStar ? `<span class="text-lg">⭐</span>` : ""}
          ${ghost}
        </button>`;
      }
    }

    const rightSt = findStation("right", r);
    if (rightSt) {
      const conn = net.connectedStationIds.has(rightSt.id) ? "connected" : "";
      html += `<div class="r-edge ${hlRow}">
        <span class="station-badge ${conn}" title="Nhà ga ${rightSt.id}">${rightSt.id}</span>
      </div>`;
    } else {
      html += `<div class="r-edge ${hlRow}">${r + 1}</div>`;
    }
  }

  // Bottom edge row
  html += `<div class="r-corner"></div>`;
  for (let c = 0; c < GRID; c++) {
    const st = findStation("bottom", c);
    const hl = c === targetIdx ? "hl" : "";
    if (st) {
      const conn = net.connectedStationIds.has(st.id) ? "connected" : "";
      html += `<div class="r-edge ${hl}">
        <span class="station-badge ${conn}" title="Nhà ga ${st.id}">${st.id}</span>
      </div>`;
    } else {
      html += `<div class="r-edge ${hl}">${c + 1}</div>`;
    }
  }
  html += `<div class="r-corner"></div>`;

  el.railsGrid.innerHTML = html;
  el.railsGrid.querySelectorAll("[data-cell]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [r, c] = btn.dataset.cell.split(":").map(Number);
      handleCellClick(r, c);
    });
  });
}

function renderScoreAndStatus() {
  const net = analyzeNetwork(state.board, state.map);
  const botNet = state.mode === "bot" ? analyzeNetwork(state.botBoard, state.map) : null;

  el.turnBadge.textContent = `Lượt ${Math.min(state.turn, TOTAL_TURNS)} / ${TOTAL_TURNS}`;
  el.scoreBadge.textContent = `Điểm: ${net.total}`;
  el.liveTotalScore.textContent = `${net.total} đ`;
  el.botScoreBadge.hidden = state.mode !== "bot";
  if (botNet) el.botScoreBadge.textContent = `Bot: ${botNet.total}`;

  el.scoreBreakdown.innerHTML = `
    <div class="flex items-center justify-between py-1 border-b border-gold/15">
      <span class="text-dark-on-surface-variant">Cặp nhà ga nối thông (${net.connectedPairs}/6)</span>
      <span class="font-mono font-bold text-emerald-300">+${net.stationPairPoints} đ</span>
    </div>
    <div class="flex items-center justify-between py-1 border-b border-gold/15">
      <span class="text-dark-on-surface-variant">Nhà ga nối tới Mỏ quặng (${net.mineStations.length}/4)</span>
      <span class="font-mono font-bold text-amber-300">+${net.minePoints} đ</span>
    </div>
    <div class="flex items-center justify-between py-1 border-b border-gold/15">
      <span class="text-dark-on-surface-variant">Ô ngôi sao thưởng ⭐</span>
      <span class="font-mono font-bold text-yellow-300">+${net.starPoints} đ</span>
    </div>
    <div class="flex items-center justify-between py-1">
      <span class="text-dark-on-surface-variant">Cụm đường ray dài nhất (${net.longestNetwork} ô)</span>
      <span class="font-mono font-bold text-gold">+${net.longestPoints} đ</span>
    </div>
  `;

  el.stationLinks.innerHTML = state.map.stations
    .map((s) => {
      const toMine = net.mineStations.includes(s.id);
      const paired = net.stationPairs.filter((p) => p.includes(String(s.id)));
      return `<div class="px-2.5 py-1.5 rounded-lg border ${
        paired.length || toMine
          ? "border-emerald-500/40 bg-emerald-950/35 text-emerald-200"
          : "border-gold/20 bg-dark-surface-container-low text-dark-on-surface-variant"
      }">
        <div class="font-bold">Ga ${s.id}${toMine ? " • ⛏️" : ""}</div>
        <div class="text-[10px] opacity-80">${
          paired.length ? `Nối: ${paired.join(", ")}` : "Chưa nối ga"
        }</div>
      </div>`;
    })
    .join("");

  el.gameOverBanner.hidden = state.phase !== "gameover";
  if (state.phase === "need-roll") {
    el.statusDot.className = "w-3 h-3 rounded-full bg-emerald-400 animate-pulse shrink-0";
    el.statusTitle.textContent = `Lượt ${state.turn} / ${TOTAL_TURNS} — Tung xí ngầu`;
    el.statusSubtitle.textContent = "Bấm Tung xí ngầu để nhận Hàng/Cột (Trắng) và Loại đường ray (Cam).";
    el.hintLabel.textContent = "Bấm Tung xí ngầu để bắt đầu lượt mới";
  } else if (state.phase === "place") {
    el.statusDot.className = "w-3 h-3 rounded-full bg-gold animate-pulse shrink-0";
    el.statusTitle.textContent = `Lượt ${state.turn} / ${TOTAL_TURNS} — Đặt "${TILE_DEFS[state.orangeDie].name}"`;
    el.statusSubtitle.textContent = `Chọn 1 ô xanh hợp lệ (Hàng/Cột ${state.whiteDie}). Có thể xoay 90° trước khi đặt.`;
    el.hintLabel.textContent = "Di chuột vào ô xanh để xem trước đường ray";
  } else {
    el.statusDot.className = "w-3 h-3 rounded-full bg-amber-300 shrink-0";
    el.statusTitle.textContent = "Hoàn thành cả 30 lượt xây đường sắt!";
    el.statusSubtitle.textContent = "Bấm Chơi lại để tạo bản đồ mới.";
    el.hintLabel.textContent = "Đã lấp đầy 30 / 30 ô xây dựng";

    if (state.mode === "bot" && botNet) {
      let verdict = "Hòa điểm với Bot!";
      if (net.total > botNet.total) verdict = "Xuất sắc — Bạn vượt điểm Bot!";
      else if (net.total < botNet.total) verdict = "Bot nhỉnh điểm hơn ván này!";
      el.gameOverTitle.textContent = verdict;
      el.gameOverSummary.textContent = `Điểm của bạn: ${net.total} đ (Ga: +${net.stationPairPoints}, Mỏ: +${net.minePoints}, Sao: +${net.starPoints}, Tuyến dài: +${net.longestPoints}) — Điểm Bot: ${botNet.total} đ.`;
    } else {
      el.gameOverTitle.textContent = `Hoàn thành tuyến đường sắt: ${net.total} điểm!`;
      el.gameOverSummary.textContent = `Cặp ga: +${net.stationPairPoints} • Mỏ quặng: +${net.minePoints} • Ngôi sao: +${net.starPoints} • Tuyến dài nhất: +${net.longestPoints}.`;
    }
  }
}

function renderLegend() {
  el.trackLegend.innerHTML = [1, 2, 3, 4, 5, 6]
    .map((t) => {
      const active = state.phase === "place" && state.orangeDie === t;
      return `<div class="legend-tile ${active ? "active" : ""}">
        ${railTileSvg(t, 0)}
        <span class="text-[10px] font-bold text-dark-on-surface-variant text-center leading-tight">${TILE_DEFS[t].short}</span>
      </div>`;
    })
    .join("");
}

function render() {
  el.modeBotBtn.classList.toggle("active", state.mode === "bot");
  el.modeSoloBtn.classList.toggle("active", state.mode === "solo");
  renderDicePanel();
  renderBoard();
  renderScoreAndStatus();
  renderLegend();
}

function resetGame(mode = state.mode) {
  state = createInitialState(mode);
  railsTray3d?.setValues([1, 1]);
  render();
}

function bindEvents() {
  el.modeBotBtn.addEventListener("click", () => resetGame("bot"));
  el.modeSoloBtn.addEventListener("click", () => resetGame("solo"));
  el.resetBtn.addEventListener("click", () => resetGame(state.mode));
  el.playAgainBannerBtn.addEventListener("click", () => resetGame(state.mode));
  el.rollBtn.addEventListener("click", handleRoll);
  el.rotateBtn.addEventListener("click", handleRotate);

  window.addEventListener("keydown", (e) => {
    if ((e.key === "r" || e.key === "R") && state.phase === "place") {
      handleRotate();
    }
  });

  const openRules = () => { el.rulesModal.hidden = false; };
  const closeRules = () => { el.rulesModal.hidden = true; };
  el.rulesBtn.addEventListener("click", openRules);
  el.closeRulesBtn.addEventListener("click", closeRules);
  el.closeRulesFooterBtn.addEventListener("click", closeRules);
  el.rulesModal.addEventListener("click", (e) => {
    if (e.target === el.rulesModal) closeRules();
  });
}

(async function init() {
  state = createInitialState("bot");
  bindEvents();
  render();
  await mountVipShell("lobby");
})();
