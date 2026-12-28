import {
  ALL_COUNTER_SPY_CARDS,
  answerQuestion,
  cardKey,
} from "./engine.js";

function buildAllCandidateQuestions() {
  const qs = [];
  for (const suit of ["heart", "diamond", "club", "spade"]) {
    qs.push({ type: "suit", value: suit });
  }
  for (const rank of [1, 2, 3, 4, 5, 6, 7]) {
    qs.push({ type: "rank", value: rank });
  }
  qs.push({ type: "run", value: "suit" });
  qs.push({ type: "run", value: "any" });
  return qs;
}

const ALL_QUESTIONS = buildAllCandidateQuestions();

function questionSignature(q) {
  return `${q.type}:${q.value}`;
}

/**
 * Compute consistent hypotheses for which unknown card is the Spy Card.
 * Since Bot knows its own 6 cards + 2 center Clue cards = 8 cards,
 * there are only 7 remaining unknown cards: 1 Spy + 6 in opponent's hand.
 */
export function getConsistentSpyHypotheses(state, botPlayer = 2) {
  const knownKeys = new Set([
    ...state.hands[botPlayer].map(cardKey),
    ...state.clueCards.map(cardKey),
  ]);

  const unknownCards = ALL_COUNTER_SPY_CARDS.filter((c) => !knownKeys.has(cardKey(c)));
  const botQuestions = state.logs.filter(
    (entry) => entry.kind === "question" && entry.asker === botPlayer
  );

  const hypotheses = [];
  for (let i = 0; i < unknownCards.length; i++) {
    const spyCandidate = unknownCards[i];
    const oppHand = unknownCards.filter((_, idx) => idx !== i);

    let consistent = true;
    for (const log of botQuestions) {
      const sim = answerQuestion(oppHand, log.question);
      if (sim.key !== log.answer.key) {
        consistent = false;
        break;
      }
    }
    if (consistent) {
      hypotheses.push({ spyCandidate, oppHand });
    }
  }
  return hypotheses;
}

/**
 * Choose the optimal action for the Bot:
 * - If only 1 consistent Spy candidate remains -> accuse immediately!
 * - Otherwise pick an unasked question that splits remaining hypotheses most evenly.
 */
export function chooseBotAction(state, botPlayer = 2) {
  const hypotheses = getConsistentSpyHypotheses(state, botPlayer);

  if (hypotheses.length === 1) {
    return {
      type: "accuse",
      cardKey: cardKey(hypotheses[0].spyCandidate),
    };
  }

  const askedSet = new Set(
    state.logs
      .filter((entry) => entry.kind === "question" && entry.asker === botPlayer)
      .map((entry) => questionSignature(entry.question))
  );

  const candidates = ALL_QUESTIONS.filter((q) => !askedSet.has(questionSignature(q)));
  const pool = candidates.length > 0 ? candidates : ALL_QUESTIONS;

  let bestScore = Infinity;
  let bestQuestions = [];

  for (const q of pool) {
    const buckets = new Map();
    for (const hyp of hypotheses) {
      const ansKey = answerQuestion(hyp.oppHand, q).key;
      buckets.set(ansKey, (buckets.get(ansKey) || 0) + 1);
    }

    // Minimize sum of squared bucket sizes (maximizes entropy / expected split)
    let sumSq = 0;
    for (const count of buckets.values()) {
      sumSq += count * count;
    }

    if (sumSq < bestScore) {
      bestScore = sumSq;
      bestQuestions = [q];
    } else if (sumSq === bestScore) {
      bestQuestions.push(q);
    }
  }

  const chosen = bestQuestions[Math.floor(Math.random() * bestQuestions.length)];
  return {
    type: "question",
    question: chosen,
  };
}
