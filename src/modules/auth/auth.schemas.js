/**
 * Validation rules for authentication payloads.
 * Implemented as plain functions (no external validation library) to keep the
 * dependency surface minimal while the contract is still evolving.
 */
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;
export const USERNAME_PATTERN = /^[A-Za-z0-9_]+$/;
export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 72;

/**
 * Result of validating an authentication payload.
 * @typedef {object} AuthValidationResult
 * @property {boolean} valid - True when the payload satisfies the rules.
 * @property {string|null} error - Human readable message when invalid.
 * @property {{username: string, password: string}|null} value - Normalized values when valid.
 */

/**
 * Validates the username rules shared by register and login.
 * @param {unknown} username - The raw username value from the request body.
 * @returns {string|null} Error message, or null when the username is acceptable.
 */
export const validateUsername = (username) => {
  if (typeof username !== 'string' || username.trim().length === 0) {
    return 'Username is required';
  }

  const value = username.trim();

  if (value.length < USERNAME_MIN_LENGTH || value.length > USERNAME_MAX_LENGTH) {
    return `Username must be between ${USERNAME_MIN_LENGTH} and ${USERNAME_MAX_LENGTH} characters`;
  }

  if (!USERNAME_PATTERN.test(value)) {
    return 'Username may only contain letters, numbers and underscores';
  }

  return null;
};

/**
 * Validates the password rules for registration.
 * @param {unknown} password - The raw password value from the request body.
 * @returns {string|null} Error message, or null when the password is acceptable.
 */
const validateRegistrationPassword = (password) => {
  if (typeof password !== 'string' || password.length === 0) {
    return 'Password is required';
  }

  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
  }

  // bcrypt only hashes the first 72 bytes, longer secrets would be silently truncated.
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Password must be at most ${PASSWORD_MAX_LENGTH} characters`;
  }

  return null;
};

/**
 * Validates a registration payload: { username, password }.
 * @param {object} [payload] - The request body.
 * @returns {AuthValidationResult} The validation result.
 */
export const validateRegisterPayload = (payload = {}) => {
  const { username, password } = payload ?? {};

  const usernameError = validateUsername(username);
  if (usernameError) {
    return { valid: false, error: usernameError, value: null };
  }

  const passwordError = validateRegistrationPassword(password);
  if (passwordError) {
    return { valid: false, error: passwordError, value: null };
  }

  return {
    valid: true,
    error: null,
    value: { username: username.trim(), password },
  };
};

/**
 * Validates a login payload: { username, password }.
 * Only presence is enforced here; wrong credentials are rejected with 401 by
 * the service so that registered users are never locked out by new rules.
 * @param {object} [payload] - The request body.
 * @returns {AuthValidationResult} The validation result.
 */
export const validateLoginPayload = (payload = {}) => {
  const { username, password } = payload ?? {};

  if (typeof username !== 'string' || username.trim().length === 0) {
    return { valid: false, error: 'Username is required', value: null };
  }

  if (typeof password !== 'string' || password.length === 0) {
    return { valid: false, error: 'Password is required', value: null };
  }

  return {
    valid: true,
    error: null,
    value: { username: username.trim(), password },
  };
};
