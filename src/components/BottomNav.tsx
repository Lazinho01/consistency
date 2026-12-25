import { Flame, TrendingUp, User, UtensilsCrossed } from 'lucide-react';

export type AppTab = 'today' | 'food' | 'progress' | 'profile';

interface BottomNavProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
}

const NAV_ITEMS: { id: AppTab; label: string; icon: typeof Flame }[] = [
  { id: 'today', label: 'Danas', icon: Flame },
  { id: 'food', label: 'Hrana', icon: UtensilsCrossed },
  { id: 'progress', label: 'Napredak', icon: TrendingUp },
  { id: 'profile', label: 'Profil', icon: User },
];

export function BottomNav({ activeTab, onChange }: BottomNavProps) {
  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 bg-slate-950/90 backdrop-blur-xl border-t border-slate-800/80 safe-bottom">
      <div className="max-w-lg mx-auto grid grid-cols-4 h-16 px-2">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              className={`flex flex-col items-center justify-center gap-1 rounded-2xl transition ${
                isActive ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              <div
                className={`p-1.5 rounded-xl transition ${
                  isActive ? 'bg-emerald-500/15' : 'bg-transparent'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 1.9} />
              </div>
              <span className="text-[11px] font-medium leading-none">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
