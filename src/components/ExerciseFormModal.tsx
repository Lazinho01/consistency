import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Trash2, Trophy, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { getTodayISO } from '../lib/nutrition';
import type { WorkoutExercise, WorkoutSplit } from '../types/database';

interface ExerciseFormModalProps {
  open: boolean;
  split: WorkoutSplit;
  editing?: WorkoutExercise | null;
  onClose: () => void;
  onSaved: () => void;
}

function getExerciseSuggestions(splitName: string): string[] {
  const lower = splitName.toLowerCase();
  if (lower.includes('push') || lower.includes('grudi')) {
    return [
      'Bench Press',
      'Kosi potisak bučicama',
      'Potisak za ramena',
      'Lateralno dizanje',
      'Triceps kanap',
      'Propadanja',
    ];
  }
  if (lower.includes('pull') || lower.includes('leđa') || lower.includes('ledja')) {
    return [
      'Zgibovi',
      'Lat mašina',
      'Veslanje u pretklonu',
      'Sedeće veslanje',
      'Face Pull',
      'Biceps pregib šipkom',
    ];
  }
  if (lower.includes('leg') || lower.includes('nog')) {
    return [
      'Čučanj',
      'Leg Press',
      'Rumunsko mrtvo dizanje',
      'Leg Extension',
      'Leg Curl',
      'Listovi na mašini',
    ];
  }
  return ['Bench Press', 'Čučanj', 'Mrtvo dizanje', 'Zgibovi', 'Potisak za ramena'];
}

export function ExerciseFormModal({
  open,
  split,
  editing = null,
  onClose,
  onSaved,
}: ExerciseFormModalProps) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [targetSets, setTargetSets] = useState('3');
  const [targetReps, setTargetReps] = useState('8-12');
  const [bestWeight, setBestWeight] = useState('');
  const [bestReps, setBestReps] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editing) {
      setName(editing.name);
      setTargetSets(String(editing.target_sets));
      setTargetReps(editing.target_reps);
      setBestWeight(editing.best_weight_kg !== null ? String(editing.best_weight_kg) : '');
      setBestReps(editing.best_reps !== null ? String(editing.best_reps) : '');
      setNotes(editing.notes ?? '');
    } else {
      setName('');
      setTargetSets('3');
      setTargetReps('8-12');
      setBestWeight('');
      setBestReps('');
      setNotes('');
    }
  }, [open, editing]);

  if (!open) return null;

  const suggestions = getExerciseSuggestions(split.name);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!name.trim()) {
      setError('Unesi naziv vežbe.');
      return;
    }

    const parsedSets = Math.max(1, Math.min(30, parseInt(targetSets, 10) || 3));
    const parsedBestW = bestWeight.trim() ? Number(bestWeight.replace(',', '.')) : null;
    const parsedBestR = bestReps.trim() ? parseInt(bestReps, 10) : null;

    if (parsedBestW !== null && (!Number.isFinite(parsedBestW) || parsedBestW < 0)) {
      setError('Unesi validnu PR kilažu u kg.');
      return;
    }
    if (parsedBestR !== null && (!Number.isFinite(parsedBestR) || parsedBestR <= 0)) {
      setError('Broj ponavljanja za PR mora biti veći od 0.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const prChanged =
        parsedBestW !== null &&
        (parsedBestW !== editing?.best_weight_kg || parsedBestR !== editing?.best_reps);

      const payload = {
        name: name.trim(),
        target_sets: parsedSets,
        target_reps: targetReps.trim() || '8-12',
        best_weight_kg: parsedBestW,
        best_reps: parsedBestW !== null ? parsedBestR ?? 1 : null,
        best_achieved_at:
          parsedBestW !== null
            ? prChanged
              ? getTodayISO()
              : editing?.best_achieved_at ?? getTodayISO()
            : null,
        notes: notes.trim() || null,
      };

      if (editing) {
        const { error: updErr } = await supabase
          .from('workout_exercises')
          .update(payload)
          .eq('id', editing.id);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase.from('workout_exercises').insert({
          user_id: user.id,
          split_id: split.id,
          ...payload,
        });
        if (insErr) throw insErr;
      }

      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri čuvanju vežbe.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editing) return;
    if (!window.confirm(`Obrisati vežbu "${editing.name}" i njenu istoriju serija?`)) return;
    setSaving(true);
    try {
      const { error: delErr } = await supabase
        .from('workout_exercises')
        .delete()
        .eq('id', editing.id);
      if (delErr) throw delErr;
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri brisanju.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 safe-bottom shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-emerald-400 font-medium">{split.name} trening</p>
            <h3 className="font-semibold text-base">
              {editing ? 'Izmeni vežbu / PR' : 'Nova vežba'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!editing && (
          <div className="space-y-1.5">
            <p className="text-[11px] text-slate-400 pl-1">Brzi predlozi za {split.name}:</p>
            <div className="flex gap-1.5 flex-wrap">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setName(s)}
                  className="px-2.5 py-1 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 transition"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs text-slate-400 pl-1">Naziv vežbe *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="npr. Bench Press"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-slate-400 pl-1">Cilj serija</label>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="30"
                value={targetSets}
                onChange={(e) => setTargetSets(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-400 pl-1">Cilj ponavljanja</label>
              <input
                type="text"
                value={targetReps}
                onChange={(e) => setTargetReps(e.target.value)}
                placeholder="npr. 8-12"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Manual Personal Best section */}
          <div className="rounded-2xl bg-amber-500/5 border border-amber-500/25 p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <Trophy className="w-4 h-4" /> Personal Best (PR — opciono)
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 pl-1">Max kilaža (kg)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="0"
                  value={bestWeight}
                  onChange={(e) => setBestWeight(e.target.value)}
                  placeholder="npr. 100"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 pl-1">Ponavljanja</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={bestReps}
                  onChange={(e) => setBestReps(e.target.value)}
                  placeholder="npr. 5"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-slate-400 pl-1">Beleška (opciono)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="npr. Klupa na 30°, spor spust"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex gap-2 pt-1">
            {editing && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete()}
                className="px-4 py-3 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300"
                aria-label="Obriši vežbu"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? 'Sačuvaj izmene' : 'Dodaj vežbu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
