import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CheckCircle2, Pause, Play, RefreshCw, Upload, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Button, Input, Select } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { formatBDT } from '@/lib/format';
import { Card, Notice, PageHeader, StatusPill, Table, Td } from '../components/kit';

interface AgentConfig {
  isPaused: boolean;
  autoPublish: boolean;
  scheduleIntervalHours: number;
  targetCountPerRun: number;
  rmbToBdtRate: string;
  shippingPerKgBdt: string;
  markupPercent: string;
  rotationIndex: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
}

interface SourcingRun {
  id: string;
  triggerType: string;
  status: string;
  targetCount: number;
  discoveredCount: number;
  analyzedCount: number;
  approvedCount: number;
  rejectedCount: number;
  duplicatesPrevented: number;
  uploadedCount: number;
  failedCount: number;
  summaryNote: string | null;
  startedAt: string;
  finishedAt: string | null;
}

interface StatsResponse {
  config: AgentConfig;
  currentStatus: string;
  lastExecutionAt: string | null;
  nextScheduledAt: string | null;
  nextQuotas: Record<string, number>;
  totals: {
    discovered: number;
    analyzed: number;
    approved: number;
    pendingReview: number;
    rejected: number;
    uploaded: number;
    failed: number;
    duplicatesPrevented: number;
  };
  uploadedByCategory: Record<string, number>;
  pricingAnalysis: {
    avgRmbPrice: number;
    avgWeightKg: number;
    avgShippingCostBdt: number;
    avgLandedCostBdt: number;
    avgSellingPriceBdt: number;
    totalProjectedProfitBdt: number;
  };
  recentRuns: SourcingRun[];
}

interface Candidate {
  id: string;
  categoryKey: string;
  sourceUrl: string;
  title: string;
  rmbPrice: string;
  productCostBdt: string;
  weightKg: string;
  weightStatus: 'VERIFIED' | 'ESTIMATED';
  weightBasis: string;
  shippingCostBdt: string;
  totalLandedCostBdt: string;
  profitAmountBdt: string;
  finalSellingPriceBdt: string;
  sizesJson: string[] | null;
  colorsJson: string[] | null;
  imageUrlsJson: string[] | null;
  status: string;
  rejectionReason: string | null;
  lastError: string | null;
  productId: string | null;
  createdAt: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  WOMENS_CLOTHING: "Women's Clothing",
  WOMENS_SHOES: "Women's Shoes",
  WOMENS_ACCESSORIES: "Women's Accessories",
  MENS_CLOTHING: "Men's Clothing",
  MENS_SHOES: "Men's Shoes",
  MENS_ACCESSORIES: "Men's Accessories",
};

const fmtTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—');

export default function SourcingAgent() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('PENDING_REVIEW');
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [editingWeight, setEditingWeight] = useState<Record<string, string>>({});

  const stats = useQuery({
    queryKey: ['admin', 'sourcing', 'stats'],
    queryFn: () => api<StatsResponse>('/admin/sourcing/stats'),
    refetchInterval: 30_000,
  });

  const candidates = useQuery({
    queryKey: ['admin', 'sourcing', 'candidates', statusFilter],
    queryFn: () => api<{ items: Candidate[] }>('/admin/sourcing/candidates', { query: { status: statusFilter, limit: 50 } }),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'sourcing'] });
    qc.invalidateQueries({ queryKey: ['admin', 'products'] });
  };

  const pauseResume = useMutation({
    mutationFn: (paused: boolean) => api(`/admin/sourcing/${paused ? 'resume' : 'pause'}`, { method: 'POST' }),
    onSuccess: (_d, paused) => {
      setMsg({ kind: 'success', text: paused ? 'Agent resumed.' : 'Agent paused.' });
      refresh();
    },
    onError: (e) => setMsg({ kind: 'error', text: errorMessage(e) }),
  });

  const toggleAutoPublish = useMutation({
    mutationFn: (autoPublish: boolean) => api('/admin/sourcing/config', { method: 'PATCH', body: { autoPublish } }),
    onSuccess: (_d, autoPublish) => {
      setMsg({
        kind: 'success',
        text: autoPublish ? 'Autonomous publishing enabled.' : 'Review Mode enabled (new items require approval).',
      });
      refresh();
    },
    onError: (e) => setMsg({ kind: 'error', text: errorMessage(e) }),
  });

  const runNow = useMutation({
    mutationFn: () => api<{ status: string; message?: string; uploaded: number; pendingReview: number }>('/admin/sourcing/run', { method: 'POST', body: {} }),
    onSuccess: (res) => {
      setMsg({
        kind: res.status === 'AWAITING_AUTH' ? 'error' : 'success',
        text: res.message || `Run finished (${res.status}): ${res.pendingReview} queued for review, ${res.uploaded} uploaded.`,
      });
      refresh();
    },
    onError: (e) => setMsg({ kind: 'error', text: errorMessage(e) }),
  });

  const patchCandidate = useMutation({
    mutationFn: (v: { id: string; body: Record<string, unknown> }) => api(`/admin/sourcing/candidates/${v.id}`, { method: 'PATCH', body: v.body }),
    onSuccess: () => {
      setMsg({ kind: 'success', text: 'Candidate updated and pricing recalculated.' });
      refresh();
    },
    onError: (e) => setMsg({ kind: 'error', text: errorMessage(e) }),
  });

  const publishOne = useMutation({
    mutationFn: (id: string) => api<{ success: boolean; error?: string }>(`/admin/sourcing/candidates/${id}/publish`, { method: 'POST' }),
    onSuccess: (res) => {
      setMsg(res.success ? { kind: 'success', text: 'Published product to store catalog.' } : { kind: 'error', text: res.error || 'Publish failed.' });
      refresh();
    },
    onError: (e) => setMsg({ kind: 'error', text: errorMessage(e) }),
  });

  const publishAllApproved = useMutation({
    mutationFn: () => api<{ uploaded: number; failed: number }>('/admin/sourcing/candidates/publish-approved', { method: 'POST' }),
    onSuccess: (res) => {
      setMsg({ kind: res.failed ? 'error' : 'success', text: `Published ${res.uploaded} approved product(s); ${res.failed} failed.` });
      refresh();
    },
    onError: (e) => setMsg({ kind: 'error', text: errorMessage(e) }),
  });

  const s = stats.data;

  return (
    <>
      <PageHeader
        title="Sourcing Agent"
        sub="Autonomous Pinduoduo product sourcing, exact RMB→BDT pricing, Review Mode & scheduled publishing."
      >
        {s && (
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => toggleAutoPublish.mutate(!s.config.autoPublish)}
              disabled={toggleAutoPublish.isPending}
            >
              {s.config.autoPublish ? 'Switch to Review Mode' : 'Enable Auto-Publish'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => pauseResume.mutate(s.config.isPaused)}
              disabled={pauseResume.isPending}
            >
              {s.config.isPaused ? <><Play className="mr-1 h-4 w-4" /> Resume</> : <><Pause className="mr-1 h-4 w-4" /> Pause</>}
            </Button>
            <Button size="sm" onClick={() => runNow.mutate()} disabled={runNow.isPending}>
              <RefreshCw className={`mr-1 h-4 w-4 ${runNow.isPending ? 'animate-spin' : ''}`} /> Run now
            </Button>
          </>
        )}
      </PageHeader>

      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

      {stats.isLoading && <p className="text-sm text-charcoal/60">Loading sourcing agent…</p>}
      {stats.isError && <Notice>Could not load sourcing agent statistics. Ensure database schema is synced.</Notice>}

      {s && (
        <>
          {/* Agent Activity Header Strip */}
          <Card className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Bot className="h-6 w-6 text-gold-dark" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">Status:</span>
                  <StatusPill status={s.currentStatus} />
                  <span className="text-xs text-charcoal/60">
                    Mode: {s.config.autoPublish ? 'Autonomous Publish' : 'Review Mode (Approval Required)'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-charcoal/60">
                  Last run: {fmtTime(s.lastExecutionAt)} · Next run: {fmtTime(s.nextScheduledAt)} · Formula: (RMB × {Number(s.config.rmbToBdtRate)} + KG × {Number(s.config.shippingPerKgBdt)}) × {(1 + Number(s.config.markupPercent) / 100).toFixed(2)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              {Object.entries(s.nextQuotas).map(([k, v]) => (
                <span key={k} className="border border-charcoal/15 bg-ivory px-2 py-1">
                  {CATEGORY_LABELS[k] ?? k}: <strong>{v}</strong>
                </span>
              ))}
            </div>
          </Card>

          {/* Product Sourcing & Upload Statistics */}
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
            <Card><p className="text-[11px] uppercase tracking-wider text-charcoal/60">Discovered</p><p className="mt-1 text-2xl font-semibold">{s.totals.discovered}</p></Card>
            <Card><p className="text-[11px] uppercase tracking-wider text-charcoal/60">Analyzed</p><p className="mt-1 text-2xl font-semibold">{s.totals.analyzed}</p></Card>
            <Card><p className="text-[11px] uppercase tracking-wider text-charcoal/60">Pending Review</p><p className="mt-1 text-2xl font-semibold text-amber-700">{s.totals.pendingReview}</p></Card>
            <Card><p className="text-[11px] uppercase tracking-wider text-charcoal/60">Approved</p><p className="mt-1 text-2xl font-semibold text-blue-700">{s.totals.approved}</p></Card>
            <Card><p className="text-[11px] uppercase tracking-wider text-charcoal/60">Rejected</p><p className="mt-1 text-2xl font-semibold">{s.totals.rejected}</p></Card>
            <Card><p className="text-[11px] uppercase tracking-wider text-charcoal/60">Uploaded</p><p className="mt-1 text-2xl font-semibold text-green-700">{s.totals.uploaded}</p></Card>
            <Card><p className="text-[11px] uppercase tracking-wider text-charcoal/60">Failed</p><p className="mt-1 text-2xl font-semibold text-red-700">{s.totals.failed}</p></Card>
            <Card><p className="text-[11px] uppercase tracking-wider text-charcoal/60">Dupes Blocked</p><p className="mt-1 text-2xl font-semibold">{s.totals.duplicatesPrevented}</p></Card>
          </div>

          {/* Pricing Analysis & Uploaded by Category */}
          <div className="mb-6 grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="mb-3 font-sans text-base font-semibold">Pricing Analysis</h2>
              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <div><p className="text-xs text-charcoal/60">Avg RMB Price</p><p className="font-semibold">¥{s.pricingAnalysis.avgRmbPrice.toFixed(2)}</p></div>
                <div><p className="text-xs text-charcoal/60">Avg Weight</p><p className="font-semibold">{s.pricingAnalysis.avgWeightKg.toFixed(2)} KG</p></div>
                <div><p className="text-xs text-charcoal/60">Avg Shipping</p><p className="font-semibold">{formatBDT(s.pricingAnalysis.avgShippingCostBdt)}</p></div>
                <div><p className="text-xs text-charcoal/60">Avg Landed Cost</p><p className="font-semibold">{formatBDT(s.pricingAnalysis.avgLandedCostBdt)}</p></div>
                <div><p className="text-xs text-charcoal/60">Avg Selling Price</p><p className="font-semibold">{formatBDT(s.pricingAnalysis.avgSellingPriceBdt)}</p></div>
                <div><p className="text-xs text-charcoal/60">Total Projected Profit</p><p className="font-semibold text-green-700">{formatBDT(s.pricingAnalysis.totalProjectedProfitBdt)}</p></div>
              </div>
            </Card>
            <Card>
              <h2 className="mb-3 font-sans text-base font-semibold">Total Uploaded by Category</h2>
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                {Object.entries(s.uploadedByCategory).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between border border-charcoal/10 px-3 py-2">
                    <span className="text-xs text-charcoal/70">{CATEGORY_LABELS[k] ?? k}</span>
                    <span className="font-semibold">{v}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}

      {/* Review Mode Queue */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="font-sans text-lg font-semibold">Review Queue</h2>
          <Select className="w-44" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="PENDING_REVIEW">Pending Review</option>
            <option value="APPROVED">Approved</option>
            <option value="UPLOADED">Uploaded</option>
            <option value="FAILED">Failed</option>
            <option value="DUPLICATE">Duplicates Blocked</option>
            <option value="REJECTED">Rejected</option>
            <option value="">All</option>
          </Select>
        </div>
        <Button size="sm" variant="outline" onClick={() => publishAllApproved.mutate()} disabled={publishAllApproved.isPending}>
          <Upload className="mr-1 h-4 w-4" /> Publish All Approved
        </Button>
      </div>

      <Table
        head={['Product', 'Category', 'RMB', 'Weight (KG)', 'Shipping', 'Landed', 'Profit (45%)', 'Final Price', 'Status', 'Actions']}
        empty={candidates.isLoading ? 'Loading…' : !candidates.data?.items.length ? 'No candidates in this status.' : undefined}
      >
        {candidates.data?.items.map((c) => {
          const wVal = editingWeight[c.id] ?? String(c.weightKg);
          return (
            <tr key={c.id}>
              <Td className="max-w-[260px]">
                <p className="font-medium leading-snug">{c.title}</p>
                <a href={c.sourceUrl} target="_blank" rel="noreferrer" className="text-xs text-gold-dark underline">
                  Source listing
                </a>
                {c.rejectionReason && <p className="mt-1 text-xs text-red-700">{c.rejectionReason}</p>}
                {c.lastError && <p className="mt-1 text-xs text-red-700">{c.lastError}</p>}
              </Td>
              <Td className="text-xs">{CATEGORY_LABELS[c.categoryKey] ?? c.categoryKey}</Td>
              <Td>¥{Number(c.rmbPrice).toFixed(2)}</Td>
              <Td>
                <div className="flex items-center gap-1">
                  <Input
                    className="h-7 w-20 text-xs"
                    value={wVal}
                    onChange={(e) => setEditingWeight((p) => ({ ...p, [c.id]: e.target.value }))}
                    onBlur={() => {
                      const n = Number(wVal);
                      if (Number.isFinite(n) && n > 0 && n !== Number(c.weightKg)) {
                        patchCandidate.mutate({ id: c.id, body: { weightKg: n } });
                      }
                    }}
                  />
                  <span className="text-[10px] uppercase text-charcoal/60">{c.weightStatus}</span>
                </div>
              </Td>
              <Td>{formatBDT(c.shippingCostBdt)}</Td>
              <Td>{formatBDT(c.totalLandedCostBdt)}</Td>
              <Td className="text-green-700">{formatBDT(c.profitAmountBdt)}</Td>
              <Td className="font-semibold">{formatBDT(c.finalSellingPriceBdt)}</Td>
              <Td><StatusPill status={c.status} /></Td>
              <Td className="whitespace-nowrap text-right">
                {c.status === 'PENDING_REVIEW' && (
                  <div className="inline-flex gap-1">
                    <Button size="sm" variant="ghost" title="Approve" onClick={() => patchCandidate.mutate({ id: c.id, body: { status: 'APPROVED' } })}>
                      <CheckCircle2 className="h-4 w-4 text-green-700" />
                    </Button>
                    <Button size="sm" variant="ghost" title="Reject" onClick={() => patchCandidate.mutate({ id: c.id, body: { status: 'REJECTED' } })}>
                      <XCircle className="h-4 w-4 text-red-700" />
                    </Button>
                  </div>
                )}
                {(c.status === 'APPROVED' || c.status === 'FAILED') && (
                  <Button size="sm" onClick={() => publishOne.mutate(c.id)} disabled={publishOne.isPending}>
                    Publish
                  </Button>
                )}
              </Td>
            </tr>
          );
        })}
      </Table>

      {/* Run History */}
      {s && (
        <div className="mt-8">
          <h2 className="mb-3 font-sans text-lg font-semibold">Run History & Error Logs</h2>
          <Table
            head={['Started', 'Trigger', 'Status', 'Discovered', 'Analyzed', 'Uploaded', 'Failed', 'Dupes', 'Notes']}
            empty={!s.recentRuns.length ? 'No runs executed yet.' : undefined}
          >
            {s.recentRuns.map((r) => (
              <tr key={r.id}>
                <Td className="whitespace-nowrap text-xs">{fmtTime(r.startedAt)}</Td>
                <Td className="text-xs">{r.triggerType}</Td>
                <Td><StatusPill status={r.status} /></Td>
                <Td>{r.discoveredCount}</Td>
                <Td>{r.analyzedCount}</Td>
                <Td className="text-green-700">{r.uploadedCount}</Td>
                <Td className={r.failedCount ? 'text-red-700' : ''}>{r.failedCount}</Td>
                <Td>{r.duplicatesPrevented}</Td>
                <Td className="max-w-xs text-xs text-charcoal/70">{r.summaryNote ?? '—'}</Td>
              </tr>
            ))}
          </Table>
        </div>
      )}
    </>
  );
}
