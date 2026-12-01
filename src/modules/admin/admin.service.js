import { ADMIN_ERROR_BUFFER_SIZE, ADMIN_RATE_WINDOW_MS } from '../../config/admin.js';
import * as usersService from '../users/users.service.js';
import * as gameService from '../games/game.service.js';

/**
 * In-memory metrics registry for the admin dashboard (T-18).
 *
 * Everything here is process-local and ephemeral on purpose: the panel is a
 * live view of a single backend instance, while long-term history stays in the
 * external stack (Prometheus/Loki/Grafana). No sensitive data is ever stored:
 * error entries only keep a method/url/status/code/message, never request
 * bodies, tokens or password hashes.
 */

/** Cumulative number of sockets ever opened since boot. @type {number} */
let totalConnections = 0;

/** Number of sockets currently open. @type {number} */
let currentConnections = 0;

/** Cumulative number of tracked domain events since boot. @type {number} */
let totalEvents = 0;

/** Timestamps (ms) of recent events, used to derive the per-minute rate. @type {Array<number>} */
let eventTimestamps = [];

/** Cumulative number of recorded errors (REST 5xx + socket `error:event`). @type {number} */
let totalErrors = 0;

/** Bounded ring buffer of the most recent errors, newest first. @type {Array<object>} */
let recentErrors = [];

/**
 * Truncates a string to a safe display length, so a huge message cannot bloat
 * the in-memory buffer.
 * @param {unknown} value - The raw value.
 * @param {number} max - The maximum length.
 * @returns {string|null} The truncated string, or null when empty.
 */
const truncate = (value, max = 200) => {
  if (value === undefined || value === null) {
    return null;
  }

  const text = String(value);

  return text.length > max ? `${text.slice(0, max)}…` : text;
};

/**
 * Records a tracked domain event (also feeds the per-minute rate).
 * @returns {void}
 */
export const recordEvent = () => {
  totalEvents += 1;
  eventTimestamps.push(Date.now());
};

/**
 * Records a new socket connection: bumps the cumulative total, opens a live
 * connection and counts as an event.
 * @returns {void}
 */
export const recordConnection = () => {
  totalConnections += 1;
  currentConnections += 1;
  recordEvent();
};

/**
 * Records a socket disconnection (never drops the live count below zero).
 * @returns {void}
 */
export const recordDisconnection = () => {
  currentConnections = Math.max(0, currentConnections - 1);
  recordEvent();
};

/**
 * Records an error in the bounded ring buffer and counts it as an event.
 * Only whitelisted, non-sensitive fields are kept.
 * @param {object} entry - The error descriptor.
 * @param {'rest'|'socket'} entry.source - Where the error came from.
 * @param {string} [entry.message] - Human readable message.
 * @param {number} [entry.status] - HTTP status (REST only).
 * @param {string} [entry.code] - Domain error code (socket only).
 * @param {string} [entry.method] - HTTP method (REST only).
 * @param {string} [entry.url] - Request URL (REST only).
 * @returns {void}
 */
export const recordError = ({ source, message, status, code, method, url } = {}) => {
  totalErrors += 1;

  const normalized = {
    at: Date.now(),
    source: source === 'rest' ? 'rest' : 'socket',
    status: typeof status === 'number' ? status : null,
    code: truncate(code, 60),
    method: truncate(method, 10),
    url: truncate(url, 200),
    message: truncate(message),
  };

  recentErrors = [normalized, ...recentErrors].slice(0, ADMIN_ERROR_BUFFER_SIZE);

  recordEvent();
};

/**
 * Returns a copy of the most recent errors (newest first).
 * @returns {Array<object>} The buffered errors.
 */
export const getRecentErrors = () => recentErrors.map((entry) => ({ ...entry }));

/**
 * Computes the events-per-minute rate over the sliding window, pruning stale
 * timestamps so memory stays bounded under sustained traffic.
 * @returns {number} The extrapolated events-per-minute rate.
 */
export const getEventRate = () => {
  const cutoff = Date.now() - ADMIN_RATE_WINDOW_MS;

  eventTimestamps = eventTimestamps.filter((timestamp) => timestamp >= cutoff);

  return Math.round((eventTimestamps.length * 60000) / ADMIN_RATE_WINDOW_MS);
};

/**
 * Builds the presence entry exposed to admins: user status plus the `isBot`
 * flag for the CPU (which is always listed first by the presence service).
 * @param {object} gameService - The game service (isUserInGame).
 * @returns {(user: {id: string, username: string, isBot?: boolean}) => object} The mapper.
 */
const toPresenceEntry = (gameService) => (user) => {
  const inGame = !user.isBot && Boolean(gameService.isUserInGame?.(user.id));

  return {
    id: user.id,
    username: user.username,
    status: inGame ? 'in_game' : 'online',
    ...(user.isBot ? { isBot: true } : {}),
  };
};

/**
 * Builds a full admin metrics snapshot.
 *
 * The presence and game services can be overridden for tests; by default the
 * real singletons are read, so the snapshot never duplicates in-memory state.
 * @param {object} [deps] - Optional dependency overrides.
 * @param {object} [deps.usersService] - The presence service.
 * @param {object} [deps.gameService] - The game service.
 * @returns {Promise<object>} The snapshot payload.
 */
export const getSnapshot = async (deps = {}) => {
  const users = deps.usersService ?? usersService;
  const games = deps.gameService ?? gameService;

  const online = await users.listOnline();
  const list = online.map(toPresenceEntry(games));

  const activeGames = games.listActiveGames ? games.listActiveGames() : [];
  const humans = list.filter((user) => !user.isBot);

  return {
    generatedAt: Date.now(),
    users: {
      online: humans.length,
      inGame: humans.filter((user) => user.status === 'in_game').length,
      bots: list.length - humans.length,
      list,
    },
    games: { active: activeGames.length, list: activeGames },
    connections: { current: currentConnections, total: totalConnections },
    events: { total: totalEvents, perMinute: getEventRate() },
    errors: { total: totalErrors, recent: getRecentErrors() },
  };
};

/**
 * Clears every collected metric. Only intended for tests.
 * @returns {void}
 */
export const clearMetrics = () => {
  totalConnections = 0;
  currentConnections = 0;
  totalEvents = 0;
  eventTimestamps = [];
  totalErrors = 0;
  recentErrors = [];
};
