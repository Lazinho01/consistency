import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Edit3, Loader2, Plus, Trash2, Trophy, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { getTodayISO } from '../lib/nutrition';
import type { WorkoutExercise, WorkoutSetLog } from '../types/database';

interface ExerciseDetailModalProps {
  exercise: WorkoutExercise | null;
  onClose: () => void;
  onEditExercise: (exercise: WorkoutExercise) => void;
  onUpdated: () => void;
}

function shortDate(dateISO: string): string {
  const [, m, d] = dateISO.split('-');
  return `${Number(d)}.${Number(m)}.`;
}

export function ExerciseDetailModal({
  exercise,
  onClose,
  onEditExercise,
  onUpdated,
}: ExerciseDetailModalProps) {
  const { user } = useAuth();
  const [currentExercise, setCurrentExercise] = useState<WorkoutExercise | null>(exercise);
  const [logs, setLogs] = useState<WorkoutSetLog[]>([]);
  const [loading, setLoading] = useState(false);

  const [weightInput, setWeightInput] = useState('');
  const [repsInput, setRepsInput] = useState('8');
  const [saving, setSaving] = useState(false);
  const [newPrBanner, setNewPrBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const todayISO = getTodayISO();

  useEffect(() => {
    setCurrentExercise(exercise);
    setNewPrBanner(null);
    setError(null);
  }, [exercise]);

  const loadLogs = useCallback(async () => {
    if (!user || !exercise) return;
    setLoading(true);
    try {
      const { data } = await supabase
        .from('workout_set_logs')
        .select('*')
        .eq('exercise_id', exercise.id)
        .order('logged_date', { ascending: false })
        .order('set_number', { ascending: true })
        .limit(150);

      const list = (data as WorkoutSetLog[] | null) ?? [];
      setLogs(list);

      // Prefill inputs from latest logged set (or PR weight) for fast gym entry
      if (list.length > 0) {
        const latestDate = list[0].logged_date;
        const latestDaySets = list.filter((l) => l.logged_date === latestDate);
        const lastSet = latestDaySets[latestDaySets.length - 1];
        setWeightInput(String(lastSet.weight_kg));
        setRepsInput(String(lastSet.reps));
      } else if (exercise.best_weight_kg !== null) {
        setWeightInput(String(exercise.best_weight_kg));
        setRepsInput(String(exercise.best_reps ?? 8));
      } else {
        setWeightInput('');
        setRepsInput('8');
      }
    } finally {
      setLoading(false);
    }
  }, [user, exercise]);

  useEffect(() => {
    if (exercise) void loadLogs();
  }, [exercise, loadLogs]);

  const todaySets = useMemo(
    () =>
      logs
        .filter((l) => l.logged_date === todayISO)
        .sort((a, b) => a.set_number - b.set_number),
    [logs, todayISO]
  );

  const previousSessions = useMemo(() => {
    const grouped = new Map<string, WorkoutSetLog[]>();
    for (const l of logs) {
      if (l.logged_date === todayISO) continue;
      const arr = grouped.get(l.logged_date) ?? [];
      arr.push(l);
      grouped.set(l.logged_date, arr);
    }
    return Array.from(grouped.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 6);
  }, [logs, todayISO]);

  const chartData = useMemo(() => {
    const maxByDate = new Map<string, number>();
    for (const l of logs) {
      const prev = maxByDate.get(l.logged_date) ?? -1;
      const w = Number(l.weight_kg);
      if (w > prev) maxByDate.set(l.logged_date, w);
    }
    return Array.from(maxByDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-20)
      .map(([d, maxKg]) => ({ date: shortDate(d), kg: maxKg }));
  }, [logs]);

  if (!currentExercise) return null;

  const handleLogSet = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setNewPrBanner(null);

    const w = Number(weightInput.replace(',', '.'));
    const r = parseInt(repsInput, 10);
    if (!Number.isFinite(w) || w < 0) {
      setError('Unesi validnu kilažu u kg (npr. 80 ili 0 za telesnu težinu).');
      return;
    }
    if (!Number.isFinite(r) || r <= 0) {
      setError('Unesi validan broj ponavljanja.');
      return;
    }

    const curBestW =
      currentExercise.best_weight_kg !== null ? Number(currentExercise.best_weight_kg) : null;
    const curBestR = currentExercise.best_reps ?? 0;
    const isNewPr =
      curBestW === null || w > curBestW || (w === curBestW && r > curBestR);

    const nextSetNum =
      todaySets.length > 0 ? Math.max(...todaySets.map((s) => s.set_number)) + 1 : 1;

    setSaving(true);
    try {
      const { data: inserted, error: insErr } = await supabase
        .from('workout_set_logs')
        .insert({
          user_id: user.id,
          exercise_id: currentExercise.id,
          logged_date: todayISO,
          set_number: nextSetNum,
          weight_kg: w,
          reps: r,
          is_pr: isNewPr,
        })
        .select('*')
        .single();

      if (insErr) throw insErr;

      if (isNewPr) {
        const { data: updEx } = await supabase
          .from('workout_exercises')
          .update({
            best_weight_kg: w,
            best_reps: r,
            best_achieved_at: todayISO,
          })
          .eq('id', currentExercise.id)
          .select('*')
          .single();

        if (updEx) setCurrentExercise(updEx as WorkoutExercise);
        setNewPrBanner(`Novi Personal Best: ${w} kg × ${r}!`);
      }

      if (inserted) {
        setLogs((prev) => [inserted as WorkoutSetLog, ...prev]);
      }
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri čuvanju serije.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSet = async (id: string) => {
    const { error: delErr } = await supabase.from('workout_set_logs').delete().eq('id', id);
    if (!delErr) {
      setLogs((prev) => prev.filter((l) => l.id !== id));
      onUpdated();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md h-[90dvh] sm:h-auto sm:max-h-[88dvh] bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl flex flex-col safe-bottom shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="font-bold text-base text-white truncate">{currentExercise.name}</h3>
            <p className="text-xs text-slate-400">
              Cilj: {currentExercise.target_sets} × {currentExercise.target_reps}
              {currentExercise.notes ? ` · ${currentExercise.notes}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onEditExercise(currentExercise)}
              className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
              aria-label="Izmeni vežbu"
              title="Izmeni vežbu ili ručno upiši PR"
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Personal Best Banner */}
          <div className="rounded-2xl bg-gradient-to-r from-amber-500/15 to-orange-500/10 border border-amber-500/30 p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
                <Trophy className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-amber-300/90">Personal Best (PR)</p>
                <p className="text-lg font-bold text-white">
                  {currentExercise.best_weight_kg !== null
                    ? `${Number(currentExercise.best_weight_kg)} kg × ${currentExercise.best_reps ?? 1}`
                    : 'Još nije postavljen'}
                </p>
              </div>
            </div>
            {currentExercise.best_achieved_at && (
              <span className="text-[11px] text-amber-200/70 shrink-0">
                {shortDate(currentExercise.best_achieved_at)}
              </span>
            )}
          </div>

          {newPrBanner && (
            <div className="rounded-2xl bg-amber-400/20 border border-amber-400/50 px-3.5 py-2.5 text-xs font-semibold text-amber-200 flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
              {newPrBanner}
            </div>
          )}

          {error && (
            <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* Quick Log Set Form */}
          <form
            onSubmit={handleLogSet}
            className="rounded-2xl bg-slate-950/80 border border-slate-800 p-3.5 space-y-2.5"
          >
            <p className="text-xs font-semibold text-slate-300">Zapiši današnju seriju</p>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] text-slate-500 pl-1">Kilaža (kg)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="0"
                  required
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  placeholder="kg"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm font-semibold text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] text-slate-500 pl-1">Ponavljanja</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  required
                  value={repsInput}
                  onChange={(e) => setRepsInput(e.target.value)}
                  placeholder="reps"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm font-semibold text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1 transition disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Serija
                </button>
              </div>
            </div>
          </form>

          {/* Today's Sets */}
          {todaySets.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-300 pl-1">
                Danas ({todaySets.length}{' '}
                {todaySets.length === 1 ? 'serija' : 'serije'})
              </p>
              <ul className="space-y-1.5">
                {todaySets.map((s, idx) => (
                  <li
                    key={s.id}
                    className="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-slate-800 text-slate-400 text-[10px] font-bold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <span className="font-semibold text-white">
                        {Number(s.weight_kg)} kg × {s.reps}
                      </span>
                      {s.is_pr && (
                        <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-bold flex items-center gap-0.5">
                          <Trophy className="w-2.5 h-2.5" /> PR
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSet(s.id)}
                      className="p-1 rounded-lg text-slate-500 hover:text-rose-400"
                      aria-label="Obriši seriju"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Strength Progress Chart */}
          {chartData.length >= 2 && (
            <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-3 space-y-2">
              <p className="text-xs font-semibold text-slate-300">Napredak snage (max kg)</p>
              <div className="h-36 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="date" stroke="#64748b" tick={{ fontSize: 10 }} />
                    <YAxis stroke="#64748b" tick={{ fontSize: 10 }} domain={['dataMin - 5', 'dataMax + 5']} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '10px',
                        fontSize: '11px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="kg"
                      name="Max kg"
                      stroke="#fbbf24"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: '#fbbf24' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Previous Sessions History */}
          {loading ? (
            <div className="py-6 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
            </div>
          ) : previousSessions.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-400 pl-1">Prethodni treninzi</p>
              <div className="space-y-1.5">
                {previousSessions.map(([dt, sets]) => (
                  <div
                    key={dt}
                    className="rounded-xl bg-slate-950/50 border border-slate-800/70 px-3 py-2 text-xs space-y-1"
                  >
                    <p className="text-[11px] font-semibold text-slate-400">{shortDate(dt)}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {sets
                        .sort((a, b) => a.set_number - b.set_number)
                        .map((s) => (
                          <span
                            key={s.id}
                            className={`px-2 py-0.5 rounded-lg text-[11px] ${
                              s.is_pr
                                ? 'bg-amber-500/15 text-amber-300 font-semibold'
                                : 'bg-slate-800/80 text-slate-300'
                            }`}
                          >
                            {Number(s.weight_kg)}×{s.reps}
                          </span>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
