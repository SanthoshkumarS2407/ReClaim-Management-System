import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import {
  apiClient,
  registerSessionInvalidatedHandler,
} from '../lib/api';
import {
  clearStoredSession,
  getStoredSession,
  setStoredSession,
} from '../lib/authStorage';
import {
  ApiSuccessResponse,
  AuthResult,
  AuthUser,
  UserProfile,
  UserRole,
} from '../types/auth';
import { AuthContext, LoginInput, SignupInput } from './authContext';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const handleSessionInvalidated = useCallback(() => {
    clearStoredSession();
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    const stored = getStoredSession();
    if (!stored) {
      setProfile(null);
      return null;
    }

    try {
      const response = await apiClient.get<
        ApiSuccessResponse<{ user: AuthUser; profile: UserProfile }>
      >('/auth/me');
      const loadedProfile = response.data.data.profile;
      setProfile(loadedProfile);
      return loadedProfile;
    } catch {
      clearStoredSession();
      setProfile(null);
      return null;
    }
  }, []);

  useEffect(() => {
    registerSessionInvalidatedHandler(handleSessionInvalidated);
    const onStorageChange = (event: StorageEvent) => {
      if (event.key === 'slf_auth_session' && event.newValue === null) {
        setProfile(null);
      }
    };
    window.addEventListener('storage', onStorageChange);

    return () => {
      registerSessionInvalidatedHandler(null);
      window.removeEventListener('storage', onStorageChange);
    };
  }, [handleSessionInvalidated]);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      const stored = getStoredSession();
      if (!stored) {
        if (active) {
          setProfile(null);
          setIsLoading(false);
        }
        return;
      }

      try {
        const response = await apiClient.get<
          ApiSuccessResponse<{ user: AuthUser; profile: UserProfile }>
        >('/auth/me');
        if (active) {
          setProfile(response.data.data.profile);
        }
      } catch {
        clearStoredSession();
        if (active) {
          setProfile(null);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };

    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (input: LoginInput): Promise<AuthResult> => {
    const response = await apiClient.post<ApiSuccessResponse<AuthResult>>(
      '/auth/login',
      input,
    );
    const result = response.data.data;
    if (result.session) {
      setStoredSession(result.session);
    }
    setProfile(result.profile);
    return result;
  }, []);

  const demoLogin = useCallback(async (role: UserRole): Promise<AuthResult> => {
    const response = await apiClient.post<ApiSuccessResponse<AuthResult>>(
      '/auth/demo-login',
      { role },
    );
    const result = response.data.data;
    if (result.session) {
      setStoredSession(result.session);
    }
    setProfile(result.profile);
    return result;
  }, []);

  const signup = useCallback(async (input: SignupInput): Promise<AuthResult> => {
    const response = await apiClient.post<ApiSuccessResponse<AuthResult>>(
      '/auth/signup',
      input,
    );
    const result = response.data.data;
    if (result.session) {
      setStoredSession(result.session);
      setProfile(result.profile);
    }
    return result;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    const token = getStoredSession()?.accessToken;
    clearStoredSession();
    setProfile(null);
    if (!token) {
      return;
    }
    try {
      await apiClient.post('/auth/logout', undefined, {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Remote session revocation is best-effort after clearing local credentials.
    }
  }, []);

  const value = useMemo(
    () => ({
      profile,
      isAuthenticated: Boolean(profile),
      isLoading,
      login,
      demoLogin,
      signup,
      logout,
      refreshProfile,
      setProfile,
    }),
    [profile, isLoading, login, demoLogin, signup, logout, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
