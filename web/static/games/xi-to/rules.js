import { RANK_LABELS } from "/shared/card-ui.js";
import { highRankValue, VN_SUIT_ORDER } from "/shared/card-rules.js";

export const STARTING_CHIPS = 20000;
export const ANTE = 500;
export const RAISE_AMOUNTS = [500, 1000, 2000];
export const XITO_RANKS = [7, 8, 9, 10, 11, 12, 13, 1]; // 32-card deck: 7..A

export const BOT_PROFILES = [
  { id: 1, name: "Hải Âu", avatar: "🦅", style: "balanced" },
  { id: 2, name: "Minh Khôi", avatar: "🦊", style: "bluffer" },
  { id: 3, name: "Ngọc Linh", avatar: "🐉", style: "tight" },
];

export const SUIT_SYMBOLS = { spade: "♠", club: "♣", diamond: "♦", heart: "♥" };

export function rankName(val) {
  if (val === 14 || val === 1) return "A";
  return RANK_LABELS[val] || String(val);
}

export function suitOrder(suit) {
  return VN_SUIT_ORDER[suit] ?? 0;
}

export function cardKey(card) {
  return [highRankValue(card.rank), suitOrder(card.suit)];
}

export function compareArrays(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

/**
 * Evaluate 1..5 cards under Vietnamese 32-card Xì Tố rules:
 * Tiers:
 *   9 = Thùng phá sảnh (Straight Flush)
 *   8 = Tứ quý (Four of a Kind)
 *   7 = Cù lũ (Full House)
 *   6 = Thùng (Flush)
 *   5 = Sảnh (Straight — includes A-7-8-9-10 as lowest wheel)
 *   4 = Sám cô (Three of a Kind)
 *   3 = Thú (Two Pair)
 *   2 = Đôi (One Pair)
 *   1 = Mậu thầu (High Card)
 * Tie-break: rank first, then suit (♥ > ♦ > ♣ > ♠).
 */
export function evalXiToHand(cards) {
  if (!cards || cards.length === 0) {
    return { tier: 0, name: "--", key: [0] };
  }

  const enriched = cards.map((c) => ({
    card: c,
    val: highRankValue(c.rank),
    suit: suitOrder(c.suit),
    suitChar: SUIT_SYMBOLS[c.suit] || "",
  }));

  enriched.sort((a, b) => (b.val !== a.val ? b.val - a.val : b.suit - a.suit));

  // Group by rank value
  const groupMap = new Map();
  for (const item of enriched) {
    if (!groupMap.has(item.val)) groupMap.set(item.val, []);
    groupMap.get(item.val).push(item);
  }
  const groups = Array.from(groupMap.entries())
    .map(([val, items]) => ({
      val,
      count: items.length,
      maxSuit: Math.max(...items.map((x) => x.suit)),
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.val !== a.val) return b.val - a.val;
      return b.maxSuit - a.maxSuit;
    });

  const isFive = cards.length === 5;
  const isFlush = isFive && enriched.every((x) => x.suit === enriched[0].suit);

  let straightTop = 0;
  let isWheel = false;
  if (isFive && groups.length === 5) {
    const asc = enriched.map((x) => x.val).sort((a, b) => a - b);
    const consecutive = asc[4] - asc[0] === 4;
    if (consecutive) {
      straightTop = asc[4];
    } else if (
      asc[0] === 7 &&
      asc[1] === 8 &&
      asc[2] === 9 &&
      asc[3] === 10 &&
      asc[4] === 14
    ) {
      // Vietnamese 32-card wheel straight: A-7-8-9-10 (lowest straight)
      straightTop = 10;
      isWheel = true;
    }
  }
  const isStraight = straightTop > 0;

  if (isStraight && isFlush) {
    const topCard = isWheel
      ? enriched.find((x) => x.val === 10)
      : enriched[0];
    const name =
      straightTop === 14 && !isWheel
        ? `Thùng phá sảnh A${topCard.suitChar}`
        : `Thùng phá sảnh ${isWheel ? "A-10" : rankName(straightTop)}${topCard.suitChar}`;
    return {
      tier: 9,
      name,
      key: [9, straightTop, topCard.suit],
    };
  }

  if (groups[0].count === 4) {
    const kicker = groups[1]?.val ?? 0;
    return {
      tier: 8,
      name: `Tứ quý ${rankName(groups[0].val)}`,
      key: [8, groups[0].val, kicker],
    };
  }

  if (groups[0].count === 3 && groups[1]?.count === 2) {
    return {
      tier: 7,
      name: `Cù lũ ${rankName(groups[0].val)}–${rankName(groups[1].val)}`,
      key: [7, groups[0].val, groups[1].val],
    };
  }

  if (isFlush) {
    return {
      tier: 6,
      name: `Thùng ${rankName(enriched[0].val)}${enriched[0].suitChar}`,
      key: [6, ...enriched.map((x) => x.val), enriched[0].suit],
    };
  }

  if (isStraight) {
    const topCard = isWheel
      ? enriched.find((x) => x.val === 10)
      : enriched[0];
    return {
      tier: 5,
      name: isWheel ? `Sảnh A-7-8-9-10` : `Sảnh ${rankName(straightTop)}`,
      key: [5, straightTop, topCard.suit],
    };
  }

  if (groups[0].count === 3) {
    const kickers = groups.slice(1).map((g) => g.val);
    return {
      tier: 4,
      name: `Sám ${rankName(groups[0].val)}`,
      key: [4, groups[0].val, ...kickers, groups[0].maxSuit],
    };
  }

  if (groups[0].count === 2 && groups[1]?.count === 2) {
    const hiPair = groups[0];
    const loPair = groups[1];
    const kicker = groups[2]?.val ?? 0;
    return {
      tier: 3,
      name: `Thú ${rankName(hiPair.val)}–${rankName(loPair.val)}`,
      key: [3, hiPair.val, loPair.val, kicker, hiPair.maxSuit],
    };
  }

  if (groups[0].count === 2) {
    const pair = groups[0];
    const kickers = groups.slice(1).map((g) => g.val);
    return {
      tier: 2,
      name: `Đôi ${rankName(pair.val)}`,
      key: [2, pair.val, ...kickers, pair.maxSuit],
    };
  }

  const hi = enriched[0];
  return {
    tier: 1,
    name: `Mậu thầu ${rankName(hi.val)}${hi.suitChar}`,
    key: [1, ...enriched.map((x) => x.val), hi.suit],
  };
}

export function compareHands(evA, evB) {
  return compareArrays(evA.key, evB.key);
}

export function distributeSidePots(players) {
  const contribs = players.map((p) => ({
    player: p,
    remaining: p.bet,
    eval: p.folded ? { tier: 0, name: "Úp bài", key: [-1] } : evalXiToHand(p.hand),
  }));

  const winnings = new Map(players.map((p) => [p.id, 0]));
  const potWinners = new Set();

  while (true) {
    const active = contribs.filter((c) => c.remaining > 0);
    if (active.length === 0) break;

    const minLayer = Math.min(...active.map((c) => c.remaining));
    let layerPot = 0;
    const eligible = [];

    for (const c of active) {
      c.remaining -= minLayer;
      layerPot += minLayer;
      if (!c.player.folded) eligible.push(c);
    }

    if (eligible.length === 0) continue;

    let bestEval = eligible[0].eval;
    for (let i = 1; i < eligible.length; i++) {
      if (compareHands(eligible[i].eval, bestEval) > 0) {
        bestEval = eligible[i].eval;
      }
    }
    const winners = eligible.filter((e) => compareHands(e.eval, bestEval) === 0);
    const share = Math.floor(layerPot / winners.length);
    const remainder = layerPot % winners.length;

    winners.forEach((w, idx) => {
      const award = share + (idx === 0 ? remainder : 0);
      winnings.set(w.player.id, (winnings.get(w.player.id) || 0) + award);
      potWinners.add(w.player.id);
    });
  }

  return { winnings, potWinners };
}
