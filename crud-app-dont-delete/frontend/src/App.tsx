import { useCallback, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from './api/client';
import { AuthPage } from './pages/AuthPage';
import { CatalogPage } from './pages/CatalogPage';
import type { HealthInfo, TokenResponse, User } from './types';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const info = await api.health();
        if (active) setHealth(info);
      } catch {
        if (active) setHealth(null);
      }

      const token = getStoredToken();
      if (token) {
        try {
          const currentUser = await api.me();
          if (active) setUser(currentUser);
        } catch {
          setStoredToken(null);
          if (active) setUser(null);
        }
      }

      if (active) setInitializing(false);
    }

    bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = useCallback((response: TokenResponse) => {
    setStoredToken(response.access_token);
    setUser(response.user);
  }, []);

  const handleLogout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
  }, []);

  if (initializing) {
    return (
      <div className="splash-screen">
        <span className="spinner" aria-label="Loading" />
        <span>Loading AniVault…</span>
      </div>
    );
  }

  if (!user) {
    return <AuthPage health={health} onAuthenticated={handleAuthenticated} />;
  }

  return (
    <CatalogPage
      user={user}
      health={health}
      onLogout={handleLogout}
      onUnauthorized={handleLogout}
    />
  );
}
