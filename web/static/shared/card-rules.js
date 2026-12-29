/**
 * Shared Vietnamese & International playing card rules helper.
 * Reusable across Ba Tây, Liêng, Xì Dách, Tiến Lên (Nam/Bắc), Sâm Lốc, Mậu Binh, Xì Tố, Poker.
 */

export const VN_SUIT_ORDER = { spade: 0, club: 1, diamond: 2, heart: 3 };

/** Tiến Lên rank value: 3..10, J=11, Q=12, K=13, A=14, 2=15 */
export function tlRankValue(rank) {
  if (rank === 2) return 15;
  if (rank === 1) return 14;
  return rank;
}

/** Standard high rank value (A high): 2..10, J=11, Q=12, K=13, A=14 */
export function highRankValue(rank) {
  return rank === 1 ? 14 : rank;
}

/** Compare 2 cards using Tiến Lên order (rank first, then ♠ < ♣ < ♦ < ♥). */
export function compareTlCard(a, b) {
  const dr = tlRankValue(a.rank) - tlRankValue(b.rank);
  if (dr !== 0) return dr;
  return (VN_SUIT_ORDER[a.suit] ?? 0) - (VN_SUIT_ORDER[b.suit] ?? 0);
}

/** Sort cards ascending in Tiến Lên order. */
export function sortTlCards(cards) {
  return [...cards].sort(compareTlCard);
}

/** Check if 2 suits share the same color (black: spade/club, red: heart/diamond). */
export function sameColor(s1, s2) {
  const red1 = s1 === "heart" || s1 === "diamond";
  const red2 = s2 === "heart" || s2 === "diamond";
  return red1 === red2;
}

/**
 * Evaluate a 3-card Liêng hand:
 * Rank tier: 4 = Sáp (three of a kind), 3 = Liêng (straight), 2 = Ảnh (all J/Q/K), 1 = Điểm (mod 10)
 */
export function evalLieng(cards) {
  if (!cards || cards.length !== 3) return { tier: 0, name: "--", score: 0, key: [0] };
  const ranks = cards.map((c) => c.rank);
  const sortedHigh = cards.map((c) => highRankValue(c.rank)).sort((a, b) => a - b);
  const highestCard = [...cards].sort((a, b) => {
    const d = highRankValue(b.rank) - highRankValue(a.rank);
    return d !== 0 ? d : (VN_SUIT_ORDER[b.suit] ?? 0) - (VN_SUIT_ORDER[a.suit] ?? 0);
  })[0];
  const tieVal = highRankValue(highestCard.rank) * 4 + (VN_SUIT_ORDER[highestCard.suit] ?? 0);

  // Sáp (3 of a kind)
  if (ranks[0] === ranks[1] && ranks[1] === ranks[2]) {
    return { tier: 4, name: `Sáp ${labelOf(ranks[0])}`, score: 4000 + highRankValue(ranks[0]), key: [4, highRankValue(ranks[0])] };
  }

  // Liêng (straight: Q-K-A, A-2-3, or consecutive)
  const isNormalStraight = sortedHigh[0] + 1 === sortedHigh[1] && sortedHigh[1] + 1 === sortedHigh[2];
  const sortedLow = ranks.slice().sort((a, b) => a - b);
  const isA23 = sortedLow[0] === 1 && sortedLow[1] === 2 && sortedLow[2] === 3;
  if (isNormalStraight || isA23) {
    const top = isA23 ? 3 : sortedHigh[2];
    return { tier: 3, name: isA23 ? "Liêng A-2-3" : `Liêng ${labelOf(top)}`, score: 3000 + top * 10 + (VN_SUIT_ORDER[highestCard.suit] ?? 0), key: [3, top, VN_SUIT_ORDER[highestCard.suit] ?? 0] };
  }

  // Ảnh / Đĩ (all J/Q/K)
  if (ranks.every((r) => r >= 11)) {
    return { tier: 2, name: "Ảnh (3 Tây)", score: 2000 + tieVal, key: [2, tieVal] };
  }

  // Điểm (mod 10; 10/J/Q/K = 0)
  const sum = ranks.reduce((acc, r) => acc + (r >= 10 ? 0 : r), 0);
  const pts = sum % 10;
  return { tier: 1, name: `${pts} điểm`, score: 1000 + pts * 100 + tieVal, key: [1, pts, tieVal] };
}

/** Evaluate a 3-card Ba Tây (Ba Cây) hand using 52-card rules (J/Q/K = 10, Ba Tây = 3 face cards). */
export function evalBaTay(cards) {
  if (!cards || cards.length !== 3) return { tier: 0, name: "--", score: 0, points: 0 };
  const allFace = cards.every((c) => c.rank >= 11);
  const bestSuitCard = [...cards].sort((a, b) => {
    const ds = (VN_SUIT_ORDER[b.suit] ?? 0) - (VN_SUIT_ORDER[a.suit] ?? 0);
    return ds !== 0 ? ds : highRankValue(b.rank) - highRankValue(a.rank);
  })[0];
  const tie = (VN_SUIT_ORDER[bestSuitCard.suit] ?? 0) * 20 + highRankValue(bestSuitCard.rank);
  if (allFace) {
    return { tier: 2, name: "Ba Tây!", points: 10, score: 2000 + tie };
  }
  const sum = cards.reduce((acc, c) => acc + (c.rank >= 10 ? 10 : c.rank), 0);
  const mod = sum % 10;
  const pts = mod === 0 ? 10 : mod;
  return { tier: 1, name: pts === 10 ? "10 nút (Bù/Đẹp)" : `${pts} nút`, points: pts, score: 1000 + pts * 100 + tie };
}

/** Evaluate a Vietnamese Xì Dách (Blackjack VN) hand. */
export function evalXiDach(cards) {
  if (!cards || cards.length === 0) return { code: "empty", name: "--", rank: 0, points: 0 };
  const n = cards.length;
  // Xì Bàn: 2 Aces
  if (n === 2 && cards[0].rank === 1 && cards[1].rank === 1) {
    return { code: "xi-ban", name: "Xì Bàn", rank: 500, points: 21 };
  }
  // Xì Dách: 1 Ace + 1 (10/J/Q/K)
  if (n === 2) {
    const hasA = cards.some((c) => c.rank === 1);
    const hasTen = cards.some((c) => c.rank >= 10);
    if (hasA && hasTen) {
      return { code: "xi-dach", name: "Xì Dách", rank: 400, points: 21 };
    }
  }

  // Optimal Ace calculation (1, 10, or 11 for 2-3 cards; 1 for >=4 cards)
  let base = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 1) aces++;
    else base += c.rank >= 10 ? 10 : c.rank;
  }
  let best = base + aces;
  if (aces > 0) {
    // Try promoting aces to 11 or 10 (VN rule allows A=1,10,11)
    const vals = [11, 10, 1];
    best = 99;
    function dfs(idx, cur) {
      if (idx === aces) {
        if (best === 99) best = cur;
        else if (cur <= 21 && (best > 21 || cur > best)) best = cur;
        else if (best > 21 && cur < best) best = cur;
        return;
      }
      for (const v of vals) {
        dfs(idx + 1, cur + v);
      }
    }
    dfs(0, base);
  }

  if (n === 5 && best <= 21) {
    return { code: "ngu-linh", name: `Ngũ Linh (${best})`, rank: 300 - best, points: best };
  }
  if (best > 21) {
    return { code: "quac", name: `Quắc (${best})`, rank: 0, points: best };
  }
  if (best < 16) {
    return { code: "non", name: `Non (${best})`, rank: 10 + best, points: best };
  }
  return { code: "normal", name: `${best} điểm`, rank: 100 + best, points: best };
}

function labelOf(r) {
  if (r === 1) return "A";
  if (r === 11) return "J";
  if (r === 12) return "Q";
  if (r === 13) return "K";
  return String(r);
}
