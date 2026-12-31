import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Sparkles } from 'lucide-react';
import type { UserProfile, UserSettings } from '../../shared/types';
import { apiFetch } from '../lib/api';
import { LogoMark } from '../components/Logo';
import { TiltCard } from '../components/TiltCard';
import { AmbientGoldOrbs3D } from '../components/AmbientGoldOrbs3D';

interface AuthPageProps {
  initialMode: 'login' | 'register';
  onBack: () => void;
  onQuickStartNoPassword: () => void;
  quickStarting?: boolean;
  onAuthenticated: (payload: {
    token: string;
    user: UserProfile;
    settings: UserSettings;
    hasAdmin: boolean;
  }) => void;
}

export function AuthPage({
  initialMode,
  onBack,
  onQuickStartNoPassword,
  quickStarting = false,
  onAuthenticated,
}: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode === 'register' && name.trim().length < 2) {
      setError('Enter your full name (at least 2 characters).');
      return;
    }
    if (!email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/v1/auth/login' : '/api/v1/auth/register';
      const body = mode === 'login' ? { email, password } : { name, email, password };
      const res = await apiFetch<{
        token: string;
        user: UserProfile;
        settings: UserSettings;
        hasAdmin: boolean;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen hero-ambient bg-[#FAF8F3] dark:bg-[#09090C] flex flex-col justify-center px-6 py-12 overflow-hidden">
      <AmbientGoldOrbs3D className="absolute inset-0 w-full h-full opacity-80" />
      <div className="relative z-10 w-full max-w-md mx-auto">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A5243] dark:text-[#B8AE96] hover:text-[#171512] dark:hover:text-[#F5F1E6] mb-8"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Sentence Analysis AI
        </button>

        <TiltCard
          maxTilt={3}
          className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-8 shadow-2xl shadow-black/10 dark:shadow-black/50 gold-surface"
        >
          <div className="flex items-center gap-2.5 mb-6">
            <LogoMark className="w-7 h-7" />
            <span className="font-display font-bold text-[#171512] dark:text-[#F5F1E6]">
              Sentence Analysis AI
            </span>
          </div>

          <h1 className="text-2xl font-display font-bold tracking-tight text-[#171512] dark:text-[#F5F1E6]">
            {mode === 'login' ? 'User Login' : 'Create Account'}
          </h1>
          <p className="mt-1.5 text-sm text-[#5A5243] dark:text-[#B8AE96]">
            {mode === 'login'
              ? 'Sign in to access your saved analyses, face emotion studio, and voice tools.'
              : 'Create your private workspace with encrypted credentials.'}
          </p>

          {/* Primary mode tabs */}
          <div className="mt-6 grid grid-cols-2 p-1 rounded-xl bg-[#EFE9DA] dark:bg-[#1A1711] border gold-border">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#242018] text-[#9A7008] dark:text-[#F4DC8B] shadow-sm'
                  : 'text-[#6A604E] dark:text-[#A89E88]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(null); }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#242018] text-[#9A7008] dark:text-[#F4DC8B] shadow-sm'
                  : 'text-[#6A604E] dark:text-[#A89E88]'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-[#5A5243] dark:text-[#C5B99E] mb-1.5">
                  Full name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Priya Ramanathan"
                  className="w-full rounded-xl border border-[#E6DEC8] dark:border-[#2C271E] bg-[#FAF8F3] dark:bg-[#0B0A08] px-3.5 py-2.5 text-sm text-[#171512] dark:text-[#F5F1E6] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#5A5243] dark:text-[#C5B99E] mb-1.5">
                Email address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@organization.com"
                autoComplete="email"
                className="w-full rounded-xl border border-[#E6DEC8] dark:border-[#2C271E] bg-[#FAF8F3] dark:bg-[#0B0A08] px-3.5 py-2.5 text-sm text-[#171512] dark:text-[#F5F1E6] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5A5243] dark:text-[#C5B99E] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  className="w-full rounded-xl border border-[#E6DEC8] dark:border-[#2C271E] bg-[#FAF8F3] dark:bg-[#0B0A08] pl-3.5 pr-10 py-2.5 text-sm text-[#171512] dark:text-[#F5F1E6] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#7A705D] hover:text-[#D4AF37]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-3 text-sm rounded-xl gold-btn disabled:opacity-60"
            >
              <Lock className="w-4 h-4" />
              {loading
                ? 'Authenticating...'
                : mode === 'login'
                  ? 'Sign in to Workspace'
                  : 'Create Free Account'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-[11px] text-[#8E846E]">
            <div className="h-px flex-1 bg-[#E6DEC8] dark:bg-[#2C271E]" />
            <span>or quick preview</span>
            <div className="h-px flex-1 bg-[#E6DEC8] dark:bg-[#2C271E]" />
          </div>

          <button
            type="button"
            disabled={quickStarting}
            onClick={onQuickStartNoPassword}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-semibold rounded-xl border border-[#D4AF37]/40 text-[#9A7008] dark:text-[#E5C158] hover:bg-[#D4AF37]/10 disabled:opacity-60 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {quickStarting ? 'Opening workspace...' : 'Continue without password (Guest)'}
          </button>

          <p className="mt-5 text-[11px] text-[#7A705D] dark:text-[#9C927C] leading-relaxed">
            Passwords are secured with salted scrypt hashing. Sessions remain strictly in memory and expire automatically after 24 hours.
          </p>
        </TiltCard>
      </div>
    </div>
  );
}
