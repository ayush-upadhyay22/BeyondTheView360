/**
 * Makes an existing account an administrator (or removes the role with --revoke).
 *
 *   npm run admin:grant -- you@example.com
 *   npm run admin:grant -- you@example.com --revoke
 *   ADMIN_PASSWORD='…' npm run admin:grant -- you@example.com --create
 *
 * `--create` makes the account first if it does not exist (password from the ADMIN_PASSWORD
 * environment variable, never from the command line), on the Business plan without a trial.
 *
 * Admin is deliberately not something the website can hand out to the first person who types
 * the right email: it is granted here, with database access, once.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { createDb, loadEnvFiles, users } from '@btv/core';
import { hashPassword } from '../src/auth/password.js';

const here = dirname(fileURLToPath(import.meta.url));
loadEnvFiles(resolve(here, '..'));

const args = process.argv.slice(2);
const revoke = args.includes('--revoke');
const create = args.includes('--create');
const email = args
  .find((a) => !a.startsWith('--'))
  ?.trim()
  .toLowerCase();
if (!email) {
  console.error('Usage: npm run admin:grant -- <email> [--revoke | --create]');
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const { db, close } = createDb(url, { max: 1 });
try {
  if (create && !revoke) {
    const password = process.env.ADMIN_PASSWORD ?? '';
    if (password.length < 10) {
      console.error('Set ADMIN_PASSWORD (at least 10 characters) to create an account.');
      process.exit(1);
    }
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (existing) {
      console.info(`Account ${email} already exists; keeping its password.`);
    } else {
      await db.insert(users).values({
        email,
        passwordHash: await hashPassword(password),
        role: 'admin',
        plan: 'business',
        subscriptionStatus: 'active',
      });
      console.info(`✓ created ${email}`);
    }
  }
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
