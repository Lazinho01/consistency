import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;
  const vapidPublic = process.env.VITE_VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  const vapidSubject = process.env.VAPID_SUBJECT || 'mailto:consistency@example.com';

  if (!supabaseUrl || !supabaseKey || !vapidPublic || !vapidPrivate) {
    return res.status(500).json({ ok: false, error: 'Push environment variables missing' });
  }

  const authHeader = typeof req.headers?.authorization === 'string' ? req.headers.authorization : '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ ok: false, error: 'Missing user session token' });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  try {
    const subsRes = await fetch(
      `${supabaseUrl.replace(/\/$/, '')}/rest/v1/push_subscriptions?select=endpoint,p256dh,auth`,
      {
        headers: {
          apikey: supabaseKey,
          Authorization: authHeader,
        },
      }
    );

    const subs = await subsRes.json().catch(() => null);
    if (!subsRes.ok || !Array.isArray(subs) || subs.length === 0) {
      return res.status(400).json({
        ok: false,
        error: 'Nema aktivne push pretplate na ovom uređaju. Prvo uključi notifikacije.',
      });
    }

    const payload = JSON.stringify({
      title: 'Consistency — Podsetnik radi!',
      body: 'Notifikacije za lekove i suplemente su aktivne na ovom telefonu.',
      url: '/',
      tag: 'consistency-test',
    });

    let sent = 0;
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload
        );
        sent += 1;
      } catch {
        // Ignore stale device endpoints during test
      }
    }

    if (sent === 0) {
      return res.status(400).json({
        ok: false,
        error: 'Slanje nije uspelo. Isključi pa ponovo uključi notifikacije na ovom telefonu.',
      });
    }

    return res.status(200).json({ ok: true, sent });
  } catch {
    return res.status(500).json({ ok: false, error: 'Internal server error' });
  }
}
