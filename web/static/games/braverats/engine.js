import { createDeck } from "/shared/card-ui.js";

export const WARRIORS = [
  { strength: 0, rank: 13, name: "Nhạc công", short: "0·Nhạc", desc: "Hủy vòng → Hòa!" },
  { strength: 1, rank: 1, name: "Công chúa", short: "1·C.Chúa", desc: "Gặp 7 thắng cả trận!" },
  { strength: 2, rank: 2, name: "Gián điệp", short: "2·Điệp", desc: "Vòng sau lộ bài địch" },
  { strength: 3, rank: 3, name: "Sát thủ", short: "3·Sát", desc: "Sức mạnh thấp hơn thắng" },
  { strength: 4, rank: 4, name: "Đại sứ", short: "4·Đại sứ", desc: "Thắng được 2 điểm" },
  { strength: 5, rank: 5, name: "Pháp sư", short: "5·Pháp sư", desc: "Hủy năng lực đối thủ" },
  { strength: 6, rank: 6, name: "Tướng quân", short: "6·Tướng", desc: "+2 sức mạnh vòng sau" },
  { strength: 7, rank: 7, name: "Hoàng tử", short: "7·H.Tử", desc: "Thắng mọi lá (trừ 0, 1)" },
];

export const WARRIOR_BY_STRENGTH = Object.fromEntries(WARRIORS.map((w) => [w.strength, w]));

export function makeWarriorCard(player, strength) {
  const suit = player === 1 ? "heart" : "spade";
  const info = WARRIOR_BY_STRENGTH[strength];
  const base = createDeck({ suits: [suit], ranks: [info.rank] })[0];
  return {
    ...base,
    strength,
    warriorName: info.name,
    short: info.short,
    desc: info.desc,
  };
}

export function createInitialState(mode = "bot") {
  const strengths = WARRIORS.map((w) => w.strength);
  return {
    mode,
    round: 1,
    hands: {
      1: [...strengths],
      2: [...strengths],
    },
    scores: { 1: 0, 2: 0 },
    hold: 0,
    bonus: { 1: 0, 2: 0 },
    spyFor: 0, // 0 = none, 1 = P1 sees P2's next pick, 2 = P2 sees P1's next pick
    choices: { 1: null, 2: null },
    lastReveal: null,
    history: [],
    winner: null,
    winReason: "",
  };
}

export function getExpectedPicker(state) {
  if (state.winner !== null) return null;
  if (state.spyFor === 1) {
    if (state.choices[2] === null) return 2;
    if (state.choices[1] === null) return 1;
  } else if (state.spyFor === 2) {
    if (state.choices[1] === null) return 1;
    if (state.choices[2] === null) return 2;
  } else {
    if (state.choices[1] === null) return 1;
    if (state.choices[2] === null) return 2;
  }
  return null;
}

export function canPlayerPickNow(state, player) {
  if (state.winner !== null) return false;
  if (state.choices[player] !== null) return false;
  if (state.spyFor === 1 && player === 1 && state.choices[2] === null) return false;
  if (state.spyFor === 2 && player === 2 && state.choices[1] === null) return false;
  return true;
}

export function submitPick(state, player, strength) {
  if (!canPlayerPickNow(state, player)) return state;
  if (!state.hands[player].includes(strength)) return state;

  const next = JSON.parse(JSON.stringify(state));
  next.choices[player] = strength;

  if (next.choices[1] !== null && next.choices[2] !== null) {
    return resolveRound(next);
  }
  return next;
}

export function resolveRound(state) {
  const c1 = state.choices[1];
  const c2 = state.choices[2];
  if (c1 === null || c2 === null) return state;

  const next = JSON.parse(JSON.stringify(state));
  next.hands[1] = next.hands[1].filter((v) => v !== c1);
  next.hands[2] = next.hands[2].filter((v) => v !== c2);

  const p1Negated = c2 === 5 && c1 !== 5;
  const p2Negated = c1 === 5 && c2 !== 5;
  const a1 = p1Negated ? null : c1;
  const a2 = p2Negated ? null : c2;

  const s1 = c1 + (next.bonus[1] || 0);
  const s2 = c2 + (next.bonus[2] || 0);

  let roundWinner = 0; // 0 = tie/hold
  let instantWinner = null;
  let reason = "";

  if (a1 === 0 || a2 === 0) {
    roundWinner = 0;
    reason = "Nhạc công (0) hủy vòng đấu → Hòa!";
  } else if (a1 === 1 && c2 === 7) {
    roundWinner = 1;
    instantWinner = 1;
    reason = "Công chúa (1) hạ gục Hoàng tử (7) → Thắng toàn trận!";
  } else if (a2 === 1 && c1 === 7) {
    roundWinner = 2;
    instantWinner = 2;
    reason = "Công chúa (1) hạ gục Hoàng tử (7) → Thắng toàn trận!";
  } else if (a1 === 7 && a2 !== 7) {
    roundWinner = 1;
    reason = "Hoàng tử (7) áp đảo chiến thắng!";
  } else if (a2 === 7 && a1 !== 7) {
    roundWinner = 2;
    reason = "Hoàng tử (7) áp đảo chiến thắng!";
  } else {
    const reversed = a1 === 3 || a2 === 3;
    if (s1 === s2) {
      roundWinner = 0;
      reason = `Cùng sức mạnh (${s1} vs ${s2}) → Hòa!`;
    } else if (reversed) {
      roundWinner = s1 < s2 ? 1 : 2;
      reason = `Sát thủ (3) đảo ngược: ${s1} vs ${s2} → thấp hơn thắng!`;
    } else {
      roundWinner = s1 > s2 ? 1 : 2;
      reason = `Đọ sức mạnh: ${s1} vs ${s2}.`;
    }
  }

  let pointsAwarded = 0;
  if (instantWinner !== null) {
    next.scores[instantWinner] = Math.max(4, next.scores[instantWinner] + 4);
    pointsAwarded = 4;
  } else if (roundWinner === 0) {
    next.hold += 1;
  } else {
    const basePts = (roundWinner === 1 && a1 === 4) || (roundWinner === 2 && a2 === 4) ? 2 : 1;
    pointsAwarded = basePts + next.hold;
    next.scores[roundWinner] += pointsAwarded;
    next.hold = 0;
  }

  const nextBonus = {
    1: a1 === 6 ? 2 : 0,
    2: a2 === 6 ? 2 : 0,
  };
  let nextSpyFor = 0;
  if (a1 === 2 && a2 !== 2) nextSpyFor = 1;
  else if (a2 === 2 && a1 !== 2) nextSpyFor = 2;

  const reveal = {
    round: next.round,
    c1,
    c2,
    s1,
    s2,
    roundWinner,
    instantWinner,
    pointsAwarded,
    reason,
  };

  next.lastReveal = reveal;
  next.history.unshift(reveal);
  next.choices = { 1: null, 2: null };
  next.bonus = nextBonus;
  next.spyFor = nextSpyFor;

  if (instantWinner !== null) {
    next.winner = instantWinner;
    next.winReason = reason;
  } else if (next.scores[1] >= 4) {
    next.winner = 1;
    next.winReason = `Đạt ${next.scores[1]} điểm chiến thắng!`;
  } else if (next.scores[2] >= 4) {
    next.winner = 2;
    next.winReason = `Đạt ${next.scores[2]} điểm chiến thắng!`;
  } else if (next.hands[1].length === 0 || next.hands[2].length === 0) {
    if (next.scores[1] > next.scores[2]) {
      next.winner = 1;
      next.winReason = `Hết 8 vòng — P1 thắng ${next.scores[1]}–${next.scores[2]}!`;
    } else if (next.scores[2] > next.scores[1]) {
      next.winner = 2;
      next.winReason = `Hết 8 vòng — P2 thắng ${next.scores[2]}–${next.scores[1]}!`;
    } else {
      next.winner = 0;
      next.winReason = `Hết 8 vòng — Hòa ${next.scores[1]}–${next.scores[2]}!`;
    }
  } else {
    next.round += 1;
  }

  return next;
}
