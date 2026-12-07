import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { PasswordInput } from '../ui/PasswordInput.tsx';

interface AuthViewProps {
  onSuccess: () => void;
}

export function AuthView({ onSuccess }: AuthViewProps) {
  const { login, register } = useAuth();

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      if (tab === 'login') {
        await login(email, password);
      } else {
        if (password.length < 8) {
          setError('Password must be at least 8 characters long.');
          setLoading(false);
          return;
        }
        await register(fullName, email, password);
      }
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:py-16">
      <div className="bento-tile p-7 sm:p-9">
        <span
          className="bento-pill"
          style={{ backgroundColor: 'var(--tint-rose-bg)', color: 'var(--tint-rose-fg)' }}
        >
          Companion Atelier
        </span>
        <h1 className="mt-3 font-serif text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          {tab === 'login' ? 'Sign in to Companion' : 'Create your account'}
        </h1>
        <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
          {tab === 'login'
            ? 'Access your reading library, PayPal unlocks, and account workspace.'
            : 'Create a Reader account to bookmark essays, save searches, and unlock editions.'}
        </p>

        {/* Clean 2-tab Sign In / Register switcher — zero admin tab */}
        <div
          className="bento-well mt-6 flex items-center gap-1 rounded-full p-1"
        >
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError('');
            }}
            className="flex-1 cursor-pointer rounded-full py-2 text-xs font-semibold transition-all"
            style={{
              backgroundColor: tab === 'login' ? 'var(--bg-surface)' : 'transparent',
              color: tab === 'login' ? 'var(--text-primary)' : 'var(--text-secondary)',
              boxShadow: tab === 'login' ? '0 2px 8px -4px rgba(0,0,0,0.18)' : 'none',
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError('');
            }}
            className="flex-1 cursor-pointer rounded-full py-2 text-xs font-semibold transition-all"
            style={{
              backgroundColor: tab === 'register' ? 'var(--bg-surface)' : 'transparent',
              color: tab === 'register' ? 'var(--text-primary)' : 'var(--text-secondary)',
              boxShadow: tab === 'register' ? '0 2px 8px -4px rgba(0,0,0,0.18)' : 'none',
            }}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {tab === 'register' && (
            <div>
              <label
                htmlFor="auth-full-name"
                className="block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Full Name
              </label>
              <input
                id="auth-full-name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="mt-1.5 w-full rounded-[5px] border px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-brand)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 w-full rounded-[5px] border px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-brand)]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Password
            </label>
            <div className="mt-1.5">
              <PasswordInput
                id="auth-password"
                label="Password"
                required
                minLength={tab === 'register' ? 8 : 1}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={setPassword}
                placeholder={tab === 'register' ? 'At least 8 characters' : 'Enter your password'}
              />
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium" style={{ color: 'var(--status-error)' }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full cursor-pointer rounded-md px-4 py-3 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
          >
            {loading
              ? 'Please wait…'
              : tab === 'login'
              ? 'Sign In'
              : 'Create Reader Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
