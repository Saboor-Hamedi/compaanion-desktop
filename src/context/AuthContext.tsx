import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setMemoryAuthToken } from '../services/api.ts';
import type { SystemStatus, UserProfile } from '../types/index.ts';

interface AuthContextValue {
  user: UserProfile | null;
  systemStatus: SystemStatus | null;
  isLoadingStatus: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (fullName: string, email: string, password: string) => Promise<UserProfile>;
  updateUser: (user: UserProfile, token?: string) => void;
  updateSessionToken: (token: string) => void;
  refreshProfile: () => Promise<void>;
  refreshSystemStatus: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  systemStatus: null,
  isLoadingStatus: true,
  login: async () => {
    throw new Error('AuthProvider not mounted');
  },
  register: async () => {
    throw new Error('AuthProvider not mounted');
  },
  updateUser: () => {},
  updateSessionToken: () => {},
  refreshProfile: async () => {},
  refreshSystemStatus: async () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);

  const refreshSystemStatus = useCallback(async () => {
    try {
      const status = await api.getSystemStatus();
      setSystemStatus(status);
    } catch {
      // Keep previous status if offline
    } finally {
      setIsLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    refreshSystemStatus();
  }, [refreshSystemStatus]);

  const applySession = useCallback((nextUser: UserProfile, token: string) => {
    setMemoryAuthToken(token);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login(email, password);
      applySession(res.user, res.token);
      return res.user;
    },
    [applySession]
  );

  const register = useCallback(
    async (fullName: string, email: string, password: string) => {
      const res = await api.register(fullName, email, password);
      applySession(res.user, res.token);
      return res.user;
    },
    [applySession]
  );

  const updateUser = useCallback((nextUser: UserProfile, token?: string) => {
    if (token) setMemoryAuthToken(token);
    setUser(nextUser);
  }, []);

  const updateSessionToken = useCallback((token: string) => {
    setMemoryAuthToken(token);
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const res = await api.getProfile();
      applySession(res.user, res.token);
    } catch {
      setMemoryAuthToken(null);
      setUser(null);
    }
  }, [applySession]);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Clear local session regardless of network state
    } finally {
      setMemoryAuthToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      systemStatus,
      isLoadingStatus,
      login,
      register,
      updateUser,
      updateSessionToken,
      refreshProfile,
      refreshSystemStatus,
      logout,
    }),
    [
      user,
      systemStatus,
      isLoadingStatus,
      login,
      register,
      updateUser,
      updateSessionToken,
      refreshProfile,
      refreshSystemStatus,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
