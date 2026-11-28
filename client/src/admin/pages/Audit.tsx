import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pagination } from '@/components/Pagination';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { PageHeader, Table, Td } from '../components/kit';

interface Log { id: string; createdAt: string; action: string; entity: string; entityId: string | null; meta: unknown; user: { name: string } | null }

export default function Audit() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ['admin', 'audit', page], queryFn: () => api<{ items: Log[]; pages: number; page: number }>('/admin/audit-logs', { query: { page, limit: 30 } }), placeholderData: (p) => p });
  return (
    <>
      <PageHeader title="Audit log" sub="Who changed what, newest first." />
      <Table head={['When', 'Who', 'Action', 'Item', 'Details']} empty={isLoading ? 'Loading…' : data?.items.length === 0 ? 'Nothing recorded yet.' : undefined}>
        {data?.items.map((l) => (
          <tr key={l.id}><Td className="whitespace-nowrap text-xs">{formatDate(l.createdAt)}</Td><Td>{l.user?.name ?? 'System'}</Td><Td className="text-xs">{l.action}</Td><Td className="text-xs">{l.entity}{l.entityId ? ` · ${l.entityId.slice(0, 8)}` : ''}</Td><Td className="max-w-xs truncate text-xs text-charcoal/60" title={l.meta ? JSON.stringify(l.meta) : ''}>{l.meta ? JSON.stringify(l.meta) : ''}</Td></tr>
        ))}
      </Table>
      <Pagination page={data?.page ?? 1} pages={data?.pages ?? 1} onChange={setPage} />
    </>
  );
}
