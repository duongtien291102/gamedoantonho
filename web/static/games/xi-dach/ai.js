import { evalXiDach } from "/shared/card-rules.js";
import { DEALER_MIN_CHECK, MAX_CARDS, PLAYER_MIN_STAND } from "./rules.js";

export function botShouldDraw(cards, isDealer = false) {
  const n = cards.length;
  if (n >= MAX_CARDS) return false;
  const ev = evalXiDach(cards);
  if (ev.code === "xi-ban" || ev.code === "xi-dach" || ev.code === "ngu-linh" || ev.code === "quac") {
    return false;
  }

  if (isDealer) {
    if (ev.points < DEALER_MIN_CHECK) return true;
    // Dealer smart draw: consider staying at 17+, sometimes draw at 15-16
    if (ev.points === 15) return Math.random() < 0.72;
    if (ev.points === 16) return Math.random() < 0.42;
    if (ev.points === 17 && n === 2) return Math.random() < 0.14;
    return false;
  }

  // Player bot: must reach >= 16 to stand
  if (ev.points < PLAYER_MIN_STAND) return true;
  if (n === 4 && ev.points <= 17) return true; // chase Ngũ Linh!
  if (ev.points === 16) return Math.random() < 0.35;
  if (ev.points === 17) return Math.random() < 0.15;
  return false;
}
