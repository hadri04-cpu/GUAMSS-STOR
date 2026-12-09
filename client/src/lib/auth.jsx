import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setUnauthorizedHandler } from './api';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = sedang semak
  const refresh = useCallback(async () => {
    try { setUser((await api.get('/auth/me')).user); } catch { setUser(null); }
  }, []);
  useEffect(() => { refresh(); setUnauthorizedHandler(() => setUser(null)); }, [refresh]);
  const login = async (username, password) => {
    await api.post('/auth/login', { username, password });
    await refresh();
  };
  const logout = async () => {
    try { await api.post('/auth/logout'); } finally { setUser(null); }
  };
  return <AuthCtx.Provider value={{ user, login, logout, refresh }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
export const isStaff = (u) => u && (u.role === 'ADMIN' || u.role === 'PENYELARAS');
export const isCoord = (u) => u && u.role === 'PENYELARAS';
export const isAdmin = (u) => u && u.role === 'ADMIN';
