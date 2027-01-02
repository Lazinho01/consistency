import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Dumbbell, Loader2, Plus, Scale, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { getTodayISO, round0, round1, shiftDateISO } from '../lib/nutrition';
import { GymMonthlyCard } from '../components/GymMonthlyCard';
import { WorkoutsSection } from '../components/WorkoutsSection';
import type {
  FoodLog,
  GymCheckin,
  StepLog,
  WaterLog,
  WeightLog,
  WorkoutSplit,
} from '../types/database';

type RangeDays = 7 | 30 | 90;

function shortDateLabel(dateISO: string): string {
  const [, m, d] = dateISO.split('-');
  return `${Number(d)}.${Number(m)}.`;
}

export function ProgressPage() {
  const { user, profile } = useAuth();
  const [subTab, setSubTab] = useState<'workouts' | 'stats'>('workouts');
  const [range, setRange] = useState<RangeDays>(30);
  const [loading, setLoading] = useState(true);
  const [splits, setSplits] = useState<WorkoutSplit[]>([]);

  const [weightLogs, setWeightLogs] = useState<WeightLog[]>([]);
  const [foodLogs, setFoodLogs] = useState<Pick<FoodLog, 'logged_date' | 'kcal'>[]>([]);
  const [waterLogs, setWaterLogs] = useState<Pick<WaterLog, 'logged_date' | 'amount_ml'>[]>([]);
  const [stepLogs, setStepLogs] = useState<Pick<StepLog, 'logged_date' | 'steps'>[]>([]);
  const [gymCheckins, setGymCheckins] = useState<GymCheckin[]>([]);
  const [gymMonth, setGymMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  });

  // New weight entry
  const [weightDate, setWeightDate] = useState(getTodayISO);
  const [weightInput, setWeightInput] = useState('');
  const [weightNote, setWeightNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const startISO = shiftDateISO(getTodayISO(), -(range - 1));

    try {
      const [wRes, fRes, waRes, gymRes, stepRes] = await Promise.all([
        supabase
          .from('weight_logs')
          .select('*')
          .eq('user_id', user.id)
          .order('logged_date', { ascending: false })
          .limit(120),
        supabase
          .from('food_logs')
          .select('logged_date, kcal')
          .eq('user_id', user.id)
          .gte('logged_date', startISO),
        supabase
          .from('water_logs')
          .select('logged_date, amount_ml')
          .eq('user_id', user.id)
          .gte('logged_date', startISO),
        supabase
          .from('gym_checkins')
          .select('*')
          .eq('user_id', user.id)
          .order('checked_in_at', { ascending: false })
          .limit(200),
        supabase
          .from('step_logs')
          .select('logged_date, steps')
          .eq('user_id', user.id)
          .gte('logged_date', startISO),
      ]);

      if (wRes.data) setWeightLogs(wRes.data as WeightLog[]);
      if (fRes.data) setFoodLogs(fRes.data as Pick<FoodLog, 'logged_date' | 'kcal'>[]);
      if (waRes.data) setWaterLogs(waRes.data as Pick<WaterLog, 'logged_date' | 'amount_ml'>[]);
      if (gymRes.data) setGymCheckins(gymRes.data as GymCheckin[]);
      if (stepRes.data) setStepLogs(stepRes.data as Pick<StepLog, 'logged_date' | 'steps'>[]);
    } finally {
      setLoading(false);
    }
  }, [user, range]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleAddWeight = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);

    const parsed = Number(weightInput.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 20 || parsed >= 400) {
      setError('Unesi validnu telesnu težinu u kg (npr. 82.4).');
      return;
    }

    setSaving(true);
    try {
      const { error: insErr } = await supabase.from('weight_logs').insert({
        user_id: user.id,
        logged_date: weightDate,
        weight_kg: parsed,
        note: weightNote.trim() || null,
      });
      if (insErr) throw insErr;

      setWeightInput('');
      setWeightNote('');
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri čuvanju merenja.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteWeight = async (id: string) => {
    const { error: delErr } = await supabase.from('weight_logs').delete().eq('id', id);
    if (!delErr) {
      setWeightLogs((prev) => prev.filter((w) => w.id !== id));
    }
  };

  const handleDeleteCheckin = async (id: string) => {
    if (!window.confirm('Obrisati ovaj ulazak u teretanu?')) return;
    const { error: delErr } = await supabase.from('gym_checkins').delete().eq('id', id);
    if (!delErr) {
      setGymCheckins((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const handleTagCheckinSplit = async (checkinId: string, splitId: string | null) => {
    const { error: updErr } = await supabase
      .from('gym_checkins')
      .update({ split_id: splitId })
      .eq('id', checkinId);
    if (!updErr) {
      setGymCheckins((prev) =>
        prev.map((c) => (c.id === checkinId ? { ...c, split_id: splitId } : c))
      );
    }
  };

  const shiftGymMonth = (delta: number) => {
    setGymMonth((prev) => {
      const dt = new Date(prev.year, prev.monthIndex + delta, 1);
      return { year: dt.getFullYear(), monthIndex: dt.getMonth() };
    });
  };

  const startISO = useMemo(() => shiftDateISO(getTodayISO(), -(range - 1)), [range]);

  const weightChartData = useMemo(() => {
    return weightLogs
      .filter((w) => w.logged_date >= startISO)
      .slice()
      .reverse()
      .map((w) => ({
        date: shortDateLabel(w.logged_date),
        weight: Number(w.weight_kg),
      }));
  }, [weightLogs, startISO]);

  const dailySeries = useMemo(() => {
    const kcalByDate = new Map<string, number>();
    for (const f of foodLogs) {
      kcalByDate.set(f.logged_date, (kcalByDate.get(f.logged_date) ?? 0) + Number(f.kcal));
    }

    const waterByDate = new Map<string, number>();
    for (const w of waterLogs) {
      waterByDate.set(w.logged_date, (waterByDate.get(w.logged_date) ?? 0) + Number(w.amount_ml));
    }

    const stepsByDate = new Map<string, number>();
    for (const s of stepLogs) {
      stepsByDate.set(s.logged_date, Number(s.steps));
    }

    const daysCount = Math.min(range, 30);
    const today = getTodayISO();
    const arr: { date: string; kcal: number; water: number; steps: number }[] = [];
    for (let i = daysCount - 1; i >= 0; i--) {
      const d = shiftDateISO(today, -i);
      arr.push({
        date: shortDateLabel(d),
        kcal: round0(kcalByDate.get(d) ?? 0),
        water: round0(waterByDate.get(d) ?? 0),
        steps: round0(stepsByDate.get(d) ?? 0),
      });
    }
    return arr;
  }, [foodLogs, waterLogs, stepLogs, range]);

  const avgSteps = useMemo(() => {
    const activeDays = stepLogs.filter((s) => s.steps > 0);
    if (activeDays.length === 0) return 0;
    return Math.round(
      activeDays.reduce((sum, s) => sum + Number(s.steps), 0) / activeDays.length
    );
  }, [stepLogs]);

  const latestWeight = weightLogs[0]?.weight_kg ? Number(weightLogs[0].weight_kg) : null;
  const oldestInPeriod =
    weightChartData.length >= 2 ? weightChartData[0].weight : null;
  const weightDelta =
    latestWeight !== null && oldestInPeriod !== null
      ? round1(latestWeight - oldestInPeriod)
      : null;

  const targetWeight = profile?.target_weight_kg ? Number(profile.target_weight_kg) : null;

  return (
    <div className="space-y-4">
      <header className="pt-1 flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Napredak</h1>
          <p className="text-xs text-slate-400">
            {subTab === 'workouts'
              ? 'Treninzi, vežbe, PR-ovi i dolasci u teretanu'
              : 'Telesna težina i trend koraka, kalorija i vode'}
          </p>
        </div>

        {subTab === 'stats' && (
          <div className="flex bg-slate-900 p-1 rounded-2xl border border-slate-800 text-xs">
            {([7, 30, 90] as RangeDays[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setRange(d)}
                className={`px-2.5 py-1 rounded-xl font-semibold transition ${
                  range === d ? 'bg-slate-800 text-emerald-400' : 'text-slate-400'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Sub-tab switcher: Treninzi | Statistika */}
      <div className="grid grid-cols-2 bg-slate-900 p-1 rounded-2xl border border-slate-800">
        <button
          type="button"
          onClick={() => setSubTab('workouts')}
          className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
            subTab === 'workouts' ? 'bg-slate-800 text-white shadow' : 'text-slate-400'
          }`}
        >
          <Dumbbell className="w-3.5 h-3.5" /> Treninzi
        </button>
        <button
          type="button"
          onClick={() => setSubTab('stats')}
          className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
            subTab === 'stats' ? 'bg-slate-800 text-white shadow' : 'text-slate-400'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" /> Statistika
        </button>
      </div>

      {subTab === 'workouts' ? (
        <div className="space-y-4">
          <WorkoutsSection onSplitsLoaded={setSplits} />

          <GymMonthlyCard
            title="Teretana — Dolasci"
            year={gymMonth.year}
            monthIndex={gymMonth.monthIndex}
            checkins={gymCheckins}
            splits={splits}
            onPrevMonth={() => shiftGymMonth(-1)}
            onNextMonth={() => shiftGymMonth(1)}
            onDelete={(id) => void handleDeleteCheckin(id)}
            onTagSplit={(cid, sid) => void handleTagCheckinSplit(cid, sid)}
          />
        </div>
      ) : (
        <>
          {/* Weight Stats Row */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-2xl bg-slate-900/75 border border-slate-800 p-3 text-center">
          <p className="text-[11px] text-slate-400">Trenutno</p>
          <p className="text-lg font-bold text-white mt-0.5">
            {latestWeight !== null ? `${latestWeight} kg` : '—'}
          </p>
        </div>
        <div className="rounded-2xl bg-slate-900/75 border border-slate-800 p-3 text-center">
          <p className="text-[11px] text-slate-400">Promena ({range}d)</p>
          <p
            className={`text-lg font-bold mt-0.5 ${
              weightDelta === null
                ? 'text-slate-400'
                : weightDelta <= 0
                  ? 'text-emerald-400'
                  : 'text-amber-400'
            }`}
          >
            {weightDelta !== null ? `${weightDelta > 0 ? '+' : ''}${weightDelta} kg` : '—'}
          </p>
        </div>
        <div className="rounded-2xl bg-slate-900/75 border border-slate-800 p-3 text-center">
          <p className="text-[11px] text-slate-400">Cilj</p>
          <p className="text-lg font-bold text-cyan-400 mt-0.5">
            {targetWeight !== null ? `${targetWeight} kg` : '—'}
          </p>
        </div>
      </div>

      {/* Log Weight Card */}
      <section className="rounded-3xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
            <Scale className="w-4 h-4" />
          </div>
          <h2 className="text-sm font-semibold">Unesi merenje težine</h2>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleAddWeight} className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min="25"
              max="350"
              required
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              placeholder="Težina (kg)"
              className="px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <input
              type="date"
              value={weightDate}
              onChange={(e) => setWeightDate(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={weightNote}
              onChange={(e) => setWeightNote(e.target.value)}
              placeholder="Beleška (npr. ujutru pre doručka)"
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1 shrink-0 transition disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Sačuvaj
            </button>
          </div>
        </form>
      </section>

      {loading ? (
        <div className="py-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
        </div>
      ) : (
        <>
          {/* Weight Chart */}
          <section className="rounded-3xl bg-slate-900/75 border border-slate-800 p-4 space-y-3">
            <h2 className="text-sm font-semibold">Grafikon telesne težine (kg)</h2>
            {weightChartData.length < 2 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                Dodaj bar 2 merenja težine u izabranom periodu da vidiš liniju napretka.
              </p>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={weightChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="date" stroke="#64748b" tick={{ fontSize: 11 }} />
                    <YAxis
                      stroke="#64748b"
                      tick={{ fontSize: 11 }}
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
                    {targetWeight && (
                      <ReferenceLine
                        y={targetWeight}
                        stroke="#22d3ee"
                        strokeDasharray="4 4"
                        label={{ value: 'Cilj', fill: '#22d3ee', fontSize: 10, position: 'insideTopRight' }}
                      />
                    )}
                    <Line
                      type="monotone"
                      dataKey="weight"
                      name="Težina (kg)"
                      stroke="#34d399"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: '#34d399' }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Steps Chart */}
          <section className="rounded-3xl bg-slate-900/75 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Dnevni koraci</h2>
              <span className="text-[11px] text-slate-400">
                {avgSteps > 0
                  ? `Prosek: ${avgSteps.toLocaleString('sr-RS')} · `
                  : ''}
                Cilj: {(profile?.daily_step_goal ?? 10000).toLocaleString('sr-RS')}
              </span>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailySeries} margin={{ top: 8, right: 6, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis dataKey="date" stroke="#64748b" tick={{ fontSize: 10 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine
                    y={profile?.daily_step_goal ?? 10000}
                    stroke="#f59e0b"
                    strokeDasharray="4 4"
                  />
                  <Bar dataKey="steps" name="Koraci" fill="#fbbf24" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Calories Chart */}
          <section className="rounded-3xl bg-slate-900/75 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Dnevne kalorije (kcal)</h2>
              <span className="text-[11px] text-slate-400">
                Cilj: {profile?.daily_calorie_goal ?? 2200} kcal
              </span>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailySeries} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis dataKey="date" stroke="#64748b" tick={{ fontSize: 10 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine
                    y={profile?.daily_calorie_goal ?? 2200}
                    stroke="#f59e0b"
                    strokeDasharray="4 4"
                  />
                  <Bar dataKey="kcal" name="Kalorije" fill="#34d399" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Water Chart */}
          <section className="rounded-3xl bg-slate-900/75 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Dnevni unos vode (ml)</h2>
              <span className="text-[11px] text-slate-400">
                Cilj: {profile?.water_goal_ml ?? 2500} ml
              </span>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailySeries} margin={{ top: 8, right: 6, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis dataKey="date" stroke="#64748b" tick={{ fontSize: 10 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine
                    y={profile?.water_goal_ml ?? 2500}
                    stroke="#38bdf8"
                    strokeDasharray="4 4"
                  />
                  <Bar dataKey="water" name="Voda (ml)" fill="#22d3ee" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Recent Weight History */}
          <section className="rounded-3xl bg-slate-900/75 border border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800/80">
              <h2 className="text-sm font-semibold">Istorija merenja težine</h2>
            </div>
            {weightLogs.length === 0 ? (
              <p className="px-4 py-5 text-xs text-slate-500 text-center">
                Još nema unetih merenja.
              </p>
            ) : (
              <ul className="divide-y divide-slate-800/60">
                {weightLogs.slice(0, 15).map((w) => (
                  <li key={w.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-100">{w.weight_kg} kg</p>
                      <p className="text-[11px] text-slate-400">
                        {w.logged_date}
                        {w.note ? ` · ${w.note}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteWeight(w.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      aria-label="Obriši merenje"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
        </>
      )}
    </div>
  );
}
