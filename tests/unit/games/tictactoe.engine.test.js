import assert from 'assert';
import { TicTacToeEngine } from '../../../src/modules/games/tictactoe.engine.js';

const { createInitialState, isValidMove, applyMove, checkWinner, isDraw, forfeit } = TicTacToeEngine;

/**
 * Builds a board from a compact string where '.' means empty.
 * Example: 'XXX.OO...' -> ['X','X','X',null,'O','O',null,null,null].
 * @param {string} pattern - A 9-character pattern using '.', 'X' and 'O'.
 * @returns {Array<'X'|'O'|null>} The board array.
 */
const board = (pattern) => pattern.split('').map((cell) => (cell === '.' ? null : cell));

describe('TicTacToeEngine', () => {
  describe('createInitialState', () => {
    it('should return an empty board with X playing first', () => {
      // Act
      const state = createInitialState();

      // Assert
      assert.deepEqual(state.board, Array(9).fill(null));
      assert.equal(state.currentTurn, 'X');
      assert.equal(state.status, 'IN_PROGRESS');
      assert.equal(state.result, null);
    });

    it('should return a fresh board on every call (no shared state)', () => {
      // Act
      const first = createInitialState();
      const second = createInitialState();

      // Assert
      assert.notEqual(first.board, second.board);
      first.board[0] = 'X';
      assert.equal(second.board[0], null);
    });
  });

  describe('isValidMove', () => {
    it('should return false if position is out of bounds', () => {
      // Arrange
      const state = createInitialState();

      // Assert
      assert.equal(isValidMove(state, -1, 'X'), false);
      assert.equal(isValidMove(state, 9, 'X'), false);
    });

    it('should return false if cell is already occupied', () => {
      // Arrange
      const state = createInitialState();
      state.board[0] = 'X';

      // Assert
      assert.equal(isValidMove(state, 0, 'O'), false);
    });

    it('should return false when it is not the player turn', () => {
      // Arrange
      const state = createInitialState();

      // Assert
      assert.equal(isValidMove(state, 0, 'O'), false);
      assert.equal(isValidMove(state, 0, 'X'), true);
    });

    it('should return false when the game is already finished', () => {
      // Arrange
      const finished = { ...createInitialState(), status: 'FINISHED' };

      // Assert
      assert.equal(isValidMove(finished, 0, 'X'), false);
    });
  });

  describe('applyMove', () => {
    it('should place the mark and swap turns without mutating the input', () => {
      // Arrange
      const state = createInitialState();

      // Act
      const result = applyMove(state, 0, 'X');

      // Assert
      assert.equal(result.valid, true);
      assert.equal(result.newState.board[0], 'X');
      assert.equal(result.newState.currentTurn, 'O');
      assert.equal(result.newState.status, 'IN_PROGRESS');
      // The original state is untouched (pure functions).
      assert.equal(state.board[0], null);
      assert.equal(state.currentTurn, 'X');
    });

    it('should reject an invalid move with a reason', () => {
      // Arrange
      const state = createInitialState();

      // Act
      const result = applyMove(state, 0, 'O');

      // Assert
      assert.equal(result.valid, false);
      assert.equal(result.error, 'NOT_YOUR_TURN');
      assert.equal(result.newState, undefined);
    });

    it('should mark the game as FINISHED with X_WIN when a row is completed', () => {
      // Arrange
      const state = { board: board('XX.OO....'), currentTurn: 'X', status: 'IN_PROGRESS', result: null };

      // Act
      const { newState } = applyMove(state, 2, 'X');

      // Assert
      assert.equal(newState.status, 'FINISHED');
      assert.equal(newState.result, 'X_WIN');
    });

    it('should mark the game as FINISHED with DRAW when the board fills up', () => {
      // Arrange
      const state = {
        board: board('XOXXOOOX.'),
        currentTurn: 'X',
        status: 'IN_PROGRESS',
        result: null,
      };

      // Act
      const { newState } = applyMove(state, 8, 'X');

      // Assert
      assert.equal(newState.status, 'FINISHED');
      assert.equal(newState.result, 'DRAW');
    });
  });

  describe('checkWinner', () => {
    const winningBoards = [
      ['XXX.OO...', 'X', 'top row'],
      ['OOO.XX...', 'O', 'top row for O'],
      ['...XXX...', 'X', 'middle row'],
      ['X...X...X', 'X', 'first column'],
      ['..O..O..O', 'O', 'third column'],
      ['X...X...X', 'X', 'main diagonal'],
      ['..X.X.X..', 'X', 'anti diagonal'],
    ];

    winningBoards.forEach(([pattern, expected, label]) => {
      it('should detect a winner on the ' + label + ' (' + pattern + ')', () => {
        // Act / Assert
        assert.equal(checkWinner(board(pattern)), expected);
      });
    });

    it('should return null when there is no winner', () => {
      // Assert
      assert.equal(checkWinner(board('XOXXOOOXX')), null);
      assert.equal(checkWinner(board('.........')), null);
    });
  });

  describe('isDraw', () => {
    it('should return true when the board is full and no winner', () => {
      // Assert
      assert.equal(isDraw(board('XOXXOOOXX')), true);
    });

    it('should return false when the board is full but has a winner', () => {
      // Assert
      assert.equal(isDraw(board('XXXOOOXXX')), false);
    });

    it('should return false when the board is not full', () => {
      // Assert
      assert.equal(isDraw(board('XX.OO....')), false);
    });
  });

  describe('forfeit', () => {
    it('should grant the win to the opponent when X leaves', () => {
      // Arrange
      const state = createInitialState();

      // Act
      const result = forfeit(state, 'X');

      // Assert
      assert.equal(result.status, 'ABANDONED');
      assert.equal(result.result, 'ABANDON');
      assert.equal(result.winner, 'O');
    });

    it('should grant the win to the opponent when O leaves', () => {
      // Act
      const result = forfeit(createInitialState(), 'O');

      // Assert
      assert.equal(result.status, 'ABANDONED');
      assert.equal(result.winner, 'X');
    });
  });

  describe('full game simulation', () => {
    it('should finish with X winning after sequential valid moves', () => {
      // Arrange
      let state = createInitialState();
      const moves = [
        [0, 'X'], [3, 'O'], [1, 'X'], [4, 'O'], [2, 'X']
      ];

      // Act
      moves.forEach(([position, mark]) => {
        const result = applyMove(state, position, mark);
        assert.equal(result.valid, true);
        state = result.newState;
      });

      // Assert
      assert.equal(state.status, 'FINISHED');
      assert.equal(state.result, 'X_WIN');
      assert.equal(checkWinner(state.board), 'X');
    });
  });
});
