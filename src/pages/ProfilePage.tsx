import { useEffect, useState, type FormEvent } from 'react';
import {
  Bell,
  BellOff,
  Calculator,
  Check,
  Copy,
  Dumbbell,
  Footprints,
  Loader2,
  LogOut,
  RefreshCw,
  Send,
  Smartphone,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { calculateTDEE } from '../lib/nutrition';
import {
  getCurrentPushSubscription,
  isIOSDevice,
  isPushSupported,
  isStandalonePWA,
  isVapidConfigured,
  subscribeUserToPush,
  unsubscribeUserFromPush,
} from '../lib/push';
import type { ActivityLevel, Gender } from '../types/database';

const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: 'Sedeći (malo kretanja)',
  light: 'Lagan (trening 1-3x nedeljno)',
  moderate: 'Umeren (trening 3-5x nedeljno)',
  active: 'Aktivan (trening 6-7x nedeljno)',
  very_active: 'Veoma aktivan (fizički posao + trening)',
};

export function ProfilePage() {
  const { user, profile, refreshProfile, signOut } = useAuth();

  const [fullName, setFullName] = useState('');
  const [kcalGoal, setKcalGoal] = useState('2200');
  const [proteinGoal, setProteinGoal] = useState('150');
  const [carbsGoal, setCarbsGoal] = useState('220');
  const [fatGoal, setFatGoal] = useState('70');
  const [waterGoal, setWaterGoal] = useState('2500');
  const [stepGoal, setStepGoal] = useState('10000');
  const [targetWeight, setTargetWeight] = useState('');

  // TDEE calculator inputs
  const [calcOpen, setCalcOpen] = useState(false);
  const [gender, setGender] = useState<Gender>('male');
  const [age, setAge] = useState('25');
  const [heightCm, setHeightCm] = useState('180');
  const [currentWeight, setCurrentWeight] = useState('80');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('moderate');
  const [goalDelta, setGoalDelta] = useState(-350);

  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [copiedStepsWebhook, setCopiedStepsWebhook] = useState(false);
  const [rotatingToken, setRotatingToken] = useState(false);

  // Push notifications state
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [testPushBusy, setTestPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name ?? '');
    setKcalGoal(String(profile.daily_calorie_goal));
    setProteinGoal(String(profile.protein_goal));
    setCarbsGoal(String(profile.carbs_goal));
    setFatGoal(String(profile.fat_goal));
    setWaterGoal(String(profile.water_goal_ml));
    setStepGoal(String(profile.daily_step_goal ?? 10000));
    setTargetWeight(profile.target_weight_kg ? String(profile.target_weight_kg) : '');

    if (profile.gender) setGender(profile.gender);
    if (profile.height_cm) setHeightCm(String(profile.height_cm));
    if (profile.birth_year) {
      setAge(String(Math.max(12, new Date().getFullYear() - profile.birth_year)));
    }
    if (profile.activity_level) setActivityLevel(profile.activity_level);
  }, [profile]);

  useEffect(() => {
    void getCurrentPushSubscription().then((sub) => setPushSubscribed(Boolean(sub)));
  }, []);

  const tdeeResult = calculateTDEE({
    gender,
    age: Number(age) || 25,
    heightCm: Number(heightCm) || 180,
    weightKg: Number(currentWeight.replace(',', '.')) || 80,
    activityLevel,
    goalDeltaKcal: goalDelta,
  });

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setSavedBanner(false);
    setSaving(true);

    try {
      const parsedAge = Number(age);
      const birthYear =
        Number.isFinite(parsedAge) && parsedAge > 10 && parsedAge < 110
          ? new Date().getFullYear() - Math.round(parsedAge)
          : null;

      const parsedHeight = Number(heightCm);
      const parsedTargetW = targetWeight.trim()
        ? Number(targetWeight.replace(',', '.'))
        : null;

      const { error: updErr } = await supabase
        .from('profiles')
        .update({
          full_name: fullName.trim() || null,
          daily_calorie_goal: Math.max(800, parseInt(kcalGoal, 10) || 2200),
          protein_goal: Math.max(0, parseInt(proteinGoal, 10) || 150),
          carbs_goal: Math.max(0, parseInt(carbsGoal, 10) || 220),
          fat_goal: Math.max(0, parseInt(fatGoal, 10) || 70),
          water_goal_ml: Math.max(500, parseInt(waterGoal, 10) || 2500),
          daily_step_goal: Math.max(1000, parseInt(stepGoal, 10) || 10000),
          target_weight_kg: parsedTargetW,
          gender,
          height_cm: Number.isFinite(parsedHeight) && parsedHeight > 80 ? Math.round(parsedHeight) : null,
          birth_year: birthYear,
          activity_level: activityLevel,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);

      if (updErr) throw updErr;
      await refreshProfile();
      setSavedBanner(true);
      window.setTimeout(() => setSavedBanner(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri čuvanju profila.');
    } finally {
      setSaving(false);
    }
  };

  const applyTdee = () => {
    setKcalGoal(String(tdeeResult.targetCalories));
    setProteinGoal(String(tdeeResult.protein));
    setCarbsGoal(String(tdeeResult.carbs));
    setFatGoal(String(tdeeResult.fat));
    setCalcOpen(false);
  };

  const checkinUrl = profile?.checkin_token
    ? `${window.location.origin}/api/checkin?token=${profile.checkin_token}`
    : null;

  const stepsUrl = profile?.checkin_token
    ? `${window.location.origin}/api/steps?token=${profile.checkin_token}`
    : null;

  const handleCopyCheckinUrl = async () => {
    if (!checkinUrl) return;
    try {
      await navigator.clipboard.writeText(checkinUrl);
      setCopiedWebhook(true);
      window.setTimeout(() => setCopiedWebhook(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyStepsUrl = async () => {
    if (!stepsUrl) return;
    try {
      await navigator.clipboard.writeText(stepsUrl);
      setCopiedStepsWebhook(true);
      window.setTimeout(() => setCopiedStepsWebhook(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRotateToken = async () => {
    if (
      !window.confirm(
        'Generisati novi link? Stari link u tvojoj iPhone Prečici će prestati da radi dok ne nalepiš novi.'
      )
    ) {
      return;
    }
    setRotatingToken(true);
    try {
      const { error: rpcErr } = await supabase.rpc('regenerate_checkin_token');
      if (!rpcErr) {
        await refreshProfile();
      }
    } finally {
      setRotatingToken(false);
    }
  };

  const handleTogglePush = async () => {
    if (!user) return;
    setPushBusy(true);
    setPushFeedback(null);
    try {
      if (pushSubscribed) {
        await unsubscribeUserFromPush();
        setPushSubscribed(false);
        setPushFeedback({ type: 'ok', text: 'Notifikacije su isključene na ovom uređaju.' });
      } else {
        await subscribeUserToPush(user.id);
        setPushSubscribed(true);
        setPushFeedback({
          type: 'ok',
          text: 'Notifikacije su uključene! Klikni „Pošalji test“ da proveriš odmah.',
        });
      }
    } catch (err) {
      setPushFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Greška pri podešavanju notifikacija.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendTestPush = async () => {
    setTestPushBusy(true);
    setPushFeedback(null);
    try {
      const { data: sessData } = await supabase.auth.getSession();
      const accessToken = sessData.session?.access_token;
      if (!accessToken) throw new Error('Nisi prijavljen.');

      const res = await fetch('/api/test-push', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || 'Slanje test notifikacije nije uspelo.');
      }
      setPushFeedback({
        type: 'ok',
        text: 'Test notifikacija je poslata! Trebalo bi da stigne na telefon za par sekundi.',
      });
    } catch (err) {
      setPushFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Greška pri slanju test notifikacije.',
      });
    } finally {
      setTestPushBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <header className="pt-1 flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Profil i Ciljevi</h1>
          <p className="text-xs text-slate-400 truncate">{user?.email}</p>
        </div>

        <button
          type="button"
          onClick={() => void signOut()}
          className="px-3.5 py-2 rounded-2xl bg-slate-900 hover:bg-rose-500/15 border border-slate-800 hover:border-rose-500/30 text-slate-300 hover:text-rose-300 text-xs font-medium flex items-center gap-1.5 transition"
        >
          <LogOut className="w-3.5 h-3.5" /> Odjavi se
        </button>
      </header>

      {/* TDEE Calculator Accordion */}
      <section className="rounded-3xl bg-slate-900/80 border border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setCalcOpen((v) => !v)}
          className="w-full p-4 flex items-center justify-between text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-cyan-500/15 text-cyan-400 flex items-center justify-center">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">Kalkulator kalorija (TDEE)</h2>
              <p className="text-xs text-slate-400">Izračunaj preporučene kalorije i makroe</p>
            </div>
          </div>
          <span className="text-xs font-semibold text-cyan-400">
            {calcOpen ? 'Sakrij' : 'Otvori'}
          </span>
        </button>

        {calcOpen && (
          <div className="px-4 pb-4 space-y-3.5 border-t border-slate-800/80 pt-3.5">
            <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setGender('male')}
                className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                  gender === 'male' ? 'bg-slate-800 text-white' : 'text-slate-400'
                }`}
              >
                Muško
              </button>
              <button
                type="button"
                onClick={() => setGender('female')}
                className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                  gender === 'female' ? 'bg-slate-800 text-white' : 'text-slate-400'
                }`}
              >
                Žensko
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 pl-1">Godine</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 pl-1">Visina (cm)</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 pl-1">Težina (kg)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={currentWeight}
                  onChange={(e) => setCurrentWeight(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-slate-400 pl-1">Nivo aktivnosti</label>
              <select
                value={activityLevel}
                onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100"
              >
                {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {ACTIVITY_LABELS[lvl]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-slate-400 pl-1">Cilj</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: 'Mršavljenje', delta: -400 },
                  { label: 'Održavanje', delta: 0 },
                  { label: 'Masa', delta: 250 },
                ].map((g) => (
                  <button
                    key={g.label}
                    type="button"
                    onClick={() => setGoalDelta(g.delta)}
                    className={`py-2 rounded-xl text-xs font-semibold border transition ${
                      goalDelta === g.delta
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Result preview */}
            <div className="rounded-2xl bg-slate-950 border border-slate-800 p-3 space-y-2">
              <div className="flex justify-between text-xs text-slate-400">
                <span>BMR: {tdeeResult.bmr} kcal</span>
                <span>Održavanje (TDEE): {tdeeResult.tdee} kcal</span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center pt-1">
                <div>
                  <p className="text-[10px] text-slate-500">Cilj kcal</p>
                  <p className="text-sm font-bold text-emerald-400">{tdeeResult.targetCalories}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">Proteini</p>
                  <p className="text-sm font-bold text-sky-400">{tdeeResult.protein}g</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">UH</p>
                  <p className="text-sm font-bold text-amber-400">{tdeeResult.carbs}g</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">Masti</p>
                  <p className="text-sm font-bold text-rose-400">{tdeeResult.fat}g</p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={applyTdee}
              className="w-full py-2.5 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition"
            >
              Popuni moje ciljeve ovim vrednostima
            </button>
          </div>
        )}
      </section>

      {/* Manual Goals Form */}
      <form
        onSubmit={handleSave}
        className="rounded-3xl bg-slate-900/80 border border-slate-800 p-4 space-y-4"
      >
        <h2 className="text-sm font-semibold">Moji dnevni ciljevi</h2>

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}
        {savedBanner && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300 flex items-center gap-1.5">
            <Check className="w-4 h-4" /> Ciljevi su uspešno sačuvani!
          </div>
        )}

        <div className="space-y-1">
          <label className="text-xs text-slate-400 pl-1">Ime</label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs text-emerald-400 pl-1">Dnevne kalorije (kcal)</label>
            <input
              type="number"
              inputMode="numeric"
              min="800"
              value={kcalGoal}
              onChange={(e) => setKcalGoal(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-cyan-400 pl-1">Cilj za vodu (ml)</label>
            <input
              type="number"
              inputMode="numeric"
              step="100"
              min="500"
              value={waterGoal}
              onChange={(e) => setWaterGoal(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="space-y-1">
            <label className="text-xs text-sky-400 pl-1">Proteini (g)</label>
            <input
              type="number"
              inputMode="numeric"
              value={proteinGoal}
              onChange={(e) => setProteinGoal(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-500"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-amber-400 pl-1">UH (g)</label>
            <input
              type="number"
              inputMode="numeric"
              value={carbsGoal}
              onChange={(e) => setCarbsGoal(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-rose-400 pl-1">Masti (g)</label>
            <input
              type="number"
              inputMode="numeric"
              value={fatGoal}
              onChange={(e) => setFatGoal(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-rose-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs text-amber-400 pl-1">Dnevni cilj koraka</label>
            <input
              type="number"
              inputMode="numeric"
              step="500"
              min="1000"
              value={stepGoal}
              onChange={(e) => setStepGoal(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-slate-400 pl-1">Ciljna težina (kg)</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              value={targetWeight}
              onChange={(e) => setTargetWeight(e.target.value)}
              placeholder="npr. 78.0"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          Sačuvaj ciljeve
        </button>
      </form>

      {/* Medication Push Notifications Card */}
      <section className="rounded-3xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-violet-500/15 text-violet-300 flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">Podsetnici za lekove (Push notifikacije)</h2>
            <p className="text-xs text-slate-400">
              Stižu direktno na zaključani ekran u zakazano vreme
            </p>
          </div>
        </div>

        {pushFeedback && (
          <div
            className={`rounded-2xl px-3.5 py-2.5 text-xs border ${
              pushFeedback.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {pushFeedback.text}
          </div>
        )}

        {isIOSDevice() && !isStandalonePWA() ? (
          <p className="text-xs text-amber-300 leading-relaxed">
            Na iPhone-u Push notifikacije rade samo kad otvoriš <strong>Consistency sa Home Screen-a</strong>{' '}
            (ne direktno iz Safari tab-a). Dodaj aplikaciju na početni ekran pa uključi ovde!
          </p>
        ) : !isPushSupported() ? (
          <p className="text-xs text-slate-400">
            Ovaj pregledač ne podržava Web Push notifikacije.
          </p>
        ) : !isVapidConfigured ? (
          <p className="text-xs text-amber-300">
            Push ključevi (<code>VITE_VAPID_PUBLIC_KEY</code>) još nisu podešeni na serveru.
          </p>
        ) : (
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pushBusy}
              onClick={() => void handleTogglePush()}
              className={`flex-1 py-2.5 px-3 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition disabled:opacity-60 ${
                pushSubscribed
                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  : 'bg-violet-500 hover:bg-violet-400 text-slate-950'
              }`}
            >
              {pushBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : pushSubscribed ? (
                <BellOff className="w-4 h-4" />
              ) : (
                <Bell className="w-4 h-4" />
              )}
              {pushSubscribed ? 'Isključi notifikacije' : 'Uključi notifikacije na telefonu'}
            </button>

            {pushSubscribed && (
              <button
                type="button"
                disabled={testPushBusy}
                onClick={() => void handleSendTestPush()}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 shrink-0 transition disabled:opacity-60"
              >
                {testPushBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Test
              </button>
            )}
          </div>
        )}
      </section>

      {/* Automatic Gym Check-in via iPhone Location Shortcut */}
      <section className="rounded-3xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
            <Dumbbell className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">Automatski ulazak u teretanu (iPhone)</h2>
            <p className="text-xs text-slate-400">
              Beleži tačno vreme dolaska čim stigneš na lokaciju teretane
            </p>
          </div>
        </div>

        {checkinUrl ? (
          <div className="space-y-2.5">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleCopyCheckinUrl()}
                className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
              >
                {copiedWebhook ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedWebhook ? 'Link kopiran!' : 'Kopiraj link za iPhone Prečicu'}
              </button>
              <button
                type="button"
                disabled={rotatingToken}
                onClick={() => void handleRotateToken()}
                className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs flex items-center gap-1 transition"
                title="Generiši novi tajni link"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${rotatingToken ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <ol className="text-xs text-slate-400 space-y-1.5 list-decimal list-inside leading-relaxed bg-slate-950/70 border border-slate-800/80 rounded-2xl p-3">
              <li>
                Otvori iPhone aplikaciju <strong>Shortcuts (Prečice)</strong> → donja kartica{' '}
                <strong>Automation</strong> → <strong>+</strong> → <strong>App</strong>.
              </li>
              <li>
                Izaberi aplikaciju <strong>Non Stop Fitness</strong> → <strong>Is Opened</strong> →{' '}
                <strong>Run Immediately</strong> (isključi <em>Notify When Run</em>) →{' '}
                <strong>Next</strong> → <strong>New Blank Automation</strong>.
              </li>
              <li>
                Dodaj prvu akciju: <strong>Get Current Location</strong>.
              </li>
              <li>
                Dodaj drugu akciju: <strong>Get Contents of URL</strong>, nalepi kopirani link,
                otvori strelicu <strong>&gt;</strong>, postavi <strong>Method: POST</strong> i u{' '}
                <strong>Request Body (JSON)</strong> dodaj dva Text polja: <code>lat</code> (izaberi{' '}
                <em>Current Location → Latitude</em>) i <code>lon</code> (izaberi{' '}
                <em>Current Location → Longitude</em>) → <strong>Done</strong>.
              </li>
            </ol>
            <p className="text-[11px] text-slate-500 px-1">
              Ulazak se beleži <strong>samo kad si u krugu od 450m</strong> od nekog od 18{' '}
              <strong>Non Stop Fitness</strong> klubova — ako otvoriš aplikaciju kod kuće da pogledaš
              članarinu, zahtev se automatski ignoriše.
            </p>
          </div>
        ) : (
          <p className="text-xs text-amber-300/90">
            Pokreni SQL migraciju <code>003_gym_checkins.sql</code> u Supabase-u pa osveži aplikaciju
            da dobiješ svoj lični link za iPhone Prečicu.
          </p>
        )}
      </section>

      {/* Automatic Step Count via Apple Health Shortcut */}
      <section className="rounded-3xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
            <Footprints className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">Automatski koraci (Apple Health)</h2>
            <p className="text-xs text-slate-400">
              Sinhronizuje tačne korake sa iPhone-a / Apple Watch-a
            </p>
          </div>
        </div>

        {stepsUrl ? (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => void handleCopyStepsUrl()}
              className="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
            >
              {copiedStepsWebhook ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedStepsWebhook ? 'Link za korake kopiran!' : 'Kopiraj link za korake (iPhone Prečica)'}
            </button>

            <ol className="text-xs text-slate-400 space-y-1.5 list-decimal list-inside leading-relaxed bg-slate-950/70 border border-slate-800/80 rounded-2xl p-3">
              <li>
                Napravi novu prečicu <strong>Sync Koraci</strong> u aplikaciji{' '}
                <strong>Shortcuts (Prečice)</strong> i dodaj akciju <strong>Find Health Samples</strong>.
              </li>
              <li>
                Podesi: <strong>Type: Steps</strong>, filter <strong>Start Date is in the last 3 days</strong>,
                i <strong>Group by: Day</strong> *(tako uvek dopuni i jučerašnji konačan zbir!)*.
              </li>
              <li>
                Dodaj akciju <strong>Get Contents of URL</strong>, nalepi kopirani link, otvori{' '}
                <strong>&gt;</strong>, postavi <strong>Method: POST</strong>,{' '}
                <strong>Request Body: JSON</strong> → dodaj dva Text polja: <code>steps</code> (izaberi{' '}
                <strong>Health Samples</strong>) i <code>dates</code> (izaberi{' '}
                <strong>Health Samples → Start Date</strong>).
              </li>
              <li>
                U kartici <strong>Automation → + → App</strong> izaberi npr. WhatsApp/Instagram →{' '}
                <strong>Is Opened</strong> → <strong>Run Immediately</strong> (isključi{' '}
                <em>Notify When Run</em>) → <strong>Run Shortcut: Sync Koraci</strong>.
              </li>
            </ol>
          </div>
        ) : (
          <p className="text-xs text-amber-300/90">
            Osveži aplikaciju da dobiješ svoj lični link za sinhronizaciju koraka.
          </p>
        )}
      </section>

      {/* iPhone Install Guide */}
      <section className="rounded-3xl bg-slate-900/60 border border-slate-800/80 p-4 space-y-2">
        <div className="flex items-center gap-2 text-slate-200 font-semibold text-xs">
          <Smartphone className="w-4 h-4 text-emerald-400" />
          Instalacija na iPhone Home Screen
        </div>
        <ol className="text-xs text-slate-400 space-y-1 list-decimal list-inside leading-relaxed">
          <li>Otvori aplikaciju u <strong>Safari</strong> pregledaču na iPhone-u.</li>
          <li>Dodirni ikonicu za deljenje (<strong>Share</strong> — kvadrat sa strelicom nagore).</li>
          <li>Izaberi <strong>Add to Home Screen</strong> i potvrdi <strong>Add</strong>.</li>
        </ol>
      </section>
    </div>
  );
}
