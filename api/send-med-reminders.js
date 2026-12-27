import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

const TIMING_LABELS = {
  before_meal: 'Pre jela',
  with_meal: 'Uz jelo',
  after_meal: 'Posle jela',
  anytime: '',
};

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;
  const vapidPublic = process.env.VITE_VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  const vapidSubject = process.env.VAPID_SUBJECT || 'mailto:consistency@example.com';
  const cronSecret = process.env.CRON_SECRET;

  if (!supabaseUrl || !supabaseKey || !vapidPublic || !vapidPrivate || !cronSecret) {
    return res.status(500).json({ ok: false, error: 'Push/Supabase environment variables missing' });
  }

  const authHeader = typeof req.headers?.authorization === 'string' ? req.headers.authorization : '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const querySecret = typeof req.query?.secret === 'string' ? req.query.secret.trim() : '';
  const providedSecret = bearer || querySecret;

  if (!providedSecret || providedSecret !== cronSecret) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const baseUrl = supabaseUrl.replace(/\/$/, '');

  try {
    const rpcRes = await fetch(`${baseUrl}/rest/v1/rpc/get_due_medication_reminders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      body: JSON.stringify({ p_secret: cronSecret }),
    });

    const items = await rpcRes.json().catch(() => null);
    if (!rpcRes.ok || !Array.isArray(items)) {
      return res.status(500).json({
        ok: false,
        error: items?.message || 'Failed to fetch due reminders',
      });
    }

    let sent = 0;
    let failed = 0;

    for (const item of items) {
      const parts = [];
      if (item.dosage) parts.push(item.dosage);
      const timing = TIMING_LABELS[item.intake_timing];
      if (timing) parts.push(timing);
      if (
        typeof item.stock_count === 'number' &&
        item.stock_count <= (item.low_stock_threshold ?? 5)
      ) {
        parts.push(`Zalihe: još ${item.stock_count}`);
      }

      const payload = JSON.stringify({
        title: `Podsetnik: ${item.name} (${item.scheduled_time})`,
        body: parts.length > 0 ? parts.join(' · ') : 'Vreme je da popiješ terapiju.',
        url: '/',
        tag: `med-${item.medication_id}-${item.scheduled_time}`,
      });

      try {
        await webpush.sendNotification(
          {
            endpoint: item.endpoint,
            keys: { p256dh: item.p256dh, auth: item.auth },
          },
          payload
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        const statusCode = err && typeof err === 'object' ? err.statusCode : null;
        if (statusCode === 404 || statusCode === 410) {
          await fetch(`${baseUrl}/rest/v1/rpc/delete_expired_push_subscription`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: supabaseKey,
              Authorization: `Bearer ${supabaseKey}`,
            },
            body: JSON.stringify({ p_secret: cronSecret, p_endpoint: item.endpoint }),
          }).catch(() => undefined);
        }
      }
    }

    return res.status(200).json({ ok: true, total: items.length, sent, failed });
  } catch {
    return res.status(500).json({ ok: false, error: 'Internal server error' });
  }
}
