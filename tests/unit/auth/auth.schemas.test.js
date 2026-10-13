import assert from 'assert';
import {
  validateRegisterPayload,
  validateLoginPayload,
} from '../../../src/modules/auth/auth.schemas.js';

describe('auth.schemas', () => {
  describe('validateRegisterPayload', () => {
    it('should accept a valid payload and trim the username', () => {
      // Arrange
      const payload = { username: '  playerX  ', password: 'secretpassword' };

      // Act
      const result = validateRegisterPayload(payload);

      // Assert
      assert.equal(result.valid, true);
      assert.equal(result.error, null);
      assert.deepEqual(result.value, {
        username: 'playerX',
        password: 'secretpassword',
      });
    });

    it('should reject a payload without username', () => {
      // Arrange
      const payload = { password: 'secretpassword' };

      // Act
      const result = validateRegisterPayload(payload);

      // Assert
      assert.equal(result.valid, false);
      assert.equal(result.error, 'Username is required');
      assert.equal(result.value, null);
    });

    it('should reject a non-string username', () => {
      // Arrange
      const payload = { username: 42, password: 'secretpassword' };

      // Act
      const result = validateRegisterPayload(payload);

      // Assert
      assert.equal(result.valid, false);
      assert.equal(result.error, 'Username is required');
    });

    it('should reject a username shorter than 3 characters', () => {
      // Arrange
      const payload = { username: 'ab', password: 'secretpassword' };

      // Act
      const result = validateRegisterPayload(payload);

      // Assert
      assert.equal(result.valid, false);
      assert.match(result.error, /between 3 and 20 characters/);
    });

    it('should reject a username longer than 20 characters', () => {
      // Arrange
      const payload = { username: 'a'.repeat(21), password: 'secretpassword' };

      // Act
      const result = validateRegisterPayload(payload);

      // Assert
      assert.equal(result.valid, false);
      assert.match(result.error, /between 3 and 20 characters/);
    });

    it('should reject a username with invalid characters', () => {
      // Arrange
      const payload = { username: 'player X!', password: 'secretpassword' };

      // Act
      const result = validateRegisterPayload(payload);

      // Assert
      assert.equal(result.valid, false);
      assert.match(result.error, /letters, numbers and underscores/);
    });

    it('should reject a payload without password', () => {
      // Arrange
      const payload = { username: 'playerX' };

      // Act
      const result = validateRegisterPayload(payload);

      // Assert
      assert.equal(result.valid, false);
      assert.equal(result.error, 'Password is required');
    });

    it('should reject a password shorter than 6 characters', () => {
      // Arrange
      const payload = { username: 'playerX', password: '12345' };

      // Act
      const result = validateRegisterPayload(payload);

      // Assert
      assert.equal(result.valid, false);
      assert.equal(result.error, 'Password must be at least 6 characters');
    });

    it('should reject a password longer than 72 characters', () => {
      // Arrange
      const payload = { username: 'playerX', password: 'a'.repeat(73) };

      // Act
      const result = validateRegisterPayload(payload);

      // Assert
      assert.equal(result.valid, false);
      assert.equal(result.error, 'Password must be at most 72 characters');
    });
  });

  describe('validateLoginPayload', () => {
    it('should accept non-empty credentials without extra rules', () => {
      // Arrange
      const payload = { username: 'p', password: '1' };

      // Act
      const result = validateLoginPayload(payload);

      // Assert
      assert.equal(result.valid, true);
      assert.deepEqual(result.value, { username: 'p', password: '1' });
    });

    it('should reject an empty username', () => {
      // Arrange
      const payload = { username: '   ', password: 'secretpassword' };

      // Act
      const result = validateLoginPayload(payload);

      // Assert
      assert.equal(result.valid, false);
      assert.equal(result.error, 'Username is required');
    });

    it('should reject an empty password', () => {
      // Arrange
      const payload = { username: 'playerX', password: '' };

      // Act
      const result = validateLoginPayload(payload);

      // Assert
      assert.equal(result.valid, false);
      assert.equal(result.error, 'Password is required');
    });

    it('should reject a missing body', () => {
      // Act
      const result = validateLoginPayload(undefined);

      // Assert
      assert.equal(result.valid, false);
      assert.equal(result.error, 'Username is required');
    });
  });
});
