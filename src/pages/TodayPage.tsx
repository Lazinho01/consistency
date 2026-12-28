import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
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
import { WaterWidget } from '../components/WaterWidget';
import { StepsWidget } from '../components/StepsWidget';
import { MedicationsWidget } from '../components/MedicationsWidget';
import { LogFoodModal } from '../components/LogFoodModal';
import type { FoodLog, MealType, StepLog, WaterLog } from '../types/database';

export function TodayPage() {
  const { user, profile } = useAuth();
  const [dateISO, setDateISO] = useState(getTodayISO);
  const [foodLogs, setFoodLogs] = useState<FoodLog[]>([]);
  const [waterLogs, setWaterLogs] = useState<WaterLog[]>([]);
  const [stepLog, setStepLog] = useState<StepLog | null>(null);
  const [loading, setLoading] = useState(true);

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [modalMealType, setModalMealType] = useState<MealType>('lunch');

  const fetchDay = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [foodRes, waterRes, stepRes] = await Promise.all([
        supabase
          .from('food_logs')
          .select('*')
          .eq('user_id', user.id)
          .eq('logged_date', dateISO)
          .order('created_at', { ascending: true }),
        supabase
          .from('water_logs')
          .select('*')
          .eq('user_id', user.id)
          .eq('logged_date', dateISO)
          .order('created_at', { ascending: true }),
        supabase
          .from('step_logs')
          .select('*')
          .eq('user_id', user.id)
          .eq('logged_date', dateISO)
          .maybeSingle(),
      ]);

      if (foodRes.data) setFoodLogs(foodRes.data as FoodLog[]);
      if (waterRes.data) setWaterLogs(waterRes.data as WaterLog[]);
      setStepLog((stepRes.data as StepLog | null) ?? null);
    } finally {
      setLoading(false);
    }
  }, [user, dateISO]);

  useEffect(() => {
    void fetchDay();
  }, [fetchDay]);

  const totals = useMemo(() => {
    return foodLogs.reduce(
      (acc, item) => ({
        kcal: acc.kcal + Number(item.kcal),
        protein: acc.protein + Number(item.protein),
        carbs: acc.carbs + Number(item.carbs),
        fat: acc.fat + Number(item.fat),
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }, [foodLogs]);

  const kcalGoal = profile?.daily_calorie_goal ?? 2200;
  const proteinGoal = profile?.protein_goal ?? 150;
  const carbsGoal = profile?.carbs_goal ?? 220;
  const fatGoal = profile?.fat_goal ?? 70;
  const waterGoal = profile?.water_goal_ml ?? 2500;
  const stepGoal = profile?.daily_step_goal ?? 10000;

  const remainingKcal = round0(kcalGoal - totals.kcal);
  const kcalPct = Math.min(100, Math.round((totals.kcal / Math.max(kcalGoal, 1)) * 100));
  const ringRadius = 52;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - kcalPct / 100);

  const handleAddWater = async (amountMl: number) => {
    if (!user) return;
    const { data, error } = await supabase
      .from('water_logs')
      .insert({ user_id: user.id, logged_date: dateISO, amount_ml: amountMl })
      .select('*')
      .single();
    if (!error && data) {
      setWaterLogs((prev) => [...prev, data as WaterLog]);
    }
  };

  const handleUndoWater = async () => {
    const last = waterLogs[waterLogs.length - 1];
    if (!last) return;
    const { error } = await supabase.from('water_logs').delete().eq('id', last.id);
    if (!error) {
      setWaterLogs((prev) => prev.slice(0, -1));
    }
  };

  const handleDeleteFood = async (id: string) => {
    const { error } = await supabase.from('food_logs').delete().eq('id', id);
    if (!error) {
      setFoodLogs((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const openAddForMeal = (meal: MealType) => {
    setModalMealType(meal);
    setLogModalOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Header + Date Switcher */}
      <header className="flex items-center justify-between pt-1">
        <div>
          <p className="text-xs text-slate-400">
            Zdravo, {profile?.full_name || 'korisniče'}
          </p>
          <h1 className="text-xl font-bold tracking-tight">Consistency</h1>
        </div>

        <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-2xl p-1">
          <button
            type="button"
            onClick={() => setDateISO((d) => shiftDateISO(d, -1))}
            className="p-1.5 rounded-xl text-slate-300 hover:bg-slate-800"
            aria-label="Prethodni dan"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <label className="relative px-2 py-1 text-xs font-semibold text-slate-100 flex items-center gap-1.5 cursor-pointer">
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
            aria-label="Sledeći dan"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Calorie Ring & Macros Card */}
      <section className="rounded-3xl bg-slate-900/80 border border-slate-800/90 p-5 space-y-5 shadow-xl">
        <div className="flex items-center gap-5">
          {/* SVG Progress Ring */}
          <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
            <svg className="w-32 h-32 -rotate-90" viewBox="0 0 124 124">
              <circle
                cx="62"
                cy="62"
                r={ringRadius}
                fill="none"
                stroke="#1e293b"
                strokeWidth="10"
              />
              <circle
                cx="62"
                cy="62"
                r={ringRadius}
                fill="none"
                stroke={remainingKcal < 0 ? '#fb7185' : '#34d399'}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-bold tracking-tight">{round0(totals.kcal)}</span>
              <span className="text-[11px] text-slate-400">/ {kcalGoal} kcal</span>
            </div>
          </div>

          {/* Right summary */}
          <div className="flex-1 space-y-3">
            <div>
              <p className="text-xs text-slate-400">
                {remainingKcal >= 0 ? 'Preostalo za danas' : 'Preko cilja'}
              </p>
              <p
                className={`text-2xl font-bold ${
                  remainingKcal >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {Math.abs(remainingKcal)}{' '}
                <span className="text-sm font-medium text-slate-400">kcal</span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => openAddForMeal('lunch')}
              className="w-full py-2.5 px-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-slate-950 font-semibold text-xs transition flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Dodaj obrok / barkod
            </button>
          </div>
        </div>

        {/* Macro progress bars */}
        <div className="grid grid-cols-3 gap-3 pt-1">
          {[
            {
              label: 'Proteini',
              value: round1(totals.protein),
              goal: proteinGoal,
              barClass: 'bg-sky-400',
              textClass: 'text-sky-400',
            },
            {
              label: 'UH',
              value: round1(totals.carbs),
              goal: carbsGoal,
              barClass: 'bg-amber-400',
              textClass: 'text-amber-400',
            },
            {
              label: 'Masti',
              value: round1(totals.fat),
              goal: fatGoal,
              barClass: 'bg-rose-400',
              textClass: 'text-rose-400',
            },
          ].map((m) => {
            const pct = Math.min(100, Math.round((m.value / Math.max(m.goal, 1)) * 100));
            return (
              <div key={m.label} className="space-y-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className={`font-medium ${m.textClass}`}>{m.label}</span>
                  <span className="text-[11px] text-slate-400">
                    {round0(m.value)}/{m.goal}g
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-950 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${m.barClass} transition-all duration-300`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Water Widget */}
      <WaterWidget
        logs={waterLogs}
        goalMl={waterGoal}
        onAddWater={handleAddWater}
        onUndoLast={handleUndoWater}
      />

      {/* Automatic Step Count Widget */}
      <StepsWidget stepLog={stepLog} goal={stepGoal} />

      {/* Medications & Supplements Widget */}
      <MedicationsWidget dateISO={dateISO} />

      {/* Meal groups */}
      <div className="space-y-3">
        {MEAL_TYPES.map((mealType) => {
          const items = foodLogs.filter((l) => l.meal_type === mealType);
          const mealKcal = round0(items.reduce((s, i) => s + Number(i.kcal), 0));

          return (
            <section
              key={mealType}
              className="rounded-3xl bg-slate-900/70 border border-slate-800/80 overflow-hidden"
            >
              <div className="px-4 py-3 flex items-center justify-between border-b border-slate-800/60">
                <div>
                  <h3 className="text-sm font-semibold">{MEAL_TYPE_LABELS[mealType]}</h3>
                  <p className="text-xs text-slate-400">{mealKcal} kcal</p>
                </div>
                <button
                  type="button"
                  onClick={() => openAddForMeal(mealType)}
                  className="w-8 h-8 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 flex items-center justify-center transition"
                  aria-label={`Dodaj u ${MEAL_TYPE_LABELS[mealType]}`}
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {loading ? (
                <div className="px-4 py-3 text-xs text-slate-500">Učitavanje...</div>
              ) : items.length === 0 ? (
                <div className="px-4 py-3 text-xs text-slate-500">Nema unosa za ovaj obrok</div>
              ) : (
                <ul className="divide-y divide-slate-800/60">
                  {items.map((item) => (
                    <li key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-100 truncate">{item.item_name}</p>
                        <p className="text-[11px] text-slate-400">
                          {item.amount} {item.unit} · P {round1(Number(item.protein))}g · UH{' '}
                          {round1(Number(item.carbs))}g · M {round1(Number(item.fat))}g
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-sm font-semibold text-emerald-400">
                          {round0(Number(item.kcal))}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteFood(item.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                          aria-label="Obriši unos"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <LogFoodModal
        open={logModalOpen}
        dateISO={dateISO}
        initialMealType={modalMealType}
        onClose={() => setLogModalOpen(false)}
        onLogged={() => void fetchDay()}
      />
    </div>
  );
}
