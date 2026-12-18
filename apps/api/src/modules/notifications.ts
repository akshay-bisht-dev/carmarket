import { z } from 'zod';
import type { NotificationChannel } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { moduleRouter, idParams, pageQuery, paginate, paged } from '../lib/route.js';
import { enqueue, registerJob } from '../lib/queue.js';
import { sendEmail, sendPush, sendSms, sendWhatsApp } from '../lib/messaging.js';
import { env } from '../config/env.js';

const r = moduleRouter('/notifications', 'Notifications');
export default r;

export interface NotifyInput {
  template: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  channels?: NotificationChannel[]; // IN_APP is always included
}

/** Store an in-app notification and queue delivery on other channels (respecting marketing consent). */
export async function notify(userId: string, n: NotifyInput) {
  const channels = new Set<NotificationChannel>(['IN_APP', ...(n.channels ?? [])]);
  const marketing = n.template.startsWith('marketing.');
  if (marketing) {
    const consents = await prisma.consent.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
    const latest = (purpose: string) => consents.find((c) => c.purpose === purpose)?.granted ?? false;
    if (!latest('MARKETING_EMAIL')) channels.delete('EMAIL');
    if (!latest('MARKETING_WHATSAPP')) channels.delete('WHATSAPP');
    if (!latest('MARKETING_SMS')) channels.delete('SMS');
  }
  for (const channel of channels) {
    const row = await prisma.notification.create({
      data: {
        userId,
        channel,
        template: n.template,
        title: n.title,
        body: n.body,
        data: (n.data ?? {}) as object,
        status: channel === 'IN_APP' ? 'SENT' : 'QUEUED',
        sentAt: channel === 'IN_APP' ? new Date() : null,
      },
    });
    if (channel !== 'IN_APP') await enqueue('notification.deliver', { id: row.id });
  }
}

registerJob('notification.deliver', async ({ id }: { id: string }) => {
  const n = await prisma.notification.findUnique({ where: { id }, include: { user: { include: { pushSubscriptions: true } } } });
  if (!n || n.status !== 'QUEUED') return;
  try {
    const link = typeof (n.data as Record<string, unknown>)?.url === 'string' ? `${env.PUBLIC_WEB_URL}${(n.data as Record<string, string>).url}` : '';
    const text = `${n.title}\n${n.body}${link ? `\n${link}` : ''}`;
    if (n.channel === 'SMS' && n.user.phone) await sendSms(n.user.phone, text);
    else if (n.channel === 'WHATSAPP' && n.user.phone) await sendWhatsApp(n.user.phone, text);
    else if (n.channel === 'EMAIL' && n.user.email) await sendEmail(n.user.email, n.title, text);
    else if (n.channel === 'PUSH') {
      for (const s of n.user.pushSubscriptions) {
        await sendPush(s, { title: n.title, body: n.body, url: (n.data as Record<string, unknown>)?.url ?? '/' }).catch(async (err: { statusCode?: number }) => {
          if (err.statusCode === 404 || err.statusCode === 410) await prisma.pushSubscription.delete({ where: { id: s.id } });
        });
      }
    } else {
      await prisma.notification.update({ where: { id }, data: { status: 'FAILED', error: 'No destination for channel' } });
      return;
    }
    await prisma.notification.update({ where: { id }, data: { status: 'SENT', sentAt: new Date() } });
  } catch (err) {
    await prisma.notification.update({ where: { id }, data: { status: 'FAILED', error: String(err).slice(0, 500) } });
    throw err;
  }
});

r.get('/', { summary: 'My in-app notifications', auth: 'required', query: pageQuery }, async ({ me, query }) => {
  const where = { userId: me.id, channel: 'IN_APP' as const };
  const [items, total, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, ...paginate(query) }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { ...where, readAt: null } }),
  ]);
  return { ...paged(items, total, query), unread };
});

r.post('/:id/read', { summary: 'Mark a notification read', auth: 'required', params: idParams }, async ({ me, params }) => {
  await prisma.notification.updateMany({ where: { id: params.id, userId: me.id }, data: { readAt: new Date() } });
});

r.post('/read-all', { summary: 'Mark all notifications read', auth: 'required' }, async ({ me }) => {
  await prisma.notification.updateMany({ where: { userId: me.id, readAt: null }, data: { readAt: new Date() } });
});

r.get('/push/public-key', { summary: 'VAPID public key for web push' }, () => ({ publicKey: env.VAPID_PUBLIC_KEY ?? null }));

r.post(
  '/push/subscribe',
  {
    summary: 'Register a web push subscription',
    auth: 'required',
    body: z.object({ endpoint: z.url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }),
  },
  async ({ me, body }) => {
    await prisma.pushSubscription.upsert({
      where: { endpoint: body.endpoint },
      update: { userId: me.id, p256dh: body.keys.p256dh, auth: body.keys.auth },
      create: { userId: me.id, endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth },
    });
    return { subscribed: true };
  },
);

r.post('/push/unsubscribe', { summary: 'Remove a web push subscription', auth: 'required', body: z.object({ endpoint: z.string() }) }, async ({ me, body }) => {
  await prisma.pushSubscription.deleteMany({ where: { endpoint: body.endpoint, userId: me.id } });
});
