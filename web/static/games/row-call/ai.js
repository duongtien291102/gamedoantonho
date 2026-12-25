import {
  BOARD_SIZE,
  PLAYERS,
  checkWinner,
  getAvailableLines,
  getEmptyCellsOnLine,
  getOpponent,
  isBoardFull,
} from "./engine.js";

/**
 * Evaluates all horizontal and vertical 3-cell windows on the 4x4 board
 * from `botSymbol`'s perspective.
 */
function evaluateBoard(board, botSymbol) {
  const humanSymbol = getOpponent(botSymbol);
  let score = 0;

  const scoreWindow = (cells) => {
    let botCount = 0;
    let humanCount = 0;
    for (const val of cells) {
      if (val === botSymbol) botCount++;
      else if (val === humanSymbol) humanCount++;
    }
    if (botCount > 0 && humanCount > 0) return 0; // Contested window
    if (botCount === 3) return 10000;
    if (humanCount === 3) return -10000;
    if (botCount === 2) return 45;
    if (humanCount === 2) return -55;
    if (botCount === 1) return 8;
    if (humanCount === 1) return -8;
    return 0;
  };

  // Horizontal 3-cell windows
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c <= BOARD_SIZE - 3; c++) {
      score += scoreWindow([board[r][c], board[r][c + 1], board[r][c + 2]]);
    }
  }

  // Vertical 3-cell windows
  for (let c = 0; c < BOARD_SIZE; c++) {
    for (let r = 0; r <= BOARD_SIZE - 3; r++) {
      score += scoreWindow([board[r][c], board[r + 1][c], board[r + 2][c]]);
    }
  }

  // Slight preference for central cells (rows 1..2, cols 1..2)
  for (let r = 1; r <= 2; r++) {
    for (let c = 1; c <= 2; c++) {
      if (board[r][c] === botSymbol) score += 3;
      else if (board[r][c] === humanSymbol) score -= 3;
    }
  }

  return score;
}

function cloneBoard(board) {
  return board.map((row) => [...row]);
}

/**
 * Minimax over (Phase A + Phase B) turns.
 * Each full turn = activePlayer picks line (maximizes if bot, minimizes if human),
 * then opponent picks cell (minimizes if human, maximizes if bot).
 */
function minimaxTurn(board, activePlayer, botSymbol, depth, alpha, beta) {
  const win = checkWinner(board);
  if (win) {
    return win.winner === botSymbol ? 10000 + depth * 100 : -10000 - depth * 100;
  }
  if (isBoardFull(board) || depth <= 0) {
    return evaluateBoard(board, botSymbol);
  }

  const lines = getAvailableLines(board);
  const activeIsBot = activePlayer === botSymbol;
  const nextPlayer = getOpponent(activePlayer);

  if (activeIsBot) {
    // Bot picks line to MAXIMIZE the worst-case cell Human will pick
    let best = -Infinity;
    for (const line of lines) {
      const empties = getEmptyCellsOnLine(board, line);
      let worstForBot = Infinity;
      for (const [r, c] of empties) {
        const nextBoard = cloneBoard(board);
        nextBoard[r][c] = activePlayer;
        const val = minimaxTurn(nextBoard, nextPlayer, botSymbol, depth - 1, alpha, worstForBot);
        if (val < worstForBot) worstForBot = val;
        if (worstForBot <= alpha) break;
      }
      if (worstForBot > best) best = worstForBot;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    // Human picks line to MINIMIZE the best-case cell Bot will pick
    let bestForHuman = Infinity;
    for (const line of lines) {
      const empties = getEmptyCellsOnLine(board, line);
      let bestForBot = -Infinity;
      for (const [r, c] of empties) {
        const nextBoard = cloneBoard(board);
        nextBoard[r][c] = activePlayer;
        const val = minimaxTurn(nextBoard, nextPlayer, botSymbol, depth - 1, bestForBot, beta);
        if (val > bestForBot) bestForBot = val;
        if (bestForBot >= beta) break;
      }
      if (bestForBot < bestForHuman) bestForHuman = bestForBot;
      if (bestForHuman < beta) beta = bestForHuman;
      if (beta <= alpha) break;
    }
    return bestForHuman;
  }
}

/**
 * Bot Phase A: Bot is the active player and chooses a line (H1..H4 or C1..C4).
 * Human will then pick the cell on that line for Bot's symbol.
 */
export function chooseBotLine(state, botSymbol = PLAYERS.P2) {
  const lines = getAvailableLines(state.board);
  if (lines.length === 0) return null;

  const emptyCount = state.board.flat().filter((x) => x === null).length;
  const depth = emptyCount <= 8 ? 3 : 2;
  const nextPlayer = getOpponent(botSymbol);

  let bestScore = -Infinity;
  let candidates = [];

  for (const line of lines) {
    const empties = getEmptyCellsOnLine(state.board, line);
    let worstForBot = Infinity;

    for (const [r, c] of empties) {
      const nextBoard = cloneBoard(state.board);
      nextBoard[r][c] = botSymbol;
      const val = minimaxTurn(nextBoard, nextPlayer, botSymbol, depth - 1, -Infinity, Infinity);
      if (val < worstForBot) worstForBot = val;
    }

    if (worstForBot > bestScore) {
      bestScore = worstForBot;
      candidates = [line.id];
    } else if (worstForBot === bestScore) {
      candidates.push(line.id);
    }
  }

  return candidates[Math.floor(Math.random() * candidates.length)];
}

/**
 * Bot Phase B: Human picked `state.selectedLine`.
 * Bot (opponent) chooses which empty cell on that line receives Human's symbol.
 */
export function chooseBotCell(state, botSymbol = PLAYERS.P2) {
  const empties = getEmptyCellsOnLine(state.board, state.selectedLine);
  if (empties.length === 0) return null;
  if (empties.length === 1) return empties[0];

  const humanSymbol = getOpponent(botSymbol);
  const emptyCount = state.board.flat().filter((x) => x === null).length;
  const depth = emptyCount <= 8 ? 3 : 2;

  let bestScore = -Infinity;
  let candidates = [];

  for (const [r, c] of empties) {
    const nextBoard = cloneBoard(state.board);
    nextBoard[r][c] = humanSymbol;
    // After placing humanSymbol, next activePlayer is botSymbol
    const val = minimaxTurn(nextBoard, botSymbol, botSymbol, depth - 1, -Infinity, Infinity);

    if (val > bestScore) {
      bestScore = val;
      candidates = [[r, c]];
    } else if (val === bestScore) {
      candidates.push([r, c]);
    }
  }

  return candidates[Math.floor(Math.random() * candidates.length)];
}
