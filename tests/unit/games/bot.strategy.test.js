import assert from 'assert';
import { chooseMove } from '../../../src/modules/games/bot.strategy.js';

/**
 * Builds a board from a compact string where '.' means empty.
 * Example: 'XXX.OO...' -> ['X','X','X',null,'O','O',null,null,null].
 * @param {string} pattern - A 9-character pattern using '.', 'X' and 'O'.
 * @returns {Array<'X'|'O'|null>} The board array.
 */
const board = (pattern) => pattern.split('').map((cell) => (cell === '.' ? null : cell));

// Deterministic options: no random branch, so the tactical/preferred paths are
// exercised in isolation.
const deterministic = { mistakeChance: 0 };

describe('bot.strategy chooseMove', () => {
  describe('tactics', () => {
    it('takes an immediate winning move', () => {
      // X at 0 and 1 already: cell 2 completes the top row.
      const result = chooseMove(board('XX.OO....'), 'X', deterministic);

      assert.equal(result, 2);
    });

    it('prefers winning over blocking when both are available', () => {
      // X can win at 5 (column 2,5,8) even though O threatens 2.
      const result = chooseMove(board('OO.XX....'), 'X', deterministic);

      assert.equal(result, 5);
    });

    it('blocks the opponent immediate winning move', () => {
      // X cannot win this turn; O threatens 2 (top row) so X must block it.
      const result = chooseMove(board('OO.X.....'), 'X', deterministic);

      assert.equal(result, 2);
    });

    it('never returns an occupied cell', () => {
      // Arrange
      const current = board('XOX..OXO.');

      // Act
      const result = chooseMove(current, 'X', deterministic);

      // Assert
      assert.equal(current[result], null);
    });
  });

  describe('positional preference', () => {
    it('takes the center on an empty board', () => {
      assert.equal(chooseMove(board('.........'), 'O', deterministic), 4);
    });

    it('falls back to a corner when the center is taken', () => {
      // Center is X, so the first preferred free cell is corner 0.
      assert.equal(chooseMove(board('....X....'), 'O', deterministic), 0);
    });
  });

  describe('randomness', () => {
    it('plays a random legal cell when the mistake roll succeeds', () => {
      // rng() = 0 passes the mistakeChance check and picks the first empty cell.
      const result = chooseMove(board('.........'), 'O', {
        rng: () => 0,
        mistakeChance: 1,
      });

      assert.equal(result, 0);
    });

    it('follows the preferred move when the mistake roll fails', () => {
      // rng() = 0.99 is above the default mistakeChance, so no mistake is played.
      const result = chooseMove(board('.........'), 'O', { rng: () => 0.99 });

      assert.equal(result, 4);
    });
  });

  it('returns null when the board is full', () => {
    assert.equal(chooseMove(board('XOXXOOOXX'), 'O', deterministic), null);
  });
});
