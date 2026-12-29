import { RANK_LABELS, SUITS } from "/shared/card-ui.js";
import { compareTlCard, tlRankValue } from "/shared/card-rules.js";

export function formatXu(n) {
  return Number(n || 0).toLocaleString("vi-VN");
}

export function rankName(rank) {
  return RANK_LABELS[rank] || String(rank);
}

export function cardText(c) {
  return `${rankName(c.rank)}${(SUITS[c.suit] || SUITS.spade).symbol}`;
}

export function comboLabel(combo) {
  if (!combo) return "Không hợp lệ";
  switch (combo.type) {
    case "single":
      return `Lẻ ${rankName(combo.rank)}`;
    case "pair":
      return `Đôi ${rankName(combo.rank)}`;
    case "triple":
      return `Sám ${rankName(combo.rank)}`;
    case "quad":
      return `Tứ quý ${rankName(combo.rank)}`;
    case "straight":
      return `Sảnh ${combo.length} lá (${combo.minLabel}–${combo.maxLabel})`;
    default:
      return "Bộ bài";
  }
}

export function detectStraight(cards) {
  const n = cards.length;
  if (n < 3) return null;
  const uniqueRanks = new Set(cards.map((c) => c.rank));
  if (uniqueRanks.size !== n) return null;

  const lowVals = cards.map((c) => c.rank).sort((a, b) => a - b);
  let lowOk = true;
  for (let i = 1; i < n; i++) {
    if (lowVals[i] !== lowVals[i - 1] + 1) {
      lowOk = false;
      break;
    }
  }
  if (lowOk) {
    return { type: "straight", length: n, value: lowVals[n - 1], minLabel: rankName(lowVals[0]), maxLabel: rankName(lowVals[n - 1]) };
  }

  if (!uniqueRanks.has(2) && uniqueRanks.has(1)) {
    const highVals = cards.map((c) => (c.rank === 1 ? 14 : c.rank)).sort((a, b) => a - b);
    let highOk = true;
    for (let i = 1; i < n; i++) {
      if (highVals[i] !== highVals[i - 1] + 1) {
        highOk = false;
        break;
      }
    }
    if (highOk) {
      const minRank = highVals[0] === 14 ? 1 : highVals[0];
      return { type: "straight", length: n, value: highVals[n - 1], minLabel: rankName(minRank), maxLabel: "A" };
    }
  }
  return null;
}

export function detectCombo(cards) {
  if (!cards || cards.length === 0) return null;
  const n = cards.length;
  const sameRank = cards.every((c) => c.rank === cards[0].rank);

  if (n === 1) return { type: "single", length: 1, rank: cards[0].rank, value: tlRankValue(cards[0].rank) };
  if (n === 2 && sameRank) return { type: "pair", length: 2, rank: cards[0].rank, value: tlRankValue(cards[0].rank) };
  if (n === 3 && sameRank) return { type: "triple", length: 3, rank: cards[0].rank, value: tlRankValue(cards[0].rank) };
  if (n === 4 && sameRank) return { type: "quad", length: 4, rank: cards[0].rank, value: tlRankValue(cards[0].rank) };
  if (n >= 3) return detectStraight(cards);
  return null;
}

export function canBeat(play, target) {
  if (!play) return false;
  if (!target) return true;
  if (play.type === "quad" && target.type === "single" && target.rank === 2) return true;
  if (play.type !== target.type) return false;
  if (play.type === "straight" && play.length !== target.length) return false;
  return play.value > target.value;
}

export function sortHand(cards) {
  return [...cards].sort(compareTlCard);
}

export function findAllCombos(hand) {
  const byRank = new Map();
  for (const c of hand) {
    if (!byRank.has(c.rank)) byRank.set(c.rank, []);
    byRank.get(c.rank).push(c);
  }

  const combos = [];
  for (const [, group] of byRank.entries()) {
    combos.push({ cards: [group[0]], combo: detectCombo([group[0]]) });
    if (group.length >= 2) combos.push({ cards: group.slice(0, 2), combo: detectCombo(group.slice(0, 2)) });
    if (group.length >= 3) combos.push({ cards: group.slice(0, 3), combo: detectCombo(group.slice(0, 3)) });
    if (group.length >= 4) combos.push({ cards: group.slice(0, 4), combo: detectCombo(group.slice(0, 4)) });
  }

  const addStraights = (valsMap) => {
    const keys = Array.from(valsMap.keys()).sort((a, b) => a - b);
    for (let i = 0; i < keys.length; i++) {
      let run = [valsMap.get(keys[i])];
      for (let j = i + 1; j < keys.length; j++) {
        if (keys[j] === keys[j - 1] + 1) {
          run.push(valsMap.get(keys[j]));
          if (run.length >= 3) {
            const combo = detectCombo(run);
            if (combo) combos.push({ cards: [...run], combo });
          }
        } else {
          break;
        }
      }
    }
  };

  const lowMap = new Map();
  for (const [rank, group] of byRank.entries()) lowMap.set(rank, group[0]);
  addStraights(lowMap);

  const highMap = new Map();
  for (const [rank, group] of byRank.entries()) {
    if (rank === 2) continue;
    highMap.set(rank === 1 ? 14 : rank, group[0]);
  }
  addStraights(highMap);

  return combos;
}

export function getPlayableMoves(hand, targetCombo) {
  return findAllCombos(hand).filter((m) => canBeat(m.combo, targetCombo));
}
