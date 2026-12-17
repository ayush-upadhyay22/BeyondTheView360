import { eq } from 'drizzle-orm';
import { users, type Database } from '@btv/core';
import { hashPassword } from './password.js';

export const MIN_ADMIN_PASSWORD_LENGTH = 10;

/**
 * Makes sure an admin account exists: creates it (Business plan, no trial) when missing, or
 * promotes the existing account. An existing account keeps its password.
 * Returns what happened, for logging. Never logs or returns the password.
 */
export async function ensureAdminAccount(
  db: Database,
  emailInput: string,
  password: string,
): Promise<'created' | 'promoted' | 'unchanged'> {
  const email = emailInput.trim().toLowerCase();
  if (password.length < MIN_ADMIN_PASSWORD_LENGTH) {
    throw new Error(`The admin password must be at least ${MIN_ADMIN_PASSWORD_LENGTH} characters.`);
  }
  const [existing] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (!existing) {
    await db
      .insert(users)
      .values({
        email,
        passwordHash: await hashPassword(password),
        role: 'admin',
        plan: 'business',
        subscriptionStatus: 'active',
      })
      .onConflictDoNothing();
    return 'created';
  }
  if (existing.role === 'admin') return 'unchanged';
  await db
    .update(users)
    .set({ role: 'admin', updatedAt: new Date() })
    .where(eq(users.id, existing.id));
  return 'promoted';
}
