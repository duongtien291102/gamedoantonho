import {
  ADJACENCY,
  TOTAL_MOVES,
  evaluateBlackHole,
  getEmptyIndices,
  getTurnInfo,
} from "./engine.js";

/**
 * Chọn nước đi cho Bot (Player 2).
 * - Khi còn <= 6 ô trống: dùng Minimax + Alpha-Beta tìm nước đi tối ưu chính xác.
 * - Khi còn > 6 ô trống: dùng heuristic đánh giá rủi ro bị Hố Đen hút.
 */
export function chooseBotMove(state) {
  const empty = getEmptyIndices(state.board);
  if (empty.length === 0) return -1;
  if (empty.length === 1) return empty[0];

  const turn = getTurnInfo(state.moveCount);
  const botPlayer = turn.player;

  if (empty.length <= 6) {
    const { move } = minimax(state.board, state.moveCount, -Infinity, Infinity, botPlayer);
    if (move !== -1) return move;
  }

  let bestScore = -Infinity;
  let bestMoves = [];

  for (const idx of empty) {
    const score = scoreHeuristic(state.board, idx, turn.player, turn.value);
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [idx];
    } else if (score === bestScore) {
      bestMoves.push(idx);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function scoreHeuristic(board, idx, player, value) {
  const neighbors = ADJACENCY[idx];
  let emptyNeighbors = 0;
  let oppSum = 0;
  let ownSum = 0;

  for (const nIdx of neighbors) {
    const cell = board[nIdx];
    if (cell === null) {
      emptyNeighbors++;
    } else if (cell.player === player) {
      ownSum += cell.value;
    } else {
      oppSum += cell.value;
    }
  }

  // Số lớn (6-10) nên đặt ở ô có ít hàng xóm trống (an toàn hơn, khó thành hàng xóm Hố Đen),
  // và ưu tiên ô không kéo điểm mình lên nếu ô trống bên cạnh trở thành Hố Đen.
  // Số nhỏ (1-4) có thể đặt cạnh ô trống để làm mồi hoặc kìm hãm đối thủ.
  const safetyWeight = value >= 6 ? -2.4 : -0.6;
  let score = emptyNeighbors * safetyWeight;

  // Nếu ô này có nhiều số lớn của đối thủ xung quanh và đang còn ô trống,
  // việc lấp ô này giúp giảm khả năng ô này thành Hố Đen hút điểm đối thủ,
  // nên nếu đối thủ đang có tổng điểm quanh ô này rất cao, tránh lấp ô này!
  if (oppSum > ownSum) {
    score -= (oppSum - ownSum) * 0.45;
  } else {
    score += (ownSum - oppSum) * 0.35;
  }

  // Ưu tiên nhẹ các ô góc/cạnh (ít hàng xóm hơn) khi đặt số lớn
  if (value >= 7) {
    score += (6 - neighbors.length) * 1.1;
  }

  return score;
}

function minimax(board, moveCount, alpha, beta, maximizingPlayer) {
  if (moveCount === TOTAL_MOVES) {
    const blackHoleIndex = board.findIndex((c) => c === null);
    const res = evaluateBlackHole(board, blackHoleIndex);
    // Bot thắng khi điểm bị hút của Bot THẤP HƠN đối thủ
    const diff =
      maximizingPlayer === 2 ? res.p1Sum - res.p2Sum : res.p2Sum - res.p1Sum;
    return { score: diff, move: -1 };
  }

  const turn = getTurnInfo(moveCount);
  const isMax = turn.player === maximizingPlayer;
  const empty = getEmptyIndices(board);
  let bestMove = empty[0];

  if (isMax) {
    let maxEval = -Infinity;
    for (const idx of empty) {
      board[idx] = { player: turn.player, value: turn.value };
      const { score } = minimax(board, moveCount + 1, alpha, beta, maximizingPlayer);
      board[idx] = null;
      if (score > maxEval) {
        maxEval = score;
        bestMove = idx;
      }
      if (maxEval > alpha) alpha = maxEval;
      if (beta <= alpha) break;
    }
    return { score: maxEval, move: bestMove };
  } else {
    let minEval = Infinity;
    for (const idx of empty) {
      board[idx] = { player: turn.player, value: turn.value };
      const { score } = minimax(board, moveCount + 1, alpha, beta, maximizingPlayer);
      board[idx] = null;
      if (score < minEval) {
        minEval = score;
        bestMove = idx;
      }
      if (minEval < beta) beta = minEval;
      if (beta <= alpha) break;
    }
    return { score: minEval, move: bestMove };
  }
}
