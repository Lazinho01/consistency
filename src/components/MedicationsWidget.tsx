import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Edit3,
  Pill,
  Plus,
  Settings2,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import {
  buildScheduledDosesForDate,
  INTAKE_TIMING_LABELS,
  type ScheduledDose,
} from '../lib/medications';
import { MedicationFormModal } from './MedicationFormModal';
import type { Medication, MedicationLog } from '../types/database';

interface MedicationsWidgetProps {
  dateISO: string;
}

export function MedicationsWidget({ dateISO }: MedicationsWidgetProps) {
  const { user } = useAuth();
  const [medications, setMedications] = useState<Medication[]>([]);
  const [logs, setLogs] = useState<MedicationLog[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [formState, setFormState] = useState<{ open: boolean; editing?: Medication | null }>({
    open: false,
  });

  const loadData = useCallback(async () => {
    if (!user) return;
    const [medRes, logRes] = await Promise.all([
      supabase
        .from('medications')
        .select('*')
        .eq('user_id', user.id)
        .eq('active', true)
        .order('created_at', { ascending: true }),
      supabase
        .from('medication_logs')
        .select('*')
        .eq('user_id', user.id)
        .eq('logged_date', dateISO),
    ]);

    if (medRes.data) setMedications(medRes.data as Medication[]);
    if (logRes.data) setLogs(logRes.data as MedicationLog[]);
  }, [user, dateISO]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const doses = useMemo(
    () => buildScheduledDosesForDate(medications, logs, dateISO),
    [medications, logs, dateISO]
  );

  const takenCount = doses.filter((d) => Boolean(d.log)).length;

  const toggleDose = async (dose: ScheduledDose) => {
    if (!user) return;
    setBusyKey(dose.key);

    try {
      const med = dose.medication;
      if (dose.log) {
        const { error } = await supabase
          .from('medication_logs')
          .delete()
          .eq('id', dose.log.id);
        if (!error) {
          setLogs((prev) => prev.filter((l) => l.id !== dose.log?.id));
          if (med.stock_count !== null) {
            const nextStock = med.stock_count + 1;
            await supabase
              .from('medications')
              .update({ stock_count: nextStock })
              .eq('id', med.id);
            setMedications((prev) =>
              prev.map((m) => (m.id === med.id ? { ...m, stock_count: nextStock } : m))
            );
          }
        }
      } else {
        const { data, error } = await supabase
          .from('medication_logs')
          .insert({
            user_id: user.id,
            medication_id: med.id,
            logged_date: dateISO,
            scheduled_time: dose.scheduledTime,
          })
          .select('*')
          .single();

        if (!error && data) {
          setLogs((prev) => [...prev, data as MedicationLog]);
          if (med.stock_count !== null) {
            const nextStock = Math.max(0, med.stock_count - 1);
            await supabase
              .from('medications')
              .update({ stock_count: nextStock })
              .eq('id', med.id);
            setMedications((prev) =>
              prev.map((m) => (m.id === med.id ? { ...m, stock_count: nextStock } : m))
            );
          }
        }
      }
    } finally {
      setBusyKey(null);
    }
  };

  const lowStockMeds = medications.filter(
    (m) => m.stock_count !== null && m.stock_count <= m.low_stock_threshold
  );

  return (
    <>
      <section className="rounded-3xl bg-slate-900/75 border border-slate-800/90 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-violet-500/15 text-violet-300 flex items-center justify-center">
              <Pill className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">Lekovi i suplementi</h2>
              <p className="text-xs text-slate-400">
                {doses.length === 0
                  ? 'Nema termina za izabrani dan'
                  : `${takenCount} / ${doses.length} popijeno`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {medications.length > 0 && (
              <button
                type="button"
                onClick={() => setManageOpen(true)}
                className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-300 transition"
                aria-label="Upravljaj lekovima"
                title="Svi lekovi i zalihe"
              >
                <Settings2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setFormState({ open: true, editing: null })}
              className="px-2.5 py-1.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/30 text-violet-300 text-xs font-semibold flex items-center gap-1 transition"
            >
              <Plus className="w-3.5 h-3.5" /> Dodaj
            </button>
          </div>
        </div>

        {/* Low stock warning banner */}
        {lowStockMeds.length > 0 && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 flex items-start gap-2 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Pri kraju zalihe:{' '}
              {lowStockMeds.map((m) => `${m.name} (${m.stock_count} kom)`).join(', ')}
            </span>
          </div>
        )}

        {/* Scheduled doses list */}
        {doses.length > 0 && (
          <ul className="space-y-2">
            {doses.map((dose) => {
              const taken = Boolean(dose.log);
              const med = dose.medication;
              const takenTimeLabel = dose.log
                ? new Date(dose.log.taken_at).toLocaleTimeString('sr-Latn-RS', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })
                : null;
              const isLowStock =
                med.stock_count !== null && med.stock_count <= med.low_stock_threshold;

              return (
                <li
                  key={dose.key}
                  className={`rounded-2xl border p-3 flex items-center justify-between gap-3 transition ${
                    taken
                      ? 'bg-emerald-500/5 border-emerald-500/25'
                      : dose.isLate
                        ? 'bg-amber-500/5 border-amber-500/30'
                        : 'bg-slate-950/70 border-slate-800/80'
                  }`}
                >
                  <button
                    type="button"
                    disabled={busyKey === dose.key}
                    onClick={() => void toggleDose(dose)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left"
                  >
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border transition ${
                        taken
                          ? 'bg-emerald-500 border-emerald-500 text-slate-950'
                          : dose.isLate
                            ? 'border-amber-400 text-transparent'
                            : 'border-slate-600 text-transparent'
                      }`}
                    >
                      <Check className="w-4 h-4" strokeWidth={3} />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p
                          className={`text-sm font-semibold truncate ${
                            taken ? 'line-through text-slate-400' : 'text-slate-100'
                          }`}
                        >
                          {med.name}
                        </p>
                        {med.dosage && (
                          <span className="text-[11px] text-slate-400 shrink-0">
                            {med.dosage}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-400 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            taken
                              ? 'text-emerald-400'
                              : dose.isLate
                                ? 'text-amber-300'
                                : 'text-violet-300'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          {dose.scheduledTime}
                        </span>
                        {med.intake_timing !== 'anytime' && (
                          <span>· {INTAKE_TIMING_LABELS[med.intake_timing]}</span>
                        )}
                        {takenTimeLabel && (
                          <span className="text-emerald-400">· popijeno u {takenTimeLabel}</span>
                        )}
                        {med.stock_count !== null && (
                          <span className={isLowStock ? 'text-amber-300 font-semibold' : ''}>
                            · zalihe: {med.stock_count}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormState({ open: true, editing: med })}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-slate-800 shrink-0"
                    aria-label="Izmeni lek"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Manage All Medications Sheet */}
      {manageOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 safe-bottom shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-base">Svi moji lekovi i suplementi</h3>
                <p className="text-xs text-slate-400">Izmeni raspored ili dopuni zalihe</p>
              </div>
              <button
                type="button"
                onClick={() => setManageOpen(false)}
                className="p-2 rounded-xl bg-slate-800 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              {medications.map((med) => (
                <div
                  key={med.id}
                  className="rounded-2xl bg-slate-950 border border-slate-800 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-100 truncate">
                      {med.name} {med.dosage ? `(${med.dosage})` : ''}
                    </p>
                    <p className="text-xs text-slate-400">
                      {med.times.join(', ')} · {INTAKE_TIMING_LABELS[med.intake_timing]}
                      {med.stock_count !== null ? ` · zalihe: ${med.stock_count}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setManageOpen(false);
                      setFormState({ open: true, editing: med });
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 shrink-0"
                  >
                    Izmeni
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setManageOpen(false);
                setFormState({ open: true, editing: null });
              }}
              className="w-full py-3 rounded-2xl bg-emerald-500 text-slate-950 font-semibold text-sm flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Dodaj novi lek / suplement
            </button>
          </div>
        </div>
      )}

      <MedicationFormModal
        open={formState.open}
        editing={formState.editing}
        onClose={() => setFormState({ open: false })}
        onSaved={() => void loadData()}
      />
    </>
  );
}
