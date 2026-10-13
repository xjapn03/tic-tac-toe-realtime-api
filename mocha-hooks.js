import prisma from './src/db/prisma.js';

/**
 * Mocha root hooks (loaded with `--require`).
 *
 * Prisma's query engine runs native threads. Mocha is invoked with `--exit`,
 * which force-quits Node right after the run; on Alpine (musl) that forced
 * teardown can segfault (exit code 139) even when every test passed. Closing
 * the engine cleanly first avoids the crash.
 */
export const mochaHooks = {
  /**
   * Disconnects Prisma after the whole suite so Node can exit cleanly.
   * @returns {Promise<void>}
   */
  afterAll: async () => {
    await prisma.$disconnect();
  },
};
