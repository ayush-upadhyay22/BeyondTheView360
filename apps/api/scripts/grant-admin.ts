/**
 * Makes an existing account an administrator (or removes the role with --revoke).
 *
 *   npm run admin:grant -- you@example.com
 *   npm run admin:grant -- you@example.com --revoke
 *
 * Admin is deliberately not something the website can hand out to the first person who types
 * the right email: it is granted here, with database access, once.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { createDb, loadEnvFiles, users } from '@btv/core';

const here = dirname(fileURLToPath(import.meta.url));
loadEnvFiles(resolve(here, '..'));

const args = process.argv.slice(2);
const revoke = args.includes('--revoke');
const email = args
  .find((a) => !a.startsWith('--'))
  ?.trim()
  .toLowerCase();
if (!email) {
  console.error('Usage: npm run admin:grant -- <email> [--revoke]');
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const { db, close } = createDb(url, { max: 1 });
try {
  const [user] = await db
    .update(users)
    .set({ role: revoke ? 'user' : 'admin', updatedAt: new Date() })
    .where(eq(users.email, email))
    .returning({ email: users.email, role: users.role });
  if (!user) {
    console.error(`No account with the email ${email}. Sign up first, then run this again.`);
    process.exitCode = 1;
  } else {
    console.info(
      `✓ ${user.email} is now ${user.role === 'admin' ? 'an admin' : 'a regular user'}.`,
    );
  }
} finally {
  await close();
}
