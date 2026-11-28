import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Button, FieldError, Input, Label } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/api';
import { useSeo } from '@/lib/seo';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter your name'),
  phone: z.string().trim().refine((v) => /^(?:\+?88)?01[3-9]\d{8}$/.test(v.replace(/[\s-]/g, '')), 'Enter a valid mobile number'),
  email: z.string().trim().email('Enter a valid email').or(z.literal('')).optional(),
  password: z.string().min(8, 'At least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number'),
});
type V = z.infer<typeof schema>;

export default function Register() {
  useSeo({ title: 'Create account', noindex: true });
  const { user, register: signUp } = useAuth();
  const nav = useNavigate();
  const [error, setError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<V>({ resolver: zodResolver(schema) });
  if (user) return <Navigate to="/account" replace />;

  return (
    <div className="container-x max-w-md py-16">
      <h1 className="text-4xl font-semibold">Create account</h1>
      <form className="mt-6 space-y-4" noValidate onSubmit={handleSubmit(async (v) => {
        setError('');
        try { await signUp({ name: v.name, phone: v.phone, email: v.email || undefined, password: v.password }); nav('/account', { replace: true }); } catch (e) { setError(errorMessage(e)); }
      })}>
        <div><Label htmlFor="name">Full name</Label><Input id="name" autoComplete="name" {...register('name')} /><FieldError message={errors.name?.message} /></div>
        <div><Label htmlFor="phone">Mobile number</Label><Input id="phone" type="tel" autoComplete="tel" placeholder="01XXXXXXXXX" {...register('phone')} /><FieldError message={errors.phone?.message} /></div>
        <div><Label htmlFor="email">Email (optional)</Label><Input id="email" type="email" autoComplete="email" {...register('email')} /><FieldError message={errors.email?.message} /></div>
        <div><Label htmlFor="password">Password</Label><Input id="password" type="password" autoComplete="new-password" {...register('password')} /><FieldError message={errors.password?.message} /></div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? 'Creating…' : 'Create account'}</Button>
      </form>
      <p className="mt-4 text-sm">Already have an account? <Link to="/login" className="underline">Sign in</Link></p>
    </div>
  );
}
