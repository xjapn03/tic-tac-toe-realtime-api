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
 * @property {'X_WIN'|'O_WIN'|'DRAW'|null} result
 */

/**
 * @typedef {object} MoveResult
 * @property {boolean} valid - If the move was valid.
 * @property {string} [error] - Error message if invalid.
 * @property {GameState} [newState] - The new state if valid.
 */

export class TicTacToeEngine {
  /**
   * Creates the initial game state.
   * @returns {GameState}
   */
  static createInitialState() {
    throw new Error('Not implemented');
  }

  /**
   * Checks if a move is valid.
   * @param {GameState} state
   * @param {number} position
   * @param {Mark} playerMark
   * @returns {boolean}
   */
  static isValidMove(state, position, playerMark) {
    throw new Error('Not implemented');
  }

  /**
   * Applies a move and returns the new state.
   * @param {GameState} state
   * @param {number} position
   * @param {Mark} playerMark
   * @returns {MoveResult}
   */
  static applyMove(state, position, playerMark) {
    throw new Error('Not implemented');
  }

  /**
   * Determines the current turn.
   * @param {GameState} state
   * @returns {Mark}
   */
  static getCurrentTurn(state) {
    throw new Error('Not implemented');
  }

  /**
   * Checks if there's a winner.
   * @param {Board} board
   * @returns {Mark} The winner's mark, or null.
   */
  static checkWinner(board) {
    throw new Error('Not implemented');
  }

  /**
   * Checks if the board is a draw.
   * @param {Board} board
   * @returns {boolean}
   */
  static isDraw(board) {
    throw new Error('Not implemented');
  }

  /**
   * Handles a forfeit (abandoned game).
   * @param {GameState} state
   * @param {Mark} playerWhoLeft
   * @returns {GameState}
   */
  static forfeit(state, playerWhoLeft) {
    throw new Error('Not implemented');
  }
}
