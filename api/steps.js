function parseSingleStepNumber(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.round(raw));
  }
  if (typeof raw !== 'string') return null;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Strip non-numeric suffixes (e.g. "8432 steps", "8432 count")
  const match = trimmed.match(/[\d.,\s]+/);
  if (!match) return null;
  let numStr = match[0].replace(/\s+/g, '');

  // Handle thousand separators vs decimals (e.g. "10.250" or "10,250" vs "8432,5" or "8432.5")
  if (/^\d{1,3}([.,]\d{3})+$/.test(numStr)) {
    numStr = numStr.replace(/[.,]/g, '');
  } else {
    numStr = numStr.replace(',', '.');
  }

  const n = Number(numStr);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function parseStepsInput(raw) {
  if (raw === null || raw === undefined) return null;

  if (Array.isArray(raw)) {
    let sum = 0;
    let found = false;
    for (const item of raw) {
      const n = parseSingleStepNumber(item);
      if (n !== null) {
        sum += n;
        found = true;
      }
    }
    return found ? sum : null;
  }

  if (typeof raw === 'string' && /[\r\n]/.test(raw)) {
    const lines = raw.split(/[\r\n]+/).filter((l) => l.trim().length > 0);
    let sum = 0;
    let found = false;
    for (const line of lines) {
      const n = parseSingleStepNumber(line);
      if (n !== null) {
        sum += n;
        found = true;
      }
    }
    return found ? sum : null;
  }

  return parseSingleStepNumber(raw);
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({ ok: false, error: 'Supabase environment variables missing' });
  }

  const body = typeof req.body === 'object' && req.body !== null ? req.body : {};
  const queryToken = typeof req.query?.token === 'string' ? req.query.token : '';
  const bodyToken = typeof body.token === 'string' ? body.token : '';
  const token = (queryToken || bodyToken).trim();

  if (!token || token.length < 16) {
    return res.status(400).json({ ok: false, error: 'Missing or invalid token' });
  }

  const rawSteps = req.query?.steps ?? body.steps;
  const steps = parseStepsInput(rawSteps);

  if (steps === null || steps < 0 || steps > 250000) {
    return res.status(400).json({
      ok: false,
      error: 'Missing or invalid steps value',
    });
  }

  const rawDate = typeof (req.query?.date ?? body.date) === 'string'
    ? String(req.query?.date ?? body.date).trim()
    : null;
  const validDate = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;

  try {
    const rpcRes = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/sync_daily_steps`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      body: JSON.stringify({
        p_token: token,
        p_steps: steps,
        p_date: validDate,
      }),
    });

    const data = await rpcRes.json().catch(() => null);

    if (!rpcRes.ok || !data || data.ok === false) {
      return res.status(400).json({
        ok: false,
        error: data?.error || data?.message || 'Step sync failed',
      });
    }

    return res.status(200).json({
      ok: true,
      steps: data.steps,
      logged_date: data.logged_date,
      message: `Sinhronizovano: ${Number(data.steps).toLocaleString('sr-RS')} koraka`,
    });
  } catch {
    return res.status(500).json({ ok: false, error: 'Internal server error' });
  }
}
