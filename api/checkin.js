export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({ ok: false, error: 'Supabase environment variables missing' });
  }

  const queryToken = typeof req.query?.token === 'string' ? req.query.token : '';
  const bodyToken = typeof req.body?.token === 'string' ? req.body.token : '';
  const token = (queryToken || bodyToken).trim();

  const queryGym = typeof req.query?.gym === 'string' ? req.query.gym : '';
  const bodyGym = typeof req.body?.gym === 'string' ? req.body.gym : '';
  const gymName = (queryGym || bodyGym).trim().slice(0, 100) || null;

  if (!token || token.length < 16) {
    return res.status(400).json({ ok: false, error: 'Missing or invalid token' });
  }

  try {
    const rpcRes = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/log_gym_checkin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      body: JSON.stringify({
        p_token: token,
        p_gym_name: gymName,
      }),
    });

    const data = await rpcRes.json().catch(() => null);

    if (!rpcRes.ok || !data || data.ok === false) {
      return res.status(400).json({
        ok: false,
        error: data?.error || data?.message || 'Check-in failed',
      });
    }

    const formattedTime = data.checked_in_at
      ? new Date(data.checked_in_at).toLocaleTimeString('sr-Latn-RS', {
          timeZone: 'Europe/Belgrade',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
      : '';

    const resolvedGym = data.gym_name || gymName;
    const placeLabel = resolvedGym ? resolvedGym : 'teretanu';

    return res.status(200).json({
      ok: true,
      duplicate: Boolean(data.duplicate),
      checked_in_at: data.checked_in_at,
      gym_name: resolvedGym || null,
      message: data.duplicate
        ? `Ulazak u ${placeLabel} je već zabeležen (${formattedTime})`
        : `Ulazak u ${placeLabel} zabeležen (${formattedTime})`,
    });
  } catch {
    return res.status(500).json({ ok: false, error: 'Internal server error' });
  }
}
