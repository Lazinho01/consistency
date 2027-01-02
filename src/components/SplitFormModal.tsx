import { useEffect, useState, type FormEvent } from 'react';
import { Dumbbell, Loader2, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import type { SplitColor, WorkoutSplit } from '../types/database';

interface SplitFormModalProps {
  open: boolean;
  editing?: WorkoutSplit | null;
  onClose: () => void;
  onSaved: () => void;
}

const SPLIT_PRESETS = ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'Full Body', 'Kardio'];

const COLOR_OPTIONS: { id: SplitColor; bg: string; ring: string }[] = [
  { id: 'emerald', bg: 'bg-emerald-500', ring: 'ring-emerald-400' },
  { id: 'cyan', bg: 'bg-cyan-500', ring: 'ring-cyan-400' },
  { id: 'violet', bg: 'bg-violet-500', ring: 'ring-violet-400' },
  { id: 'amber', bg: 'bg-amber-500', ring: 'ring-amber-400' },
  { id: 'rose', bg: 'bg-rose-500', ring: 'ring-rose-400' },
];

export function SplitFormModal({ open, editing = null, onClose, onSaved }: SplitFormModalProps) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [color, setColor] = useState<SplitColor>('emerald');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editing) {
      setName(editing.name);
      setColor(editing.color);
      setNotes(editing.notes ?? '');
    } else {
      setName('');
      setColor('emerald');
      setNotes('');
    }
  }, [open, editing]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!name.trim()) {
      setError('Unesi naziv treninga (npr. Push).');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (editing) {
        const { error: updErr } = await supabase
          .from('workout_splits')
          .update({
            name: name.trim(),
            color,
            notes: notes.trim() || null,
          })
          .eq('id', editing.id);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase.from('workout_splits').insert({
          user_id: user.id,
          name: name.trim(),
          color,
          notes: notes.trim() || null,
        });
        if (insErr) throw insErr;
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri čuvanju treninga.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editing) return;
    if (!window.confirm(`Obrisati trening "${editing.name}" i sve njegove vežbe?`)) return;
    setSaving(true);
    try {
      const { error: delErr } = await supabase
        .from('workout_splits')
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
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 safe-bottom shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Dumbbell className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-base">
                {editing ? 'Izmeni trening' : 'Novi trening (split)'}
              </h3>
              <p className="text-xs text-slate-400">npr. Push, Pull, Legs, Upper...</p>
            </div>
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
          <div className="flex gap-1.5 flex-wrap">
            {SPLIT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setName(preset)}
                className="px-2.5 py-1 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 transition"
              >
                {preset}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs text-slate-400 pl-1">Naziv treninga *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="npr. Push"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-400 pl-1">Boja kartice</label>
            <div className="flex gap-3 pl-1">
              {COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setColor(opt.id)}
                  className={`w-8 h-8 rounded-full ${opt.bg} transition ${
                    color === opt.id ? `ring-2 ring-offset-2 ring-offset-slate-900 ${opt.ring}` : 'opacity-50 hover:opacity-80'
                  }`}
                  aria-label={opt.id}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-slate-400 pl-1">Beleška (opciono)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="npr. Grudi, ramena, triceps"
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
                aria-label="Obriši trening"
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
              {editing ? 'Sačuvaj izmene' : 'Kreiraj trening'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
