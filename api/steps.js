function parseSingleStepNumber(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.round(raw));
  }
  if (typeof raw !== 'string') return null;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  const match = trimmed.match(/[\d.,\s]+/);
  if (!match) return null;
  let numStr = match[0].replace(/\s+/g, '');

  if (/^\d{1,3}([.,]\d{3})+$/.test(numStr)) {
    numStr = numStr.replace(/[.,]/g, '');
  } else {
    numStr = numStr.replace(',', '.');
  }

  const n = Number(numStr);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

const MONTH_MAP = {
  jan: 1, januar: 1, january: 1,
  feb: 2, februar: 2, february: 2,
  mar: 3, mart: 3, march: 3,
  apr: 4, april: 4,
  maj: 5, may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  avg: 8, avgust: 8, aug: 8, august: 8,
  sep: 9, sept: 9, septembar: 9, september: 9,
  okt: 10, oktobar: 10, oct: 10, october: 10,
  nov: 11, novembar: 11, november: 11,
  dec: 12, decembar: 12, december: 12,
};

function toISODate(y, m, d) {
  if (y < 2020 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseFlexibleDate(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  // 1. ISO date / timestamp: 2026-12-28 or 2026-12-28T00:00:00+01:00
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return toISODate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  // 2. Serbian/European numeric: 28. 12. 2026. or 28.12.2026
  const dotMatch = s.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
  if (dotMatch) {
    return toISODate(Number(dotMatch[3]), Number(dotMatch[2]), Number(dotMatch[1]));
  }

  // 3. Text month: "28. dec 2026." or "28 Dec 2026"
  const dayMonthMatch = s.match(/^(\d{1,2})\.?\s+([a-zA-ZčćžšđČĆŽŠĐ]+)\.?\s+(\d{4})/);
  if (dayMonthMatch) {
    const m = MONTH_MAP[dayMonthMatch[2].toLowerCase()];
    if (m) return toISODate(Number(dayMonthMatch[3]), m, Number(dayMonthMatch[1]));
  }

  // 4. English "Dec 28, 2026 at 00:00"
  const monthDayMatch = s.match(/^([a-zA-Z]+)\.?\s+(\d{1,2}),?\s+(\d{4})/);
  if (monthDayMatch) {
    const m = MONTH_MAP[monthDayMatch[1].toLowerCase()];
    if (m) return toISODate(Number(monthDayMatch[3]), m, Number(monthDayMatch[2]));
  }

  // 5. Fallback native Date parser (handles RFC formats)
  const cleaned = s.replace(/\s+at\s+/i, ' ');
  const dt = new Date(cleaned);
  if (!Number.isNaN(dt.getTime())) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Belgrade',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dt);
    if (/^\d{4}-\d{2}-\d{2}$/.test(parts)) return parts;
  }

  return null;
}

function getBelgradeTodayAndYesterday() {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Belgrade',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const now = new Date();
  const todayISO = fmt.format(now);
  const [y, m, d] = todayISO.split('-').map(Number);
  const yDt = new Date(Date.UTC(y, m - 1, d - 1));
  const yesterdayISO = `${yDt.getUTCFullYear()}-${String(yDt.getUTCMonth() + 1).padStart(2, '0')}-${String(yDt.getUTCDate()).padStart(2, '0')}`;
  return { todayISO, yesterdayISO };
}

function splitToList(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    return raw
      .split(/[\r\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (raw !== null && raw !== undefined) return [raw];
  return [];
}

async function syncOneDay(supabaseUrl, supabaseKey, token, steps, dateISO) {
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
      p_date: dateISO,
    }),
  });

  const data = await rpcRes.json().catch(() => null);
  if (!rpcRes.ok || !data || data.ok === false) {
    throw new Error(data?.error || data?.message || 'Step sync failed');
  }
  return data;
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
  const rawDates = req.query?.dates ?? body.dates ?? req.query?.date ?? body.date;

  const stepList = splitToList(rawSteps)
    .map(parseSingleStepNumber)
    .filter((n) => n !== null);

  if (stepList.length === 0) {
    return res.status(400).json({ ok: false, error: 'Missing or invalid steps value' });
  }

  const dateList = splitToList(rawDates).map(parseFlexibleDate);

  try {
    // Multi-day mode: when dates align 1:1 with steps (e.g. "last 3 days" grouped by Day)
    if (dateList.length > 0 && dateList.length === stepList.length && dateList.every(Boolean)) {
      const { todayISO, yesterdayISO } = getBelgradeTodayAndYesterday();
      const allowedDates = new Set([todayISO, yesterdayISO]);

      // Aggregate per date, keeping ONLY complete calendar days (today & yesterday)
      // so the oldest partial day in a rolling 72h Shortcuts window never overwrites past data.
      const byDate = new Map();
      for (let i = 0; i < stepList.length; i++) {
        const d = dateList[i];
        if (!allowedDates.has(d)) continue;
        byDate.set(d, (byDate.get(d) ?? 0) + stepList[i]);
      }

      const synced = [];
      for (const [d, s] of byDate.entries()) {
        if (s >= 0 && s <= 250000) {
          const result = await syncOneDay(supabaseUrl, supabaseKey, token, s, d);
          synced.push({ logged_date: result.logged_date, steps: result.steps });
        }
      }

      synced.sort((a, b) => a.logged_date.localeCompare(b.logged_date));
      const summary = synced
        .map((r) => `${r.logged_date.slice(8, 10)}.${r.logged_date.slice(5, 7)}.: ${Number(r.steps).toLocaleString('sr-RS')}`)
        .join(' | ');

      return res.status(200).json({
        ok: true,
        days: synced,
        message: `Sinhronizovano (${synced.length} d): ${summary}`,
      });
    }

    // Single-day fallback mode (sum all provided step numbers for today or given single date)
    const totalSteps = stepList.reduce((acc, n) => acc + n, 0);
    if (totalSteps < 0 || totalSteps > 250000) {
      return res.status(400).json({ ok: false, error: 'Invalid steps value' });
    }

    const singleDate = dateList.length === 1 ? dateList[0] : null;
    const data = await syncOneDay(supabaseUrl, supabaseKey, token, totalSteps, singleDate);

    return res.status(200).json({
      ok: true,
      steps: data.steps,
      logged_date: data.logged_date,
      message: `Sinhronizovano: ${Number(data.steps).toLocaleString('sr-RS')} koraka`,
    });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Step sync failed',
    });
  }
}
