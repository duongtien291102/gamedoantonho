import { highRankValue } from "/shared/card-rules.js";
import { deadwoodValue, findBestPhoms } from "./rules.js";

export function shouldBotEat(aiLevel) {
  return aiLevel === "easy" ? Math.random() < 0.7 : true;
}

export function scoreDiscardCandidate(card, bot, players, aiLevel) {
  let score = deadwoodValue(card) * 10 + highRankValue(card.rank) * 0.5;
  // Penalize throwing pairs or close same-suit connectors
  for (const other of bot.hand) {
    if (other.id === card.id) continue;
    if (other.rank === card.rank) score -= 42;
    if (other.suit === card.suit) {
      const diff = Math.abs(other.rank - card.rank);
      if (diff === 1) score -= 36;
      else if (diff === 2) score -= 18;
    }
  }
  if (aiLevel === "hard") {
    // Slightly prefer ranks already discarded on the table (safer)
    const seen = players.reduce(
      (acc, p) => acc + p.discards.filter((d) => d.rank === card.rank).length,
      0
    );
    score += seen * 12;
  }
  return score;
}

export function chooseBotDiscard(bot, players, aiLevel) {
  const best = findBestPhoms(bot.hand, bot.eatenCardIds);
  // Candidate discards: non-eaten cards that keep eaten cards valid
  const candidates = bot.hand.filter((c) => {
    if (bot.eatenCardIds.has(c.id)) return false;
    if (bot.eatenCardIds.size === 0 || bot.hasLaid) return true;
    const rem = bot.hand.filter((x) => x.id !== c.id);
    return findBestPhoms(rem, bot.eatenCardIds).valid;
  });
  if (candidates.length === 0) return bot.hand[0];

  // Prefer deadwood cards not in any detected Phỏm
  const deadwood = candidates.filter((c) => !best.phomCardIds.has(c.id));
  const pool = deadwood.length > 0 ? deadwood : candidates;

  if (aiLevel === "easy") {
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Score discard safety & isolation (higher score = better to discard)
  pool.sort(
    (a, b) =>
      scoreDiscardCandidate(b, bot, players, aiLevel) -
      scoreDiscardCandidate(a, bot, players, aiLevel)
  );
  return pool[0];
}
