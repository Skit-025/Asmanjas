import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";

import {
  completeGoogleSignupApi,
  getMeApi,
  loginApi,
  registerApi,
} from "../api/auth";
import {
  clearAuthToken,
  getAuthToken,
  setAuthToken,
  setUnauthorizedHandler,
} from "../api/client";
import type {
  CompleteGoogleSignupRequest,
  LoginRequest,
  RegisterRequest,
  UserOut,
} from "../types/user";

interface AuthContextValue {
  user: UserOut | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  aiEnabled: boolean;
  login: (payload: LoginRequest) => Promise<UserOut>;
  register: (payload: RegisterRequest) => Promise<UserOut>;
  completeGoogleSignup: (
    payload: CompleteGoogleSignupRequest
  ) => Promise<UserOut>;
  loginWithToken: (accessToken: string) => Promise<UserOut>;
  logout: () => void;
  refreshUser: () => Promise<UserOut | null>;
  setUser: (user: UserOut | null) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [token, setToken] = useState<string | null>(() => getAuthToken());
  const [user, setUser] = useState<UserOut | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() =>
    Boolean(getAuthToken())
  );

  const logout = useCallback(() => {
    clearAuthToken();
    setToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout();
      navigate("/login", { replace: true });
    });
    return () => setUnauthorizedHandler(null);
  }, [logout, navigate]);

  const refreshUser = useCallback(async (): Promise<UserOut | null> => {
    const currentToken = getAuthToken();
    if (!currentToken) {
      setUser(null);
      setToken(null);
      setIsLoading(false);
      return null;
    }

    try {
      const me = await getMeApi();
      setUser(me);
      setToken(currentToken);
      return me;
    } catch {
      clearAuthToken();
      setToken(null);
      setUser(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      void refreshUser();
    } else {
      setIsLoading(false);
    }
  }, [token, refreshUser]);

  const login = useCallback(async (payload: LoginRequest): Promise<UserOut> => {
    const res = await loginApi(payload);
    setAuthToken(res.access_token);
    setToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(
    async (payload: RegisterRequest): Promise<UserOut> => {
      const res = await registerApi(payload);
      setAuthToken(res.access_token);
      setToken(res.access_token);
      setUser(res.user);
      return res.user;
    },
    []
  );

  const completeGoogleSignup = useCallback(
    async (payload: CompleteGoogleSignupRequest): Promise<UserOut> => {
      const res = await completeGoogleSignupApi(payload);
      setAuthToken(res.access_token);
      setToken(res.access_token);
      setUser(res.user);
      return res.user;
    },
    []
  );

  const loginWithToken = useCallback(async (accessToken: string): Promise<UserOut> => {
    setAuthToken(accessToken);
    setToken(accessToken);
    const me = await getMeApi();
    setUser(me);
    return me;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        isAuthenticated: Boolean(user && token),
        aiEnabled: user?.ai_enabled ?? true,
        login,
        register,
        completeGoogleSignup,
        loginWithToken,
        logout,
        refreshUser,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
