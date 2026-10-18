/**
 * Database seed for local development.
 *
 * Creates two well-known accounts so the app can be exercised end to end:
 *   - `admin`  → recognised as administrator when it appears in `ADMIN_USERNAMES`.
 *   - `player` → a regular (non-admin) user for the normal flow.
 *
 * The administrator role is NOT stored on the row: it is derived server-side
 * from the `ADMIN_USERNAMES` allowlist (`src/config/admin.js`). For `admin` to
 * reach `/admin` and `GET /api/admin/stats`, the running backend must have
 * `ADMIN_USERNAMES` containing `admin` (see `.env.example`).
 *
 * ⚠️ These are LOCAL development credentials only. Never reuse them in
 * production and never run this seed against a production database.
 *
 * Run with: `npm run seed` (or `npx prisma db seed`).
 */
import prisma from '../src/db/prisma.js';
import { hashPassword } from '../src/modules/auth/token.util.js';

/**
 * The accounts created by this seed. Passwords are plain here on purpose: this
 * is a local-only seed and the credentials are meant to be shared with the team.
 * @type {ReadonlyArray<{username: string, password: string, role: string}>}
 */
const SEED_ACCOUNTS = Object.freeze([
  { username: 'admin', password: 'Admin123!', role: 'administrador' },
  { username: 'player', password: 'Player123!', role: 'usuario normal' },
]);

/**
 * Creates or refreshes a single account, keeping its password in sync.
 * @param {{username: string, password: string}} account - The account to upsert.
 * @returns {Promise<{id: string, username: string}>} The persisted user.
 */
const upsertAccount = async ({ username, password }) => {
  const passwordHash = await hashPassword(password);

  return prisma.user.upsert({
    where: { username },
    update: { passwordHash },
    create: { username, passwordHash },
    select: { id: true, username: true },
  });
};

const main = async () => {
  const adminUsernames = (process.env.ADMIN_USERNAMES ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  console.log('Sembrando cuentas de desarrollo…\n');

  for (const account of SEED_ACCOUNTS) {
    const user = await upsertAccount(account);
    console.log(`  ✓ ${account.role.padEnd(13)} → ${user.username.padEnd(8)} / ${account.password}   (id: ${user.id})`);
  }

  console.log('');

  if (adminUsernames.includes('admin')) {
    console.log('✔ `admin` está en ADMIN_USERNAMES: el panel `/admin` será accesible.');
  } else {
    console.warn(
      '⚠ `admin` NO está en ADMIN_USERNAMES: el usuario existirá pero NO verá el panel.\n' +
        '  Añade `ADMIN_USERNAMES=admin` al `.env` del backend y reinícialo.',
    );
  }

  console.log('\nCredenciales locales:\n  admin  → Admin123!\n  player → Player123!');
};

main()
  .catch((error) => {
    console.error('El seed falló:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
