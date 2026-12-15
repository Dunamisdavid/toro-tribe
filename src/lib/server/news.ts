import 'server-only';
import { z } from 'zod';
import { db } from './db';
import { notFound } from './errors';
import type { Viewer } from './session';

/* News read status and The Weekly Aspiration newsletter. */

/** Which posts the member has read, and whether they're subscribed. Signed-out visitors get { member: false }. */
export async function newsState(viewer: Viewer | null) {
  if (!viewer) return { member: false as const, read: [] as string[], subscribed: false };
  const [reads, sub] = await Promise.all([
    db.newsRead.findMany({ where: { userId: viewer.id }, select: { postId: true } }),
    db.newsletterSubscriber.findUnique({ where: { userId: viewer.id }, select: { id: true } }),
  ]);
  return { member: true as const, read: reads.map((r) => r.postId), subscribed: !!sub };
}

export async function markRead(viewer: Viewer, postId: string) {
  if (!(await db.newsPost.findUnique({ where: { id: postId }, select: { id: true } }))) throw notFound('Update not found.');
  await db.newsRead.upsert({ where: { userId_postId: { userId: viewer.id, postId } }, create: { userId: viewer.id, postId }, update: {} });
  return { ok: true };
}

const email = z.object({ email: z.email('enter a valid email').max(200).transform((e) => e.trim().toLowerCase()) });

/** Subscribes an email. Signed-in members are linked to it; subscribing twice is fine. */
export async function subscribe(viewer: Viewer | null, raw: unknown) {
  const { email: addr } = email.parse(raw);
  const existing = await db.newsletterSubscriber.findUnique({ where: { email: addr } });
  if (existing) {
    // link a signed-in member to an address they already used, unless it belongs to someone else
    if (viewer && !existing.userId && !(await db.newsletterSubscriber.findUnique({ where: { userId: viewer.id } })))
      await db.newsletterSubscriber.update({ where: { email: addr }, data: { userId: viewer.id } });
  } else {
    const taken = viewer ? await db.newsletterSubscriber.findUnique({ where: { userId: viewer.id } }) : null;
    await db.newsletterSubscriber.create({ data: { email: addr, userId: viewer && !taken ? viewer.id : null } });
  }
  return { subscribed: true };
}