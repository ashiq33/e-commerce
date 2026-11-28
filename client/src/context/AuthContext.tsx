import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { api } from '@/lib/api';
import type { AuthUser } from '@/types';

interface AuthValue {
  user: AuthUser | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  register: (input: { name: string; phone: string; email?: string; password: string }) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['me'], queryFn: () => api<{ user: AuthUser | null }>('/auth/me'), staleTime: 5 * 60 * 1000 });

  const login = useCallback(async (identifier: string, password: string) => {
    const r = await api<{ user: AuthUser }>('/auth/login', { method: 'POST', body: { identifier, password } });
    qc.setQueryData(['me'], { user: r.user });
    return r.user;
  }, [qc]);
  const register = useCallback(async (input: { name: string; phone: string; email?: string; password: string }) => {
    const r = await api<{ user: AuthUser }>('/auth/register', { method: 'POST', body: input });
    qc.setQueryData(['me'], { user: r.user });
    return r.user;
  }, [qc]);
  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' });
    qc.setQueryData(['me'], { user: null });
    qc.removeQueries({ queryKey: ['my-orders'] });
  }, [qc]);

  const value = useMemo(() => ({ user: data?.user ?? null, loading: isLoading, login, register, logout }), [data, isLoading, login, register, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
