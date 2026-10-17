import prisma from '../../db/prisma.js';
import { BOT_USER_ID, BOT_USERNAME } from '../../config/bot.js';

/**
 * Sentinel hash for the CPU account. It is not a valid bcrypt digest, so
 * `bcrypt.compare` can never match it and nobody can log in as the CPU.
 * @type {string}
 */
const BOT_PASSWORD_HASH = '!';

/**
 * Ensures the CPU account exists, creating it on first use.
 *
 * Implemented as an idempotent upsert so it is safe to call before every bot
 * game without racing on concurrent creations. `isBot` is re-asserted on update
 * to self-heal a row that was seeded without the flag.
 * @returns {Promise<{id: string, username: string, isBot: boolean}>} The CPU account.
 */
export const ensureBotUser = async () =>
  prisma.user.upsert({
    where: { id: BOT_USER_ID },
    update: { isBot: true },
    create: {
      id: BOT_USER_ID,
      username: BOT_USERNAME,
      passwordHash: BOT_PASSWORD_HASH,
      isBot: true,
    },
    select: { id: true, username: true, isBot: true },
  });
