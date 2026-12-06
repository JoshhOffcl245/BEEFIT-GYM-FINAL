import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from './api.js';

const AuthContext = createContext(null);
const USER_KEY = 'beefit_user';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (getToken() ? JSON.parse(localStorage.getItem(USER_KEY) || 'null') : null));

  const saveSession = useCallback(({ token, user: next }) => {
    setToken(token);
    localStorage.setItem(USER_KEY, JSON.stringify(next));
    setUser(next);
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    localStorage.removeItem(USER_KEY);
    setUser(null);
  }, []);

  // any 401 from the API (expired token) signs the user out
  useEffect(() => {
    window.addEventListener('beefit:logout', logout);
    return () => window.removeEventListener('beefit:logout', logout);
  }, [logout]);

  // confirm a stored session is still valid when the app opens
  useEffect(() => {
    if (getToken()) api('/auth/me').catch(() => {});
  }, []);

  const value = useMemo(() => {
    const isStaff = user?.kind === 'staff';
    return {
      user,
      saveSession,
      logout,
      isMember: user?.kind === 'member',
      isStaff,
      isAdmin: isStaff && user.role === 'Admin',
      canViewReports: isStaff && ['Admin', 'Manager'].includes(user.role),
    };
  }, [user, saveSession, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
