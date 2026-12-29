import {
  cardVal,
  combinations,
  compareKeys,
  eval3,
  eval5,
  evaluateArrangement,
  isSanhRong,
  isStraightVals,
  sortDesc,
} from "./rules.js";

export function scoreArrangementHeuristic(fEval, mEval, bEval) {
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

export function tryArrangeBaThung(cards13) {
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

export function findStraightFromPool(cards, len) {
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

export function tryArrangeBaSanh(cards13) {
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
export function autoArrange(cards13, difficulty = "hard") {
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
