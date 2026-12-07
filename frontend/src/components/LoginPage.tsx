import { useState, type FormEvent } from 'react';
import { ArrowRight, Lock } from 'lucide-react';
import { api, setStoredToken } from '../api/client';
import type { AuthUser } from '../types';
import { KansoMark } from './KansoLogo';

interface Props {
  cloudProviderLabel: string;
  endpointModeLabel: string;
  dbModeLabel: string;
  onAuthenticated: (user: AuthUser) => void;
}

export function LoginPage({
  cloudProviderLabel,
  endpointModeLabel,
  dbModeLabel,
  onAuthenticated,
}: Props) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.login(username.trim(), password);
      setStoredToken(res.accessToken);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const loginWithPrebuilt = async (u: string, p: string) => {
    setUsername(u);
    setPassword(p);
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.login(u, p);
      setStoredToken(res.accessToken);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="ks-login-shell">
      <div className="ks-telemetry-bar">
        <div className="ks-telemetry-inner">
          <span className="mono">KANSO SUPPLY // INFRASTRUCTURE-BACKED COMMERCE</span>
          <span className="ks-telemetry-btn" style={{ cursor: 'default' }}>
            <span className="ks-dot" />
            CLOUD: {cloudProviderLabel} ({endpointModeLabel}) · DB_AUTH: {dbModeLabel}
          </span>
        </div>
      </div>

      <main className="ks-login-stage">
        <section className="ks-login-manifesto">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
            <KansoMark size={34} />
            <div className="ks-brand-text">
              <span className="ks-brand-name">Kanso Supply</span>
              <span className="ks-brand-sub">Everyday Objects &amp; Cloud Ops</span>
            </div>
          </div>

          <div className="ks-eyebrow">00 / OPERATOR &amp; BUYER ACCESS</div>
          <h1>Curated utility goods on verifiable Cloud IAM.</h1>
          <p>
            A full-stack storefront split across independent catalog and order microservices—serving
            media from object storage via STS role assumption and authenticating PostgreSQL over
            either static passwords or rotating RDS IAM tokens.
          </p>

          <div className="ks-login-specs">
            <div className="kv-row">
              <span className="kv-label">Services</span>
              <span className="kv-value">catalog-service (:3001) + orders-service (:3002)</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Cloud Target</span>
              <span className="kv-value">{cloudProviderLabel} ({endpointModeLabel})</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Database Auth</span>
              <span className="kv-value">{dbModeLabel} (PostgreSQL 16 + Prisma)</span>
            </div>
          </div>
        </section>

        <section className="ks-login-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 24 }}>
              Account Sign In
            </h2>
            <Lock size={17} color="var(--ink-soft)" />
          </div>

          <p className="muted" style={{ margin: '0 0 18px', fontSize: 13 }}>
            Sign in with one of the prebuilt accounts seeded in PostgreSQL.
          </p>

          {error && <div className="alert alert-error">{error}</div>}

          <form className="form-grid" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="login-username">Username</label>
              <input
                id="login-username"
                className="input"
                placeholder="admin or shopper"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="login-password">Password</label>
              <input
                id="login-password"
                type="password"
                className="input"
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Signing In...' : 'Enter Storefront'}
              <ArrowRight size={15} />
            </button>
          </form>

          <div className="alert alert-info" style={{ marginTop: 18, marginBottom: 0 }}>
            <div className="mono" style={{ fontWeight: 600, marginBottom: 8 }}>
              PREBUILT ACCOUNTS
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ justifyContent: 'space-between' }}
                disabled={submitting}
                onClick={() => void loginWithPrebuilt('admin', 'admin123')}
              >
                <span>Login as Admin</span>
                <span className="mono muted">admin / admin123</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ justifyContent: 'space-between' }}
                disabled={submitting}
                onClick={() => void loginWithPrebuilt('shopper', 'shopper123')}
              >
                <span>Login as Shopper</span>
                <span className="mono muted">shopper / shopper123</span>
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="ks-footer">
        <div className="ks-footer-inner">
          <div>
            <strong>Kanso Supply</strong> · Multi-Cloud IAM &amp; PostgreSQL Practice Storefront
          </div>
          <div className="mono">
            {cloudProviderLabel} ({endpointModeLabel}) · db:{dbModeLabel}
          </div>
        </div>
      </footer>
    </div>
  );
}
