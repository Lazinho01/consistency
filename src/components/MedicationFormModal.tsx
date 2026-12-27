import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Pill, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { getTodayISO, shiftDateISO } from '../lib/nutrition';
import {
  INTAKE_TIMING_LABELS,
  INTAKE_TIMINGS,
  SUPPLEMENT_PRESETS,
  WEEKDAYS_ISO,
} from '../lib/medications';
import type { IntakeTiming, Medication } from '../types/database';

interface MedicationFormModalProps {
  open: boolean;
  editing?: Medication | null;
  onClose: () => void;
  onSaved: () => void;
}

const DEFAULT_TIMES_BY_FREQ: Record<number, string[]> = {
  1: ['09:00'],
  2: ['08:00', '20:00'],
  3: ['08:00', '14:00', '20:00'],
  4: ['08:00', '12:00', '16:00', '20:00'],
};

export function MedicationFormModal({
  open,
  editing = null,
  onClose,
  onSaved,
}: MedicationFormModalProps) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [dosage, setDosage] = useState('');
  const [intakeTiming, setIntakeTiming] = useState<IntakeTiming>('with_meal');
  const [times, setTimes] = useState<string[]>(['09:00']);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5, 6, 7]);
  const [durationDays, setDurationDays] = useState('');
  const [stockCount, setStockCount] = useState('');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (editing) {
      setName(editing.name);
      setDosage(editing.dosage ?? '');
      setIntakeTiming(editing.intake_timing);
      setTimes(editing.times.length > 0 ? editing.times : ['09:00']);
      setDaysOfWeek(editing.days_of_week.length > 0 ? editing.days_of_week : [1, 2, 3, 4, 5, 6, 7]);
      if (editing.end_date && editing.start_date) {
        const diffMs =
          new Date(editing.end_date).getTime() - new Date(editing.start_date).getTime();
        const diffDays = Math.max(1, Math.round(diffMs / 86400000) + 1);
        setDurationDays(String(diffDays));
      } else {
        setDurationDays('');
      }
      setStockCount(editing.stock_count !== null ? String(editing.stock_count) : '');
      setLowStockThreshold(String(editing.low_stock_threshold ?? 5));
      setNotes(editing.notes ?? '');
    } else {
      setName('');
      setDosage('1 tableta');
      setIntakeTiming('with_meal');
      setTimes(['09:00']);
      setDaysOfWeek([1, 2, 3, 4, 5, 6, 7]);
      setDurationDays('');
      setStockCount('');
      setLowStockThreshold('5');
      setNotes('');
    }
  }, [open, editing]);

  if (!open) return null;

  const setFrequency = (count: number) => {
    const preset = DEFAULT_TIMES_BY_FREQ[count] ?? ['09:00'];
    setTimes((prev) => {
      if (prev.length === count) return prev;
      if (prev.length > count) return prev.slice(0, count);
      const next = [...prev];
      while (next.length < count) {
        next.push(preset[next.length] ?? '12:00');
      }
      return next;
    });
  };

  const toggleDay = (dayNum: number) => {
    setDaysOfWeek((prev) => {
      if (prev.includes(dayNum)) {
        if (prev.length === 1) return prev;
        return prev.filter((d) => d !== dayNum);
      }
      return [...prev, dayNum].sort((a, b) => a - b);
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);

    if (!name.trim()) {
      setError('Unesi naziv leka ili suplementa.');
      return;
    }

    const cleanTimes = Array.from(new Set(times.map((t) => t.trim()).filter(Boolean))).sort();
    if (cleanTimes.length === 0) {
      setError('Unesi bar jedno vreme podsetnika.');
      return;
    }

    const startDate = editing?.start_date ?? getTodayISO();
    const parsedDuration = durationDays.trim() ? parseInt(durationDays, 10) : null;
    const endDate =
      parsedDuration && Number.isFinite(parsedDuration) && parsedDuration > 0
        ? shiftDateISO(startDate, parsedDuration - 1)
        : null;

    const parsedStock = stockCount.trim() !== '' ? Math.max(0, parseInt(stockCount, 10)) : null;
    const parsedThreshold = Math.max(0, parseInt(lowStockThreshold, 10) || 5);

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        dosage: dosage.trim() || null,
        intake_timing: intakeTiming,
        times: cleanTimes,
        days_of_week: daysOfWeek,
        start_date: startDate,
        end_date: endDate,
        stock_count: Number.isFinite(parsedStock) ? parsedStock : null,
        low_stock_threshold: parsedThreshold,
        notes: notes.trim() || null,
        active: true,
      };

      if (editing) {
        const { error: updErr } = await supabase
          .from('medications')
          .update(payload)
          .eq('id', editing.id);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase.from('medications').insert({
          user_id: user.id,
          ...payload,
        });
        if (insErr) throw insErr;
      }

      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri čuvanju leka.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editing) return;
    if (!window.confirm(`Obrisati "${editing.name}"?`)) return;
    setSaving(true);
    try {
      const { error: delErr } = await supabase
        .from('medications')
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
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 safe-bottom shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Pill className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-base">
                {editing ? 'Izmeni lek / suplement' : 'Novi lek ili suplement'}
              </h3>
              <p className="text-xs text-slate-400">Raspored, doza i zalihe u kutiji</p>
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

        {/* Quick supplement presets (when creating) */}
        {!editing && (
          <div className="space-y-1.5">
            <p className="text-[11px] text-slate-400 pl-1">Brzi šabloni suplemenata:</p>
            <div className="flex gap-1.5 flex-wrap">
              {SUPPLEMENT_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => {
                    setName(p.name);
                    setDosage(p.dosage);
                    setIntakeTiming(p.intake_timing);
                    setTimes(p.times);
                  }}
                  className="px-2.5 py-1 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 transition"
                >
                  {p.name}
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
          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2 space-y-1">
              <label className="text-xs text-slate-400 pl-1">Naziv *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="npr. Eutirox, Magnezijum..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-400 pl-1">Doza</label>
              <input
                type="text"
                value={dosage}
                onChange={(e) => setDosage(e.target.value)}
                placeholder="1 tabl."
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Timing relative to meals */}
          <div className="space-y-1">
            <label className="text-xs text-slate-400 pl-1">Kada se konzumira</label>
            <div className="grid grid-cols-4 gap-1.5">
              {INTAKE_TIMINGS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setIntakeTiming(t)}
                  className={`py-2 rounded-xl text-[11px] font-medium transition ${
                    intakeTiming === t
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'bg-slate-950 border border-slate-800 text-slate-400'
                  }`}
                >
                  {INTAKE_TIMING_LABELS[t]}
                </button>
              ))}
            </div>
          </div>

          {/* Times per day + exact time pickers */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs text-slate-400 pl-1">Koliko puta dnevno i u koliko sati</label>
              <div className="flex gap-1">
                {[1, 2, 3, 4].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setFrequency(cnt)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                      times.length === cnt
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-slate-950 text-slate-400 border border-slate-800'
                    }`}
                  >
                    {cnt}x
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {times.map((timeVal, idx) => (
                <input
                  key={idx}
                  type="time"
                  required
                  value={timeVal}
                  onChange={(e) => {
                    const next = [...times];
                    next[idx] = e.target.value;
                    setTimes(next);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-semibold text-white focus:outline-none focus:border-emerald-500"
                />
              ))}
            </div>
          </div>

          {/* Days of week */}
          <div className="space-y-1">
            <label className="text-xs text-slate-400 pl-1">Dani u nedelji</label>
            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS_ISO.map((d) => {
                const active = daysOfWeek.includes(d.num);
                return (
                  <button
                    key={d.num}
                    type="button"
                    onClick={() => toggleDay(d.num)}
                    className={`py-2 rounded-xl text-[11px] font-semibold transition ${
                      active
                        ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                        : 'bg-slate-950 border border-slate-800 text-slate-500'
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Stock counter + optional duration */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400 pl-1">Zalihe (kom)</label>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                value={stockCount}
                onChange={(e) => setStockCount(e.target.value)}
                placeholder="npr. 30"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400 pl-1">Upozori na ≤</label>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400 pl-1">Trajanje (dana)</label>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
                placeholder="stalno"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-slate-400 pl-1">Napomena (opciono)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="npr. Sa puno vode"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex gap-2 pt-1">
            {editing && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete()}
                className="px-4 py-3 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-sm font-semibold flex items-center justify-center"
                aria-label="Obriši lek"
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
              {editing ? 'Sačuvaj izmene' : 'Sačuvaj lek / suplement'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
