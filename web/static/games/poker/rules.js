import { highRankValue } from "/shared/card-rules.js";

export const STARTING_CHIPS = 20000;
export const SMALL_BLIND = 250;
export const BIG_BLIND = 500;
export const BOT_DELAY_MS = 650;
export const AUTO_RUNOUT_MS = 850;
export const MAX_LOGS = 80;

export const STREET_LABELS = {
  idle: "Chờ chia",
  preflop: "Pre-flop",
  flop: "Flop",
  turn: "Turn",
  river: "River",
  showdown: "Showdown",
};

export const RANK_TEXT = {
  14: "A",
  13: "K",
  12: "Q",
  11: "J",
  10: "10",
  9: "9",
  8: "8",
  7: "7",
  6: "6",
  5: "5",
  4: "4",
  3: "3",
  2: "2",
};

export const HAND_NAMES = {
  10: "Sảnh Chúa",
  9: "Thùng Phá Sảnh",
  8: "Tứ Quý",
  7: "Cù Lũ",
  6: "Thùng",
  5: "Sảnh",
  4: "Sám Cô",
  3: "Hai Đôi",
  2: "Một Đôi",
  1: "Mậu Thầu",
};

export const BOT_PROFILES = [
  { id: 1, name: "Minh Quân", avatar: "♠", color: "text-sky-300" },
  { id: 2, name: "Bảo Ngọc", avatar: "♥", color: "text-rose-300" },
  { id: 3, name: "Hoàng Long", avatar: "♦", color: "text-amber-300" },
];

export function rLabel(v) {
  return RANK_TEXT[v] || String(v);
}

/* =========================================================================
   POKER HAND EVALUATOR (Exact Best 5 of 7 with Wheel A-2-3-4-5 support)
   ========================================================================= */

function findStraightHigh(vals) {
  const uniq = [...new Set(vals)].sort((a, b) => b - a);
  // Check normal 5-card straight
  for (let i = 0; i <= uniq.length - 5; i++) {
    let ok = true;
    for (let k = 1; k < 5; k++) {
      if (uniq[i] - k !== uniq[i + k]) {
        ok = false;
        break;
      }
    }
    if (ok) return uniq[i];
  }
  // Check Wheel A-2-3-4-5
  if (
    uniq.includes(14) &&
    uniq.includes(5) &&
    uniq.includes(4) &&
    uniq.includes(3) &&
    uniq.includes(2)
  ) {
    return 5;
  }
  return 0;
}

function compareKickers(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function compareEval(a, b) {
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  if (a.rank !== b.rank) return a.rank - b.rank;
  return compareKickers(a.kickers, b.kickers);
}

/**
 * Evaluate exactly 5 cards.
 */
function evalFive(cards) {
  const sorted = [...cards].sort((a, b) => highRankValue(b.rank) - highRankValue(a.rank));
  const vals = sorted.map((c) => highRankValue(c.rank));
  const suits = sorted.map((c) => c.suit);

  const isFlush = suits.every((s) => s === suits[0]);
  const straightHigh = findStraightHigh(vals);

  const countMap = new Map();
  for (const v of vals) {
    countMap.set(v, (countMap.get(v) || 0) + 1);
  }
  // Sort groups by count desc, then value desc
  const groups = [...countMap.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

  if (isFlush && straightHigh > 0) {
    if (straightHigh === 14) {
      return {
        rank: 10,
        kickers: [14],
        name: "Sảnh Chúa (Royal Flush)",
        shortName: "Sảnh Chúa!",
        bestCards: sorted,
      };
    }
    return {
      rank: 9,
      kickers: [straightHigh],
      name: `Thùng Phá Sảnh (${rLabel(straightHigh)} cao)`,
      shortName: `Thùng Phá Sảnh ${rLabel(straightHigh)}`,
      bestCards: sorted,
    };
  }

  if (groups[0][1] === 4) {
    const quad = groups[0][0];
    const kicker = groups[1][0];
    return {
      rank: 8,
      kickers: [quad, kicker],
      name: `Tứ Quý ${rLabel(quad)}`,
      shortName: `Tứ Quý ${rLabel(quad)}`,
      bestCards: sorted,
    };
  }

  if (groups[0][1] === 3 && groups[1][1] === 2) {
    const trip = groups[0][0];
    const pair = groups[1][0];
    return {
      rank: 7,
      kickers: [trip, pair],
      name: `Cù Lũ ${rLabel(trip)}-${rLabel(pair)}`,
      shortName: `Cù Lũ ${rLabel(trip)}-${rLabel(pair)}`,
      bestCards: sorted,
    };
  }

  if (isFlush) {
    return {
      rank: 6,
      kickers: vals,
      name: `Thùng (${rLabel(vals[0])} cao)`,
      shortName: `Thùng ${rLabel(vals[0])}`,
      bestCards: sorted,
    };
  }

  if (straightHigh > 0) {
    return {
      rank: 5,
      kickers: [straightHigh],
      name: straightHigh === 5 ? "Sảnh bánh xe (A-2-3-4-5)" : `Sảnh (${rLabel(straightHigh)} cao)`,
      shortName: straightHigh === 5 ? "Sảnh A-5" : `Sảnh ${rLabel(straightHigh)}`,
      bestCards: sorted,
    };
  }

  if (groups[0][1] === 3) {
    const trip = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      rank: 4,
      kickers: [trip, ...kickers],
      name: `Sám Cô ${rLabel(trip)}`,
      shortName: `Sám Cô ${rLabel(trip)}`,
      bestCards: sorted,
    };
  }

  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const hi = groups[0][0];
    const lo = groups[1][0];
    const kicker = groups[2][0];
    return {
      rank: 3,
      kickers: [hi, lo, kicker],
      name: `Hai Đôi ${rLabel(hi)} & ${rLabel(lo)}`,
      shortName: `Hai Đôi ${rLabel(hi)}-${rLabel(lo)}`,
      bestCards: sorted,
    };
  }

  if (groups[0][1] === 2) {
    const pair = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      rank: 2,
      kickers: [pair, ...kickers],
      name: `Đôi ${rLabel(pair)}`,
      shortName: `Đôi ${rLabel(pair)}`,
      bestCards: sorted,
    };
  }

  return {
    rank: 1,
    kickers: vals,
    name: `Mậu Thầu ${rLabel(vals[0])}`,
    shortName: `Bài cao ${rLabel(vals[0])}`,
    bestCards: sorted,
  };
}

/**
 * Evaluate best 5-card Poker hand from 2..7 cards.
 */
export function evaluateBestHand(cards) {
  if (!cards || cards.length === 0) return null;
  if (cards.length < 5) {
    // Pre-flop (2 hole cards) quick live badge
    const sorted = [...cards].sort((a, b) => highRankValue(b.rank) - highRankValue(a.rank));
    const vals = sorted.map((c) => highRankValue(c.rank));
    if (sorted.length === 2 && vals[0] === vals[1]) {
      return {
        rank: 2,
        kickers: [vals[0]],
        name: `Đôi ${rLabel(vals[0])} (${rLabel(vals[0])}${rLabel(vals[1])})`,
        shortName: `Đôi ${rLabel(vals[0])}`,
        bestCards: sorted,
      };
    }
    const suited = sorted.length === 2 && sorted[0].suit === sorted[1].suit ? " đồng chất" : "";
    return {
      rank: 1,
      kickers: vals,
      name: `Mậu Thầu ${rLabel(vals[0])}${sorted[1] ? `-${rLabel(vals[1])}` : ""}${suited}`,
      shortName: `Bài cao ${rLabel(vals[0])}`,
      bestCards: sorted,
    };
  }

  let best = null;
  const n = cards.length;
  // Choose 5 out of n (for n=7, only C(7,5) = 21 combinations!)
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const candidate = evalFive([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || compareEval(candidate, best) > 0) {
              best = candidate;
            }
          }
        }
      }
    }
  }
  return best;
}

export function handTierClass(rank) {
  if (rank >= 7) return "hand-tier-high";
  if (rank >= 5) return "hand-tier-strong";
  if (rank >= 3) return "hand-tier-mid";
  if (rank >= 2) return "hand-tier-low";
  return "";
}

/* =========================================================================
   SIDE-POT COMPUTATION
   ========================================================================= */

function sameEligible(a, b) {
  if (a.length !== b.length) return false;
  const setA = new Set(a.map((p) => p.id));
  return b.every((p) => setA.has(p.id));
}

export function computeSidePots(players) {
  const levels = [
    ...new Set(players.filter((p) => p.totalCommitted > 0).map((p) => p.totalCommitted)),
  ].sort((a, b) => a - b);

  const pots = [];
  let prev = 0;
  for (const level of levels) {
    const slice = level - prev;
    const contributors = players.filter((p) => p.totalCommitted >= level);
    const amount = slice * contributors.length;
    const eligible = contributors.filter((p) => !p.folded);
    if (amount > 0) {
      if (pots.length > 0 && sameEligible(pots[pots.length - 1].eligible, eligible)) {
        pots[pots.length - 1].amount += amount;
      } else {
        pots.push({ amount, eligible });
      }
    }
    prev = level;
  }
  return pots;
}
