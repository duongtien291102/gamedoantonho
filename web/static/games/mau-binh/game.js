import { cardSvgPath, createDeck, renderCardHtml, shuffleCards } from "/shared/card-ui.js";
import { highRankValue } from "/shared/card-rules.js";
import {
  animateEntrance,
  haptic,
  launchConfetti,
  playSfx,
  recordGameResult,
  showFxToast,
} from "/shared/game-fx.js";
import { escapeHtml, mountVipShell } from "/shared/shell.js";

const BOT_NAMES = ["Bắc", "Đông", "Tây"];
const BOT_AVATARS = ["🂠", "🃟", "🂿"];
const CHI_KEYS = ["front", "middle", "back"];
const CHI_LABELS = { front: "Chi đầu", middle: "Chi giữa", back: "Chi cuối" };
const RANK_TEXT = {
  2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9",
  10: "10", 11: "J", 12: "Q", 13: "K", 14: "A",
};

const state = {
  aiLevel: "medium",
  round: 1,
  phase: "arranging", // arranging | revealing | done
  revealStep: -1, // 0=front, 1=middle, 2=back, 3=summary
  totalChi: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  selected: null, // { chi, idx }
  lungWarned: false,
  timers: [],
  logs: [],
  players: [], // 0=human, 1..3=bots
  lastComparison: null,
};

function clearTimers() {
  for (const t of state.timers) clearTimeout(t);
  state.timers = [];
}

function schedule(fn, ms) {
  const t = setTimeout(fn, ms);
  state.timers.push(t);
  return t;
}

function cardVal(c) {
  return highRankValue(c.rank);
}

function sortDesc(cards) {
  return [...cards].sort((a, b) => cardVal(b) - cardVal(a));
}

function fmtSigned(n) {
  if (n > 0) return `+${n}`;
  return String(n);
}

function compareKeys(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

function isStraightVals(sortedAsc) {
  const uniq = [...new Set(sortedAsc)];
  if (uniq.length !== sortedAsc.length) return { ok: false, high: 0 };
  const n = sortedAsc.length;
  // Normal straight
  let normal = true;
  for (let i = 1; i < n; i++) {
    if (sortedAsc[i] !== sortedAsc[i - 1] + 1) {
      normal = false;
      break;
    }
  }
  if (normal) return { ok: true, high: sortedAsc[n - 1] };
  // Wheel straight: A-2-3 (for 3 cards) or A-2-3-4-5 (for 5 cards)
  if (n === 5 && sortedAsc[0] === 2 && sortedAsc[1] === 3 && sortedAsc[2] === 4 && sortedAsc[3] === 5 && sortedAsc[4] === 14) {
    return { ok: true, high: 5 };
  }
  if (n === 3 && sortedAsc[0] === 2 && sortedAsc[1] === 3 && sortedAsc[2] === 14) {
    return { ok: true, high: 3 };
  }
  return { ok: false, high: 0 };
}

function isFlush(cards) {
  if (!cards.length) return false;
  const s = cards[0].suit;
  return cards.every((c) => c.suit === s);
}

/**
 * Evaluate a 5-card chi:
 * 8 Thùng phá sảnh, 7 Tứ quý, 6 Cù lũ, 5 Thùng, 4 Sảnh, 3 Sám cô, 2 Thú, 1 Đôi, 0 Mậu thầu
 */
function eval5(cards) {
  if (!cards || cards.length !== 5) return { tier: -1, name: "--", key: [-1] };
  const valsAsc = cards.map(cardVal).sort((a, b) => a - b);
  const valsDesc = [...valsAsc].reverse();
  const freq = new Map();
  for (const v of valsAsc) freq.set(v, (freq.get(v) || 0) + 1);
  const groups = [...freq.entries()].sort((a, b) => (b[1] - a[1]) || (b[0] - a[0]));
  const counts = groups.map((g) => g[1]);
  const flush = isFlush(cards);
  const straight = isStraightVals(valsAsc);

  if (flush && straight.ok) {
    const label = straight.high === 14 ? "Thùng phá sảnh đại" : `Thùng phá sảnh ${RANK_TEXT[straight.high]}`;
    return { tier: 8, name: label, key: [8, straight.high] };
  }
  if (counts[0] === 4) {
    return { tier: 7, name: `Tứ quý ${RANK_TEXT[groups[0][0]]}`, key: [7, groups[0][0], groups[1][0]] };
  }
  if (counts[0] === 3 && counts[1] === 2) {
    return { tier: 6, name: `Cù lũ ${RANK_TEXT[groups[0][0]]}`, key: [6, groups[0][0], groups[1][0]] };
  }
  if (flush) {
    return { tier: 5, name: `Thùng ${RANK_TEXT[valsDesc[0]]}`, key: [5, ...valsDesc] };
  }
  if (straight.ok) {
    return { tier: 4, name: `Sảnh ${RANK_TEXT[straight.high]}`, key: [4, straight.high] };
  }
  if (counts[0] === 3) {
    return { tier: 3, name: `Sám cô ${RANK_TEXT[groups[0][0]]}`, key: [3, groups[0][0], groups[1][0], groups[2][0]] };
  }
  if (counts[0] === 2 && counts[1] === 2) {
    const p1 = groups[0][0];
    const p2 = groups[1][0];
    return { tier: 2, name: `Thú ${RANK_TEXT[p1]}-${RANK_TEXT[p2]}`, key: [2, p1, p2, groups[2][0]] };
  }
  if (counts[0] === 2) {
    return { tier: 1, name: `Đôi ${RANK_TEXT[groups[0][0]]}`, key: [1, groups[0][0], groups[1][0], groups[2][0], groups[3][0]] };
  }
  return { tier: 0, name: `Mậu thầu ${RANK_TEXT[valsDesc[0]]}`, key: [0, ...valsDesc] };
}

/**
 * Evaluate a 3-card front chi (Sám cô > Đôi > Mậu thầu).
 */
function eval3(cards) {
  if (!cards || cards.length !== 3) return { tier: -1, name: "--", key: [-1] };
  const valsAsc = cards.map(cardVal).sort((a, b) => a - b);
  const valsDesc = [...valsAsc].reverse();
  const freq = new Map();
  for (const v of valsAsc) freq.set(v, (freq.get(v) || 0) + 1);
  const groups = [...freq.entries()].sort((a, b) => (b[1] - a[1]) || (b[0] - a[0]));
  const counts = groups.map((g) => g[1]);

  if (counts[0] === 3) {
    return { tier: 3, name: `Sám cô ${RANK_TEXT[groups[0][0]]}`, key: [3, groups[0][0]] };
  }
  if (counts[0] === 2) {
    return { tier: 1, name: `Đôi ${RANK_TEXT[groups[0][0]]}`, key: [1, groups[0][0], groups[1][0]] };
  }
  return { tier: 0, name: `Mậu thầu ${RANK_TEXT[valsDesc[0]]}`, key: [0, ...valsDesc] };
}

function evaluateArrangement(p) {
  const fEval = eval3(p.front);
  const mEval = eval5(p.middle);
  const bEval = eval5(p.back);
  const frontOverMid = compareKeys(fEval.key, mEval.key) > 0;
  const midOverBack = compareKeys(mEval.key, bEval.key) > 0;
  const isLung = frontOverMid || midOverBack;
  const all13 = [...p.front, ...p.middle, ...p.back];
  const special = detectMauBinh(all13, p.front, p.middle, p.back);
  return { front: fEval, middle: mEval, back: bEval, frontOverMid, midOverBack, isLung, special };
}

function isSanhRong(cards13) {
  return new Set(cards13.map(cardVal)).size === 13;
}

function isLucPheBon(cards13) {
  const freq = new Map();
  for (const c of cards13) {
    const v = cardVal(c);
    freq.set(v, (freq.get(v) || 0) + 1);
  }
  let pairs = 0;
  for (const cnt of freq.values()) pairs += Math.floor(cnt / 2);
  return pairs === 6;
}

function detectMauBinh(all13, front, middle, back) {
  if (isSanhRong(all13)) return { code: "sanh-rong", name: "Sảnh Rồng", bonus: 12, rank: 100 };
  if (isLucPheBon(all13)) return { code: "luc-phe-bon", name: "Lục Phé Bồn", bonus: 6, rank: 60 };
  if (isFlush(front) && isFlush(middle) && isFlush(back)) {
    return { code: "ba-thung", name: "3 Thùng", bonus: 6, rank: 50 };
  }
  const sf = isStraightVals(front.map(cardVal).sort((a, b) => a - b)).ok;
  const sm = isStraightVals(middle.map(cardVal).sort((a, b) => a - b)).ok;
  const sb = isStraightVals(back.map(cardVal).sort((a, b) => a - b)).ok;
  if (sf && sm && sb) {
    return { code: "ba-sanh", name: "3 Sảnh", bonus: 6, rank: 40 };
  }
  return null;
}

/** Generate k-combinations of indices [0..n-1]. */
function combinations(arr, k) {
  const res = [];
  const cur = [];
  function dfs(start) {
    if (cur.length === k) {
      res.push([...cur]);
      return;
    }
    const need = k - cur.length;
    for (let i = start; i <= arr.length - need; i++) {
      cur.push(arr[i]);
      dfs(i + 1);
      cur.pop();
    }
  }
  dfs(0);
  return res;
}

function scoreArrangementHeuristic(fEval, mEval, bEval) {
  // Reward solid strength across all 3 hands without sacrificing front too much
  const bScore = bEval.tier * 200 + (bEval.key[1] || 0) * 6 + (bEval.key[2] || 0) * 0.25;
  const mScore = mEval.tier * 240 + (mEval.key[1] || 0) * 7 + (mEval.key[2] || 0) * 0.35;
  const fScore = fEval.tier * 310 + (fEval.key[1] || 0) * 9 + (fEval.key[2] || 0) * 0.4;
  // Bonus for special scoring hands
  let bonus = 0;
  if (fEval.tier === 3) bonus += 400;
  if (mEval.tier === 6) bonus += 160;
  if (mEval.tier >= 7) bonus += 500;
  if (bEval.tier >= 7) bonus += 260;
  return bScore + mScore + fScore + bonus;
}

function tryArrangeBaThung(cards13) {
  const bySuit = { spade: [], heart: [], diamond: [], club: [] };
  for (const c of cards13) bySuit[c.suit].push(c);
  const suits = Object.keys(bySuit).filter((s) => bySuit[s].length > 0);
  for (const s of suits) bySuit[s] = sortDesc(bySuit[s]);

  // Check if counts can partition into 5, 5, 3
  const counts = suits.map((s) => bySuit[s].length);
  const n = suits.length;
  // Cases: 1 suit (13), 2 suits (10+3 or 8+5), 3 suits (5+5+3)
  if (n === 1) {
    const all = bySuit[suits[0]];
    return { front: all.slice(10, 13), middle: all.slice(5, 10), back: all.slice(0, 5) };
  }
  if (n === 2) {
    const [a, b] = suits;
    if (bySuit[a].length === 10 && bySuit[b].length === 3) {
      return { front: bySuit[b], middle: bySuit[a].slice(5, 10), back: bySuit[a].slice(0, 5) };
    }
    if (bySuit[b].length === 10 && bySuit[a].length === 3) {
      return { front: bySuit[a], middle: bySuit[b].slice(5, 10), back: bySuit[b].slice(0, 5) };
    }
    if (bySuit[a].length === 8 && bySuit[b].length === 5) {
      return { front: bySuit[a].slice(5, 8), middle: bySuit[b], back: bySuit[a].slice(0, 5) };
    }
    if (bySuit[b].length === 8 && bySuit[a].length === 5) {
      return { front: bySuit[b].slice(5, 8), middle: bySuit[a], back: bySuit[b].slice(0, 5) };
    }
  }
  if (n === 3) {
    const sorted = [...counts].sort((x, y) => x - y);
    if (sorted[0] === 3 && sorted[1] === 5 && sorted[2] === 5) {
      const fSuit = suits.find((s) => bySuit[s].length === 3);
      const fiveSuits = suits.filter((s) => bySuit[s].length === 5);
      return { front: bySuit[fSuit], middle: bySuit[fiveSuits[1]], back: bySuit[fiveSuits[0]] };
    }
  }
  return null;
}

function findStraightFromPool(cards, len) {
  const byVal = new Map();
  for (const c of cards) {
    const v = cardVal(c);
    if (!byVal.has(v)) byVal.set(v, []);
    byVal.get(v).push(c);
  }
  // Check high to low
  const starts = [];
  for (let top = 14; top >= len + 1; top--) starts.push(top);
  // Wheel straight
  const patterns = [];
  for (const top of starts) {
    const pat = [];
    for (let k = len - 1; k >= 0; k--) pat.push(top - k);
    patterns.push(pat);
  }
  if (len === 5) patterns.push([14, 2, 3, 4, 5]);
  if (len === 3) patterns.push([14, 2, 3]);

  const found = [];
  for (const pat of patterns) {
    if (pat.every((v) => byVal.has(v))) {
      found.push(pat.map((v) => byVal.get(v)[0]));
      if (found.length >= 6) break;
    }
  }
  return found;
}

function tryArrangeBaSanh(cards13) {
  const s1List = findStraightFromPool(cards13, 5);
  for (const b of s1List) {
    const used1 = new Set(b.map((c) => c.id));
    const rem1 = cards13.filter((c) => !used1.has(c.id));
    const s2List = findStraightFromPool(rem1, 5);
    for (const m of s2List) {
      const used2 = new Set(m.map((c) => c.id));
      const rem2 = rem1.filter((c) => !used2.has(c.id));
      if (rem2.length === 3 && isStraightVals(rem2.map(cardVal).sort((x, y) => x - y)).ok) {
        const bEval = eval5(b);
        const mEval = eval5(m);
        if (compareKeys(mEval.key, bEval.key) <= 0) {
          return { front: sortDesc(rem2), middle: sortDesc(m), back: sortDesc(b) };
        }
        return { front: sortDesc(rem2), middle: sortDesc(b), back: sortDesc(m) };
      }
    }
  }
  return null;
}

/**
 * Smart, fast auto-arrangement avoiding Binh Lủng.
 * difficulty: "hard" (best), "medium" (strong), "easy" (light random imperfection)
 */
function autoArrange(cards13, difficulty = "hard") {
  const sorted = sortDesc(cards13);

  // Check special tới trắng first
  if (isSanhRong(sorted)) {
    const asc = [...sorted].reverse();
    return { front: asc.slice(0, 3), middle: asc.slice(3, 8), back: asc.slice(8, 13) };
  }
  const baThung = tryArrangeBaThung(sorted);
  if (baThung) {
    if (compareKeys(eval5(baThung.middle).key, eval5(baThung.back).key) > 0) {
      [baThung.middle, baThung.back] = [baThung.back, baThung.middle];
    }
    return baThung;
  }
  const baSanh = tryArrangeBaSanh(sorted);
  if (baSanh) return baSanh;

  // Easy bots occasionally make a naive split
  if (difficulty === "easy" && Math.random() < 0.35) {
    const pool = [...sorted];
    const b = pool.slice(0, 5);
    const m = pool.slice(5, 10);
    const f = pool.slice(10, 13);
    const ev = evaluateArrangement({ front: f, middle: m, back: b });
    if (!ev.isLung) return { front: f, middle: m, back: b };
  }

  // Generate all 1287 possible 5-card back hands and score quickly
  const backCandidates = [];
  const allBackCombos = combinations(sorted, 5);
  for (const b of allBackCombos) {
    const ev = eval5(b);
    backCandidates.push({
      cards: b,
      ev,
      quick: ev.tier * 1000 + (ev.key[1] || 0) * 30 + (ev.key[2] || 0),
    });
  }
  backCandidates.sort((a, b) => b.quick - a.quick);

  // Pick top unique-tier candidates so search is super fast (~2-5ms)
  const limit = difficulty === "hard" ? 90 : difficulty === "medium" ? 45 : 22;
  const prunedBacks = [];
  const seenKey = new Set();
  for (const cand of backCandidates) {
    const sig = `${cand.ev.tier}:${cand.ev.key[1] || 0}:${cand.ev.key[2] || 0}`;
    if (seenKey.has(sig) && prunedBacks.length >= 25) continue;
    seenKey.add(sig);
    prunedBacks.push(cand);
    if (prunedBacks.length >= limit) break;
  }

  let best = null;
  let bestScore = -Infinity;

  for (const bCand of prunedBacks) {
    const used = new Set(bCand.cards.map((c) => c.id));
    const rem8 = sorted.filter((c) => !used.has(c.id));
    const midCombos = combinations(rem8, 5);

    for (const m of midCombos) {
      const mEval = eval5(m);
      if (compareKeys(mEval.key, bCand.ev.key) > 0) continue; // middle must be <= back

      const usedM = new Set(m.map((c) => c.id));
      const f = rem8.filter((c) => !usedM.has(c.id));
      const fEval = eval3(f);
      if (compareKeys(fEval.key, mEval.key) > 0) continue; // front must be <= middle

      const s = scoreArrangementHeuristic(fEval, mEval, bCand.ev);
      if (s > bestScore) {
        bestScore = s;
        best = {
          front: sortDesc(f),
          middle: sortDesc(m),
          back: sortDesc(bCand.cards),
        };
      }
    }
  }

  if (best) return best;

  // Ultimate fallback (should be nearly impossible to hit)
  return {
    front: sorted.slice(10, 13),
    middle: sorted.slice(5, 10),
    back: sorted.slice(0, 5),
  };
}

function chiWinValue(chiKey, winEval) {
  if (chiKey === "front" && winEval.tier === 3) return 3; // Sám cô chi đầu
  if (chiKey === "middle") {
    if (winEval.tier === 8) return 10; // Thùng phá sảnh chi giữa
    if (winEval.tier === 7) return 8;  // Tứ quý chi giữa
    if (winEval.tier === 6) return 2;  // Cù lũ chi giữa
  }
  if (chiKey === "back") {
    if (winEval.tier === 8) return 5; // Thùng phá sảnh chi cuối
    if (winEval.tier === 7) return 4; // Tứ quý chi cuối
  }
  return 1;
}

/** Compute pairwise comparison between human (p0) and each bot (p1..p3). */
function computeAllComparisons() {
  const human = state.players[0];
  const hEval = evaluateArrangement(human);
  const perBot = [];
  const chiTotals = { front: 0, middle: 0, back: 0 };
  let totalDelta = 0;
  let sapAllCount = 0;

  for (let i = 1; i <= 3; i++) {
    const bot = state.players[i];
    const bEval = evaluateArrangement(bot);
    const entry = {
      botIdx: i,
      name: bot.name,
      eval: bEval,
      chiDelta: { front: 0, middle: 0, back: 0 },
      chiOutcome: { front: "draw", middle: "draw", back: "draw" },
      sapBonus: 0,
      specialNote: "",
      total: 0,
    };

    // Case 1: Tới trắng
    if (hEval.special || bEval.special) {
      const hRank = hEval.special ? hEval.special.rank : 0;
      const bRank = bEval.special ? bEval.special.rank : 0;
      if (hRank > bRank) {
        entry.total = hEval.special.bonus;
        entry.specialNote = `Bạn tới trắng (${hEval.special.name})`;
      } else if (bRank > hRank) {
        entry.total = -bEval.special.bonus;
        entry.specialNote = `${bot.name} tới trắng (${bEval.special.name})`;
      } else {
        entry.total = 0;
        entry.specialNote = "Cùng tới trắng (Hòa)";
      }
      totalDelta += entry.total;
      perBot.push(entry);
      continue;
    }

    // Case 2: Binh lủng
    if (hEval.isLung && bEval.isLung) {
      entry.specialNote = "Cả 2 Binh lủng (Hòa)";
      perBot.push(entry);
      continue;
    }
    if (hEval.isLung && !bEval.isLung) {
      entry.chiDelta = { front: -1, middle: -1, back: -1 };
      entry.chiOutcome = { front: "lose", middle: "lose", back: "lose" };
      entry.sapBonus = -3;
      entry.total = -6;
      entry.specialNote = "Bạn Binh lủng (-3 sập)";
      chiTotals.front -= 1;
      chiTotals.middle -= 1;
      chiTotals.back -= 1;
      totalDelta += entry.total;
      perBot.push(entry);
      continue;
    }
    if (!hEval.isLung && bEval.isLung) {
      entry.chiDelta = { front: 1, middle: 1, back: 1 };
      entry.chiOutcome = { front: "win", middle: "win", back: "win" };
      entry.sapBonus = 3;
      entry.total = 6;
      entry.specialNote = `${bot.name} Binh lủng (+3 sập)`;
      chiTotals.front += 1;
      chiTotals.middle += 1;
      chiTotals.back += 1;
      sapAllCount++;
      totalDelta += entry.total;
      perBot.push(entry);
      continue;
    }

    // Case 3: Normal 3-chi comparison
    let wins = 0;
    let losses = 0;
    for (const k of CHI_KEYS) {
      const cmp = compareKeys(hEval[k].key, bEval[k].key);
      if (cmp > 0) {
        const val = chiWinValue(k, hEval[k]);
        entry.chiDelta[k] = val;
        entry.chiOutcome[k] = "win";
        chiTotals[k] += val;
        wins++;
      } else if (cmp < 0) {
        const val = chiWinValue(k, bEval[k]);
        entry.chiDelta[k] = -val;
        entry.chiOutcome[k] = "lose";
        chiTotals[k] -= val;
        losses++;
      }
      entry.total += entry.chiDelta[k];
    }

    if (wins === 3) {
      entry.sapBonus = 3;
      entry.total += 3;
      entry.specialNote = "Sập hầm (+3)!";
      sapAllCount++;
    } else if (losses === 3) {
      entry.sapBonus = -3;
      entry.total -= 3;
      entry.specialNote = "Bị sập hầm (-3)!";
    }
    totalDelta += entry.total;
    perBot.push(entry);
  }

  return {
    humanEval: hEval,
    perBot,
    chiTotals,
    totalDelta,
    isSapLang: sapAllCount === 3 && !hEval.isLung && !hEval.special,
    hasSpecial: Boolean(hEval.special) || perBot.some((b) => Boolean(b.eval.special)),
  };
}

function addLog(text, kind = "normal") {
  const stamp = `V${state.round}`;
  state.logs.unshift({ stamp, text, kind });
  if (state.logs.length > 40) state.logs.pop();
  renderLogs();
}

function renderLogs() {
  const list = document.getElementById("roundLogList");
  const badge = document.getElementById("logCountBadge");
  badge.textContent = `${state.logs.length} dòng`;
  if (!state.logs.length) {
    list.innerHTML = `<div class="text-center text-dark-on-surface-variant py-6">Chưa có diễn biến nào.</div>`;
    return;
  }
  list.innerHTML = state.logs
    .map((l) => {
      const cls =
        l.kind === "win" ? "log-win" : l.kind === "lose" ? "log-lose" : l.kind === "special" ? "log-special" : "";
      return `
        <div class="log-entry ${cls}">
          <span class="font-mono text-[10px] text-gold font-bold mr-1.5">[${escapeHtml(l.stamp)}]</span>
          <span class="text-dark-on-surface/95">${escapeHtml(l.text)}</span>
        </div>
      `;
    })
    .join("");
}

function badgeClassForEval(ev, isFront = false) {
  if (!ev) return "tier-low";
  if (ev.tier >= 6 || (isFront && ev.tier === 3)) return "tier-high";
  if (ev.tier >= 3 || (isFront && ev.tier === 1)) return "tier-mid";
  return "tier-low";
}

function setDeltaChip(el, val, visible = true) {
  if (!el) return;
  el.hidden = !visible;
  if (!visible) return;
  el.textContent = `${fmtSigned(val)} chi`;
  el.className = `delta-chip ${val > 0 ? "pos" : val < 0 ? "neg" : ""}`;
}

function renderStats() {
  document.getElementById("totalChiStat").textContent = fmtSigned(state.totalChi);
  document.getElementById("roundNumberStat").textContent = `Ván #${state.round}`;
  document.getElementById("recordStat").textContent = `${state.wins}T • ${state.losses}B • ${state.draws}H`;

  const hEval = evaluateArrangement(state.players[0]);
  const validityEl = document.getElementById("handValidityStat");
  if (hEval.special) {
    validityEl.textContent = `Tới trắng: ${hEval.special.name}`;
    validityEl.className = "font-display font-extrabold text-xs sm:text-sm text-amber-300 truncate";
  } else if (hEval.isLung) {
    validityEl.textContent = "BINH LỦNG!";
    validityEl.className = "font-display font-extrabold text-xs sm:text-sm text-rose-400 truncate";
  } else {
    validityEl.textContent = "Hợp lệ";
    validityEl.className = "font-display font-extrabold text-xs sm:text-sm text-emerald-300 truncate";
  }
}

function renderBotSeats() {
  const grid = document.getElementById("botSeatsGrid");
  const comp = state.lastComparison;

  grid.innerHTML = [1, 2, 3]
    .map((idx) => {
      const bot = state.players[idx];
      const bComp = comp ? comp.perBot[idx - 1] : null;
      const done = state.phase === "done";
      const revealing = state.phase === "revealing";

      let seatCls = "bot-seat rounded-2xl p-3 space-y-2";
      if (done && bComp) {
        if (bComp.total > 0) seatCls += " bot-win";
        else if (bComp.total < 0) seatCls += " bot-lose";
        if (Math.abs(bComp.sapBonus) > 0) seatCls += " bot-sap";
      }

      const showSpecial = (done || (revealing && comp?.hasSpecial)) && bComp?.eval.special;
      const botHeaderChip = done && bComp
        ? `<span class="delta-chip ${bComp.total > 0 ? "pos" : bComp.total < 0 ? "neg" : ""}">${fmtSigned(bComp.total)}</span>`
        : showSpecial
        ? `<span class="special-chip">Tới trắng</span>`
        : `<span class="text-[10px] font-mono text-dark-on-surface-variant">13 lá</span>`;

      const chiBlocks = CHI_KEYS.map((k, kIdx) => {
        const revealed = done || (revealing && (state.revealStep >= kIdx || comp?.hasSpecial));
        const activeNow = revealing && state.revealStep === kIdx && !comp?.hasSpecial;
        let blockCls = "bot-chi-block";
        if (activeNow) blockCls += " chi-active";
        else if (revealed && bComp && !comp?.hasSpecial && !bComp.eval.isLung) {
          if (bComp.chiOutcome[k] === "win") blockCls += " chi-win";
          else if (bComp.chiOutcome[k] === "lose") blockCls += " chi-lose";
        }

        const evalLabel = revealed && bComp ? bComp.eval[k].name : "Đang úp";
        const deltaHtml = revealed && bComp && !comp?.hasSpecial && bComp.chiDelta[k] !== 0
          ? `<span class="font-mono text-[10px] font-extrabold ${bComp.chiDelta[k] > 0 ? "text-emerald-300" : "text-rose-300"}">${fmtSigned(bComp.chiDelta[k])}</span>`
          : "";

        const miniCards = bot[k]
          .map((c) => {
            const src = cardSvgPath(c, !revealed);
            const title = revealed ? `${c.label}` : "Úp";
            return `<div class="bot-mini-card-svg"><img src="${src}" alt="${title}" draggable="false" /></div>`;
          })
          .join("");

        return `
          <div class="${blockCls}">
            <div class="flex items-center justify-between gap-1 text-[10px]">
              <span class="font-bold text-gold/90">${CHI_LABELS[k]}</span>
              <div class="flex items-center gap-1 min-w-0">
                <span class="text-dark-on-surface-variant truncate">${escapeHtml(evalLabel)}</span>
                ${deltaHtml}
              </div>
            </div>
            <div class="bot-mini-row">${miniCards}</div>
          </div>
        `;
      }).join("");

      const noteHtml = done && bComp?.specialNote
        ? `<div class="text-[10px] font-bold text-center ${bComp.total >= 0 ? "text-emerald-300" : "text-rose-300"}">${escapeHtml(bComp.specialNote)}</div>`
        : done && bComp?.eval.isLung
        ? `<div class="text-[10px] font-bold text-center text-rose-300">BINH LỦNG!</div>`
        : "";

      return `
        <div class="${seatCls}">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-7 h-7 rounded-full bg-dark-surface-container border border-gold/40 grid place-items-center text-sm shrink-0">${BOT_AVATARS[idx - 1]}</span>
              <div class="min-w-0">
                <div class="font-display font-extrabold text-xs text-dark-on-surface truncate">Bot ${escapeHtml(bot.name)}</div>
                <div class="text-[10px] text-dark-on-surface-variant">${state.phase === "arranging" ? "Đã xếp xong" : done ? "Đã so bài" : "Đang mở bài..."}</div>
              </div>
            </div>
            ${botHeaderChip}
          </div>
          <div class="space-y-1.5">${chiBlocks}</div>
          ${noteHtml}
        </div>
      `;
    })
    .join("");
}

function renderHumanBoard() {
  const human = state.players[0];
  const ev = evaluateArrangement(human);
  const comp = state.lastComparison;
  const locked = state.phase !== "arranging";

  // Badges
  const lungBadge = document.getElementById("lungBadge");
  const validBadge = document.getElementById("validBadge");
  const specialBadge = document.getElementById("specialBadge");

  if (ev.special) {
    specialBadge.hidden = false;
    specialBadge.textContent = `TỚI TRẮNG: ${ev.special.name.toUpperCase()}`;
  } else {
    specialBadge.hidden = true;
  }

  lungBadge.hidden = !ev.isLung;
  validBadge.hidden = ev.isLung || Boolean(ev.special);

  // Action buttons
  const autoBtn = document.getElementById("autoArrangeBtn");
  const compareBtn = document.getElementById("compareBtn");
  const nextBtn = document.getElementById("nextRoundBtn");
  autoBtn.hidden = locked;
  compareBtn.hidden = locked;
  autoBtn.disabled = locked;
  compareBtn.disabled = locked;
  nextBtn.hidden = state.phase !== "done";

  // Round delta chip
  setDeltaChip(document.getElementById("humanRoundDelta"), comp ? comp.totalDelta : 0, state.phase === "done" && Boolean(comp));

  // Status banner when arranging
  if (state.phase === "arranging") {
    const headline = document.getElementById("statusHeadline");
    const subtext = document.getElementById("statusSubtext");
    if (ev.special) {
      headline.textContent = `Tới trắng! (${ev.special.name})`;
      subtext.textContent = `Bạn sở hữu ${ev.special.name} (+${ev.special.bonus} chi/nhà). Bấm "So bài" ngay để ăn trắng!`;
    } else if (ev.isLung) {
      headline.textContent = "Cảnh báo: Bài đang BINH LỦNG!";
      const reasons = [];
      if (ev.frontOverMid) reasons.push("Chi đầu đang mạnh hơn Chi giữa");
      if (ev.midOverBack) reasons.push("Chi giữa đang mạnh hơn Chi cuối");
      subtext.textContent = `${reasons.join(" • ")}. Đổi chỗ bài hoặc bấm "Xếp tự động (Gợi ý)".`;
    } else if (state.selected) {
      const selCard = human[state.selected.chi][state.selected.idx];
      headline.textContent = `Đang chọn lá ${selCard.label} ở ${CHI_LABELS[state.selected.chi]}`;
      subtext.textContent = "Nhấn vào lá bài thứ 2 ở bất kỳ chi nào để đổi chỗ.";
    } else {
      headline.textContent = "Đang xếp 3 chi...";
      subtext.textContent = "Chạm 2 lá bất kỳ để đổi chỗ. Đảm bảo Chi cuối ≥ Chi giữa ≥ Chi đầu.";
    }
  }

  // Render each chi row
  const chiIds = {
    front: { wrap: "chiFrontWrap", row: "chiFrontRow", evalEl: "chiFrontEval", deltaEl: "chiFrontDelta" },
    middle: { wrap: "chiMiddleWrap", row: "chiMiddleRow", evalEl: "chiMiddleEval", deltaEl: "chiMiddleDelta" },
    back: { wrap: "chiBackWrap", row: "chiBackRow", evalEl: "chiBackEval", deltaEl: "chiBackDelta" },
  };

  CHI_KEYS.forEach((k, kIdx) => {
    const ids = chiIds[k];
    const wrap = document.getElementById(ids.wrap);
    const row = document.getElementById(ids.row);
    const evalEl = document.getElementById(ids.evalEl);
    const deltaEl = document.getElementById(ids.deltaEl);

    const hasErr = (k === "front" && ev.frontOverMid) || (k === "middle" && (ev.frontOverMid || ev.midOverBack)) || (k === "back" && ev.midOverBack);
    const isRevealingNow = state.phase === "revealing" && state.revealStep === kIdx && !comp?.hasSpecial;

    wrap.classList.toggle("chi-error", hasErr);
    wrap.classList.toggle("chi-active-reveal", isRevealingNow);

    evalEl.textContent = ev[k].name;
    evalEl.className = `hand-badge ${badgeClassForEval(ev[k], k === "front")}`;

    const showDelta =
      comp &&
      !comp.hasSpecial &&
      (state.phase === "done" || (state.phase === "revealing" && state.revealStep >= kIdx));
    setDeltaChip(deltaEl, showDelta ? comp.chiTotals[k] : 0, Boolean(showDelta));

    row.innerHTML = human[k]
      .map((card, idx) => {
        const isSel = state.selected && state.selected.chi === k && state.selected.idx === idx;
        const html = renderCardHtml(card, {
          size: "md",
          selected: isSel,
          extraClass: locked ? "is-locked" : "",
        });
        return `<div class="inline-block" data-chi="${k}" data-idx="${idx}">${html}</div>`;
      })
      .join("");

    if (!locked) {
      row.querySelectorAll("[data-chi]").forEach((node) => {
        node.addEventListener("click", () => handleCardClick(node.dataset.chi, Number(node.dataset.idx)));
      });
    }
  });
}

function renderSummaryBox() {
  const box = document.getElementById("roundSummaryBox");
  const comp = state.lastComparison;
  if (state.phase !== "done" || !comp) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const titleEl = document.getElementById("summaryTitle");
  const chipEl = document.getElementById("summaryScoreChip");
  const detailsEl = document.getElementById("summaryDetails");

  if (comp.isSapLang) titleEl.textContent = "SẬP LÀNG! Bạn hạ gục cả 3 nhà!";
  else if (comp.totalDelta > 0) titleEl.textContent = "Chiến thắng ván đấu!";
  else if (comp.totalDelta < 0) titleEl.textContent = "Chưa may mắn ván này";
  else titleEl.textContent = "Hòa chi ván này";

  setDeltaChip(chipEl, comp.totalDelta, true);

  detailsEl.innerHTML = comp.perBot
    .map((b) => {
      const cls = b.total > 0 ? "border-emerald-400/45 bg-emerald-500/10" : b.total < 0 ? "border-rose-400/45 bg-rose-500/10" : "border-gold/25 bg-dark-surface-container";
      const sub = b.specialNote || `Đầu ${fmtSigned(b.chiDelta.front)} • Giữa ${fmtSigned(b.chiDelta.middle)} • Cuối ${fmtSigned(b.chiDelta.back)}`;
      return `
        <div class="rounded-xl border p-2.5 ${cls}">
          <div class="flex items-center justify-between gap-2 font-bold">
            <span>vs Bot ${escapeHtml(b.name)}</span>
            <span class="font-mono ${b.total > 0 ? "text-emerald-300" : b.total < 0 ? "text-rose-300" : "text-dark-on-surface"}">${fmtSigned(b.total)}</span>
          </div>
          <div class="text-[11px] text-dark-on-surface-variant mt-0.5">${escapeHtml(sub)}</div>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderStats();
  renderBotSeats();
  renderHumanBoard();
  renderSummaryBox();
}

function handleCardClick(chi, idx) {
  if (state.phase !== "arranging") return;
  state.lungWarned = false;

  if (!state.selected) {
    state.selected = { chi, idx };
    playSfx("click");
    haptic(10);
    renderHumanBoard();
    return;
  }

  if (state.selected.chi === chi && state.selected.idx === idx) {
    state.selected = null;
    renderHumanBoard();
    return;
  }

  // Swap the two cards
  const human = state.players[0];
  const a = state.selected;
  const tmp = human[a.chi][a.idx];
  human[a.chi][a.idx] = human[chi][idx];
  human[chi][idx] = tmp;
  state.selected = null;

  playSfx("place");
  haptic(14);
  renderStats();
  renderHumanBoard();
}

function handleAutoArrange() {
  if (state.phase !== "arranging") return;
  const human = state.players[0];
  const all13 = [...human.front, ...human.middle, ...human.back];
  const arranged = autoArrange(all13, "hard");
  human.front = arranged.front;
  human.middle = arranged.middle;
  human.back = arranged.back;
  state.selected = null;
  state.lungWarned = false;

  playSfx("score");
  showFxToast("Đã xếp tối ưu 3 chi!", "emerald");
  renderAll();
  animateEntrance(".chi-cards-row .playing-card", { y: 10, stagger: 0.02, duration: 0.25 });
}

function finishComparison(comp) {
  state.phase = "done";
  state.revealStep = 3;
  state.totalChi += comp.totalDelta;

  let result = "draw";
  if (comp.totalDelta > 0) {
    state.wins++;
    result = "win";
    playSfx("win");
    launchConfetti({ count: comp.isSapLang ? 130 : 85 });
    showFxToast(
      comp.isSapLang ? `SẬP LÀNG! +${comp.totalDelta} chi` : `Thắng +${comp.totalDelta} chi!`,
      "emerald"
    );
    document.getElementById("statusHeadline").textContent = comp.isSapLang
      ? "SẬP LÀNG! Chiến thắng tuyệt đối!"
      : `Kết thúc so bài — Bạn thắng ${fmtSigned(comp.totalDelta)} chi!`;
  } else if (comp.totalDelta < 0) {
    state.losses++;
    result = "loss";
    playSfx("lose");
    showFxToast(`Thua ${comp.totalDelta} chi`, "rose");
    document.getElementById("statusHeadline").textContent = `Kết thúc so bài — Bạn thua ${comp.totalDelta} chi.`;
  } else {
    state.draws++;
    playSfx("score");
    document.getElementById("statusHeadline").textContent = "Kết thúc so bài — Hòa!";
  }

  document.getElementById("statusSubtext").textContent = "Bấm \"Ván tiếp theo\" để chia 13 lá mới.";
  addLog(
    `Kết quả: ${fmtSigned(comp.totalDelta)} chi (${comp.perBot.map((b) => `${b.name} ${fmtSigned(b.total)}`).join(", ")})`,
    comp.isSapLang || comp.hasSpecial ? "special" : comp.totalDelta > 0 ? "win" : comp.totalDelta < 0 ? "lose" : "normal"
  );

  recordGameResult("mau-binh", result, comp.totalDelta);
  renderAll();
}

function handleCompare() {
  if (state.phase !== "arranging") return;
  const hEval = evaluateArrangement(state.players[0]);

  if (hEval.isLung && !hEval.special && !state.lungWarned) {
    state.lungWarned = true;
    playSfx("alert");
    showFxToast("Bài đang BINH LỦNG! Bấm 'Xếp tự động' hoặc bấm 'So bài' lần nữa.", "rose");
    return;
  }

  state.selected = null;
  const comp = computeAllComparisons();
  state.lastComparison = comp;
  state.phase = "revealing";

  if (comp.hasSpecial) {
    state.revealStep = 2;
    document.getElementById("statusHeadline").textContent = "MẬU BINH TỚI TRẮNG!";
    document.getElementById("statusSubtext").textContent = "Đang tổng kết điểm tới trắng...";
    playSfx("win");
    renderAll();
    schedule(() => finishComparison(comp), 1100);
    return;
  }

  const steps = [
    { idx: 0, label: "Bước 1/3: Đang so Chi đầu (3 lá)...", key: "front" },
    { idx: 1, label: "Bước 2/3: Đang so Chi giữa (5 lá)...", key: "middle" },
    { idx: 2, label: "Bước 3/3: Đang so Chi cuối (5 lá)...", key: "back" },
  ];

  steps.forEach((step, i) => {
    schedule(() => {
      state.revealStep = step.idx;
      const d = comp.chiTotals[step.key];
      document.getElementById("statusHeadline").textContent = step.label;
      document.getElementById("statusSubtext").textContent = `Kết quả ${CHI_LABELS[step.key]}: ${fmtSigned(d)} chi.`;
      playSfx(d > 0 ? "score" : d < 0 ? "capture" : "click");
      renderAll();
    }, i * 850);
  });

  schedule(() => finishComparison(comp), steps.length * 850 + 250);
}

function dealNewRound(resetSession = false) {
  clearTimers();
  if (resetSession) {
    state.round = 1;
    state.totalChi = 0;
    state.wins = 0;
    state.losses = 0;
    state.draws = 0;
    state.logs = [];
    renderLogs();
  } else {
    state.round++;
  }

  state.phase = "arranging";
  state.revealStep = -1;
  state.selected = null;
  state.lungWarned = false;
  state.lastComparison = null;

  const deck = shuffleCards(createDeck());
  state.players = [];

  for (let i = 0; i < 4; i++) {
    const cards = sortDesc(deck.slice(i * 13, (i + 1) * 13));
    if (i === 0) {
      // Deal straight sorted into 3-5-5 so player can inspect & swap freely
      state.players.push({
        name: "Bạn",
        front: cards.slice(10, 13),
        middle: cards.slice(5, 10),
        back: cards.slice(0, 5),
      });
    } else {
      const arranged = autoArrange(cards, state.aiLevel);
      state.players.push({
        name: BOT_NAMES[i - 1],
        front: arranged.front,
        middle: arranged.middle,
        back: arranged.back,
      });
    }
  }

  playSfx("place");
  renderAll();
  animateEntrance(".chi-cards-row .playing-card", { y: 14, stagger: 0.025, duration: 0.3 });

  const hEval = evaluateArrangement(state.players[0]);
  if (hEval.special) {
    showFxToast(`TỚI TRẮNG: ${hEval.special.name}!`, "gold");
  }
}

function bindEvents() {
  document.getElementById("autoArrangeBtn").addEventListener("click", handleAutoArrange);
  document.getElementById("compareBtn").addEventListener("click", handleCompare);
  document.getElementById("nextRoundBtn").addEventListener("click", () => dealNewRound(false));
  document.getElementById("replayBtn").addEventListener("click", () => dealNewRound(true));

  // AI difficulty pills
  document.querySelectorAll("[data-ai]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-ai]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.aiLevel = btn.dataset.ai;
      showFxToast(`Độ khó Bot: ${btn.textContent.trim()}`, "gold");
    });
  });

  // Rules modal
  const modal = document.getElementById("rulesModal");
  const openModal = () => { modal.hidden = false; };
  const closeModal = () => { modal.hidden = true; };
  document.getElementById("rulesBtn").addEventListener("click", openModal);
  document.getElementById("closeRulesBtn").addEventListener("click", closeModal);
  document.getElementById("closeRulesFooterBtn").addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
}

async function init() {
  const me = await mountVipShell("lobby");
  if (me?.username) {
    document.getElementById("humanSeatName").textContent = `${me.username} (13 lá)`;
  }
  bindEvents();
  dealNewRound(true);
}

init();
