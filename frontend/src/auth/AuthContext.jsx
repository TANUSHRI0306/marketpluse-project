import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import authApi from '../api/auth.js';
import { setAccessToken } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);

  const signIn = useCallback(async (credentials) => {
    const result = await authApi.login(credentials);
    setAccessToken(result.data.token);
    setUser(result.data.user);
  }, []);

  const register = useCallback(async (details) => {
    const result = await authApi.register(details);
    setAccessToken(result.data.token);
    setUser(result.data.user);
  }, []);

  const refreshProfile = useCallback(async () => {
    const result = await authApi.getMe();
    setUser(result.data.user);
    return result.data.user;
  }, []);

  const updateProfile = useCallback(async (details) => {
    const result = await authApi.updateMe(details);
    setUser(result.data.user);
    return result.data.user;
  }, []);

  const changePassword = useCallback(async (details) => {
    const result = await authApi.changePassword(details);
    setAccessToken(result.data.token);
    setUser(result.data.user);
    return result;
  }, []);

  const signOut = useCallback(() => {
    setAccessToken(null);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, signIn, register, refreshProfile, updateProfile, changePassword, signOut }), [user, signIn, register, refreshProfile, updateProfile, changePassword, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
