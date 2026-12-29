import { compareTlCard, sameColor, sortTlCards, tlRankValue, VN_SUIT_ORDER } from "/shared/card-rules.js";

export const SUIT_NAME = { spade: "Bích", club: "Chuồn", diamond: "Rô", heart: "Cơ" };
export const SUIT_SYMBOL = { spade: "♠", club: "♣", diamond: "♦", heart: "♥" };

export function cardCode(c) {
  return `${c.label}${SUIT_SYMBOL[c.suit] || ""}`;
}

export function cardsText(cards) {
  return sortTlCards(cards).map(cardCode).join(" ");
}

export function isBlackSuit(suit) {
  return suit === "spade" || suit === "club";
}

export function suitKey(cards) {
  return cards
    .map((c) => VN_SUIT_ORDER[c.suit] ?? 0)
    .sort((a, b) => a - b)
    .join(",");
}

export function colorLabel(suit) {
  return isBlackSuit(suit) ? "ĐEN (♠♣)" : "ĐỎ (♦♥)";
}

export function classifyCombo(rawCards) {
  if (!rawCards || rawCards.length === 0) return null;
  const cards = sortTlCards(rawCards);
  const n = cards.length;

  if (n === 1) {
    const c = cards[0];
    return { type: "single", cards, rankVal: tlRankValue(c.rank), topCard: c, length: 1, suit: c.suit, isTwo: c.rank === 2 };
  }

  if (n === 2) {
    if (cards[0].rank !== cards[1].rank) return null;
    if (!sameColor(cards[0].suit, cards[1].suit)) return null;
    return {
      type: "pair",
      cards,
      rankVal: tlRankValue(cards[0].rank),
      topCard: cards[1],
      length: 2,
      isBlack: isBlackSuit(cards[0].suit),
      isTwo: cards[0].rank === 2,
    };
  }

  if (n === 3 && cards[0].rank === cards[1].rank && cards[1].rank === cards[2].rank) {
    return {
      type: "triple",
      cards,
      rankVal: tlRankValue(cards[0].rank),
      topCard: cards[2],
      length: 3,
      suitsKey: suitKey(cards),
      suitsLabel: cards
        .slice()
        .sort((a, b) => (VN_SUIT_ORDER[a.suit] ?? 0) - (VN_SUIT_ORDER[b.suit] ?? 0))
        .map((c) => SUIT_SYMBOL[c.suit])
        .join(""),
      isTwo: cards[0].rank === 2,
    };
  }

  if (n === 4 && cards.every((c) => c.rank === cards[0].rank)) {
    return { type: "quad", cards, rankVal: tlRankValue(cards[0].rank), topCard: cards[3], length: 4, isTwo: cards[0].rank === 2 };
  }

  if (n >= 3) {
    if (cards.some((c) => c.rank === 2)) return null;
    const suit = cards[0].suit;
    if (!cards.every((c) => c.suit === suit)) return null;
    for (let i = 1; i < n; i++) {
      if (tlRankValue(cards[i].rank) !== tlRankValue(cards[i - 1].rank) + 1) return null;
    }
    return { type: "straight", cards, rankVal: tlRankValue(cards[n - 1].rank), topCard: cards[n - 1], length: n, suit, isTwo: false };
  }

  return null;
}

export function comboDisplayName(combo) {
  if (!combo) return "Trống";
  switch (combo.type) {
    case "single":
      return `Lẻ ${cardCode(combo.topCard)}`;
    case "pair":
      return `Đôi ${combo.topCard.label} ${combo.isBlack ? "ĐEN" : "ĐỎ"}`;
    case "triple":
      return `Sám ${combo.topCard.label} (${combo.suitsLabel})`;
    case "quad":
      return `Tứ quý ${combo.topCard.label}`;
    case "straight":
      return `Sảnh ${combo.length} lá (${SUIT_SYMBOL[combo.suit]})`;
    default:
      return "Bộ bài";
  }
}

export function canBeat(play, target) {
  if (!play) return { ok: false, reason: "Bộ bài không hợp lệ theo luật Tiến Lên Miền Bắc." };
  if (!target) return { ok: true };

  if (play.type === "quad" && target.type === "single" && target.isTwo) {
    return { ok: true, isChop: true };
  }

  if (play.type !== target.type) {
    if (target.type === "single" && target.isTwo) {
      return { ok: false, reason: "Cần lá 2 chất cao hơn hoặc Tứ quý để chặt 2." };
    }
    return { ok: false, reason: `Cần đánh cùng kiểu bài: ${comboDisplayName(target)}.` };
  }

  if (play.type === "single") {
    if (target.isTwo) {
      if (!play.isTwo) return { ok: false, reason: "Chỉ lá 2 chất cao hơn hoặc Tứ quý mới chặn được 2." };
      if (compareTlCard(play.topCard, target.topCard) > 0) return { ok: true };
      return { ok: false, reason: `Cần lá 2 có chất lớn hơn ${SUIT_SYMBOL[target.suit]} (hoặc Tứ quý).` };
    }
    if (play.isTwo) return { ok: true };
    if (play.suit !== target.suit) {
      return { ok: false, reason: `Phải đánh lá cùng chất ${SUIT_NAME[target.suit]} (${SUIT_SYMBOL[target.suit]}) hoặc lá 2.` };
    }
    if (play.rankVal > target.rankVal) return { ok: true };
    return { ok: false, reason: `Cần lá ${SUIT_SYMBOL[target.suit]} lớn hơn ${target.topCard.label}.` };
  }

  if (play.type === "pair") {
    if (play.isBlack !== target.isBlack) {
      return { ok: false, reason: `Phải đánh đôi cùng màu ${target.isBlack ? colorLabel("spade") : colorLabel("heart")}.` };
    }
    if (play.rankVal > target.rankVal) return { ok: true };
    return { ok: false, reason: `Cần đôi cùng màu lớn hơn đôi ${target.topCard.label}.` };
  }

  if (play.type === "triple") {
    if (play.suitsKey !== target.suitsKey) {
      return { ok: false, reason: `Phải đánh sám cô trùng 3 chất (${target.suitsLabel}).` };
    }
    if (play.rankVal > target.rankVal) return { ok: true };
    return { ok: false, reason: `Cần sám cô (${target.suitsLabel}) lớn hơn ${target.topCard.label}.` };
  }

  if (play.type === "straight") {
    if (play.length !== target.length) return { ok: false, reason: `Sảnh phải đúng độ dài ${target.length} lá.` };
    if (play.suit !== target.suit) {
      return { ok: false, reason: `Sảnh phải cùng chất ${SUIT_NAME[target.suit]} (${SUIT_SYMBOL[target.suit]}).` };
    }
    if (play.rankVal > target.rankVal) return { ok: true };
    return { ok: false, reason: `Cần sảnh ${target.length} lá chất ${SUIT_SYMBOL[target.suit]} cao hơn.` };
  }

  if (play.type === "quad") {
    if (play.rankVal > target.rankVal) return { ok: true, isChop: true };
    return { ok: false, reason: `Cần Tứ quý lớn hơn Tứ quý ${target.topCard.label}.` };
  }

  return { ok: false, reason: "Không thể chặt bài này." };
}

export function explainsInvalidSelection(rawCards) {
  if (!rawCards || rawCards.length === 0) return "Hãy chọn ít nhất 1 lá bài.";
  const cards = sortTlCards(rawCards);
  if (cards.length === 2) {
    if (cards[0].rank !== cards[1].rank) return "2 lá bài phải cùng số để tạo Đôi.";
    if (!sameColor(cards[0].suit, cards[1].suit)) {
      return "Luật Miền Bắc: Đôi bắt buộc CÙNG MÀU (♠♣ hoặc ♦♥).";
    }
  }
  if (cards.length >= 3) {
    const allSameRank = cards.every((c) => c.rank === cards[0].rank);
    if (!allSameRank) {
      if (cards.some((c) => c.rank === 2)) return "Sảnh không được chứa lá 2.";
      const s = cards[0].suit;
      if (!cards.every((c) => c.suit === s)) {
        return "Luật Miền Bắc: Sảnh bắt buộc CÙNG CHẤT (đồng chất).";
      }
      return "Các lá trong sảnh phải liên tiếp nhau.";
    }
  }
  return "Tổ hợp bài không hợp lệ.";
}

export function isEndingWithTwo(hand, playCards) {
  return playCards.length === hand.length && playCards.every((c) => c.rank === 2);
}

export function getAllValidCombos(hand, mustInclude3S = false) {
  const sorted = sortTlCards(hand);
  const byRank = new Map();
  const bySuit = new Map();

  for (const c of sorted) {
    if (!byRank.has(c.rank)) byRank.set(c.rank, []);
    byRank.get(c.rank).push(c);
    if (c.rank !== 2) {
      if (!bySuit.has(c.suit)) bySuit.set(c.suit, []);
      bySuit.get(c.suit).push(c);
    }
  }

  const combos = [];
  for (const c of sorted) combos.push(classifyCombo([c]));

  for (const group of byRank.values()) {
    const blacks = group.filter((c) => isBlackSuit(c.suit));
    const reds = group.filter((c) => !isBlackSuit(c.suit));
    if (blacks.length === 2) combos.push(classifyCombo(blacks));
    if (reds.length === 2) combos.push(classifyCombo(reds));
  }

  for (const group of byRank.values()) {
    if (group.length === 3) combos.push(classifyCombo(group));
    else if (group.length === 4) {
      for (let i = 0; i < 4; i++) combos.push(classifyCombo(group.filter((_, idx) => idx !== i)));
    }
  }

  for (const group of byRank.values()) {
    if (group.length === 4) combos.push(classifyCombo(group));
  }

  for (const suitCards of bySuit.values()) {
    suitCards.sort((a, b) => tlRankValue(a.rank) - tlRankValue(b.rank));
    for (let i = 0; i < suitCards.length; i++) {
      const seq = [suitCards[i]];
      for (let j = i + 1; j < suitCards.length; j++) {
        if (tlRankValue(suitCards[j].rank) === tlRankValue(seq[seq.length - 1].rank) + 1) {
          seq.push(suitCards[j]);
          if (seq.length >= 3) combos.push(classifyCombo([...seq]));
        } else {
          break;
        }
      }
    }
  }

  return combos.filter((combo) => {
    if (!combo) return false;
    if (mustInclude3S && !combo.cards.some((c) => c.rank === 3 && c.suit === "spade")) return false;
    return true;
  });
}

export function findLegalPlays(hand, targetCombo, mustInclude3S = false) {
  const all = getAllValidCombos(hand, mustInclude3S);
  return all.filter((combo) => {
    if (isEndingWithTwo(hand, combo.cards)) return false;
    return canBeat(combo, targetCombo).ok;
  });
}
