import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  HeartHandshake,
  KeyRound,
  Loader2,
  Pill,
  RefreshCw,
  Scale,
  Unlink,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import {
  formatDisplayDate,
  getTodayISO,
  MEAL_TYPE_LABELS,
  MEAL_TYPES,
  round0,
  round1,
  shiftDateISO,
} from '../lib/nutrition';
import { GymMonthlyCard, formatCheckinDateTime } from '../components/GymMonthlyCard';
import { buildScheduledDosesForDate, INTAKE_TIMING_LABELS } from '../lib/medications';
import type {
  FoodLog,
  GymCheckin,
  Medication,
  MedicationLog,
  PartnerInvite,
  PartnerLink,
  Profile,
  StepLog,
  WaterLog,
  WeightLog,
} from '../types/database';

function shortDate(dateISO: string): string {
  const [, m, d] = dateISO.split('-');
  return `${Number(d)}.${Number(m)}.`;
}

export function PartnerPage() {
  const { user, profile, refreshProfile } = useAuth();
  const [dateISO, setDateISO] = useState(getTodayISO);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Link state
  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [partnerProfile, setPartnerProfile] = useState<Profile | null>(null);

  // Invite flow (when unlinked)
  const [activeInvite, setActiveInvite] = useState<PartnerInvite | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Linked data (mine + partner's)
  const [myFood, setMyFood] = useState<FoodLog[]>([]);
  const [myWater, setMyWater] = useState<WaterLog[]>([]);
  const [mySteps, setMySteps] = useState<number>(0);
  const [partnerFood, setPartnerFood] = useState<FoodLog[]>([]);
  const [partnerWater, setPartnerWater] = useState<WaterLog[]>([]);
  const [partnerSteps, setPartnerSteps] = useState<number>(0);
  const [partnerWeights, setPartnerWeights] = useState<WeightLog[]>([]);
  const [myCheckins, setMyCheckins] = useState<GymCheckin[]>([]);
  const [partnerCheckins, setPartnerCheckins] = useState<GymCheckin[]>([]);
  const [partnerMeds, setPartnerMeds] = useState<Medication[]>([]);
  const [partnerMedLogs, setPartnerMedLogs] = useState<MedicationLog[]>([]);
  const [gymMonth, setGymMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  });
  const [togglingWeight, setTogglingWeight] = useState(false);
  const [togglingMeds, setTogglingMeds] = useState(false);

  const loadPartnerState = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError(null);

      try {
        const { data: linkRow, error: linkErr } = await supabase
          .from('partner_links')
          .select('*')
          .or(`user_a.eq.${user.id},user_b.eq.${user.id}`)
          .maybeSingle();

        if (linkErr) {
          throw new Error(
            'Tabele za povezivanje partnera još nisu pokrenute u Supabase-u (pokreni migraciju 002_partner_and_foods.sql).'
          );
        }

        if (!linkRow) {
          setPartnerId(null);
          setPartnerProfile(null);

          const { data: inv } = await supabase
            .from('partner_invites')
            .select('*')
            .eq('created_by', user.id)
            .gt('expires_at', new Date().toISOString())
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          setActiveInvite((inv as PartnerInvite | null) ?? null);
          return;
        }

        const link = linkRow as PartnerLink;
        const otherId = link.user_a === user.id ? link.user_b : link.user_a;
        setPartnerId(otherId);

        const weightStart = shiftDateISO(getTodayISO(), -29);
        const [
          pProfRes,
          myFoodRes,
          myWaterRes,
          pFoodRes,
          pWaterRes,
          pWeightRes,
          myGymRes,
          pGymRes,
          pMedRes,
          pMedLogRes,
          myStepRes,
          pStepRes,
        ] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', otherId).maybeSingle(),
          supabase
            .from('food_logs')
            .select('*')
            .eq('user_id', user.id)
            .eq('logged_date', dateISO),
          supabase
            .from('water_logs')
            .select('*')
            .eq('user_id', user.id)
            .eq('logged_date', dateISO),
          supabase
            .from('food_logs')
            .select('*')
            .eq('user_id', otherId)
            .eq('logged_date', dateISO)
            .order('created_at', { ascending: true }),
          supabase
            .from('water_logs')
            .select('*')
            .eq('user_id', otherId)
            .eq('logged_date', dateISO)
            .order('created_at', { ascending: true }),
          supabase
            .from('weight_logs')
            .select('*')
            .eq('user_id', otherId)
            .gte('logged_date', weightStart)
            .order('logged_date', { ascending: true }),
          supabase
            .from('gym_checkins')
            .select('*')
            .eq('user_id', user.id)
            .order('checked_in_at', { ascending: false })
            .limit(150),
          supabase
            .from('gym_checkins')
            .select('*')
            .eq('user_id', otherId)
            .order('checked_in_at', { ascending: false })
            .limit(150),
          supabase
            .from('medications')
            .select('*')
            .eq('user_id', otherId)
            .eq('active', true)
            .order('created_at', { ascending: true }),
          supabase
            .from('medication_logs')
            .select('*')
            .eq('user_id', otherId)
            .eq('logged_date', dateISO),
          supabase
            .from('step_logs')
            .select('*')
            .eq('user_id', user.id)
            .eq('logged_date', dateISO)
            .maybeSingle(),
          supabase
            .from('step_logs')
            .select('*')
            .eq('user_id', otherId)
            .eq('logged_date', dateISO)
            .maybeSingle(),
        ]);

        if (pProfRes.data) setPartnerProfile(pProfRes.data as Profile);
        if (myFoodRes.data) setMyFood(myFoodRes.data as FoodLog[]);
        if (myWaterRes.data) setMyWater(myWaterRes.data as WaterLog[]);
        if (pFoodRes.data) setPartnerFood(pFoodRes.data as FoodLog[]);
        if (pWaterRes.data) setPartnerWater(pWaterRes.data as WaterLog[]);
        if (pWeightRes.data) setPartnerWeights(pWeightRes.data as WeightLog[]);
        else setPartnerWeights([]);
        if (myGymRes.data) setMyCheckins(myGymRes.data as GymCheckin[]);
        if (pGymRes.data) setPartnerCheckins(pGymRes.data as GymCheckin[]);
        if (pMedRes.data) setPartnerMeds(pMedRes.data as Medication[]);
        else setPartnerMeds([]);
        if (pMedLogRes.data) setPartnerMedLogs(pMedLogRes.data as MedicationLog[]);
        else setPartnerMedLogs([]);
        setMySteps((myStepRes.data as StepLog | null)?.steps ?? 0);
        setPartnerSteps((pStepRes.data as StepLog | null)?.steps ?? 0);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Greška pri učitavanju partnera.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user, dateISO]
  );

  useEffect(() => {
    void loadPartnerState(false);
  }, [loadPartnerState]);

  const handleGenerateCode = async () => {
    setError(null);
    setInfo(null);
    setBusyAction(true);
    try {
      const { data, error: rpcErr } = await supabase.rpc('create_partner_invite');
      if (rpcErr) throw rpcErr;
      setActiveInvite({
        id: 'temp',
        code: String(data),
        created_by: user?.id ?? '',
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        created_at: new Date().toISOString(),
      });
      setInfo('Kod je generisan! Pošalji ga partneru (važi 24 sata).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri kreiranju koda.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAcceptCode = async (e: FormEvent) => {
    e.preventDefault();
    const clean = codeInput.trim().toUpperCase();
    if (clean.length < 4) return;
    setError(null);
    setInfo(null);
    setBusyAction(true);

    try {
      const { error: rpcErr } = await supabase.rpc('accept_partner_invite', {
        invite_code: clean,
      });
      if (rpcErr) throw rpcErr;
      setCodeInput('');
      setInfo('Uspešno ste se povezali! Sada možete pratiti napredak jedno drugog.');
      await loadPartnerState(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kod nije ispravan ili je istekao.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleUnlink = async () => {
    if (
      !window.confirm(
        'Prekinuti vezu sa partnerom? Oboje ćete odmah izgubiti uvid u tuđe podatke.'
      )
    ) {
      return;
    }
    setBusyAction(true);
    try {
      const { error: rpcErr } = await supabase.rpc('unlink_partner');
      if (rpcErr) throw rpcErr;
      setPartnerId(null);
      setPartnerProfile(null);
      setActiveInvite(null);
      setInfo('Veza je prekinuta.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri prekidanju veze.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleShareWeight = async () => {
    if (!user || !profile) return;
    setTogglingWeight(true);
    try {
      const nextVal = !(profile.share_weight ?? true);
      const { error: updErr } = await supabase
        .from('profiles')
        .update({ share_weight: nextVal })
        .eq('id', user.id);
      if (!updErr) {
        await refreshProfile();
      }
    } finally {
      setTogglingWeight(false);
    }
  };

  const handleToggleShareMeds = async () => {
    if (!user || !profile) return;
    setTogglingMeds(true);
    try {
      const nextVal = !(profile.share_medications ?? true);
      const { error: updErr } = await supabase
        .from('profiles')
        .update({ share_medications: nextVal })
        .eq('id', user.id);
      if (!updErr) {
        await refreshProfile();
      }
    } finally {
      setTogglingMeds(false);
    }
  };

  const copyCode = async () => {
    if (!activeInvite?.code) return;
    try {
      await navigator.clipboard.writeText(activeInvite.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const myTotals = useMemo(
    () =>
      myFood.reduce(
        (acc, i) => ({
          kcal: acc.kcal + Number(i.kcal),
          protein: acc.protein + Number(i.protein),
        }),
        { kcal: 0, protein: 0 }
      ),
    [myFood]
  );

  const partnerTotals = useMemo(
    () =>
      partnerFood.reduce(
        (acc, i) => ({
          kcal: acc.kcal + Number(i.kcal),
          protein: acc.protein + Number(i.protein),
          carbs: acc.carbs + Number(i.carbs),
          fat: acc.fat + Number(i.fat),
        }),
        { kcal: 0, protein: 0, carbs: 0, fat: 0 }
      ),
    [partnerFood]
  );

  const myWaterTotal = myWater.reduce((s, w) => s + Number(w.amount_ml), 0);
  const partnerWaterTotal = partnerWater.reduce((s, w) => s + Number(w.amount_ml), 0);

  const partnerWeightChart = useMemo(
    () =>
      partnerWeights.map((w) => ({
        date: shortDate(w.logged_date),
        weight: Number(w.weight_kg),
      })),
    [partnerWeights]
  );

  const partnerDoses = useMemo(
    () => buildScheduledDosesForDate(partnerMeds, partnerMedLogs, dateISO),
    [partnerMeds, partnerMedLogs, dateISO]
  );

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
        <span className="text-xs">Učitavanje partnerskog pregleda...</span>
      </div>
    );
  }

  // UNLINKED VIEW
  if (!partnerId) {
    return (
      <div className="space-y-4">
        <header className="pt-1">
          <h1 className="text-xl font-bold tracking-tight">Partner</h1>
          <p className="text-xs text-slate-400">
            Pratite napredak zajedno da biste ostali dosledni
          </p>
        </header>

        {error && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300 leading-relaxed">
            {error}
          </div>
        )}
        {info && (
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-300">
            {info}
          </div>
        )}

        <section className="rounded-3xl bg-slate-900/80 border border-slate-800 p-5 space-y-4 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
            <HeartHandshake className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-bold">Zajedničko praćenje</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Poveži svoj nalog sa partnerom da međusobno vidite dnevni unos kalorija, obroka, vode
              i napredak. Podaci ostaju potpuno privatni — vide ih samo vas dvoje.
            </p>
          </div>
        </section>

        {/* Option 1: Generate code */}
        <section className="rounded-3xl bg-slate-900/75 border border-slate-800 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold">1. Pošalji kod partneru</h3>
          </div>

          {activeInvite ? (
            <div className="space-y-2.5">
              <div className="rounded-2xl bg-slate-950 border border-emerald-500/30 p-4 text-center space-y-1">
                <p className="text-[11px] text-slate-400">Tvoj pozivni kod (važi 24h)</p>
                <p className="text-3xl font-mono font-bold tracking-[0.25em] text-emerald-400">
                  {activeInvite.code}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void copyCode()}
                  className="py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copied ? 'Kopirano!' : 'Kopiraj kod'}
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleGenerateCode()}
                  className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs transition"
                >
                  Novi kod
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleGenerateCode()}
              className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {busyAction && <Loader2 className="w-4 h-4 animate-spin" />}
              Generiši kod za povezivanje
            </button>
          )}
        </section>

        {/* Option 2: Enter partner's code */}
        <section className="rounded-3xl bg-slate-900/75 border border-slate-800 p-4 space-y-3">
          <h3 className="text-sm font-semibold">2. Imaš kod od partnera?</h3>
          <form onSubmit={handleAcceptCode} className="flex gap-2">
            <input
              type="text"
              maxLength={8}
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="npr. K7M9P2"
              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-center font-mono text-base tracking-widest uppercase text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={busyAction || codeInput.trim().length < 4}
              className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition disabled:opacity-50"
            >
              Poveži se
            </button>
          </form>
        </section>
      </div>
    );
  }

  // LINKED VIEW
  const myName = profile?.full_name || 'Ti';
  const pName = partnerProfile?.full_name || 'Partner';

  const myKcalGoal = profile?.daily_calorie_goal ?? 2200;
  const pKcalGoal = partnerProfile?.daily_calorie_goal ?? 2000;
  const myWaterGoal = profile?.water_goal_ml ?? 2500;
  const pWaterGoal = partnerProfile?.water_goal_ml ?? 2000;
  const myProtGoal = profile?.protein_goal ?? 150;
  const pProtGoal = partnerProfile?.protein_goal ?? 120;
  const myStepGoal = profile?.daily_step_goal ?? 10000;
  const pStepGoal = partnerProfile?.daily_step_goal ?? 10000;

  const myKcalPct = Math.min(100, Math.round((myTotals.kcal / Math.max(myKcalGoal, 1)) * 100));
  const pKcalPct = Math.min(100, Math.round((partnerTotals.kcal / Math.max(pKcalGoal, 1)) * 100));
  const myWaterPct = Math.min(100, Math.round((myWaterTotal / Math.max(myWaterGoal, 1)) * 100));
  const pWaterPct = Math.min(100, Math.round((partnerWaterTotal / Math.max(pWaterGoal, 1)) * 100));
  const myStepPct = Math.min(100, Math.round((mySteps / Math.max(myStepGoal, 1)) * 100));
  const pStepPct = Math.min(100, Math.round((partnerSteps / Math.max(pStepGoal, 1)) * 100));

  const partnerSharesWeight = partnerProfile?.share_weight ?? true;
  const latestPartnerWeight =
    partnerWeights.length > 0 ? partnerWeights[partnerWeights.length - 1] : null;

  const now = new Date();
  const curY = now.getFullYear();
  const curM = now.getMonth();
  const myMonthlyCount = myCheckins.filter((c) => {
    const dt = new Date(c.checked_in_at);
    return dt.getFullYear() === curY && dt.getMonth() === curM;
  }).length;
  const partnerMonthlyCount = partnerCheckins.filter((c) => {
    const dt = new Date(c.checked_in_at);
    return dt.getFullYear() === curY && dt.getMonth() === curM;
  }).length;
  const myLastCheckin = myCheckins[0] ? formatCheckinDateTime(myCheckins[0].checked_in_at) : null;
  const partnerLastCheckin = partnerCheckins[0]
    ? formatCheckinDateTime(partnerCheckins[0].checked_in_at)
    : null;

  const shiftGymMonth = (delta: number) => {
    setGymMonth((prev) => {
      const dt = new Date(prev.year, prev.monthIndex + delta, 1);
      return { year: dt.getFullYear(), monthIndex: dt.getMonth() };
    });
  };

  return (
    <div className="space-y-4">
      {/* Header + Date Switcher */}
      <header className="pt-1 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-emerald-400 font-medium flex items-center gap-1">
            <HeartHandshake className="w-3.5 h-3.5" /> Zajedno sa
          </p>
          <h1 className="text-xl font-bold tracking-tight truncate">{pName}</h1>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadPartnerState(true)}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white"
            aria-label="Osveži"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-emerald-400' : ''}`} />
          </button>

          <div className="flex items-center gap-0.5 bg-slate-900 border border-slate-800 rounded-2xl p-1">
            <button
              type="button"
              onClick={() => setDateISO((d) => shiftDateISO(d, -1))}
              className="p-1.5 rounded-xl text-slate-300 hover:bg-slate-800"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <label className="relative px-1.5 py-1 text-xs font-semibold text-slate-100 flex items-center gap-1 cursor-pointer">
              <Calendar className="w-3.5 h-3.5 text-emerald-400" />
              <span>{formatDisplayDate(dateISO)}</span>
              <input
                type="date"
                value={dateISO}
                onChange={(e) => e.target.value && setDateISO(e.target.value)}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
            </label>
            <button
              type="button"
              onClick={() => setDateISO((d) => shiftDateISO(d, 1))}
              className="p-1.5 rounded-xl text-slate-300 hover:bg-slate-800"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Side-by-side Accountability Comparison */}
      <section className="rounded-3xl bg-slate-900/80 border border-slate-800 p-4 space-y-4 shadow-xl">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Uporedni pregled ({formatDisplayDate(dateISO)})
        </h2>

        {/* Calories comparison */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            <Flame className="w-3.5 h-3.5" /> Kalorije
          </div>
          <div className="space-y-2">
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300 font-medium">{myName}</span>
                <span className="text-slate-400">
                  <strong className="text-white">{round0(myTotals.kcal)}</strong> / {myKcalGoal} kcal ({myKcalPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all"
                  style={{ width: `${myKcalPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300 font-medium">{pName}</span>
                <span className="text-slate-400">
                  <strong className="text-white">{round0(partnerTotals.kcal)}</strong> / {pKcalGoal} kcal ({pKcalPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                <div
                  className="h-full rounded-full bg-violet-400 transition-all"
                  style={{ width: `${pKcalPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Water comparison */}
        <div className="space-y-2 pt-1 border-t border-slate-800/70">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-400">
            <Droplets className="w-3.5 h-3.5" /> Unos vode
          </div>
          <div className="space-y-2">
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300 font-medium">{myName}</span>
                <span className="text-slate-400">
                  <strong className="text-cyan-300">{myWaterTotal} ml</strong> / {myWaterGoal} ml ({myWaterPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                <div
                  className="h-full rounded-full bg-cyan-400 transition-all"
                  style={{ width: `${myWaterPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300 font-medium">{pName}</span>
                <span className="text-slate-400">
                  <strong className="text-sky-300">{partnerWaterTotal} ml</strong> / {pWaterGoal} ml ({pWaterPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                <div
                  className="h-full rounded-full bg-sky-400 transition-all"
                  style={{ width: `${pWaterPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Steps comparison */}
        <div className="space-y-2 pt-1 border-t border-slate-800/70">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-400">
            <Footprints className="w-3.5 h-3.5" /> Koraci
          </div>
          <div className="space-y-2">
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300 font-medium">{myName}</span>
                <span className="text-slate-400">
                  <strong className="text-amber-300">{mySteps.toLocaleString('sr-RS')}</strong> /{' '}
                  {myStepGoal.toLocaleString('sr-RS')} ({myStepPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber-400 transition-all"
                  style={{ width: `${myStepPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300 font-medium">{pName}</span>
                <span className="text-slate-400">
                  <strong className="text-orange-300">{partnerSteps.toLocaleString('sr-RS')}</strong> /{' '}
                  {pStepGoal.toLocaleString('sr-RS')} ({pStepPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                <div
                  className="h-full rounded-full bg-orange-400 transition-all"
                  style={{ width: `${pStepPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Protein mini comparison */}
        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-800/70 text-xs">
          <div className="rounded-2xl bg-slate-950 border border-slate-800 p-2.5 text-center">
            <p className="text-[11px] text-slate-400">{myName} · Proteini</p>
            <p className="text-sm font-bold text-sky-400 mt-0.5">
              {round0(myTotals.protein)}g <span className="text-slate-500 font-normal">/ {myProtGoal}g</span>
            </p>
          </div>
          <div className="rounded-2xl bg-slate-950 border border-slate-800 p-2.5 text-center">
            <p className="text-[11px] text-slate-400">{pName} · Proteini</p>
            <p className="text-sm font-bold text-violet-300 mt-0.5">
              {round0(partnerTotals.protein)}g <span className="text-slate-500 font-normal">/ {pProtGoal}g</span>
            </p>
          </div>
        </div>

        {/* Monthly Gym Check-ins comparison */}
        <div className="space-y-2 pt-2 border-t border-slate-800/70">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            <Dumbbell className="w-3.5 h-3.5" /> Teretana ovog meseca
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-2xl bg-slate-950 border border-slate-800 p-2.5 text-center space-y-0.5">
              <p className="text-[11px] text-slate-400">{myName}</p>
              <p className="text-base font-bold text-emerald-400">
                {myMonthlyCount} {myMonthlyCount === 1 ? 'trening' : 'treninga'}
              </p>
              <p className="text-[10px] text-slate-500 truncate">
                {myLastCheckin ? `${myLastCheckin.dateLabel} · ${myLastCheckin.timeLabel}` : 'Nema ulazaka'}
              </p>
              {myCheckins[0]?.gym_name && (
                <p className="text-[10px] text-emerald-400/80 truncate">{myCheckins[0].gym_name}</p>
              )}
            </div>
            <div className="rounded-2xl bg-slate-950 border border-slate-800 p-2.5 text-center space-y-0.5">
              <p className="text-[11px] text-slate-400">{pName}</p>
              <p className="text-base font-bold text-violet-300">
                {partnerMonthlyCount} {partnerMonthlyCount === 1 ? 'trening' : 'treninga'}
              </p>
              <p className="text-[10px] text-slate-500 truncate">
                {partnerLastCheckin
                  ? `${partnerLastCheckin.dateLabel} · ${partnerLastCheckin.timeLabel}`
                  : 'Nema ulazaka'}
              </p>
              {partnerCheckins[0]?.gym_name && (
                <p className="text-[10px] text-violet-300/80 truncate">
                  {partnerCheckins[0].gym_name}
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Partner's Macros & Meals */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold">Ishrana — {pName}</h2>
          <span className="text-xs text-slate-400">
            P {round0(partnerTotals.protein)}g · UH {round0(partnerTotals.carbs)}g · M{' '}
            {round0(partnerTotals.fat)}g
          </span>
        </div>

        {MEAL_TYPES.map((mt) => {
          const items = partnerFood.filter((f) => f.meal_type === mt);
          const subKcal = round0(items.reduce((s, i) => s + Number(i.kcal), 0));
          return (
            <div
              key={mt}
              className="rounded-3xl bg-slate-900/70 border border-slate-800/80 overflow-hidden"
            >
              <div className="px-4 py-2.5 flex items-center justify-between border-b border-slate-800/60">
                <h3 className="text-xs font-semibold text-slate-200">{MEAL_TYPE_LABELS[mt]}</h3>
                <span className="text-xs text-slate-400">{subKcal} kcal</span>
              </div>
              {items.length === 0 ? (
                <p className="px-4 py-2.5 text-xs text-slate-500">Nema unosa</p>
              ) : (
                <ul className="divide-y divide-slate-800/60">
                  {items.map((item) => (
                    <li key={item.id} className="px-4 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-100 truncate">
                          {item.item_name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {item.amount} {item.unit} · P {round1(Number(item.protein))}g
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-violet-300 shrink-0">
                        {round0(Number(item.kcal))} kcal
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </section>

      {/* Partner Medications for Selected Date */}
      <section className="rounded-3xl bg-slate-900/75 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Pill className="w-4 h-4 text-violet-400" />
            <h2 className="text-sm font-semibold">Lekovi i suplementi — {pName}</h2>
          </div>
          {(partnerProfile?.share_medications ?? true) && partnerDoses.length > 0 && (
            <span className="text-xs font-semibold text-violet-300">
              {partnerDoses.filter((d) => Boolean(d.log)).length}/{partnerDoses.length} popijeno
            </span>
          )}
        </div>

        {!(partnerProfile?.share_medications ?? true) ? (
          <p className="text-xs text-slate-500">
            {pName} trenutno ne deli podatke o lekovima i suplementima.
          </p>
        ) : partnerDoses.length === 0 ? (
          <p className="text-xs text-slate-500">Nema zakazanih lekova za izabrani dan.</p>
        ) : (
          <ul className="space-y-2">
            {partnerDoses.map((d) => {
              const taken = Boolean(d.log);
              const takenAt = d.log
                ? new Date(d.log.taken_at).toLocaleTimeString('sr-Latn-RS', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })
                : null;
              return (
                <li
                  key={d.key}
                  className="rounded-2xl bg-slate-950/70 border border-slate-800/80 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-100 truncate">
                      {d.medication.name}
                      {d.medication.dosage ? ` (${d.medication.dosage})` : ''}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {d.scheduledTime}
                      {d.medication.intake_timing !== 'anytime'
                        ? ` · ${INTAKE_TIMING_LABELS[d.medication.intake_timing]}`
                        : ''}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold shrink-0 ${
                      taken
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : d.isLate
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {taken ? `Popijeno ${takenAt}` : d.isLate ? 'Kasni' : 'Čeka'}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Partner Monthly Gym Calendar */}
      <GymMonthlyCard
        title={`Teretana — ${pName}`}
        year={gymMonth.year}
        monthIndex={gymMonth.monthIndex}
        checkins={partnerCheckins}
        accent="violet"
        onPrevMonth={() => shiftGymMonth(-1)}
        onNextMonth={() => shiftGymMonth(1)}
      />

      {/* Partner Weight Trend */}
      <section className="rounded-3xl bg-slate-900/75 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-violet-400" />
            <h2 className="text-sm font-semibold">Težina — {pName}</h2>
          </div>
          {partnerSharesWeight && latestPartnerWeight && (
            <span className="text-xs font-bold text-violet-300">
              {latestPartnerWeight.weight_kg} kg
              {partnerProfile?.target_weight_kg ? ` (cilj ${partnerProfile.target_weight_kg} kg)` : ''}
            </span>
          )}
        </div>

        {!partnerSharesWeight ? (
          <p className="text-xs text-slate-500">
            {pName} trenutno ne deli podatke o telesnoj težini.
          </p>
        ) : partnerWeightChart.length < 2 ? (
          <p className="text-xs text-slate-500">
            {latestPartnerWeight
              ? `Poslednje merenje: ${latestPartnerWeight.weight_kg} kg (${latestPartnerWeight.logged_date}).`
              : 'Nema unetih merenja u poslednjih 30 dana.'}
          </p>
        ) : (
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={partnerWeightChart} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" stroke="#64748b" tick={{ fontSize: 10 }} />
                <YAxis
                  stroke="#64748b"
                  tick={{ fontSize: 10 }}
                  domain={['dataMin - 1', 'dataMax + 1']}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="weight"
                  name="Težina (kg)"
                  stroke="#a78bfa"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#a78bfa' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Privacy & Unlink Controls */}
      <section className="rounded-3xl bg-slate-900/60 border border-slate-800/80 p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-200">
              Deli moju telesnu težinu sa partnerom
            </p>
            <p className="text-[11px] text-slate-500">
              Ako isključiš, partner i dalje vidi kalorije, obroke i vodu
            </p>
          </div>
          <button
            type="button"
            disabled={togglingWeight}
            onClick={() => void handleToggleShareWeight()}
            className={`w-12 h-7 rounded-full transition relative shrink-0 ${
              (profile?.share_weight ?? true) ? 'bg-emerald-500' : 'bg-slate-700'
            }`}
            aria-label="Prekidač za deljenje telesne težine"
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow absolute top-1 transition-all ${
                (profile?.share_weight ?? true) ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800/70">
          <div>
            <p className="text-xs font-semibold text-slate-200">
              Deli moje lekove i suplemente sa partnerom
            </p>
            <p className="text-[11px] text-slate-500">
              Partner vidi da li si popio današnje termine i može da te podseti
            </p>
          </div>
          <button
            type="button"
            disabled={togglingMeds}
            onClick={() => void handleToggleShareMeds()}
            className={`w-12 h-7 rounded-full transition relative shrink-0 ${
              (profile?.share_medications ?? true) ? 'bg-emerald-500' : 'bg-slate-700'
            }`}
            aria-label="Prekidač za deljenje lekova i suplemenata"
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow absolute top-1 transition-all ${
                (profile?.share_medications ?? true) ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          disabled={busyAction}
          onClick={() => void handleUnlink()}
          className="w-full py-2.5 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
        >
          <Unlink className="w-3.5 h-3.5" /> Prekini vezu sa partnerom
        </button>
      </section>
    </div>
  );
}
