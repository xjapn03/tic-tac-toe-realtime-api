/**
 * @typedef {'X' | 'O' | null} Mark
 */

/**
 * @typedef {Array<Mark>} Board
 * Array of 9 items representing the Tic-Tac-Toe board (0-8).
 */

/**
 * @typedef {object} GameState
 * @property {Board} board
 * @property {'X'|'O'} currentTurn
 * @property {'IN_PROGRESS'|'FINISHED'|'ABANDONED'} status
 * @property {'X_WIN'|'O_WIN'|'DRAW'|'ABANDON'|null} result
 * @property {'X'|'O'|null} [winner] - Present only on a forfeit state.
 */

/**
 * @typedef {object} MoveResult
 * @property {boolean} valid - If the move was valid.
 * @property {string} [error] - Error message if invalid.
 * @property {GameState} [newState] - The new state if valid.
 */

const BOARD_SIZE = 9;

/**
 * The 8 possible winning lines: 3 rows, 3 columns and 2 diagonals.
 */
const WINNING_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export class TicTacToeEngine {
  /**
   * Creates the initial game state.
   * X always plays first.
   * @returns {GameState}
   */
  static createInitialState() {
    return {
      board: Array(BOARD_SIZE).fill(null),
      currentTurn: 'X',
      status: 'IN_PROGRESS',
      result: null,
    };
  }

  /**
   * Checks if a move is valid.
   * A move is valid when the game is in progress, it is the player's turn and
   * the target cell exists and is empty.
   * @param {GameState} state
   * @param {number} position
   * @param {Mark} playerMark
   * @returns {boolean}
   */
  static isValidMove(state, position, playerMark) {
    if (state.status !== 'IN_PROGRESS') {
      return false;
    }
    if (playerMark !== state.currentTurn) {
      return false;
    }
    if (!Number.isInteger(position) || position < 0 || position >= BOARD_SIZE) {
      return false;
    }
    return state.board[position] === null;
  }

  /**
   * Applies a move and returns the new state.
   * Never mutates the received state: a new board array is always produced.
   * @param {GameState} state
   * @param {number} position
   * @param {Mark} playerMark
   * @returns {MoveResult}
   */
  static applyMove(state, position, playerMark) {
    if (state.status !== 'IN_PROGRESS') {
      return { valid: false, error: 'GAME_FINISHED' };
    }
    if (playerMark !== state.currentTurn) {
      return { valid: false, error: 'NOT_YOUR_TURN' };
    }
    if (!Number.isInteger(position) || position < 0 || position >= BOARD_SIZE) {
      return { valid: false, error: 'INVALID_MOVE' };
    }
    if (state.board[position] !== null) {
      return { valid: false, error: 'INVALID_MOVE' };
    }

    const nextBoard = state.board.slice();
    nextBoard[position] = playerMark;

    const winner = TicTacToeEngine.checkWinner(nextBoard);
    if (winner) {
      return {
        valid: true,
        newState: {
          board: nextBoard,
          currentTurn: state.currentTurn,
          status: 'FINISHED',
          result: `${winner}_WIN`,
        },
      };
    }

    if (TicTacToeEngine.isDraw(nextBoard)) {
      return {
        valid: true,
        newState: {
          board: nextBoard,
          currentTurn: state.currentTurn,
          status: 'FINISHED',
          result: 'DRAW',
        },
      };
    }

    return {
      valid: true,
      newState: {
        board: nextBoard,
        currentTurn: playerMark === 'X' ? 'O' : 'X',
        status: 'IN_PROGRESS',
        result: null,
      },
    };
  }

  /**
   * Determines the current turn.
   * @param {GameState} state
   * @returns {Mark}
   */
  static getCurrentTurn(state) {
    return state.currentTurn;
  }

  /**
   * Checks if there's a winner.
   * @param {Board} board
   * @returns {Mark} The winner's mark, or null.
   */
  static checkWinner(board) {
    for (const [a, b, c] of WINNING_LINES) {
      if (board[a] !== null && board[a] === board[b] && board[a] === board[c]) {
        return board[a];
      }
    }
    return null;
  }

  /**
   * Checks if the board is a draw.
   * A draw means the board is full and nobody won.
   * @param {Board} board
   * @returns {boolean}
   */
  static isDraw(board) {
    const full = board.every((cell) => cell !== null);
    return full && TicTacToeEngine.checkWinner(board) === null;
  }

  /**
   * Handles a forfeit (abandoned game).
   * The player who left loses and the opponent is granted the win, so the
   * caller can persist the correct winner without inspecting the board.
   * @param {GameState} state
   * @param {Mark} playerWhoLeft
   * @returns {GameState}
   */
  static forfeit(state, playerWhoLeft) {
    const winner = playerWhoLeft === 'X' ? 'O' : 'X';
    return {
      board: state.board.slice(),
      currentTurn: state.currentTurn,
      status: 'ABANDONED',
      result: 'ABANDON',
      winner,
    };
  }
}
