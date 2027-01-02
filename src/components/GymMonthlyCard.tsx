import { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Clock, Dumbbell, MapPin, Trash2 } from 'lucide-react';
import type { GymCheckin, WorkoutSplit } from '../types/database';

interface GymMonthlyCardProps {
  title: string;
  year: number;
  monthIndex: number; // 0-11
  checkins: GymCheckin[];
  accent?: 'emerald' | 'violet';
  splits?: WorkoutSplit[];
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onDelete?: (id: string) => void;
  onTagSplit?: (checkinId: string, splitId: string | null) => void;
}

const WEEKDAYS = ['Pon', 'Uto', 'Sre', 'Čet', 'Pet', 'Sub', 'Ned'];

const MONTH_NAMES = [
  'Januar',
  'Februar',
  'Mart',
  'April',
  'Maj',
  'Jun',
  'Jul',
  'Avgust',
  'Septembar',
  'Oktobar',
  'Novembar',
  'Decembar',
];

export function formatCheckinDateTime(iso: string): { dateLabel: string; timeLabel: string } {
  const dt = new Date(iso);
  const dateLabel = dt.toLocaleDateString('sr-Latn-RS', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const timeLabel = dt.toLocaleTimeString('sr-Latn-RS', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return { dateLabel, timeLabel };
}

export function GymMonthlyCard({
  title,
  year,
  monthIndex,
  checkins,
  accent = 'emerald',
  splits = [],
  onPrevMonth,
  onNextMonth,
  onDelete,
  onTagSplit,
}: GymMonthlyCardProps) {
  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === monthIndex;
  const todayDay = today.getDate();

  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  // Monday-first offset: JS getDay() returns 0=Sun..6=Sat -> map to 0=Mon..6=Sun
  const firstWeekday = (new Date(year, monthIndex, 1).getDay() + 6) % 7;

  const checkedDays = useMemo(() => {
    const set = new Set<number>();
    for (const c of checkins) {
      const dt = new Date(c.checked_in_at);
      if (dt.getFullYear() === year && dt.getMonth() === monthIndex) {
        set.add(dt.getDate());
      }
    }
    return set;
  }, [checkins, year, monthIndex]);

  const sortedCheckins = useMemo(
    () =>
      checkins
        .filter((c) => {
          const dt = new Date(c.checked_in_at);
          return dt.getFullYear() === year && dt.getMonth() === monthIndex;
        })
        .sort((a, b) => b.checked_in_at.localeCompare(a.checked_in_at)),
    [checkins, year, monthIndex]
  );

  const badgeBg =
    accent === 'violet'
      ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';

  const activeDayClass =
    accent === 'violet'
      ? 'bg-violet-500 text-slate-950 font-bold shadow-sm shadow-violet-500/40'
      : 'bg-emerald-500 text-slate-950 font-bold shadow-sm shadow-emerald-500/40';

  const countColor = accent === 'violet' ? 'text-violet-300' : 'text-emerald-400';

  const cells: (number | null)[] = [
    ...Array<null>(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <section className="rounded-3xl bg-slate-900/75 border border-slate-800 p-4 space-y-3.5">
      {/* Header + Month Switcher */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-9 h-9 rounded-2xl border flex items-center justify-center shrink-0 ${badgeBg}`}>
            <Dumbbell className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold truncate">{title}</h2>
            <p className="text-xs text-slate-400">
              <strong className={countColor}>{sortedCheckins.length}</strong>{' '}
              {sortedCheckins.length === 1 ? 'trening' : 'treninga'} · {MONTH_NAMES[monthIndex]} {year}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-0.5 bg-slate-950 border border-slate-800 rounded-xl p-0.5 shrink-0">
          <button
            type="button"
            onClick={onPrevMonth}
            className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800"
            aria-label="Prethodni mesec"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800"
            aria-label="Sledeći mesec"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="rounded-2xl bg-slate-950/80 border border-slate-800/80 p-3 space-y-2">
        <div className="grid grid-cols-7 text-center text-[10px] font-medium text-slate-500">
          {WEEKDAYS.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {cells.map((day, idx) => {
            if (day === null) {
              return <div key={`empty-${idx}`} className="h-8" />;
            }
            const hasCheckin = checkedDays.has(day);
            const isToday = isCurrentMonth && day === todayDay;
            return (
              <div
                key={day}
                className={`h-8 rounded-xl flex items-center justify-center text-xs transition ${
                  hasCheckin
                    ? activeDayClass
                    : isToday
                      ? 'bg-slate-800 text-white ring-1 ring-slate-600'
                      : 'text-slate-400'
                }`}
              >
                {day}
              </div>
            );
          })}
        </div>
      </div>

      {/* Exact Entry Timestamps */}
      {sortedCheckins.length === 0 ? (
        <p className="text-xs text-slate-500 text-center py-2">
          Nema zabeleženih ulazaka za {MONTH_NAMES[monthIndex].toLowerCase()}. Podesi automatsku iPhone Prečicu u kartici <strong>Profil</strong>.
        </p>
      ) : (
        <ul className="divide-y divide-slate-800/60 max-h-52 overflow-y-auto">
          {sortedCheckins.map((c) => {
            const { dateLabel, timeLabel } = formatCheckinDateTime(c.checked_in_at);
            return (
              <li key={c.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Clock className={`w-3.5 h-3.5 shrink-0 ${countColor}`} />
                    <span className="text-slate-200 font-medium capitalize">{dateLabel}</span>
                    <span className="text-slate-500">·</span>
                    <span className={`font-semibold ${countColor}`}>ulazak u {timeLabel}</span>
                  </div>
                  {c.gym_name && (
                    <p className="text-[11px] text-slate-400 flex items-center gap-1 pl-5 truncate">
                      <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                      <span className="truncate">{c.gym_name}</span>
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onTagSplit && splits.length > 0 && (
                    <select
                      value={c.split_id ?? ''}
                      onChange={(e) => onTagSplit(c.id, e.target.value || null)}
                      className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300 focus:outline-none focus:border-emerald-500 max-w-[105px]"
                      aria-label="Označi tip treninga"
                    >
                      <option value="">Trening...</option>
                      {splits.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {onDelete && (
                    <button
                      type="button"
                      onClick={() => onDelete(c.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0"
                      aria-label="Obriši ulazak"
                      title="Obriši slučajan ulazak"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
