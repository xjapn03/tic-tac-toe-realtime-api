/**
 * Error carrying an HTTP status code.
 * Domain and validation layers throw it so the global error handler can
 * translate failures into proper REST responses instead of a generic 500.
 */
export class HttpError extends Error {
  /**
   * @param {number} status - The HTTP status code to respond with.
   * @param {string} message - Human readable message, safe to expose to clients.
   */
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}
