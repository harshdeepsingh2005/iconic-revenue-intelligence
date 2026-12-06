'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', email, password }),
      });
      const txt = await res.text();
      let json: { success?: boolean; error?: string };
      try {
        json = JSON.parse(txt);
      } catch {
        setError(`Authentication service returned HTTP ${res.status}`);
        return;
      }
      if (!json.success) {
        setError(json.error || 'Invalid credentials');
        return;
      }
      router.push('/');
      router.refresh();
    } catch {
      setError('Unable to reach authentication service.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main
      className="min-h-screen flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--background)', color: 'var(--on-surface)' }}
    >
      <div
        className="w-full max-w-md rounded-2xl border p-6 sm:p-8 space-y-6"
        style={{
          backgroundColor: 'var(--surface-container-lowest)',
          borderColor: 'var(--card-border)',
          boxShadow: 'var(--card-shadow)',
        }}
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center font-bold text-sm"
              style={{
                backgroundColor: 'var(--secondary-container)',
                color: 'var(--on-secondary)',
              }}
            >
              IS
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight" style={{ color: 'var(--primary)' }}>
                ICONIC SPACES
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--tertiary)' }}>
                Revenue Intelligence
              </div>
            </div>
          </div>
          <h1 className="text-xl font-bold pt-3" style={{ color: 'var(--primary)' }}>
            Operator Sign In
          </h1>
          <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
            Sign in with your Iconic Spaces account to access pricing, PMS sync, ML models, and governance controls.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--on-surface-variant)' }}>
              Email Address
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@iconic-spaces.co.uk"
              className="w-full px-3 py-2 rounded-lg text-sm border"
              style={{
                backgroundColor: 'var(--surface-container-low)',
                borderColor: 'var(--card-border)',
                color: 'var(--on-surface)',
              }}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--on-surface-variant)' }}>
              Password
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full px-3 py-2 rounded-lg text-sm border"
              style={{
                backgroundColor: 'var(--surface-container-low)',
                borderColor: 'var(--card-border)',
                color: 'var(--on-surface)',
              }}
            />
          </div>

          {error && (
            <div
              className="px-3 py-2 rounded-lg text-xs font-semibold border"
              style={{
                backgroundColor: 'var(--error-container)',
                borderColor: 'var(--error)',
                color: 'var(--on-error-container)',
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-lg text-sm font-semibold transition-opacity disabled:opacity-55"
            style={{
              backgroundColor: 'var(--secondary-container)',
              color: 'var(--on-secondary)',
            }}
          >
            {busy ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="pt-2 border-t flex items-center justify-between text-xs" style={{ borderColor: 'var(--card-border)', color: 'var(--on-surface-variant)' }}>
          <span>Iconic Spaces Cardiff Ltd.</span>
          <Link href="/" className="font-semibold underline" style={{ color: 'var(--secondary-container)' }}>
            Back to Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
