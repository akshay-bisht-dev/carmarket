import nodemailer, { type Transporter } from 'nodemailer';
import * as webpush from 'web-push';
import { env } from '../config/env.js';
import { logger } from './logger.js';

/** Outbound channels. Each has a console driver for development and a production driver. */

export const outbox: Array<{ channel: string; to: string; text: string }> = []; // inspected by tests

export async function sendSms(to: string, text: string, opts: { otp?: string } = {}) {
  if (env.SMS_PROVIDER === 'msg91') {
    const res = await fetch('https://control.msg91.com/api/v5/otp', {
      method: 'POST',
      headers: { authkey: env.MSG91_AUTH_KEY ?? '', 'content-type': 'application/json' },
      body: JSON.stringify({ template_id: env.MSG91_OTP_TEMPLATE_ID, mobile: to.replace('+', ''), otp: opts.otp }),
    });
    if (!res.ok) throw new Error(`SMS provider error ${res.status}`);
    return;
  }
  outbox.push({ channel: 'SMS', to, text });
  logger.info({ to, text }, '[sms:console]');
}

export async function sendWhatsApp(to: string, text: string) {
  if (env.WHATSAPP_PROVIDER === 'meta') {
    const res = await fetch(`https://graph.facebook.com/v21.0/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: to.replace('+', ''), type: 'text', text: { body: text } }),
    });
    if (!res.ok) throw new Error(`WhatsApp provider error ${res.status}`);
    return;
  }
  outbox.push({ channel: 'WHATSAPP', to, text });
  logger.info({ to, text }, '[whatsapp:console]');
}

let transport: Transporter | null = null;
export async function sendEmail(to: string, subject: string, text: string, html?: string) {
  if (env.SMTP_URL) {
    transport ??= nodemailer.createTransport(env.SMTP_URL);
    await transport.sendMail({ from: env.MAIL_FROM, to, subject, text, html });
    return;
  }
  outbox.push({ channel: 'EMAIL', to, text: `${subject}\n${text}` });
  logger.info({ to, subject }, '[email:console]');
}

let vapidReady = false;
export async function sendPush(sub: { endpoint: string; p256dh: string; auth: string }, payload: object) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    outbox.push({ channel: 'PUSH', to: sub.endpoint, text: JSON.stringify(payload) });
    return;
  }
  if (!vapidReady) {
    webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
    vapidReady = true;
  }
  await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload));
}
