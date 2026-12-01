'use client';

import React, { useState, useEffect } from 'react';
import { SignIn } from '@clerk/nextjs';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { manualLogin, getSeededUsers } from '@/app/lib/api';
import { setManualSession, isManualAuthEnabled } from '@/app/lib/manual-auth';

const appearance = {
  elements: {
    rootBox: 'clerk-root-box',
    card: 'clerk-auth-card',
    headerTitle: 'clerk-header-title',
    headerSubtitle: 'clerk-header-subtitle',
    socialButtonsBlockButton: 'clerk-social-button',
    formButtonPrimary: 'clerk-primary-button',
    formFieldInput: 'clerk-input',
    formFieldLabel: 'clerk-label',
    footerAction: 'clerk-footer-action',
    dividerLine: 'clerk-divider',
    dividerText: 'clerk-divider-text',
  },
};

export default function SignInPage() {
  const router = useRouter();
  const [authMode, setAuthMode] = useState('clerk'); // 'clerk' | 'manual'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [seededUsers, setSeededUsers] = useState([]);
  const [seededUsersStatus, setSeededUsersStatus] = useState('idle');
  const [manualAllowed, setManualAllowed] = useState(() => isManualAuthEnabled());

  useEffect(() => {
    const enabled = isManualAuthEnabled();
    setManualAllowed(enabled);
  }, []);

  const loadSeededUsers = (retry = false) => {
    if (!manualAllowed || (!retry && seededUsersStatus !== 'idle')) return;
    setSeededUsersStatus('loading');
    getSeededUsers()
      .then((res) => {
        setSeededUsers(res?.users || []);
        setSeededUsersStatus('loaded');
      })
      .catch((err) => {
        setError(err?.message || 'Could not load local demo accounts.');
        setSeededUsersStatus('error');
      });
  };

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please provide both email and password.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await manualLogin(email, password);
      if (res?.token && res?.user) {
        setManualSession(res.token, res.user);
        router.replace('/dashboard');
      } else {
        throw new Error(res?.message || 'Authentication failed.');
      }
    } catch (err) {
      setError(err?.message || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  const fillCredentials = (u) => {
    setEmail(u.email);
    setPassword(u.password);
    setError('');
  };

  return (
    <main className="auth-page">
      <section className="auth-art-panel">
        <Link href="/sign-in" className="brand-lockup auth-brand">
          <span className="brand-mark">u</span><span>uniflow</span>
        </Link>
        <div className="auth-art-copy">
          <span className="auth-overline"><i /> Your student workspace</span>
          <h1>Your semester,<br /><em>in one place.</em></h1>
          <p>Keep classes, coursework and study plans together in one workspace.</p>
        </div>
        <div className="auth-preview" aria-hidden="true">
          <div className="preview-top">
            <span className="preview-dots"><i /><i /><i /></span>
            <span>My week</span>
            <span className="preview-date">This week</span>
          </div>
          <div className="preview-progress"><span /><span /><span /><span /><span /></div>
          <div className="preview-task">
            <span className="preview-check">✓</span>
            <span><b>Assignment draft</b><small>Coursework · Due Thursday</small></span>
            <i>In progress</i>
          </div>
          <div className="preview-task muted-task">
            <span className="preview-check">✓</span>
            <span><b>Review lecture notes</b><small>Course materials</small></span>
            <i>Done</i>
          </div>
          <div className="preview-bottom"><span aria-hidden="true">·</span> A clearer view of your semester</div>
        </div>
        <div className="auth-art-footer">
          <span>Classes, coursework and study plans</span>
        </div>
      </section>

      <section className="auth-form-panel">
        <Link href="/sign-in" className="auth-mobile-brand">
          <span className="brand-mark">u</span><span>uniflow</span>
        </Link>
        <div className="auth-form-wrap">
          <p className="eyebrow">Your student workspace</p>
          <h2>Sign in to Uniflow</h2>
          <p className="auth-intro">Sign in to continue to your classes, coursework and study plans.</p>

          {manualAllowed && (
            <div className="flex items-center gap-1.5 p-1 bg-stone-100 rounded-lg mb-5 border border-stone-200/80 text-xs font-medium">
              <button
                type="button"
                onClick={() => { setAuthMode('clerk'); setError(''); }}
                className={`flex-1 py-1.5 px-3 rounded-md transition-all text-center cursor-pointer ${
                  authMode === 'clerk'
                    ? 'bg-white text-stone-900 shadow-xs font-semibold'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                Clerk sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('manual');
                  setError('');
                  loadSeededUsers();
                }}
                className={`flex-1 py-1.5 px-3 rounded-md transition-all text-center cursor-pointer flex items-center justify-center gap-1.5 ${
                  authMode === 'manual'
                    ? 'bg-white text-indigo-600 shadow-xs font-semibold'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <span>Local sign in</span>
                <span className="text-[10px] bg-indigo-50 text-indigo-600 border border-indigo-200/80 font-bold px-1.5 py-0.5 rounded-full">Dev</span>
              </button>
            </div>
          )}

          {authMode === 'clerk' ? (
            <SignIn
              routing="path"
              path="/sign-in"
              signUpUrl="/sign-up"
              fallbackRedirectUrl="/dashboard"
              appearance={appearance}
            />
          ) : (
            <form onSubmit={handleManualSubmit} className="space-y-4">
              {error && (
                <div className="p-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  required
                  className="w-full px-3.5 py-2.5 rounded-lg border border-stone-200 bg-stone-50/50 text-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full px-3.5 py-2.5 rounded-lg border border-stone-200 bg-stone-50/50 text-stone-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
                />
              </div>

              {seededUsers.length > 0 && (
                <details className="rounded-lg border border-stone-200 bg-stone-50/70 px-3 py-2">
                  <summary className="cursor-pointer text-[11px] font-semibold text-stone-500">
                    Use a local demo account
                  </summary>
                  <div className="mt-2 grid grid-cols-1 gap-1.5">
                    {seededUsers.map((u) => (
                      <button
                        key={u.email}
                        type="button"
                        onClick={() => fillCredentials(u)}
                        className="flex min-w-0 items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition hover:bg-white"
                      >
                        <span className="truncate font-medium text-stone-700">{u.name}</span>
                        <span className="truncate text-[11px] text-stone-400">{u.email}</span>
                      </button>
                    ))}
                  </div>
                </details>
              )}

              {seededUsersStatus === 'loading' && (
                <p className="text-xs text-stone-500" role="status">Loading local demo accounts…</p>
              )}
              {seededUsersStatus === 'error' && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700" role="alert">
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      loadSeededUsers(true);
                    }}
                    className="shrink-0 font-semibold underline"
                  >
                    Retry
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold transition cursor-pointer disabled:opacity-50"
              >
                {loading ? 'Signing in…' : 'Sign In with Password'}
              </button>

              <div className="pt-2 text-center text-xs text-stone-500">
                Need an account?{' '}
                <Link href="/sign-up" className="text-indigo-600 font-medium hover:underline">
                  Sign up
                </Link>
              </div>
            </form>
          )}
        </div>
        <p className="auth-privacy">Your classes, coursework and plans in one place.</p>
      </section>
    </main>
  );
}
