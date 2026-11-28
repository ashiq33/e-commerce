import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button, Input, Label } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/api';
import { useSeo } from '@/lib/seo';

export default function Login() {
  useSeo({ title: 'Sign in', noindex: true });
  const { user, login } = useAuth();
  const nav = useNavigate();
  const from = ((useLocation().state as { from?: string } | null)?.from) ?? '/account';
  const [identifier, setId] = useState('');
  const [password, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={user.role === 'CUSTOMER' ? from : '/admin'} replace />;

  return (
    <div className="container-x max-w-md py-16">
      <h1 className="text-4xl font-semibold">Sign in</h1>
      <form className="mt-6 space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError('');
        try { const u = await login(identifier, password); nav(u.role === 'CUSTOMER' ? from : '/admin', { replace: true }); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
      }}>
        <div><Label htmlFor="id">Phone or email</Label><Input id="id" autoComplete="username" value={identifier} onChange={(e) => setId(e.target.value)} required /></div>
        <div><Label htmlFor="pw">Password</Label><Input id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPw(e.target.value)} required /></div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      <p className="mt-4 text-sm">New here? <Link to="/register" className="underline">Create an account</Link></p>
    </div>
  );
}
