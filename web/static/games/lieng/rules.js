import { evalLieng } from "/shared/card-rules.js";

export const STARTING_CHIPS = 20000;
export const ANTE = 500;
export const RAISE_AMOUNTS = [500, 1000, 2000];

export const BOT_PROFILES = [
  { id: 1, name: "Hải Âu", avatar: "🦅", style: "balanced" },
  { id: 2, name: "Minh Khôi", avatar: "🦊", style: "bluffer" },
  { id: 3, name: "Ngọc Linh", avatar: "🐉", style: "tight" },
];

export function distributeSidePots(players) {
  const contribs = players.map((p) => ({
    player: p,
    remaining: p.bet,
    eval: p.folded ? { score: -1, name: "Úp bài", tier: 0 } : evalLieng(p.hand),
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
      if (!c.player.folded) {
        eligible.push(c);
      }
    }

    if (eligible.length === 0) continue;

    let bestScore = -1;
    for (const e of eligible) {
      if (e.eval.score > bestScore) bestScore = e.eval.score;
    }
    const winners = eligible.filter((e) => e.eval.score === bestScore);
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
