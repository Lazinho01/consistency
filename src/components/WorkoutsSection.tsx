import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Dumbbell,
  Edit3,
  Loader2,
  Plus,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { getTodayISO } from '../lib/nutrition';
import { SplitFormModal } from './SplitFormModal';
import { ExerciseFormModal } from './ExerciseFormModal';
import { ExerciseDetailModal } from './ExerciseDetailModal';
import type {
  SplitColor,
  WorkoutExercise,
  WorkoutSetLog,
  WorkoutSplit,
} from '../types/database';

interface WorkoutsSectionProps {
  onSplitsLoaded?: (splits: WorkoutSplit[]) => void;
}

const SPLIT_COLOR_STYLES: Record<SplitColor, { badge: string; dot: string; border: string }> = {
  emerald: {
    badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    dot: 'bg-emerald-400',
    border: 'hover:border-emerald-500/40',
  },
  cyan: {
    badge: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
    dot: 'bg-cyan-400',
    border: 'hover:border-cyan-500/40',
  },
  violet: {
    badge: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    dot: 'bg-violet-400',
    border: 'hover:border-violet-500/40',
  },
  amber: {
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    dot: 'bg-amber-400',
    border: 'hover:border-amber-500/40',
  },
  rose: {
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    dot: 'bg-rose-400',
    border: 'hover:border-rose-500/40',
  },
};

export function WorkoutsSection({ onSplitsLoaded }: WorkoutsSectionProps) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [creatingTemplate, setCreatingTemplate] = useState(false);

  const [splits, setSplits] = useState<WorkoutSplit[]>([]);
  const [exercises, setExercises] = useState<WorkoutExercise[]>([]);
  const [recentLogs, setRecentLogs] = useState<WorkoutSetLog[]>([]);

  const [activeSplitId, setActiveSplitId] = useState<string | null>(null);
  const [splitModal, setSplitModal] = useState<{ open: boolean; editing?: WorkoutSplit | null }>({
    open: false,
  });
  const [exerciseModal, setExerciseModal] = useState<{
    open: boolean;
    editing?: WorkoutExercise | null;
  }>({ open: false });
  const [selectedExercise, setSelectedExercise] = useState<WorkoutExercise | null>(null);

  const todayISO = getTodayISO();

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [sRes, eRes, lRes] = await Promise.all([
        supabase
          .from('workout_splits')
          .select('*')
          .eq('user_id', user.id)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('workout_exercises')
          .select('*')
          .eq('user_id', user.id)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('workout_set_logs')
          .select('*')
          .eq('user_id', user.id)
          .order('logged_date', { ascending: false })
          .order('set_number', { ascending: true })
          .limit(300),
      ]);

      const loadedSplits = (sRes.data as WorkoutSplit[] | null) ?? [];
      const loadedEx = (eRes.data as WorkoutExercise[] | null) ?? [];
      const loadedLogs = (lRes.data as WorkoutSetLog[] | null) ?? [];

      setSplits(loadedSplits);
      setExercises(loadedEx);
      setRecentLogs(loadedLogs);
      onSplitsLoaded?.(loadedSplits);

      // Keep selected exercise fresh if modal is open
      setSelectedExercise((prev) =>
        prev ? loadedEx.find((e) => e.id === prev.id) ?? null : null
      );
      setActiveSplitId((prev) =>
        prev && loadedSplits.some((s) => s.id === prev) ? prev : null
      );
    } finally {
      setLoading(false);
    }
  }, [user, onSplitsLoaded]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const applyStarterTemplate = async (template: 'ppl' | 'ul') => {
    if (!user) return;
    setCreatingTemplate(true);
    try {
      const rows =
        template === 'ppl'
          ? [
              { user_id: user.id, name: 'Push', color: 'emerald', notes: 'Grudi, ramena, triceps', sort_order: 1 },
              { user_id: user.id, name: 'Pull', color: 'cyan', notes: 'Leđa, zadnje rame, biceps', sort_order: 2 },
              { user_id: user.id, name: 'Legs', color: 'violet', notes: 'Kvadriceps, zadnja loža, listovi', sort_order: 3 },
            ]
          : [
              { user_id: user.id, name: 'Upper', color: 'emerald', notes: 'Gornji deo tela', sort_order: 1 },
              { user_id: user.id, name: 'Lower', color: 'amber', notes: 'Donji deo tela', sort_order: 2 },
            ];
      await supabase.from('workout_splits').insert(rows);
      await loadAll();
    } finally {
      setCreatingTemplate(false);
    }
  };

  const activeSplit = useMemo(
    () => splits.find((s) => s.id === activeSplitId) ?? null,
    [splits, activeSplitId]
  );

  const activeSplitExercises = useMemo(
    () => exercises.filter((e) => e.split_id === activeSplitId),
    [exercises, activeSplitId]
  );

  // Map exercise_id -> today set count & latest session summary
  const exerciseStats = useMemo(() => {
    const map = new Map<string, { todayCount: number; lastSummary: string | null }>();
    const byEx = new Map<string, WorkoutSetLog[]>();
    for (const log of recentLogs) {
      const arr = byEx.get(log.exercise_id) ?? [];
      arr.push(log);
      byEx.set(log.exercise_id, arr);
    }
    for (const [exId, list] of byEx.entries()) {
      const todayCount = list.filter((l) => l.logged_date === todayISO).length;
      const latestDate = list[0]?.logged_date;
      const latestSets = latestDate
        ? list
            .filter((l) => l.logged_date === latestDate)
            .sort((a, b) => a.set_number - b.set_number)
        : [];
      const lastSummary =
        latestSets.length > 0
          ? latestSets
              .slice(0, 4)
              .map((s) => `${Number(s.weight_kg)}×${s.reps}`)
              .join(' · ')
          : null;
      map.set(exId, { todayCount, lastSummary });
    }
    return map;
  }, [recentLogs, todayISO]);

  if (loading) {
    return (
      <div className="py-10 flex justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
      </div>
    );
  }

  // DRILL-DOWN: SINGLE SPLIT VIEW (e.g. Push)
  if (activeSplit) {
    const style = SPLIT_COLOR_STYLES[activeSplit.color] ?? SPLIT_COLOR_STYLES.emerald;
    return (
      <>
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveSplitId(null)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-200 hover:text-white transition"
            >
              <ArrowLeft className="w-4 h-4" /> Svi treninzi
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSplitModal({ open: true, editing: activeSplit })}
                className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
                aria-label="Izmeni trening"
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setExerciseModal({ open: true, editing: null })}
                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1 transition"
              >
                <Plus className="w-4 h-4" /> Vežba
              </button>
            </div>
          </div>

          <div className="rounded-3xl bg-slate-900/80 border border-slate-800 p-4 flex items-center gap-3">
            <div className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${style.badge}`}>
              <Dumbbell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-white truncate">{activeSplit.name}</h2>
              <p className="text-xs text-slate-400 truncate">
                {activeSplit.notes || `${activeSplitExercises.length} vežbi u planu`}
              </p>
            </div>
          </div>

          {activeSplitExercises.length === 0 ? (
            <div className="rounded-3xl bg-slate-900/60 border border-dashed border-slate-800 p-7 text-center space-y-3">
              <p className="text-sm font-medium text-slate-300">
                Još nema vežbi u treningu {activeSplit.name}
              </p>
              <p className="text-xs text-slate-500">
                Dodaj svoje vežbe, upiši Personal Best (PR) i prati serije kroz vreme.
              </p>
              <button
                type="button"
                onClick={() => setExerciseModal({ open: true, editing: null })}
                className="px-4 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-xs"
              >
                + Dodaj prvu vežbu
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeSplitExercises.map((ex) => {
                const stats = exerciseStats.get(ex.id);
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => setSelectedExercise(ex)}
                    className="w-full text-left rounded-2xl bg-slate-900/80 hover:bg-slate-800/80 border border-slate-800/90 p-3.5 transition space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-white truncate">{ex.name}</p>
                        <p className="text-[11px] text-slate-400">
                          Cilj: {ex.target_sets} × {ex.target_reps}
                          {stats && stats.todayCount > 0 ? (
                            <span className="text-emerald-400 font-semibold">
                              {' '}
                              · Danas: {stats.todayCount} ser.
                            </span>
                          ) : null}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {ex.best_weight_kg !== null ? (
                          <span className="px-2 py-1 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center gap-1">
                            <Trophy className="w-3 h-3" />
                            {Number(ex.best_weight_kg)}kg×{ex.best_reps ?? 1}
                          </span>
                        ) : (
                          <span className="px-2 py-1 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-500">
                            + PR / serija
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 text-slate-500" />
                      </div>
                    </div>

                    {stats?.lastSummary && (
                      <p className="text-[11px] text-slate-400 bg-slate-950/70 rounded-xl px-2.5 py-1.5 truncate">
                        Poslednje serije: <span className="text-slate-200">{stats.lastSummary}</span>
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <SplitFormModal
          open={splitModal.open}
          editing={splitModal.editing}
          onClose={() => setSplitModal({ open: false })}
          onSaved={() => void loadAll()}
        />

        <ExerciseFormModal
          open={exerciseModal.open}
          split={activeSplit}
          editing={exerciseModal.editing}
          onClose={() => setExerciseModal({ open: false })}
          onSaved={() => void loadAll()}
        />

        <ExerciseDetailModal
          exercise={selectedExercise}
          onClose={() => setSelectedExercise(null)}
          onEditExercise={(ex) => {
            setSelectedExercise(null);
            setExerciseModal({ open: true, editing: ex });
          }}
          onUpdated={() => void loadAll()}
        />
      </>
    );
  }

  // TOP LEVEL: WORKOUT SPLITS LIST
  return (
    <>
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-200">Moji treninzi i PR-ovi</h2>
            <p className="text-xs text-slate-400">Izaberi trening da otvoriš vežbe i rekorde</p>
          </div>
          <button
            type="button"
            onClick={() => setSplitModal({ open: true, editing: null })}
            className="px-3.5 py-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1 shrink-0 transition"
          >
            <Plus className="w-4 h-4" /> Trening
          </button>
        </div>

        {splits.length === 0 ? (
          <div className="rounded-3xl bg-slate-900/75 border border-slate-800 p-5 space-y-4 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-white">Kreni sa svojim planom treninga</h3>
              <p className="text-xs text-slate-400">
                Ubaci gotov split na 1 klik ili kreiraj svoj, pa unutra dodaj vežbe i Personal Best rekorde.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={creatingTemplate}
                onClick={() => void applyStarterTemplate('ppl')}
                className="py-2.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-semibold text-xs transition"
              >
                + Push / Pull / Legs
              </button>
              <button
                type="button"
                disabled={creatingTemplate}
                onClick={() => void applyStarterTemplate('ul')}
                className="py-2.5 px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 font-semibold text-xs transition"
              >
                + Upper / Lower
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {splits.map((split) => {
              const splitEx = exercises.filter((e) => e.split_id === split.id);
              const prCount = splitEx.filter((e) => e.best_weight_kg !== null).length;
              const style = SPLIT_COLOR_STYLES[split.color] ?? SPLIT_COLOR_STYLES.emerald;

              return (
                <div
                  key={split.id}
                  className={`rounded-3xl bg-slate-900/80 border border-slate-800/90 ${style.border} p-4 flex items-center justify-between gap-3 transition`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSplitId(split.id)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left"
                  >
                    <div
                      className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${style.badge}`}
                    >
                      <Dumbbell className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-base text-white truncate">{split.name}</p>
                      <p className="text-xs text-slate-400 truncate">
                        {splitEx.length} {splitEx.length === 1 ? 'vežba' : 'vežbi'}
                        {prCount > 0 ? ` · ${prCount} PR` : ''}
                        {split.notes ? ` · ${split.notes}` : ''}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSplitModal({ open: true, editing: split })}
                      className="p-2 rounded-xl text-slate-500 hover:text-white hover:bg-slate-800 transition"
                      aria-label="Izmeni trening"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSplitId(split.id)}
                      className="p-2 rounded-xl text-slate-400 hover:text-white"
                      aria-label="Otvori trening"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <SplitFormModal
        open={splitModal.open}
        editing={splitModal.editing}
        onClose={() => setSplitModal({ open: false })}
        onSaved={() => void loadAll()}
      />
    </>
  );
}
