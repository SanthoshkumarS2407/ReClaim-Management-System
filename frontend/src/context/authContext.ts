import { createContext } from 'react';
import { AuthResult, UserProfile, UserRole } from '../types/auth';

export interface SignupInput {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AuthContextValue {
  profile: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<AuthResult>;
  demoLogin: (role: UserRole) => Promise<AuthResult>;
  signup: (input: SignupInput) => Promise<AuthResult>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  setProfile: (profile: UserProfile | null) => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const getDashboardPathForRole = (role: UserRole): string => {
  switch (role) {
    case 'ADMIN':
      return '/dashboard/admin';
    case 'STAFF':
      return '/dashboard/staff';
    case 'USER':
    default:
      return '/dashboard/user';
  }
};
