import { PrismaClient } from '@prisma/client';

/**
 * Singleton instance of PrismaClient.
 * Centralizes the database connection pool.
 * @type {PrismaClient}
 */
const prisma = new PrismaClient();

export default prisma;
