import { Footprints } from 'lucide-react';
import type { StepLog } from '../types/database';

interface StepsWidgetProps {
  stepLog: StepLog | null;
  goal: number;
}

export function StepsWidget({ stepLog, goal }: StepsWidgetProps) {
  const steps = stepLog?.steps ?? 0;
  const pct = Math.min(100, Math.round((steps / Math.max(goal, 1)) * 100));
  const estKm = ((steps * 0.75) / 1000).toFixed(1);
  const estKcal = Math.round(steps * 0.04);

  const syncedAt = stepLog?.updated_at
    ? new Date(stepLog.updated_at).toLocaleTimeString('sr-Latn-RS', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : null;

  return (
    <section className="rounded-3xl bg-slate-900/75 border border-slate-800/90 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
            <Footprints className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">Koraci</h2>
            <p className="text-xs text-slate-400">
              <span className="text-amber-300 font-semibold">
                {steps.toLocaleString('sr-RS')}
              </span>{' '}
              / {goal.toLocaleString('sr-RS')} ({pct}%)
            </p>
          </div>
        </div>

        <div className="text-right">
          {steps > 0 ? (
            <>
              <p className="text-xs font-semibold text-slate-200">~{estKm} km</p>
              <p className="text-[11px] text-slate-500">
                ~{estKcal} kcal{syncedAt ? ` · ${syncedAt}` : ''}
              </p>
            </>
          ) : (
            <span className="text-[11px] text-slate-500">Apple Health</span>
          )}
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-2.5 rounded-full bg-slate-950 overflow-hidden border border-slate-800/80">
        <div
          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      {!stepLog && (
        <p className="text-[11px] text-slate-500">
          Čeka automatsku sinhronizaciju sa iPhone-a (podesi u kartici <strong>Profil</strong>).
        </p>
      )}
    </section>
  );
}
