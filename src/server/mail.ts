import { sql } from 'drizzle-orm';
import { config } from '~/config';
import { emailDay } from '~/db/schema';
import type { Ctx } from './context';

/** Takes 1 of today's emails, or returns false when they are used up. */
export async function takeEmail(ctx: Pick<Ctx, 'db' | 'now'>): Promise<boolean> {
  const day = new Date(ctx.now).toISOString().slice(0, 10);
  const rows = await ctx.db
    .insert(emailDay)
    .values({ day, count: 1 })
    .onConflictDoUpdate({
      target: emailDay.day,
      set: { count: sql`${emailDay.count} + 1` },
      setWhere: sql`${emailDay.count} < ${config.limits.emailsPerDay}`
    })
    .returning({ count: emailDay.count });
  return rows.length > 0;
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function inviteEmail(p: { trip: string; from: string; to: string; when: string; link: string; until: string }) {
  const { colors } = config;
  const e = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, escapeHtml(v)])) as typeof p;
  const hello = p.to ? `Hi ${p.to},` : 'Hi,';
  return {
    subject: `${p.from} wants you on "${p.trip}"`,
    text: `${hello}\n\n${p.from} is planning "${p.trip}"${p.when ? ` (${p.when})` : ''} and wants you to help fill it in: add places, vote, and put your 1 star on the thing you will not give up.\n\nJoin the trip: ${p.link}\n\nThe link works once and expires on ${p.until}. If you were not expecting this, you can ignore it.\n`,
    html: `<div style="background:${colors.paper};color:${colors.ink};font-family:'Archivo Narrow','Arial Narrow',Arial,sans-serif;font-size:17px;line-height:1.5;max-width:520px;margin:0 auto;padding:24px 20px">
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-top:6px solid ${colors.route}"><tr><td style="padding:18px 0 0">
<p style="margin:0 0 18px;font-weight:700">${escapeHtml(config.name)}</p>
<h1 style="font-size:30px;line-height:1.1;margin:0 0 16px">${e.from} wants you on &ldquo;${e.trip}&rdquo;</h1>
${e.when ? `<p style="margin:0 0 12px">${e.when}</p>` : ''}
<p style="margin:0 0 22px">${escapeHtml(hello)} help fill in the trip: add places, vote, and put your 1 star on the thing you will not give up.</p>
<p style="margin:0 0 22px"><a href="${e.link}" style="display:inline-block;background:${colors.route};color:#ffffff;font-weight:700;text-decoration:none;padding:13px 20px">Join the trip</a></p>
<p style="margin:0;color:${colors.inkSoft};font-size:15px">The link works once and expires on ${e.until}. If you were not expecting this, you can ignore it.</p>
</td></tr></table></div>`
  };
}
