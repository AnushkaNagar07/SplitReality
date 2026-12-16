import { useEffect, useId, useState } from 'react';
import { AlertCircle, CheckCircle2, LogOut, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import type { HealthStatus } from '@shared/types';

export function ProfilePage() {
  const { user, loading, supabaseConfigured, signIn, signUp, signOut, sendPasswordReset } =
    useAuth();

  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  const emailId = useId();
  const passId = useId();
  const userId = useId();

  useEffect(() => {
    document.title = 'Profile & Account — SplitReality';
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await signIn(email.trim(), password);
        if (res.error) setError(res.error);
        else setNotice('Signed in. Any guest timelines from this browser have been synced to your account.');
      } else if (mode === 'signup') {
        const res = await signUp(email.trim(), password, username.trim() || undefined);
        if (res.error) setError(res.error);
        else if (res.needsConfirmation) {
          setNotice('Account created! Check your inbox to confirm your email address, then sign in.');
        } else {
          setNotice('Welcome to SplitReality! Your guest timelines have been linked to your account.');
        }
      } else {
        const res = await sendPasswordReset(email.trim());
        if (res.error) setError(res.error);
        else setNotice('Password reset instructions have been sent to your email.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
      <div className="text-center space-y-3">
        <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--mauve-600)]">
          Identity & Sync
        </span>
        <h1 className="text-4xl sm:text-5xl font-semibold text-[var(--plum-950)]">
          Your SplitReality Profile
        </h1>
        <p className="text-sm sm:text-base text-[var(--plum-700)] max-w-lg mx-auto">
          Guest exploration works right away. Sign in or create an account to keep your timelines, branches, and saved realities private and persistent.
        </p>
      </div>

      {/* System Connection Status Card */}
      {health && (
        <div className="pastel-glass rounded-3xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--mauve-600)]">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>Environment & Service Status</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
            <div className="rounded-2xl bg-white/75 border border-[var(--border-subtle)] p-3.5 flex items-center justify-between">
              <span className="text-[var(--plum-700)]">AI Engine ({health.model})</span>
              <span
                className={`font-semibold ${
                  health.aiConfigured ? 'text-[#285e4c]' : 'text-[#8c324a]'
                }`}
              >
                {health.aiConfigured ? 'Connected' : 'Missing OPENAI_API_KEY'}
              </span>
            </div>
            <div className="rounded-2xl bg-white/75 border border-[var(--border-subtle)] p-3.5 flex items-center justify-between">
              <span className="text-[var(--plum-700)]">Database & Auth</span>
              <span
                className={`font-semibold ${
                  health.supabaseConfigured ? 'text-[#285e4c]' : 'text-[var(--plum-700)]'
                }`}
              >
                {health.supabaseConfigured ? 'Supabase PostgreSQL' : 'Local Guest Store'}
              </span>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="pastel-glass rounded-3xl h-64 animate-pulse" />
      ) : user ? (
        <div className="pastel-glass-strong rounded-3xl p-7 sm:p-9 space-y-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--pastel-mint)] flex items-center justify-center text-[var(--plum-900)]">
              <UserCheck className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-2xl sm:text-3xl font-semibold text-[var(--plum-950)]">
                Signed in
              </h2>
              <p className="text-sm text-[var(--plum-700)]">{user.email}</p>
            </div>
          </div>

          <p className="text-sm text-[var(--plum-700)] leading-relaxed">
            All new prompts, regenerated reality sets, story conversations, and timeline branches you create are protected by Supabase Row Level Security and accessible only to your account.
          </p>

          <button type="button" onClick={signOut} className="btn-ghost-mauve">
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      ) : (
        <div className="pastel-glass-strong rounded-3xl p-6 sm:p-9 space-y-6">
          {!supabaseConfigured && (
            <div className="rounded-2xl bg-[var(--pastel-cream)] border border-[var(--border-strong)] p-4 text-xs sm:text-sm text-[var(--plum-800)] leading-relaxed">
              Supabase client credentials (<code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>) are not configured in{' '}
              <code className="font-mono">.env</code> yet. You can continue exploring as a Guest right now, or add your Supabase project keys to enable accounts and PostgreSQL sync.
            </div>
          )}

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Authentication mode">
            {[
              { id: 'login', label: 'Sign In' },
              { id: 'signup', label: 'Create Account' },
              { id: 'reset', label: 'Reset Password' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={mode === t.id}
                onClick={() => {
                  setMode(t.id as typeof mode);
                  setError(null);
                  setNotice(null);
                }}
                className={`px-4 py-2 rounded-full text-xs font-semibold cursor-pointer min-h-[40px] ${
                  mode === t.id
                    ? 'bg-[var(--plum-900)] text-[#fff9f5]'
                    : 'bg-white/75 text-[var(--plum-700)] border border-[var(--border-subtle)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label htmlFor={userId} className="block text-sm font-semibold text-[var(--plum-900)]">
                  Display name (optional)
                </label>
                <input
                  id={userId}
                  name="username"
                  type="text"
                  autoComplete="nickname"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-2xl bg-white/85 border border-[var(--border-strong)] px-4 py-3 text-base text-[var(--plum-950)] min-h-[48px]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor={emailId} className="block text-sm font-semibold text-[var(--plum-900)]">
                Email address <span aria-hidden="true">*</span>
              </label>
              <input
                id={emailId}
                name="email"
                type="email"
                required
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-2xl bg-white/85 border border-[var(--border-strong)] px-4 py-3 text-base text-[var(--plum-950)] min-h-[48px]"
              />
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1.5">
                <label htmlFor={passId} className="block text-sm font-semibold text-[var(--plum-900)]">
                  Password <span aria-hidden="true">*</span>
                </label>
                <input
                  id={passId}
                  name="password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-2xl bg-white/85 border border-[var(--border-strong)] px-4 py-3 text-base text-[var(--plum-950)] min-h-[48px]"
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl bg-[#fde2e4] border border-[#d68c9a] px-4 py-3 text-sm text-[#5c1e2e]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-2xl bg-[var(--pastel-mint)] border border-[#76a697] px-4 py-3 text-sm text-[#1e463a]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{notice}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !supabaseConfigured}
              className="btn-plum w-full sm:w-auto"
            >
              {submitting
                ? 'Please wait…'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'signup'
                    ? 'Create Account'
                    : 'Send Reset Email'}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
