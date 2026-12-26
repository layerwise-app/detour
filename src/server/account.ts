import { eq } from 'drizzle-orm';
import { config } from '~/config';
import { emailDay, user } from '~/db/schema';
import { AppError, type Ctx } from './context';
import { takeEmail } from './mail';
import { claimSlot } from './places';
import { hashToken } from './tokens';

export type CodeState = 'sent' | 'wait' | 'limit' | 'failed' | 'confirmed';

/**
 * Confirmation and reset codes. Both count toward the 60 emails a day, and 1
 * address gets at most 1 code a minute. A reset answers the same way whether
 * the address has an account or not.
 */
export async function sendCode(ctx: Ctx, input: { type: 'confirm' } | { type: 'reset'; email: string }): Promise<{ state: CodeState }> {
  if (input.type === 'confirm') {
    if (!ctx.user) throw new AppError('signin', 'Sign in first.');
    if (ctx.user.emailVerified) return { state: 'confirmed' };
    if (!(await claimSlot(ctx, `code:${await hashToken(ctx.user.email)}`, 60000, ctx.now))) return { state: 'wait' };
    if (!(await takeEmail(ctx))) return { state: 'limit' };
    return { state: (await ctx.sendCode(ctx.user.email, 'email-verification')).ok ? 'sent' : 'failed' };
  }
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError('invalid', 'That email address does not look right.');
  if (!(await claimSlot(ctx, `code:${await hashToken(email)}`, 60000, ctx.now))) return { state: 'wait' };
  const [known] = await ctx.db.select({ id: user.id }).from(user).where(eq(user.email, email));
  const [today] = await ctx.db.select().from(emailDay).where(eq(emailDay.day, new Date(ctx.now).toISOString().slice(0, 10)));
  if ((today?.count ?? 0) >= config.limits.emailsPerDay || (known && !(await takeEmail(ctx)))) return { state: 'limit' };
  if (known) await ctx.sendCode(email, 'forget-password');
  return { state: 'sent' };
}
