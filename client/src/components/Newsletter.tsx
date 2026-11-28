import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { Button, Input } from './ui';

export function Newsletter({ dark }: { dark?: boolean }) {
  const [email, setEmail] = useState('');
  const m = useMutation({ mutationFn: () => api('/newsletter', { method: 'POST', body: { email } }), onSuccess: () => setEmail('') });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="w-full max-w-md">
      <div className="flex gap-2">
        <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email address" aria-label="Email address" className={dark ? 'border-ivory/30 bg-transparent text-ivory placeholder:text-ivory/50' : ''} />
        <Button type="submit" variant="gold" disabled={m.isPending}>{m.isPending ? '…' : 'Subscribe'}</Button>
      </div>
      {m.isSuccess && <p className="mt-2 text-sm text-gold">Thank you for subscribing!</p>}
      {m.isError && <p role="alert" className="mt-2 text-sm text-red-500">{errorMessage(m.error)}</p>}
    </form>
  );
}
