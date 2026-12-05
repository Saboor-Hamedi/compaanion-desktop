import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';

interface AuthViewProps {
  onSuccess: () => void;
}

export function AuthView({ onSuccess }: AuthViewProps) {
  const { login, register } = useAuth();

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
      <div
        className="rounded-xl border p-6 sm:p-8"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <h1 className="font-serif text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          {tab === 'login' ? 'Sign in to Companion' : 'Create your account'}
        </h1>
        <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
          {tab === 'login'
            ? 'Access your reading library, PayPal unlocks, and account workspace.'
            : 'Create a Reader account to bookmark essays, save searches, and unlock monographs.'}
        </p>

        {/* Clean 2-tab Sign In / Register switcher — zero admin tab */}
        <div
          className="mt-6 flex items-center gap-1 rounded-lg p-1"
          style={{ backgroundColor: 'var(--bg-muted)' }}
        >
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError('');
            }}
            className="flex-1 cursor-pointer rounded-md py-2 text-xs font-semibold transition-colors"
            style={{
              backgroundColor: tab === 'login' ? 'var(--bg-surface)' : 'transparent',
              color: tab === 'login' ? 'var(--text-primary)' : 'var(--text-secondary)',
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
            className="flex-1 cursor-pointer rounded-md py-2 text-xs font-semibold transition-colors"
            style={{
              backgroundColor: tab === 'register' ? 'var(--bg-surface)' : 'transparent',
              color: tab === 'register' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {tab === 'register' && (
            <div>
              <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Full Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="mt-1.5 w-full rounded-md border px-3.5 py-2.5 text-sm outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Email Address
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 w-full rounded-md border px-3.5 py-2.5 text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Password
            </label>
            <div
              className="mt-1.5 flex items-center rounded-md border pr-2"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={tab === 'register' ? 8 : 1}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={tab === 'register' ? 'At least 8 characters' : 'Enter your password'}
                className="w-full bg-transparent px-3.5 py-2.5 text-sm outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="cursor-pointer p-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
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
