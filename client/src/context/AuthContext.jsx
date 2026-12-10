import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api, { getToken, setSessionExpiredHandler, setToken } from '../services/api.js';
import { useToast } from './ToastContext.jsx';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));
  const toast = useToast();

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      logout();
      toast.error('Your session expired. Log in again.');
    });
  }, [logout, toast]);

  useEffect(() => {
    if (!getToken()) return;
    api.get('/auth/me')
      .then((d) => setUser(d.user))
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, [toast]);

  const authenticate = useCallback(async (path, body) => {
    const data = await api.post(path, body);
    setToken(data.token);
    setUser(data.user);
  }, []);

  const value = useMemo(() => ({ user, setUser, loading, logout, authenticate }), [user, loading, logout, authenticate]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
