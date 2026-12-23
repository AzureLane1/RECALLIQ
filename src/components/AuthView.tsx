import { useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import type { AuthUser } from '../types';
import { api, setStoredToken } from '../lib/api';

export function AuthView({
  backendOnline,
  onAuthenticated,
  onContinueOffline,
}: {
  backendOnline: boolean;
  onAuthenticated: (user: AuthUser) => void;
  onContinueOffline: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res =
        mode === 'login'
          ? await api.login({ email: email.trim(), password })
          : await api.register({ name: name.trim(), email: email.trim(), password });
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = (role: 'admin' | 'student') => {
    setMode('login');
    setError('');
    if (role === 'admin') {
      setEmail('admin@recalliq.local');
      setPassword('Admin123!');
    } else {
      setEmail('student@recalliq.local');
      setPassword('Student123!');
    }
  };

  return (
    <div
      style={{
        minBlockSize: '100dvh',
        display: 'grid',
        placeItems: 'center',
        padding: '1.25rem',
        background:
          'radial-gradient(60rem 36rem at 15% -10%, color-mix(in oklab, var(--color-accent) 12%, transparent), transparent 65%), radial-gradient(50rem 34rem at 90% 10%, color-mix(in oklab, var(--color-teal) 9%, transparent), transparent 60%), var(--bg-canvas)',
      }}
    >
      <div
        className="card stack-lg"
        style={{
          inlineSize: '100%',
          maxInlineSize: '28rem',
          padding: '1.75rem',
          boxShadow: 'var(--shadow-md)',
        }}
      >
        <div className="stack-sm" style={{ alignItems: 'center', textAlign: 'center' }}>
          <img
            src="./icon.svg"
            alt="RecallIQ logo"
            width={54}
            height={54}
            style={{ borderRadius: '0.95rem', boxShadow: 'var(--shadow-sm)' }}
          />
          <h1 style={{ fontSize: '1.6rem', fontWeight: 800, letterSpacing: '-0.03em' }}>
            RecallIQ
          </h1>
          <p className="text-sm text-secondary" style={{ maxWidth: '34ch' }}>
            Upload study files, generate quizzes & flashcards, and diagnose exact topic gaps.
          </p>
          <span className={`badge ${backendOnline ? 'badge-mastered' : 'badge-needs_work'}`}>
            {backendOnline ? (
              <>
                <Sparkles size={12} aria-hidden="true" />
                Backend Connected (SQLite)
              </>
            ) : (
              <>
                <WifiOff size={12} aria-hidden="true" />
                Backend Offline — Local Mode Available
              </>
            )}
          </span>
        </div>

        <div className="tab-bar w-full" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
          <button
            type="button"
            className={`tab-btn ${mode === 'login' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`tab-btn ${mode === 'register' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            Student Sign Up
          </button>
        </div>

        {error ? (
          <div className="feedback-box feedback-bad" role="alert">
            <AlertTriangle size={18} className="text-rose" style={{ flexShrink: 0 }} aria-hidden="true" />
            <span className="text-sm">{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="stack">
          {mode === 'register' ? (
            <div className="field">
              <label className="field-label" htmlFor="auth-name">Full Name</label>
              <input
                id="auth-name"
                className="input"
                type="text"
                autoComplete="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Maya Santos"
              />
            </div>
          ) : null}

          <div className="field">
            <label className="field-label" htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              className="input"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@school.edu"
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="auth-password">Password</label>
            <div style={{ position: 'relative' }}>
              <input
                id="auth-password"
                className="input"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'login' ? 'Enter your password' : 'At least 6 characters'}
                style={{ paddingInlineEnd: '2.75rem' }}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((s) => !s)}
                style={{
                  position: 'absolute',
                  insetInlineEnd: '0.2rem',
                  insetBlockStart: '50%',
                  transform: 'translateY(-50%)',
                }}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy || !backendOnline}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Student Account'}
          </button>
        </form>

        {/* Demo Account Quick-Fill */}
        <div
          style={{
            padding: '0.85rem',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-surface-2)',
            border: '1px solid var(--border-subtle)',
          }}
          className="stack-sm"
        >
          <span className="text-xs fw-700 text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Quick Fill Demo Accounts
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => fillDemo('student')}
            >
              <GraduationCap size={15} aria-hidden="true" />
              Student
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => fillDemo('admin')}
            >
              <ShieldCheck size={15} aria-hidden="true" />
              Admin
            </button>
          </div>
          <span className="text-xs text-muted">
            Admin: <code>admin@recalliq.local</code> / <code>Admin123!</code>
          </span>
          <span className="text-xs text-muted">
            Student: <code>student@recalliq.local</code> / <code>Student123!</code>
          </span>
        </div>

        <button
          type="button"
          className="btn btn-ghost btn-sm w-full"
          onClick={onContinueOffline}
        >
          Continue Offline (Device Storage Only)
        </button>
      </div>
    </div>
  );
}
