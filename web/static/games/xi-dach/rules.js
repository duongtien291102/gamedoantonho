import { evalXiDach } from "/shared/card-rules.js";

export const START_CHIPS = 20000;
export const BET_OPTIONS = [500, 1000, 2000, 5000];
export const MAX_CARDS = 5;
export const PLAYER_MIN_STAND = 16;
export const DEALER_MIN_CHECK = 15;

export function isSpecialCode(code) {
  return code === "xi-ban" || code === "xi-dach" || code === "ngu-linh";
}

export function handMultiplier(evalResult) {
  if (!evalResult) return 1;
  if (evalResult.code === "xi-ban" || evalResult.code === "xi-dach" || evalResult.code === "ngu-linh") {
    return 2;
  }
  return 1;
}

/**
 * Compare a player hand vs dealer hand following exact VN Xì Dách ranking:
 * Xì Bàn > Xì Dách > Ngũ Linh (5 lá ≤ 21, điểm nhỏ hơn thắng) > 16–21 điểm > Non (<16) > Quắc (>21)
 */
export function comparePlayerToDealer(playerCards, dealerCards) {
  const p = evalXiDach(playerCards);
  const d = evalXiDach(dealerCards);

  // Both bust (Quắc) -> Push (Hòa)
  if (p.code === "quac" && d.code === "quac") {
    return { result: "push", mult: 0, reason: "Cả hai cùng Quắc — Hòa", p, d };
  }
  if (p.code === "quac") {
    return { result: "loss", mult: handMultiplier(d), reason: `Bạn/Tụ Quắc (${p.points})`, p, d };
  }
  if (d.code === "quac") {
    return { result: "win", mult: handMultiplier(p), reason: `Nhà Cái Quắc (${d.points})`, p, d };
  }

  if (p.rank > d.rank) {
    return { result: "win", mult: handMultiplier(p), reason: `${p.name} thắng ${d.name}`, p, d };
  }
  if (p.rank < d.rank) {
    return { result: "loss", mult: handMultiplier(d), reason: `${d.name} thắng ${p.name}`, p, d };
  }
  return { result: "push", mult: 0, reason: `Hòa (${p.name})`, p, d };
}
