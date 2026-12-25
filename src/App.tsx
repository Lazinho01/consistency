import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { isSupabaseConfigured } from './lib/supabase';
import { SetupRequired } from './components/SetupRequired';
import { AuthScreen } from './components/AuthScreen';
import { BottomNav, type AppTab } from './components/BottomNav';
import { TodayPage } from './pages/TodayPage';
import { FoodPage } from './pages/FoodPage';

function AppShell() {
  const { user, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<AppTab>('today');

  if (!isSupabaseConfigured) {
    return <SetupRequired />;
  }

  if (loading) {
    return (
      <div className="min-h-dvh bg-slate-950 flex flex-col items-center justify-center gap-3 text-slate-400">
        <Loader2 className="w-7 h-7 animate-spin text-emerald-400" />
        <span className="text-sm">Učitavanje...</span>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 safe-top pb-24">
      <main className="max-w-lg mx-auto px-4 pt-4">
        {activeTab === 'today' ? (
          <TodayPage />
        ) : activeTab === 'food' ? (
          <FoodPage />
        ) : (
          <div className="rounded-3xl bg-slate-900/70 border border-slate-800 p-6 text-center text-slate-400 text-sm">
            Aktivna kartica: <strong className="text-emerald-400">{activeTab}</strong>
          </div>
        )}
      </main>
      <BottomNav activeTab={activeTab} onChange={setActiveTab} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
