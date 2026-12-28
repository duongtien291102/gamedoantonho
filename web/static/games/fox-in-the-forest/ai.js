import { determineTrickWinner, getPlayableCardIds } from "./engine.js";

export function chooseBotAction(state, botPlayer = 2) {
  const opp = botPlayer === 1 ? 2 : 1;
  const hand = state.hands[botPlayer];
  const trump = state.decree.suit;

  if (state.pending && state.pending.player === botPlayer) {
    if (state.pending.type === "fox_swap") {
      // Swap if Decree is strong trump we want, or we want to avoid greedy (many trumps)
      const myTricks = state.tricksWon[botPlayer];
      if (myTricks <= 7 && state.decree.rank >= 8) {
        const nonTrumpLow = [...hand]
          .filter((c) => c.suit !== trump)
          .sort((a, b) => a.rank - b.rank)[0];
        if (nonTrumpLow) {
          return { type: "fox_swap", cardId: nonTrumpLow.id };
        }
      }
      return { type: "fox_swap", cardId: null };
    }
    if (state.pending.type === "woodcutter_discard") {
      const sorted = [...hand].sort((a, b) => {
        const aTrump = a.suit === trump ? 4 : 0;
        const bTrump = b.suit === trump ? 4 : 0;
        return (a.rank + aTrump) - (b.rank + bTrump);
      });
      return { type: "woodcutter_discard", cardId: sorted[0].id };
    }
  }

  const legalIds = getPlayableCardIds(state, botPlayer);
  const legalCards = hand.filter((c) => legalIds.includes(c.id));
  if (legalCards.length === 0) return null;

  const myTricks = state.tricksWon[botPlayer];
  const remaining = hand.length;
  // Target either humble (<=3) or solid (7..9), never >= 10
  const avoidWinning = myTricks >= 9 || (myTricks <= 2 && remaining <= 4 && myTricks + remaining < 7);

  if (state.trick.leadCard === null) {
    // Leading
    const scored = legalCards.map((c) => {
      let score = 0;
      const isTrump = c.suit === trump;
      if (avoidWinning) {
        score = -c.rank - (isTrump ? 10 : 0);
        if (c.rank === 1) score -= 3; // Swan keeps lead if lose
      } else {
        score = c.rank + (isTrump ? 3 : 0);
        if (c.rank === 7) score += 2;
        if (c.rank === 11) score += 2.5;
      }
      return { c, score: score + Math.random() * 1.2 };
    });
    scored.sort((a, b) => b.score - a.score);
    return { type: "play", cardId: scored[0].c.id };
  }

  // Following
  const lead = state.trick.leadCard;
  const leader = state.trick.leader;
  const hasSeven = lead.rank === 7;

  const scored = legalCards.map((c) => {
    const winner = determineTrickWinner(lead, c, leader, trump);
    const botWins = winner === botPlayer;
    let score = 0;
    if (avoidWinning) {
      score = botWins ? -50 - c.rank : 20 - c.rank;
    } else {
      if (botWins) {
        score = 30 - c.rank; // Win as cheaply as possible!
        if (hasSeven || c.rank === 7) score += 12;
      } else {
        score = -c.rank; // Dump lowest card when losing
        if (c.rank === 7) score -= 12; // Don't feed 7 to opponent
        if (c.rank === 1) score += 6; // Swan keeps next lead
      }
    }
    return { c, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return { type: "play", cardId: scored[0].c.id };
}
