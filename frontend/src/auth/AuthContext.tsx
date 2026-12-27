import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { authApi, type LoginPayload, type RegisterPayload } from "../api/auth";
import { bumpAuthEpoch, setUnauthorizedHandler } from "../api/client";
import type { User } from "../api/types";
import { tokenStorage } from "./tokenStorage";

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (payload: LoginPayload) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  registerLibrarian: (payload: RegisterPayload) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(tokenStorage.getAccessToken() || tokenStorage.getRefreshToken()));

  const clearSessionState = useCallback(() => {
    bumpAuthEpoch();
    tokenStorage.clear();
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(clearSessionState);
    return () => setUnauthorizedHandler(null);
  }, [clearSessionState]);

  useEffect(() => {
    if (!tokenStorage.getAccessToken() && !tokenStorage.getRefreshToken()) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    authApi
      .me()
      .then((profile) => {
        if (!cancelled) {
          setUser(profile);
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearSessionState();
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clearSessionState]);

  const login = useCallback(
    async (payload: LoginPayload): Promise<User> => {
      const result = await authApi.login(payload);
      bumpAuthEpoch();
      tokenStorage.setTokens(result.access, result.refresh);
      queryClient.clear();
      setUser(result.user);
      return result.user;
    },
    [queryClient],
  );

  const register = useCallback(
    async (payload: RegisterPayload): Promise<User> => {
      const result = await authApi.register(payload);
      bumpAuthEpoch();
      tokenStorage.setTokens(result.access, result.refresh);
      queryClient.clear();
      setUser(result.user);
      return result.user;
    },
    [queryClient],
  );

  const registerLibrarian = useCallback(
    async (payload: RegisterPayload): Promise<User> => {
      const result = await authApi.registerLibrarian(payload);
      bumpAuthEpoch();
      tokenStorage.setTokens(result.access, result.refresh);
      queryClient.clear();
      setUser(result.user);
      return result.user;
    },
    [queryClient],
  );

  const logout = useCallback(async (): Promise<void> => {
    const refresh = tokenStorage.getRefreshToken();
    // Immediately invalidate local session & epoch so in-flight refreshes cannot restore tokens
    clearSessionState();
    if (refresh) {
      try {
        await authApi.logout(refresh);
      } catch {
        // Ignore network/already-blacklisted errors during client logout
      }
    }
  }, [clearSessionState]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: user !== null,
      login,
      register,
      registerLibrarian,
      logout,
    }),
    [user, isLoading, login, register, registerLibrarian, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
