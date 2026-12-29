import { RANK_LABELS, SUITS } from "/shared/card-ui.js";
import { compareTlCard, sortTlCards, tlRankValue } from "/shared/card-rules.js";

export function cardText(c) {
  const s = SUITS[c.suit] || SUITS.spade;
  const r = c.label || RANK_LABELS[c.rank] || String(c.rank);
  return `${r}${s.symbol}`;
}

export function comboDisplayName(combo) {
  if (!combo) return "Không hợp lệ";
  const top = combo.topCard ? cardText(combo.topCard) : "";
  switch (combo.type) {
    case "single":
      return `Rác ${top}`;
    case "pair":
      return `Đôi ${combo.rankLabel}`;
    case "triple":
      return `Sám ${combo.rankLabel}`;
    case "straight":
      return `Sảnh ${combo.length} lá (${combo.lowLabel}→${combo.highLabel})`;
    case "four":
      return `Tứ quý ${combo.rankLabel}`;
    case "consec-pairs":
      return `${combo.pairs} đôi thông (${combo.lowLabel}→${combo.highLabel})`;
    default:
      return "Không hợp lệ";
  }
}

export function analyzeCombo(cards) {
  if (!cards || cards.length === 0) return null;
  const sorted = sortTlCards(cards);
  const n = sorted.length;
  const vals = sorted.map((c) => tlRankValue(c.rank));
  const topCard = sorted[n - 1];
  const lowLabel = sorted[0].label || RANK_LABELS[sorted[0].rank];
  const highLabel = topCard.label || RANK_LABELS[topCard.rank];

  if (n === 1) {
    return { type: "single", length: 1, rankVal: vals[0], rankLabel: highLabel, topCard, cards: sorted };
  }

  const allSameRank = vals.every((v) => v === vals[0]);
  if (allSameRank) {
    if (n === 2) return { type: "pair", length: 2, rankVal: vals[0], rankLabel: highLabel, topCard, cards: sorted };
    if (n === 3) return { type: "triple", length: 3, rankVal: vals[0], rankLabel: highLabel, topCard, cards: sorted };
    if (n === 4) return { type: "four", length: 4, rankVal: vals[0], rankLabel: highLabel, topCard, cards: sorted };
    return null;
  }

  if (n >= 3 && vals.every((v) => v < 15)) {
    let isStraight = true;
    for (let i = 1; i < n; i++) {
      if (vals[i] !== vals[i - 1] + 1) {
        isStraight = false;
        break;
      }
    }
    if (isStraight) {
      return { type: "straight", length: n, rankVal: vals[n - 1], lowLabel, highLabel, topCard, cards: sorted };
    }
  }

  if (n >= 6 && n % 2 === 0 && vals.every((v) => v < 15)) {
    const pairs = n / 2;
    let isConsecPairs = true;
    for (let i = 0; i < pairs; i++) {
      if (vals[i * 2] !== vals[i * 2 + 1]) {
        isConsecPairs = false;
        break;
      }
      if (i > 0 && vals[i * 2] !== vals[(i - 1) * 2] + 1) {
        isConsecPairs = false;
        break;
      }
    }
    if (isConsecPairs) {
      return {
        type: "consec-pairs",
        length: n,
        pairs,
        rankVal: vals[n - 1],
        lowLabel,
        highLabel,
        topCard,
        cards: sorted,
      };
    }
  }

  return null;
}

export function compareCombos(challenger, target) {
  if (!challenger) return { beats: false, isChop: false, chopLabel: "" };
  if (!target) return { beats: true, isChop: false, chopLabel: "" };

  const tIsSingle2 = target.type === "single" && target.rankVal === 15;
  const tIsPair2 = target.type === "pair" && target.rankVal === 15;
  const tIs3Consec = target.type === "consec-pairs" && target.pairs === 3;
  const tIs4Consec = target.type === "consec-pairs" && target.pairs >= 4;
  const tIsFour = target.type === "four";

  const cIs3Consec = challenger.type === "consec-pairs" && challenger.pairs === 3;
  const cIs4Consec = challenger.type === "consec-pairs" && challenger.pairs >= 4;
  const cIsFour = challenger.type === "four";

  if (tIsSingle2 && (cIs3Consec || cIsFour || cIs4Consec)) {
    return { beats: true, isChop: true, chopLabel: "CHẶT HEO!" };
  }
  if (tIsPair2 && cIs4Consec) {
    return { beats: true, isChop: true, chopLabel: "CHẶT ĐÔI HEO!" };
  }
  if (tIs3Consec && (cIsFour || cIs4Consec)) {
    return { beats: true, isChop: true, chopLabel: "CHẶT 3 ĐÔI THÔNG!" };
  }
  if (tIsFour && cIs4Consec) {
    return { beats: true, isChop: true, chopLabel: "CHẶT TỨ QUÝ!" };
  }

  if (challenger.type !== target.type) {
    return { beats: false, isChop: false, chopLabel: "" };
  }

  if (challenger.type === "straight" || challenger.type === "consec-pairs") {
    if (challenger.length !== target.length) {
      return { beats: false, isChop: false, chopLabel: "" };
    }
    const beats = compareTlCard(challenger.topCard, target.topCard) > 0;
    const isChop = beats && (tIs3Consec || tIs4Consec);
    return { beats, isChop, chopLabel: isChop ? "ĐÈ ĐÔI THÔNG!" : "" };
  }

  if (challenger.type === "single" || challenger.type === "pair") {
    return { beats: compareTlCard(challenger.topCard, target.topCard) > 0, isChop: false, chopLabel: "" };
  }

  if (challenger.type === "triple" || challenger.type === "four") {
    const beats = challenger.rankVal > target.rankVal;
    const isChop = beats && tIsFour;
    return { beats, isChop, chopLabel: isChop ? "ĐÈ TỨ QUÝ!" : "" };
  }

  return { beats: false, isChop: false, chopLabel: "" };
}

export function isThreeSpade(card) {
  return card && card.rank === 3 && card.suit === "spade";
}

export function groupByRank(hand) {
  const map = new Map();
  for (const c of sortTlCards(hand)) {
    const v = tlRankValue(c.rank);
    if (!map.has(v)) map.set(v, []);
    map.get(v).push(c);
  }
  return map;
}

export function findAllValidCombos(hand, targetCombo, mustInclude3S = false) {
  const sorted = sortTlCards(hand);
  const byRank = groupByRank(sorted);
  const results = [];

  const pushIfValid = (cards) => {
    if (mustInclude3S && !cards.some(isThreeSpade)) return;
    const combo = analyzeCombo(cards);
    if (!combo) return;
    if (targetCombo && !compareCombos(combo, targetCombo).beats) return;
    results.push({ cards, combo });
  };

  if (!targetCombo || targetCombo.type === "single") {
    for (const c of sorted) pushIfValid([c]);
  }

  if (!targetCombo || targetCombo.type === "pair") {
    for (const [, list] of byRank) {
      if (list.length >= 2) {
        for (let i = 0; i < list.length - 1; i++) {
          for (let j = i + 1; j < list.length; j++) {
            pushIfValid([list[i], list[j]]);
          }
        }
      }
    }
  }

  if (!targetCombo || targetCombo.type === "triple") {
    for (const [, list] of byRank) {
      if (list.length >= 3) pushIfValid(list.slice(0, 3));
    }
  }

  if (
    !targetCombo ||
    targetCombo.type === "four" ||
    (targetCombo.type === "single" && targetCombo.rankVal === 15) ||
    (targetCombo.type === "consec-pairs" && targetCombo.pairs === 3)
  ) {
    for (const [, list] of byRank) {
      if (list.length === 4) pushIfValid(list.slice(0, 4));
    }
  }

  if (!targetCombo || targetCombo.type === "straight") {
    const rankVals = Array.from(byRank.keys())
      .filter((v) => v < 15)
      .sort((a, b) => a - b);

    const minLen = targetCombo?.type === "straight" ? targetCombo.length : 3;
    const maxLen = targetCombo?.type === "straight" ? targetCombo.length : rankVals.length;

    for (let i = 0; i < rankVals.length; i++) {
      const seq = [rankVals[i]];
      for (let j = i + 1; j < rankVals.length; j++) {
        if (rankVals[j] === seq[seq.length - 1] + 1) {
          seq.push(rankVals[j]);
          if (seq.length >= minLen && seq.length <= maxLen) {
            const body = seq.slice(0, -1).map((v) => {
              const list = byRank.get(v);
              const s3 = list.find(isThreeSpade);
              return s3 || list[0];
            });
            const topList = byRank.get(seq[seq.length - 1]);
            for (const top of topList) pushIfValid([...body, top]);
          }
        } else {
          break;
        }
      }
    }
  }

  const pairRanks = Array.from(byRank.entries())
    .filter(([v, list]) => v < 15 && list.length >= 2)
    .map(([v]) => v)
    .sort((a, b) => a - b);

  for (let i = 0; i < pairRanks.length; i++) {
    const seq = [pairRanks[i]];
    for (let j = i + 1; j < pairRanks.length; j++) {
      if (pairRanks[j] === seq[seq.length - 1] + 1) {
        seq.push(pairRanks[j]);
        if (seq.length >= 3) {
          const cards = [];
          for (const v of seq) {
            const list = byRank.get(v);
            cards.push(list[0], list[list.length - 1]);
          }
          pushIfValid(cards);
        }
      } else {
        break;
      }
    }
  }

  const seen = new Set();
  const unique = [];
  for (const item of results) {
    const key = item.cards.map((c) => c.id).sort((a, b) => a - b).join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }

  unique.sort((a, b) => {
    if (!targetCombo) {
      const aScore = a.combo.type === "four" || a.combo.type === "consec-pairs" ? 200 : a.combo.rankVal * 4 - a.combo.length * 6;
      const bScore = b.combo.type === "four" || b.combo.type === "consec-pairs" ? 200 : b.combo.rankVal * 4 - b.combo.length * 6;
      return aScore - bScore;
    }
    const aChop = compareCombos(a.combo, targetCombo).isChop ? 1 : 0;
    const bChop = compareCombos(b.combo, targetCombo).isChop ? 1 : 0;
    if (aChop !== bChop) return aChop - bChop;
    const dr = compareTlCard(a.combo.topCard, b.combo.topCard);
    if (dr !== 0) return dr;
    return a.combo.length - b.combo.length;
  });

  return unique;
}

export function hasHangInHand(hand) {
  const byRank = groupByRank(hand);
  for (const [, list] of byRank) {
    if (list.length === 4) return true;
  }
  const pairRanks = Array.from(byRank.entries())
    .filter(([v, list]) => v < 15 && list.length >= 2)
    .map(([v]) => v)
    .sort((a, b) => a - b);
  let run = 1;
  for (let i = 1; i < pairRanks.length; i++) {
    if (pairRanks[i] === pairRanks[i - 1] + 1) {
      run++;
      if (run >= 3) return true;
    } else {
      run = 1;
    }
  }
  return false;
}

export function rankLabel(rank) {
  if (rank === 1) return "Nhất";
  if (rank === 2) return "Nhì";
  if (rank === 3) return "Ba";
  return "Bét";
}
