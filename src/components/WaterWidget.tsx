import { useState, type FormEvent } from 'react';
import { Droplets, Plus, RotateCcw } from 'lucide-react';
import type { WaterLog } from '../types/database';

interface WaterWidgetProps {
  logs: WaterLog[];
  goalMl: number;
  onAddWater: (amountMl: number) => Promise<void>;
  onUndoLast: () => Promise<void>;
}

const PRESETS = [200, 250, 500];

export function WaterWidget({ logs, goalMl, onAddWater, onUndoLast }: WaterWidgetProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const [customMl, setCustomMl] = useState('350');
  const [busy, setBusy] = useState(false);

  const totalMl = logs.reduce((sum, l) => sum + Number(l.amount_ml), 0);
  const pct = Math.min(100, Math.round((totalMl / Math.max(goalMl, 1)) * 100));

  const handleQuickAdd = async (ml: number) => {
    setBusy(true);
    try {
      await onAddWater(ml);
    } finally {
      setBusy(false);
    }
  };

  const handleCustomSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const val = parseInt(customMl, 10);
    if (!Number.isFinite(val) || val <= 0) return;
    setBusy(true);
    try {
      await onAddWater(val);
      setCustomOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-3xl bg-slate-900/75 border border-slate-800/90 p-4 space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-cyan-500/15 text-cyan-400 flex items-center justify-center">
            <Droplets className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">Unos vode</h2>
            <p className="text-xs text-slate-400">
              <span className="text-cyan-300 font-semibold">{totalMl} ml</span> / {goalMl} ml ({pct}%)
            </p>
          </div>
        </div>

        {logs.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onUndoLast()}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-300 text-xs transition"
            title="Poništi poslednji unos vode"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Poništi
          </button>
        )}
      </div>

      {/* Progress bar */}
      <div className="h-2.5 rounded-full bg-slate-950 overflow-hidden border border-slate-800/80">
        <div
          className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-sky-400 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Quick add buttons */}
      <div className="grid grid-cols-4 gap-2">
        {PRESETS.map((ml) => (
          <button
            key={ml}
            type="button"
            disabled={busy}
            onClick={() => void handleQuickAdd(ml)}
            className="py-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 active:scale-[0.97] border border-cyan-500/25 text-cyan-300 font-semibold text-xs transition disabled:opacity-50"
          >
            +{ml} ml
          </button>
        ))}
        <button
          type="button"
          onClick={() => setCustomOpen((v) => !v)}
          className="py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-200 font-medium text-xs transition flex items-center justify-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> Drugo
        </button>
      </div>

      {customOpen && (
        <form onSubmit={handleCustomSubmit} className="flex gap-2 pt-1">
          <input
            type="number"
            inputMode="numeric"
            min={10}
            max={5000}
            value={customMl}
            onChange={(e) => setCustomMl(e.target.value)}
            placeholder="ml"
            className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition"
          >
            Dodaj ml
          </button>
        </form>
      )}
    </section>
  );
}
