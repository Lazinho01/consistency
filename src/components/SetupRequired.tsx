import { Database, ExternalLink, KeyRound } from 'lucide-react';

export function SetupRequired() {
  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 flex items-center justify-center p-5 safe-top safe-bottom">
      <div className="w-full max-w-md bg-slate-900/80 border border-slate-800 rounded-3xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Consistency — Podešavanje</h1>
            <p className="text-xs text-slate-400">Poveži svoj besplatni Supabase projekat</p>
          </div>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          Aplikacija još nema podešene Supabase pristupne podatke (<code className="text-emerald-400">VITE_SUPABASE_URL</code> i{' '}
          <code className="text-emerald-400">VITE_SUPABASE_ANON_KEY</code>).
        </p>

        <ol className="space-y-3 text-sm text-slate-300">
          <li className="flex gap-3">
            <span className="w-6 h-6 shrink-0 rounded-full bg-slate-800 text-emerald-400 text-xs font-bold flex items-center justify-center">
              1
            </span>
            <span>
              Napravi besplatan projekat na <strong>supabase.com</strong> i pokreni SQL skriptu iz{' '}
              <code className="text-cyan-400">supabase/schema.sql</code> u SQL Editoru.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="w-6 h-6 shrink-0 rounded-full bg-slate-800 text-emerald-400 text-xs font-bold flex items-center justify-center">
              2
            </span>
            <span>
              Kopiraj <strong>Project URL</strong> i <strong>anon public key</strong> iz{' '}
              <em>Project Settings → API</em>.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="w-6 h-6 shrink-0 rounded-full bg-slate-800 text-emerald-400 text-xs font-bold flex items-center justify-center">
              3
            </span>
            <span>
              Lokalno ih upiši u <code className="text-cyan-400">.env.local</code>, a na Vercel-u ih dodaj pod{' '}
              <em>Environment Variables</em>.
            </span>
          </li>
        </ol>

        <div className="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 text-xs font-mono text-slate-300 space-y-1">
          <div className="flex items-center gap-1.5 text-slate-500 mb-1">
            <KeyRound className="w-3.5 h-3.5" /> .env.local
          </div>
          <div>VITE_SUPABASE_URL=https://xxx.supabase.co</div>
          <div>VITE_SUPABASE_ANON_KEY=eyJ...</div>
        </div>

        <a
          href="https://supabase.com/dashboard"
          target="_blank"
          rel="noreferrer"
          className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
        >
          Otvori Supabase Dashboard <ExternalLink className="w-4 h-4" />
        </a>
      </div>
    </div>
  );
}
