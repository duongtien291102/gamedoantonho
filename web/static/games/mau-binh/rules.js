import { highRankValue } from "/shared/card-rules.js";

export const CHI_KEYS = ["front", "middle", "back"];
export const CHI_LABELS = { front: "Chi đầu", middle: "Chi giữa", back: "Chi cuối" };
export const RANK_TEXT = {
  2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9",
  10: "10", 11: "J", 12: "Q", 13: "K", 14: "A",
};

export function cardVal(c) {
  return highRankValue(c.rank);
}

export function sortDesc(cards) {
  return [...cards].sort((a, b) => cardVal(b) - cardVal(a));
}

export function fmtSigned(n) {
  if (n > 0) return `+${n}`;
  return String(n);
}

export function compareKeys(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

export function isStraightVals(sortedAsc) {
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

export function isFlush(cards) {
  if (!cards.length) return false;
  const s = cards[0].suit;
  return cards.every((c) => c.suit === s);
}

/**
 * Evaluate a 5-card chi:
 * 8 Thùng phá sảnh, 7 Tứ quý, 6 Cù lũ, 5 Thùng, 4 Sảnh, 3 Sám cô, 2 Thú, 1 Đôi, 0 Mậu thầu
 */
export function eval5(cards) {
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
export function eval3(cards) {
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

export function isSanhRong(cards13) {
  return new Set(cards13.map(cardVal)).size === 13;
}

export function isLucPheBon(cards13) {
  const freq = new Map();
  for (const c of cards13) {
    const v = cardVal(c);
    freq.set(v, (freq.get(v) || 0) + 1);
  }
  let pairs = 0;
  for (const cnt of freq.values()) pairs += Math.floor(cnt / 2);
  return pairs === 6;
}

export function detectMauBinh(all13, front, middle, back) {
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

export function evaluateArrangement(p) {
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

/** Generate k-combinations of elements from `arr`. */
export function combinations(arr, k) {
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

export function chiWinValue(chiKey, winEval) {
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
export function computeAllComparisons(players) {
  const human = players[0];
  const hEval = evaluateArrangement(human);
  const perBot = [];
  const chiTotals = { front: 0, middle: 0, back: 0 };
  let totalDelta = 0;
  let sapAllCount = 0;

  for (let i = 1; i <= 3; i++) {
    const bot = players[i];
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
