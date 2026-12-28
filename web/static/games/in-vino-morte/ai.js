import { getAliveIndices, getSwappableTargets } from "./engine.js";

export function chooseBotDeal(state, dealerIndex) {
  const alive = getAliveIndices(state);
  const assignments = {};

  // Dealer mostly keeps Wine (~85%), rarely bluffs Poison (~15%) expecting a swap
  const dealerGetsPoison = alive.length >= 3 && Math.random() < 0.15;
  assignments[dealerIndex] = dealerGetsPoison ? "poison" : "wine";

  const guests = alive.filter((idx) => idx !== dealerIndex);
  for (const g of guests) {
    assignments[g] = Math.random() < 0.45 ? "poison" : "wine";
  }

  // Enforce at least 1 Wine and 1 Poison
  const hasWine = alive.some((idx) => assignments[idx] === "wine");
  const hasPoison = alive.some((idx) => assignments[idx] === "poison");

  if (!hasPoison && guests.length > 0) {
    const pick = guests[Math.floor(Math.random() * guests.length)];
    assignments[pick] = "poison";
  }
  if (!hasWine && guests.length > 0) {
    const pick = guests[Math.floor(Math.random() * guests.length)];
    assignments[pick] = "wine";
  }

  return assignments;
}

export function chooseBotGuestAction(state, botIndex) {
  const targets = getSwappableTargets(state, botIndex);
  if (targets.length === 0) {
    return { type: "drink" };
  }

  const dealer = state.players[state.dealerIndex];
  const dealerUntouched =
    targets.includes(state.dealerIndex) && dealer && dealer.swapCount === 0;

  // Classic In Vino Morte instinct: if Dealer hasn't been swapped yet, swapping with Dealer is tempting!
  if (dealerUntouched && Math.random() < 0.42) {
    return { type: "swap", targetIndex: state.dealerIndex };
  }

  if (Math.random() < 0.56) {
    return { type: "drink" };
  }

  const picked = targets[Math.floor(Math.random() * targets.length)];
  return { type: "swap", targetIndex: picked };
}
