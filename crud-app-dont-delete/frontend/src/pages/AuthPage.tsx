import { useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { PosterArt } from '../components/PosterArt';
import type { HealthInfo, TokenResponse } from '../types';

interface AuthPageProps {
  health: HealthInfo | null;
  onAuthenticated: (tokenResponse: TokenResponse) => void;
}

export function AuthPage({ health, onAuthenticated }: AuthPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await api.login({ email: email.trim(), password });
      onAuthenticated(response);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-shell">
      <section className="auth-editorial">
        <div className="auth-editorial-art" aria-hidden="true" />

        <div className="brand" style={{ position: 'relative', zIndex: 1 }}>
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">AniVault</span>
        </div>

        <div style={{ position: 'relative', zIndex: 1 }}>
          <p className="auth-kicker">Curated Studio Archive</p>
          <h1 className="auth-headline">Every frame worth keeping, cataloged.</h1>
          <p className="auth-subcopy">
            A role-protected anime catalog built with React, FastAPI, PostgreSQL, and an optional
            API-key secured internal service — ready to verify your CI/CD pipelines end to end.
          </p>

          <div className="auth-poster-row" aria-hidden="true">
            <PosterArt
              title="Cowboy Bebop"
              japaneseTitle="カウボーイビバップ"
              year={1998}
              episodes={26}
              theme="vermilion"
              coverUrl="/covers/cowboy-bebop.png"
              hideStamps
            />
            <PosterArt
              title="Frieren"
              japaneseTitle="葬送のフリーレン"
              year={2023}
              episodes={28}
              theme="sage"
              coverUrl="/covers/frieren.jpg"
              hideStamps
            />
            <PosterArt
              title="Mushishi"
              japaneseTitle="蟲師"
              year={2005}
              episodes={26}
              theme="indigo"
              coverUrl="/covers/mushishi.png"
              hideStamps
            />
          </div>
        </div>

        <div className="auth-meta">
          <span className="mono-badge">
            <ShieldCheck size={12} />
            JWT + RBAC
          </span>
          {health && (
            <span
              className={`mono-badge ${
                health.internal_service_use ? 'mode-internal' : 'mode-solo'
              }`}
            >
              <span className="dot" />
              {health.internal_service_use ? 'Internal Service Mode' : 'Solo Backend Mode'}
            </span>
          )}
        </div>
      </section>

      <section className="auth-form-pane">
        <div className="auth-card">
          <h2>Sign in</h2>
          <p className="auth-card-desc">
            Access the protected AniVault catalog with your configured credentials.
          </p>

          {error && (
            <div className="alert alert-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="auth-email">Email</label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: 6 }}
              disabled={submitting}
            >
              {submitting ? 'Signing in…' : 'Sign In'}
            </button>
          </form>

          <p className="form-hint">
            Administrator credentials are configured via backend environment variables (
            <code>ADMIN_EMAIL</code> / <code>ADMIN_PASSWORD</code>).
          </p>
        </div>
      </section>
    </main>
  );
}
