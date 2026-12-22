import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CheckCircle2, ImagePlus, Pause, Pencil, Play, RefreshCw, Upload, X, XCircle } from 'lucide-react';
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

interface EditDraft {
  id: string;
  title: string;
  categoryKey: string;
  rmbPrice: string;
  weightKg: string;
  finalPrice: string;
  sizesText: string;
  colorsText: string;
  imageUrls: string[];
  newImageUrl: string;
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
const parseList = (raw: string) =>
  raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export default function SourcingAgent() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('PENDING_REVIEW');
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [editingWeight, setEditingWeight] = useState<Record<string, string>>({});
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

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
      setMsg({ kind: 'success', text: 'Candidate updated.' });
      setEditDraft(null);
      setEditError(null);
      refresh();
    },
    onError: (e) => {
      const text = errorMessage(e);
      if (editDraft) setEditError(text);
      else setMsg({ kind: 'error', text });
    },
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
  const rate = Number(s?.config.rmbToBdtRate ?? 20);
  const shipPerKg = Number(s?.config.shippingPerKgBdt ?? 900);
  const markupPct = Number(s?.config.markupPercent ?? 45);

  const openEditor = (c: Candidate) => {
    setEditError(null);
    setEditDraft({
      id: c.id,
      title: c.title,
      categoryKey: c.categoryKey,
      rmbPrice: String(Number(c.rmbPrice)),
      weightKg: String(Number(c.weightKg)),
      finalPrice: String(Math.ceil(Number(c.finalSellingPriceBdt))),
      sizesText: (c.sizesJson ?? ['Standard']).join(', '),
      colorsText: (c.colorsJson ?? ['Default']).join(', '),
      imageUrls: [...(c.imageUrlsJson ?? [])],
      newImageUrl: '',
    });
  };

  const handleAddImage = () => {
    if (!editDraft) return;
    const url = editDraft.newImageUrl.trim();
    if (!url) return;
    if (!/^https?:\/\/.+/i.test(url)) {
      setEditError('Image URL must start with http:// or https://');
      return;
    }
    if (editDraft.imageUrls.length >= 10) {
      setEditError('Maximum 10 pictures per product.');
      return;
    }
    if (editDraft.imageUrls.includes(url)) {
      setEditError('That image URL is already added.');
      return;
    }
    setEditError(null);
    setEditDraft({ ...editDraft, imageUrls: [...editDraft.imageUrls, url], newImageUrl: '' });
  };

  const handleSaveDraft = () => {
    if (!editDraft) return;
    const rmb = Number(editDraft.rmbPrice);
    const kg = Number(editDraft.weightKg);
    const finalNum = Number(editDraft.finalPrice);
    const sizes = parseList(editDraft.sizesText);
    const colors = parseList(editDraft.colorsText);

    if (editDraft.title.trim().length < 2) {
      setEditError('Title must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(rmb) || rmb <= 0) {
      setEditError('Enter a valid RMB price greater than 0.');
      return;
    }
    if (!Number.isFinite(kg) || kg <= 0) {
      setEditError('Enter a valid weight (KG) greater than 0.');
      return;
    }
    if (!Number.isFinite(finalNum) || finalNum <= 0) {
      setEditError('Enter a valid final price (BDT) greater than 0.');
      return;
    }
    if (sizes.length === 0) {
      setEditError('Add at least one size (e.g. S, M, L, XL).');
      return;
    }
    if (editDraft.imageUrls.length === 0) {
      setEditError('Keep at least one product picture.');
      return;
    }

    const landed = rmb * rate + kg * shipPerKg;
    const formulaPrice = Math.ceil(landed * (1 + markupPct / 100));

    const body: Record<string, unknown> = {
      title: editDraft.title.trim(),
      categoryKey: editDraft.categoryKey,
      rmbPrice: rmb,
      weightKg: kg,
      sizes,
      colors: colors.length ? colors : ['Default'],
      imageUrls: editDraft.imageUrls,
    };

    if (Math.ceil(finalNum) !== formulaPrice) {
      body.finalSellingPriceBdt = Math.ceil(finalNum);
    }

    setEditError(null);
    patchCandidate.mutate({ id: editDraft.id, body });
  };

  const draftRmb = Number(editDraft?.rmbPrice ?? 0);
  const draftKg = Number(editDraft?.weightKg ?? 0);
  const draftLanded = draftRmb > 0 && draftKg > 0 ? draftRmb * rate + draftKg * shipPerKg : 0;
  const draftFormulaPrice = draftLanded > 0 ? Math.ceil(draftLanded * (1 + markupPct / 100)) : 0;
  const draftFinalNum = Number(editDraft?.finalPrice ?? 0);
  const draftProfit = draftLanded > 0 && draftFinalNum > 0 ? Math.round((Math.ceil(draftFinalNum) - draftLanded) * 100) / 100 : 0;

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
                  Last run: {fmtTime(s.lastExecutionAt)} · Next run: {fmtTime(s.nextScheduledAt)} · Formula: (RMB × {rate} + KG × {shipPerKg}) × {(1 + markupPct / 100).toFixed(2)}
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
          const imgs = c.imageUrlsJson ?? [];
          const sizes = c.sizesJson ?? [];
          return (
            <tr key={c.id}>
              <Td className="max-w-[280px]">
                <div className="flex items-start gap-2.5">
                  {imgs[0] && (
                    <img
                      src={imgs[0]}
                      alt={c.title}
                      className="h-11 w-11 shrink-0 border border-charcoal/15 object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="font-medium leading-snug">{c.title}</p>
                    <p className="mt-0.5 text-[11px] text-charcoal/60">
                      {imgs.length} pic{imgs.length === 1 ? '' : 's'}
                      {sizes.length ? ` · Sizes: ${sizes.join(', ')}` : ''}
                    </p>
                    <a href={c.sourceUrl} target="_blank" rel="noreferrer" className="text-xs text-gold-dark underline">
                      Source listing
                    </a>
                    {c.rejectionReason && <p className="mt-1 text-xs text-red-700">{c.rejectionReason}</p>}
                    {c.lastError && <p className="mt-1 text-xs text-red-700">{c.lastError}</p>}
                  </div>
                </div>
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
                <div className="inline-flex items-center gap-1">
                  {(c.status === 'PENDING_REVIEW' || c.status === 'APPROVED' || c.status === 'FAILED') && (
                    <Button size="sm" variant="ghost" title="Edit pictures, sizes & price" onClick={() => openEditor(c)}>
                      <Pencil className="h-4 w-4 text-charcoal/80" />
                    </Button>
                  )}
                  {c.status === 'PENDING_REVIEW' && (
                    <>
                      <Button size="sm" variant="ghost" title="Approve" onClick={() => patchCandidate.mutate({ id: c.id, body: { status: 'APPROVED' } })}>
                        <CheckCircle2 className="h-4 w-4 text-green-700" />
                      </Button>
                      <Button size="sm" variant="ghost" title="Reject" onClick={() => patchCandidate.mutate({ id: c.id, body: { status: 'REJECTED' } })}>
                        <XCircle className="h-4 w-4 text-red-700" />
                      </Button>
                    </>
                  )}
                  {(c.status === 'APPROVED' || c.status === 'FAILED') && (
                    <Button size="sm" onClick={() => publishOne.mutate(c.id)} disabled={publishOne.isPending}>
                      Publish
                    </Button>
                  )}
                </div>
              </Td>
            </tr>
          );
        })}
      </Table>

      {/* Edit Candidate Modal */}
      {editDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-charcoal/15 bg-ivory p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-sans text-lg font-semibold">Edit Candidate</h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => {
                  setEditDraft(null);
                  setEditError(null);
                }}
                className="p-1 text-charcoal/60 hover:text-charcoal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editError && <Notice kind="error">{editError}</Notice>}

            <div className="space-y-4 text-sm">
              <div>
                <label className="mb-1 block text-xs font-medium text-charcoal/70">Product Title</label>
                <Input
                  value={editDraft.title}
                  onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-charcoal/70">Category</label>
                  <Select
                    value={editDraft.categoryKey}
                    onChange={(e) => setEditDraft({ ...editDraft, categoryKey: e.target.value })}
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-charcoal/70">RMB Price (¥)</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={editDraft.rmbPrice}
                    onChange={(e) => setEditDraft({ ...editDraft, rmbPrice: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-charcoal/70">Weight (KG)</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={editDraft.weightKg}
                    onChange={(e) => setEditDraft({ ...editDraft, weightKg: e.target.value })}
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-medium text-charcoal/70">Final Selling Price (BDT)</label>
                    {draftFormulaPrice > 0 && (
                      <button
                        type="button"
                        onClick={() => setEditDraft({ ...editDraft, finalPrice: String(draftFormulaPrice) })}
                        className="text-[11px] text-gold-dark underline"
                      >
                        Use formula ({formatBDT(draftFormulaPrice)})
                      </button>
                    )}
                  </div>
                  <Input
                    type="number"
                    step="1"
                    min="1"
                    value={editDraft.finalPrice}
                    onChange={(e) => setEditDraft({ ...editDraft, finalPrice: e.target.value })}
                  />
                </div>
              </div>

              {draftLanded > 0 && (
                <div className="flex flex-wrap gap-4 border border-charcoal/10 bg-white px-3 py-2 text-xs">
                  <span>Landed: <strong>{formatBDT(draftLanded)}</strong></span>
                  <span>Formula: <strong>{formatBDT(draftFormulaPrice)}</strong></span>
                  <span className={draftProfit >= 0 ? 'text-green-700' : 'text-red-700'}>
                    Profit: <strong>{formatBDT(draftProfit)}</strong>
                  </span>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-charcoal/70">Sizes (comma-separated)</label>
                  <Input
                    placeholder="S, M, L, XL"
                    value={editDraft.sizesText}
                    onChange={(e) => setEditDraft({ ...editDraft, sizesText: e.target.value })}
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {parseList(editDraft.sizesText).map((sz) => (
                      <span key={sz} className="border border-charcoal/15 bg-white px-1.5 py-0.5 text-[11px]">{sz}</span>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-charcoal/70">Colors (comma-separated)</label>
                  <Input
                    placeholder="Black, White"
                    value={editDraft.colorsText}
                    onChange={(e) => setEditDraft({ ...editDraft, colorsText: e.target.value })}
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {parseList(editDraft.colorsText).map((col) => (
                      <span key={col} className="border border-charcoal/15 bg-white px-1.5 py-0.5 text-[11px]">{col}</span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Pictures manager */}
              <div>
                <label className="mb-1 block text-xs font-medium text-charcoal/70">
                  Product Pictures ({editDraft.imageUrls.length}/10)
                </label>
                <div className="mb-2 flex gap-2">
                  <Input
                    placeholder="Paste image URL (https://...)"
                    value={editDraft.newImageUrl}
                    onChange={(e) => setEditDraft({ ...editDraft, newImageUrl: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddImage();
                      }
                    }}
                  />
                  <Button type="button" variant="outline" size="sm" onClick={handleAddImage}>
                    <ImagePlus className="mr-1 h-4 w-4" /> Add
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {editDraft.imageUrls.map((url, idx) => (
                    <div key={`${url}-${idx}`} className="relative border border-charcoal/15 bg-white p-1">
                      <img src={url} alt={`Picture ${idx + 1}`} className="h-20 w-full object-cover" />
                      {idx === 0 && (
                        <span className="absolute bottom-1 left-1 bg-charcoal/80 px-1 text-[10px] text-white">Main</span>
                      )}
                      <button
                        type="button"
                        aria-label="Remove picture"
                        onClick={() =>
                          setEditDraft({
                            ...editDraft,
                            imageUrls: editDraft.imageUrls.filter((_, i) => i !== idx),
                          })
                        }
                        className="absolute right-1 top-1 bg-white/90 p-0.5 text-red-700 shadow hover:bg-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditDraft(null);
                  setEditError(null);
                }}
              >
                Cancel
              </Button>
              <a
  href="https://github.com/ashiq33/e-commerce/actions/workflows/sourcing-agent-cron.yml"
  target="_blank"
  rel="noreferrer"
  className="inline-flex h-9 items-center gap-1 bg-charcoal px-3 text-xs font-medium text-ivory hover:bg-charcoal/90"
>
  <RefreshCw className="h-4 w-4" /> Run on GitHub Actions
</a>
            </div>
          </div>
        </div>
      )}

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
