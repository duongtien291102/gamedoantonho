import {
  determineTrickWinner,
  getLegalPlays,
  getTeam,
  getTilePoints,
  getTileRankInSuit,
  isTrumpTile,
} from "./engine.js";

function evaluateSuitAsTrump(hand, suit) {
  let trumps = 0;
  let hasDoubleTrump = false;
  let trumpStrength = 0;
  let offDoubles = 0;
  let countTiles = 0;

  for (const tile of hand) {
    if (isTrumpTile(tile, suit)) {
      trumps++;
      const rank = getTileRankInSuit(tile, suit);
      if (rank === 7) {
        hasDoubleTrump = true;
        trumpStrength += 4;
      } else if (rank >= 5) {
        trumpStrength += 2.2;
      } else {
        trumpStrength += 1.2;
      }
    } else {
      if (tile.a === tile.b) offDoubles++;
    }
    if (getTilePoints(tile) > 0) countTiles++;
  }

  const score =
    trumps * 3.5 +
    trumpStrength +
    (hasDoubleTrump ? 3 : 0) +
    offDoubles * 2.5 +
    countTiles * 0.5;

  return { score, trumps, hasDoubleTrump, offDoubles };
}

export function chooseBotTrump(hand) {
  let bestSuit = 6;
  let bestScore = -Infinity;
  for (let s = 0; s <= 6; s++) {
    const res = evaluateSuitAsTrump(hand, s);
    if (res.score > bestScore) {
      bestScore = res.score;
      bestSuit = s;
    }
  }
  return bestSuit;
}

export function chooseBotBid(state, player) {
  const hand = state.hands[player];
  const bestTrump = chooseBotTrump(hand);
  const evalRes = evaluateSuitAsTrump(hand, bestTrump);

  // Translate hand evaluation into safe maximum bid
  let maxSafeBid = 0;
  if (evalRes.trumps >= 4 && evalRes.hasDoubleTrump) {
    maxSafeBid = 36 + Math.min(4, evalRes.offDoubles * 2);
  } else if (evalRes.trumps >= 3 && (evalRes.hasDoubleTrump || evalRes.offDoubles >= 1)) {
    maxSafeBid = 33 + Math.min(3, evalRes.offDoubles);
  } else if (evalRes.score >= 19) {
    maxSafeBid = 31;
  } else if (evalRes.score >= 17) {
    maxSafeBid = 30;
  }

  const minBid = state.highestBid === 0 ? 30 : state.highestBid + 1;
  if (maxSafeBid >= minBid && minBid <= 42) {
    return { type: "bid", amount: minBid };
  }
  return { type: "pass" };
}

export function chooseBotPlay(state, player) {
  const hand = state.hands[player];
  const legal = getLegalPlays(hand, state.leadSuit, state.trump);
  if (legal.length === 1) return legal[0].id;

  const trump = state.trump;
  const myTeam = getTeam(player);

  // Leading a trick
  if (state.currentTrick.length === 0) {
    // 1. Lead double trump if holding it and >1 trump
    const trumps = legal.filter((t) => isTrumpTile(t, trump));
    const doubleTrump = trumps.find((t) => t.a === trump && t.b === trump);
    if (doubleTrump && trumps.length >= 2) {
      return doubleTrump.id;
    }

    // 2. Lead a non-trump double (guaranteed strong lead)
    const offDoubles = legal
      .filter((t) => !isTrumpTile(t, trump) && t.a === t.b)
      .sort((a, b) => b.a - a.a);
    if (offDoubles.length > 0) {
      // Avoid leading [5|5] unless holding strong trumps
      const safeDouble = offDoubles.find((t) => getTilePoints(t) === 0);
      if (safeDouble) return safeDouble.id;
      if (trumps.length >= 2) return offDoubles[0].id;
    }

    // 3. Lead highest non-count non-trump or safe low tile
    const nonCounts = legal
      .filter((t) => getTilePoints(t) === 0 && !isTrumpTile(t, trump))
      .sort((a, b) => Math.max(b.a, b.b) - Math.max(a.a, a.b));
    if (nonCounts.length > 0) return nonCounts[0].id;

    // Fallback: lowest point risk
    return [...legal].sort((a, b) => getTilePoints(a) - getTilePoints(b))[0].id;
  }

  // Following in a trick
  const currentWinner = determineTrickWinner(
    state.currentTrick,
    state.leadSuit,
    trump
  );
  const partnerWinning = getTeam(currentWinner) === myTeam;
  const trickPoints =
    1 + state.currentTrick.reduce((sum, p) => sum + getTilePoints(p.tile), 0);

  if (partnerWinning) {
    // Feed high count tile if partner is likely safe (4th seat or partner played trump/double)
    const partnerPlay = state.currentTrick.find((p) => p.player === currentWinner);
    const partnerStrong =
      state.currentTrick.length === 3 ||
      (partnerPlay &&
        (isTrumpTile(partnerPlay.tile, trump) ||
          partnerPlay.tile.a === partnerPlay.tile.b));

    if (partnerStrong) {
      const feedable = [...legal]
        .filter((t) => getTilePoints(t) > 0)
        .sort((a, b) => getTilePoints(b) - getTilePoints(a));
      if (feedable.length > 0) return feedable[0].id;
    }

    // Otherwise dump lowest non-trump, non-count tile
    return [...legal].sort((a, b) => {
      const ptDiff = getTilePoints(a) - getTilePoints(b);
      if (ptDiff !== 0) return ptDiff;
      const trDiff = (isTrumpTile(a, trump) ? 1 : 0) - (isTrumpTile(b, trump) ? 1 : 0);
      if (trDiff !== 0) return trDiff;
      return a.a + a.b - (b.a + b.b);
    })[0].id;
  }

  // Opponent is currently winning -> check which legal plays beat currentTrick
  const winningPlays = legal.filter((candidate) => {
    const simTrick = [...state.currentTrick, { player, tile: candidate }];
    return determineTrickWinner(simTrick, state.leadSuit, trump) === player;
  });

  if (winningPlays.length > 0 && (trickPoints >= 5 || state.currentTrick.length === 3 || winningPlays.some((t) => !isTrumpTile(t, trump)))) {
    // Win as cheaply as possible (prefer non-trump win, or lowest trump)
    return [...winningPlays].sort((a, b) => {
      const trDiff = (isTrumpTile(a, trump) ? 1 : 0) - (isTrumpTile(b, trump) ? 1 : 0);
      if (trDiff !== 0) return trDiff;
      const ptDiff = getTilePoints(b) - getTilePoints(a); // prefer taking our own count tile if we win
      if (ptDiff !== 0) return ptDiff;
      return a.a + a.b - (b.a + b.b);
    })[0].id;
  }

  // Cannot win (or not worth trumping): slough lowest value tile, avoid gifting counts
  return [...legal].sort((a, b) => {
    const ptDiff = getTilePoints(a) - getTilePoints(b);
    if (ptDiff !== 0) return ptDiff;
    const trDiff = (isTrumpTile(a, trump) ? 1 : 0) - (isTrumpTile(b, trump) ? 1 : 0);
    if (trDiff !== 0) return trDiff;
    return a.a + a.b - (b.a + b.b);
  })[0].id;
}
