import { useCallback, useEffect, useState } from 'react';
import { LoginPage } from './components/LoginPage.tsx';
import { HodDashboard } from './components/dashboards/HodDashboard.tsx';
import { FacultyDashboard } from './components/dashboards/FacultyDashboard.tsx';
import { StudentDashboard } from './components/dashboards/StudentDashboard.tsx';
import { AoDashboard } from './components/dashboards/AoDashboard.tsx';
import { PlacementDashboard } from './components/dashboards/PlacementDashboard.tsx';
import { apiFetch, setAuthToken, setUnauthorizedHandler } from './lib/api.ts';
import type { AuthUser } from './types.ts';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);

  const handleLogout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session even if server session already expired
    } finally {
      setAuthToken(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthToken(null);
      setUser(null);
    });
  }, []);

  if (!user) {
    return <LoginPage onLoginSuccess={setUser} />;
  }

  switch (user.role) {
    case 'hod':
      return <HodDashboard user={user} onLogout={handleLogout} />;
    case 'faculty':
      return <FacultyDashboard user={user} onLogout={handleLogout} />;
    case 'student':
      return <StudentDashboard user={user} onLogout={handleLogout} />;
    case 'ao':
      return <AoDashboard user={user} onLogout={handleLogout} />;
    case 'placement':
      return <PlacementDashboard user={user} onLogout={handleLogout} />;
    default:
      return <LoginPage onLoginSuccess={setUser} />;
  }
}
