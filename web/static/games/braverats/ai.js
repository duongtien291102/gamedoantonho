function evaluatePair(botCard, oppCard, botBonus, oppBonus) {
  const bNeg = oppCard === 5 && botCard !== 5;
  const oNeg = botCard === 5 && oppCard !== 5;
  const ab = bNeg ? null : botCard;
  const ao = oNeg ? null : oppCard;
  const sb = botCard + botBonus;
  const so = oppCard + oppBonus;

  if (ab === 0 || ao === 0) return 0.2;
  if (ab === 1 && oppCard === 7) return 100;
  if (ao === 1 && botCard === 7) return -100;
  if (ab === 7 && ao !== 7) return 5;
  if (ao === 7 && ab !== 7) return -5;

  const rev = ab === 3 || ao === 3;
  if (sb === so) return 0.2;
  const botWins = rev ? sb < so : sb > so;
  if (botWins) return ab === 4 ? 7 : 4;
  return ao === 4 ? -7 : -4;
}

export function chooseBotCard(state, botPlayer = 2) {
  const opp = botPlayer === 1 ? 2 : 1;
  const hand = state.hands[botPlayer];
  if (hand.length === 0) return null;

  // If Bot spied on opponent (opponent already picked and revealed to Bot)
  const knownOppCard = state.spyFor === botPlayer ? state.choices[opp] : null;
  if (knownOppCard !== null) {
    let bestCard = hand[0];
    let bestScore = -Infinity;
    for (const c of hand) {
      let score = evaluatePair(c, knownOppCard, state.bonus[botPlayer], state.bonus[opp]);
      // Prefer saving strong cards if another card wins just as well
      score -= c * 0.08;
      if (score > bestScore) {
        bestScore = score;
        bestCard = c;
      }
    }
    return bestCard;
  }

  // Probabilistic expected-value selection against opponent's remaining hand
  const oppHand = state.hands[opp];
  const scored = hand.map((c) => {
    let total = 0;
    for (const oc of oppHand) {
      total += evaluatePair(c, oc, state.bonus[botPlayer], state.bonus[opp]);
    }
    // Slight bonus for Spy/General early, and randomness for mind-game unpredictability
    let utility = total / Math.max(1, oppHand.length);
    if (c === 2 && hand.length > 3) utility += 0.7;
    if (c === 6 && hand.length > 3) utility += 0.6;
    if (state.hold >= 1 && (c === 7 || c === 4 || c === 5)) utility += 1.0;
    utility += Math.random() * 1.4;
    return { c, utility };
  });

  scored.sort((a, b) => b.utility - a.utility);
  return scored[0].c;
}
