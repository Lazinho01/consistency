const NON_STOP_FITNESS_CLUBS = [
  { name: 'Non Stop Fitness Banovo Brdo', lat: 44.78294, lon: 20.4217 },
  { name: 'Non Stop Fitness Autokomanda', lat: 44.79259, lon: 20.46714 },
  { name: 'Non Stop Fitness Dimitrijala', lat: 44.80443, lon: 20.48563 },
  { name: 'Non Stop Fitness Big Fashion Park', lat: 44.81682, lon: 20.50869 },
  { name: 'Non Stop Fitness Aviv Park Zvezdara', lat: 44.78609, lon: 20.51449 },
  { name: 'Non Stop Fitness Vojislava Ilića', lat: 44.79249, lon: 20.49688 },
  { name: 'Non Stop Fitness Zemun', lat: 44.84289, lon: 20.41244 },
  { name: 'Non Stop Fitness Voždovac', lat: 44.77764, lon: 20.47348 },
  { name: 'Non Stop Fitness Centar', lat: 44.80119, lon: 20.45193 },
  { name: 'Non Stop Fitness Novi Beograd (Blok 11A)', lat: 44.82475, lon: 20.41566 },
  { name: 'Non Stop Fitness Novi Beograd (Elixir Garden)', lat: 44.81561, lon: 20.39509 },
  { name: 'Non Stop Fitness Tašmajdan', lat: 44.81014, lon: 20.47331 },
  { name: 'Non Stop Fitness Paviljoni', lat: 44.8304, lon: 20.40691 },
  { name: 'Non Stop Fitness Blok 63', lat: 44.8058, lon: 20.3794 },
  { name: 'Non Stop Fitness Vidikovac', lat: 44.73208, lon: 20.42119 },
  { name: 'Non Stop Fitness Banjica', lat: 44.76073, lon: 20.47734 },
  { name: 'Non Stop Fitness Pančevo (Centar)', lat: 44.86958, lon: 20.65883 },
  { name: 'Non Stop Fitness Pančevo (Tesla)', lat: 44.87374, lon: 20.64476 },
];

function parseCoord(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    const n = Number(val.trim().replace(',', '.'));
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function distanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function findNearestNonStopFitness(lat, lon) {
  let nearest = null;
  let minDist = Infinity;
  for (const club of NON_STOP_FITNESS_CLUBS) {
    const d = distanceMeters(lat, lon, club.lat, club.lon);
    if (d < minDist) {
      minDist = d;
      nearest = club;
    }
  }
  // Match if within 450 meters of a known Non Stop Fitness club
  if (nearest && minDist <= 450) {
    return nearest.name;
  }
  return null;
}

async function reverseGeocodeFallback(lat, lon) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=sr-Latn`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'ConsistencyFitnessApp/1.0' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const addr = data?.address ?? {};
    const area = addr.neighbourhood || addr.suburb || addr.quarter || addr.city_district;
    const road = addr.road;
    if (data?.name && !/^\d+$/.test(data.name)) {
      return area ? `${data.name} (${area})` : data.name;
    }
    if (area && road) return `${area} · ${road}`;
    return area || road || addr.city || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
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

  const queryGym = typeof req.query?.gym === 'string' ? req.query.gym : '';
  const bodyGym = typeof body.gym === 'string' ? body.gym : '';
  let gymName = (queryGym || bodyGym).trim().slice(0, 100) || null;

  const lat = parseCoord(req.query?.lat ?? body.lat);
  const lon = parseCoord(req.query?.lon ?? body.lon);

  if (!gymName && lat !== null && lon !== null) {
    gymName =
      findNearestNonStopFitness(lat, lon) || (await reverseGeocodeFallback(lat, lon)) || null;
    if (gymName) gymName = gymName.slice(0, 100);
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
