import { TicTacToeEngine } from './tictactoe.engine.js';

/**
 * Positional preference for the CPU when there is no immediate tactic: the
 * center first, then the corners, then the edges. Every position appears once,
 * so this doubles as a fallback ordering for any non-empty board.
 * @type {number[]}
 */
const PREFERRED_ORDER = [4, 0, 2, 6, 8, 1, 3, 5, 7];

/**
 * Default chance of playing a non-optimal (but legal) move, so the CPU is
 * beatable and varied instead of an unbeatable solver.
 * @type {number}
 */
const DEFAULT_MISTAKE_CHANCE = 0.2;

/**
 * Lists the empty cells of a board.
 * @param {import('./tictactoe.engine.js').Board} board - The current board.
 * @returns {number[]} The indices of the empty cells, ascending.
 */
const emptyCells = (board) => {
  const cells = [];
  for (let i = 0; i < board.length; i += 1) {
    if (board[i] === null) {
      cells.push(i);
    }
  }
  return cells;
};

/**
 * Gets the opponent's mark.
 * @param {'X'|'O'} mark - The player's mark.
 * @returns {'X'|'O'} The opponent's mark.
 */
const opponentOf = (mark) => (mark === 'X' ? 'O' : 'X');

/**
 * Finds a cell where placing `mark` completes a winning line.
 * Returns the first such cell in ascending order, or null when none exists.
 * @param {import('./tictactoe.engine.js').Board} board - The current board.
 * @param {'X'|'O'} mark - The mark to place.
 * @returns {number|null} The winning cell index, or null.
 */
const findWinningMove = (board, mark) => {
  for (const position of emptyCells(board)) {
    const next = board.slice();
    next[position] = mark;
    if (TicTacToeEngine.checkWinner(next) === mark) {
      return position;
    }
  }
  return null;
};

/**
 * Chooses the CPU's next move.
 *
 * Strategy (winning moves always take priority over blocking, so the CPU never
 * misses a win):
 *   1. Play a move that wins immediately.
 *   2. Block the opponent's immediate winning move.
 *   3. Otherwise, with probability `mistakeChance` play a random legal cell;
 *      else follow the positional preference (center, corners, edges).
 *
 * The pure function takes no game state beyond the board, so it is safe to unit
 * test and reuse. `rng` is injectable to make the random branch deterministic.
 * @param {import('./tictactoe.engine.js').Board} board - The current board.
 * @param {'X'|'O'} mark - The mark the CPU plays.
 * @param {object} [options] - Strategy options.
 * @param {() => number} [options.rng] - Random source in [0, 1). Defaults to Math.random.
 * @param {number} [options.mistakeChance] - Probability of a suboptimal move (0 disables it).
 * @returns {number|null} The chosen cell index, or null when the board is full.
 */
export const chooseMove = (
  board,
  mark,
  { rng = Math.random, mistakeChance = DEFAULT_MISTAKE_CHANCE } = {}
) => {
  const empties = emptyCells(board);

  if (empties.length === 0) {
    return null;
  }

  const winning = findWinningMove(board, mark);
  if (winning !== null) {
    return winning;
  }

  const blocking = findWinningMove(board, opponentOf(mark));
  if (blocking !== null) {
    return blocking;
  }

  if (mistakeChance > 0 && rng() < mistakeChance) {
    return empties[Math.floor(rng() * empties.length)];
  }

  const preferred = PREFERRED_ORDER.find((position) => board[position] === null);
  return preferred ?? empties[0];
};
