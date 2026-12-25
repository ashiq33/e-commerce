import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  Eye,
  Layers,
  Loader2,
  Package,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Img } from '@/components/Img';
import { Button, Input, Label, Select, Textarea } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { formatBDT } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Card, ImageUploader, Notice, PageHeader } from '../components/kit';
import { useLookups } from '../lookups';

interface ColorOpt {
  id: string;
  name: string;
  hex: string;
}

interface VariantRow {
  key: string;
  id?: string;
  sizeLabel: string;
  colorId: string;
  price: string;
  stock: string;
  isActive: boolean;
}

interface ImageRow {
  key: string;
  id?: string;
  url: string;
  publicId: string;
  alt: string;
  colorId: string;
  isNew?: boolean;
}

interface ServerProduct {
  id: string;
  name: string;
  slug: string;
  sku: string;
  categoryId?: string;
  description: string;
  shortDescription: string;
  regularPrice: string;
  salePrice: string | null;
  status: string;
  isFeatured: boolean;
  isNewArrival: boolean;
  isPreOrder: boolean;
  weightGrams: number | null;
  tags: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  brand: { id: string } | null;
  category: { id: string };
  images: { id: string; url: string; publicId: string; alt: string | null; colorId: string | null }[];
  variants: {
    id: string;
    sizeLabel: string | null;
    color: { id: string } | null;
    priceOverride: string | null;
    stock: number;
    isActive: boolean;
  }[];
}

const MAX_VARIANTS = 200;
const MAX_IMAGES = 20;

const COMMON_COLORS: { name: string; hex: string }[] = [
  { name: 'Black', hex: '#171717' },
  { name: 'White', hex: '#FFFFFF' },
  { name: 'Ivory', hex: '#F8F5EE' },
  { name: 'Navy Blue', hex: '#1E2A4A' },
  { name: 'Royal Blue', hex: '#2563EB' },
  { name: 'Sky Blue', hex: '#7DD3FC' },
  { name: 'Olive Green', hex: '#556B2F' },
  { name: 'Forest Green', hex: '#14532D' },
  { name: 'Sage', hex: '#9CAF88' },
  { name: 'Maroon', hex: '#6B1D2A' },
  { name: 'Red', hex: '#B91C1C' },
  { name: 'Dusty Pink', hex: '#D8A7B1' },
  { name: 'Beige', hex: '#D6C7B2' },
  { name: 'Brown', hex: '#6F4E37' },
  { name: 'Charcoal', hex: '#374151' },
  { name: 'Mustard', hex: '#C28F2C' },
];

let n = 0;
const uid = () => `k${++n}`;
const blankVariant = (): VariantRow => ({
  key: uid(),
  sizeLabel: '',
  colorId: '',
  price: '',
  stock: '0',
  isActive: true,
});
const isSizeChart = (alt?: string | null) => /\bsize\b/i.test(alt ?? '');
const skuPart = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, '');
const variantComboKey = (sizeLabel: string, colorId: string) =>
  `${sizeLabel.trim().toLowerCase()}|${colorId}`;

function CollapsibleSection({
  step,
  title,
  subtitle,
  badge,
  open,
  onToggle,
  children,
}: {
  step: number;
  title: string;
  subtitle?: string;
  badge?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <Card className="overflow-hidden p-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left transition hover:bg-beige/40 sm:px-6"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-charcoal text-xs font-semibold text-ivory">
            {step}
          </span>
          <div className="min-w-0">
            <h2 className="font-sans text-base font-semibold leading-tight text-charcoal">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate text-xs text-charcoal/60">{subtitle}</p>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {badge && (
            <span className="rounded-full bg-beige px-2.5 py-0.5 text-[11px] font-medium text-charcoal/80">
              {badge}
            </span>
          )}
          <ChevronDown
            className={cn(
              'h-4 w-4 text-charcoal/60 transition-transform duration-200',
              open && 'rotate-180',
            )}
          />
        </div>
      </button>
      {open && <div className="border-t border-charcoal/10 px-4 py-5 sm:px-6">{children}</div>}
    </Card>
  );
}

export default function ProductEditor() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: lk } = useLookups();

  const existing = useQuery({
    queryKey: ['admin', 'product', id],
    queryFn: () => api<{ product: ServerProduct }>(`/admin/products/${id}`).then((r) => r.product),
    enabled: !!id,
  });

  const [f, setF] = useState({
    name: '',
    slug: '',
    sku: '',
    categoryId: '',
    brandId: '',
    shortDescription: '',
    description: '',
    regularPrice: '',
    salePrice: '',
    status: 'DRAFT',
    isFeatured: false,
    isNewArrival: false,
    isPreOrder: false,
    weightGrams: '',
    tags: '',
    seoTitle: '',
    seoDescription: '',
  });

  const [variants, setVariants] = useState<VariantRow[]>([{ ...blankVariant() }]);
  const [images, setImages] = useState<ImageRow[]>([]);

  const [extraColors, setExtraColors] = useState<ColorOpt[]>([]);
  const colorOpts = useMemo(() => {
    const map = new Map<string, ColorOpt>();
    for (const c of lk?.colors ?? []) map.set(c.id, c);
    for (const c of extraColors) map.set(c.id, c);
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [lk?.colors, extraColors]);

  const colorMap = useMemo(() => new Map(colorOpts.map((c) => [c.id, c])), [colorOpts]);

  const [selectedColorIds, setSelectedColorIds] = useState<string[]>([]);
  const [colorSearch, setColorSearch] = useState('');
  const [customColorName, setCustomColorName] = useState('');
  const [customColorHex, setCustomColorHex] = useState('#1E2A4A');
  const [creatingColor, setCreatingColor] = useState(false);

  const [selectedSizes, setSelectedSizes] = useState<string[]>([]);
  const [customSizeInput, setCustomSizeInput] = useState('');
  const [presetId, setPresetId] = useState('');

  const [defaultStock, setDefaultStock] = useState('10');
  const [defaultPriceOverride, setDefaultPriceOverride] = useState('');

  const [varSearch, setVarSearch] = useState('');
  const [varFilterColor, setVarFilterColor] = useState('ALL');
  const [varFilterSize, setVarFilterSize] = useState('ALL');
  const [varFilterStatus, setVarFilterStatus] = useState<'ALL' | 'ACTIVE' | 'INACTIVE' | 'OUT'>('ALL');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [bulkStock, setBulkStock] = useState('');
  const [bulkPrice, setBulkPrice] = useState('');
  const [copyFromColor, setCopyFromColor] = useState('');
  const [copyToColor, setCopyToColor] = useState('');

  const [activeImageTab, setActiveImageTab] = useState<string>('ALL');
  const [dragKey, setDragKey] = useState<string | null>(null);

  const [sections, setSections] = useState({
    basic: true,
    pricing: true,
    builder: true,
    variants: true,
    images: true,
    inventory: false,
    seo: false,
    preview: true,
  });

  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    const p = existing.data;
    if (!p) return;
    setF({
      name: p.name,
      slug: p.slug,
      sku: p.sku,
      categoryId: p.category.id,
      brandId: p.brand?.id ?? '',
      shortDescription: p.shortDescription,
      description: p.description,
      regularPrice: p.regularPrice,
      salePrice: p.salePrice ?? '',
      status: p.status,
      isFeatured: p.isFeatured,
      isNewArrival: p.isNewArrival,
      isPreOrder: p.isPreOrder,
      weightGrams: p.weightGrams?.toString() ?? '',
      tags: p.tags.join(', '),
      seoTitle: p.seoTitle ?? '',
      seoDescription: p.seoDescription ?? '',
    });
    const loadedVars: VariantRow[] = p.variants.map((v) => ({
      key: uid(),
      id: v.id,
      sizeLabel: v.sizeLabel ?? '',
      colorId: v.color?.id ?? '',
      price: v.priceOverride ?? '',
      stock: String(v.stock),
      isActive: v.isActive,
    }));
    setVariants(loadedVars.length ? loadedVars : [{ ...blankVariant() }]);
    setImages(
      p.images.map((i) => ({
        key: uid(),
        id: i.id,
        url: i.url,
        publicId: i.publicId,
        alt: i.alt ?? '',
        colorId: i.colorId ?? '',
      })),
    );
    setSelectedColorIds([...new Set(loadedVars.map((v) => v.colorId).filter(Boolean))]);
    setSelectedSizes([...new Set(loadedVars.map((v) => v.sizeLabel).filter(Boolean))]);
  }, [existing.data]);

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const setVar = (key: string, patch: Partial<VariantRow>) =>
    setVariants((vs) => vs.map((v) => (v.key === key ? { ...v, ...patch } : v)));
  const toggleSection = (k: keyof typeof sections) =>
    setSections((prev) => ({ ...prev, [k]: !prev[k] }));
  const flashInfo = (msg: string) => {
    setErr('');
    setInfo(msg);
    window.setTimeout(() => setInfo((cur) => (cur === msg ? '' : cur)), 4500);
  };

  const move = <T,>(arr: T[], i: number, d: number): T[] => {
    const j = i + d;
    if (j < 0 || j >= arr.length) return arr;
    const c = [...arr];
    [c[i], c[j]] = [c[j], c[i]];
    return c;
  };

  const toggleColor = (colorId: string) => {
    setSelectedColorIds((prev) =>
      prev.includes(colorId) ? prev.filter((x) => x !== colorId) : [...prev, colorId],
    );
  };

  const createOrSelectColor = async (name: string, hex: string) => {
    const cleanName = name.trim();
    if (!cleanName) return setErr('Enter a colour name.');
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return setErr('Use a valid hex code like #1E2A4A.');

    const existingColor = colorOpts.find(
      (c) => c.name.toLowerCase() === cleanName.toLowerCase(),
    );
    if (existingColor) {
      if (!selectedColorIds.includes(existingColor.id)) {
        setSelectedColorIds((prev) => [...prev, existingColor.id]);
      }
      flashInfo(`Selected existing colour "${existingColor.name}".`);
      return;
    }

    setCreatingColor(true);
    setErr('');
    try {
      const res = await api<{ color?: ColorOpt } & Partial<ColorOpt>>('/admin/colors', {
        method: 'POST',
        body: { name: cleanName, hex: hex.toUpperCase() },
      });
      const created: ColorOpt | null =
        res.color ?? (res.id && res.name && res.hex ? { id: res.id, name: res.name, hex: res.hex } : null);
      if (created) {
        setExtraColors((prev) => [...prev.filter((c) => c.id !== created.id), created]);
        setSelectedColorIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
      }
      await qc.invalidateQueries({ queryKey: ['admin', 'lookups'] });
      setCustomColorName('');
      flashInfo(`Added colour "${cleanName}".`);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setCreatingColor(false);
    }
  };

  const filteredColors = useMemo(() => {
    const q = colorSearch.trim().toLowerCase();
    if (!q) return colorOpts;
    return colorOpts.filter((c) => c.name.toLowerCase().includes(q) || c.hex.toLowerCase().includes(q));
  }, [colorOpts, colorSearch]);

  const addCustomSizes = () => {
    const parsed = customSizeInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parsed.length) return;
    setSelectedSizes((prev) => {
      const seen = new Set(prev.map((x) => x.toLowerCase()));
      const next = [...prev];
      for (const s of parsed) {
        if (!seen.has(s.toLowerCase())) {
          seen.add(s.toLowerCase());
          next.push(s);
        }
      }
      return next;
    });
    setCustomSizeInput('');
  };

  const applySizePreset = (pid: string) => {
    setPresetId(pid);
    const sys = lk?.sizeSystems.find((s) => s.id === pid);
    if (!sys) return;
    setSelectedSizes((prev) => {
      const seen = new Set(prev.map((x) => x.toLowerCase()));
      const next = [...prev];
      for (const s of sys.options) {
        if (!seen.has(s.toLowerCase())) {
          seen.add(s.toLowerCase());
          next.push(s);
        }
      }
      return next;
    });
  };

  const comboCount = (selectedColorIds.length || 1) * (selectedSizes.length || 1);

  const generateVariants = () => {
    const colorsToUse = selectedColorIds.length ? selectedColorIds : [''];
    const sizesToUse = selectedSizes.length ? selectedSizes : [''];
    const stockVal = String(Math.max(0, Math.floor(Number(defaultStock || 0) || 0)));
    const priceVal = defaultPriceOverride.trim();

    const isSingleBlank =
      variants.length === 1 &&
      !variants[0].id &&
      !variants[0].sizeLabel &&
      !variants[0].colorId &&
      variants[0].stock === '0' &&
      !variants[0].price;

    const base = isSingleBlank ? [] : variants;
    const have = new Set(base.map((v) => variantComboKey(v.sizeLabel, v.colorId)));
    const toAdd: VariantRow[] = [];

    for (const c of colorsToUse) {
      for (const s of sizesToUse) {
        const k = variantComboKey(s, c);
        if (!have.has(k)) {
          have.add(k);
          toAdd.push({
            key: uid(),
            sizeLabel: s,
            colorId: c,
            price: priceVal,
            stock: stockVal,
            isActive: true,
          });
        }
      }
    }

    if (base.length + toAdd.length > MAX_VARIANTS) {
      setErr(`Maximum ${MAX_VARIANTS} variants per product. Reduce colours or sizes and try again.`);
      return;
    }

    if (toAdd.length === 0) {
      flashInfo('All selected colour × size combinations already exist.');
      return;
    }

    setVariants([...base, ...toAdd]);
    setSections((prev) => ({ ...prev, variants: true }));
    flashInfo(`Generated ${toAdd.length} new variant${toAdd.length === 1 ? '' : 's'}.`);
  };

  const duplicateKeys = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of variants) {
      const k = variantComboKey(v.sizeLabel, v.colorId);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const dups = new Set<string>();
    for (const [k, c] of counts.entries()) if (c > 1) dups.add(k);
    return dups;
  }, [variants]);

  const usedColorIds = useMemo(
    () => [...new Set(variants.map((v) => v.colorId).filter(Boolean))],
    [variants],
  );
  const usedSizes = useMemo(
    () => [...new Set(variants.map((v) => v.sizeLabel).filter(Boolean))],
    [variants],
  );

  const filteredVariants = useMemo(() => {
    const q = varSearch.trim().toLowerCase();
    return variants.filter((v) => {
      if (varFilterColor === 'NONE' && v.colorId !== '') return false;
      if (varFilterColor !== 'ALL' && varFilterColor !== 'NONE' && v.colorId !== varFilterColor) return false;
      if (varFilterSize === 'NONE' && v.sizeLabel !== '') return false;
      if (varFilterSize !== 'ALL' && varFilterSize !== 'NONE' && v.sizeLabel !== varFilterSize) return false;
      const qty = Number(v.stock || 0);
      if (varFilterStatus === 'ACTIVE' && !v.isActive) return false;
      if (varFilterStatus === 'INACTIVE' && v.isActive) return false;
      if (varFilterStatus === 'OUT' && qty > 0) return false;
      if (q) {
        const cName = colorMap.get(v.colorId)?.name.toLowerCase() ?? '';
        const sName = v.sizeLabel.toLowerCase();
        if (!cName.includes(q) && !sName.includes(q)) return false;
      }
      return true;
    });
  }, [variants, varFilterColor, varFilterSize, varFilterStatus, varSearch, colorMap]);

  const allFilteredSelected =
    filteredVariants.length > 0 && filteredVariants.every((v) => selectedKeys.has(v.key));

  const toggleSelectAllFiltered = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const v of filteredVariants) next.delete(v.key);
      } else {
        for (const v of filteredVariants) next.add(v.key);
      }
      return next;
    });
  };

  const toggleSelectRow = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const applyBulkStock = () => {
    if (selectedKeys.size === 0) return;
    const num = Math.floor(Number(bulkStock));
    if (bulkStock === '' || Number.isNaN(num) || num < 0) {
      return setErr('Enter a valid stock number (0 or more).');
    }
    setVariants((vs) =>
      vs.map((v) => (selectedKeys.has(v.key) ? { ...v, stock: String(num) } : v)),
    );
    flashInfo(`Updated stock to ${num} for ${selectedKeys.size} variant(s).`);
  };

  const applyBulkPrice = (clear = false) => {
    if (selectedKeys.size === 0) return;
    if (!clear && (bulkPrice.trim() === '' || Number.isNaN(Number(bulkPrice)))) {
      return setErr('Enter a valid price override in Taka.');
    }
    setVariants((vs) =>
      vs.map((v) => (selectedKeys.has(v.key) ? { ...v, price: clear ? '' : bulkPrice.trim() } : v)),
    );
    flashInfo(
      clear
        ? `Cleared price overrides on ${selectedKeys.size} variant(s).`
        : `Set price override ৳${bulkPrice.trim()} on ${selectedKeys.size} variant(s).`,
    );
  };

  const applyBulkActive = (active: boolean) => {
    if (selectedKeys.size === 0) return;
    setVariants((vs) =>
      vs.map((v) => (selectedKeys.has(v.key) ? { ...v, isActive: active } : v)),
    );
    flashInfo(`${active ? 'Enabled' : 'Disabled'} ${selectedKeys.size} variant(s).`);
  };

  const deleteSelectedVariants = () => {
    if (selectedKeys.size === 0) return;
    const remaining = variants.filter((v) => !selectedKeys.has(v.key));
    if (remaining.length === 0) {
      return setErr('At least one variant row is required.');
    }
    setVariants(remaining);
    setSelectedKeys(new Set());
    flashInfo(`Removed ${variants.length - remaining.length} variant(s).`);
  };

  const copyColourSettings = () => {
    if (!copyFromColor || !copyToColor || copyFromColor === copyToColor) {
      return setErr('Choose two different colours to copy settings between.');
    }
    const sourceRows = variants.filter((v) => v.colorId === copyFromColor);
    if (!sourceRows.length) return setErr('Source colour has no variants.');
    const bySize = new Map(sourceRows.map((r) => [r.sizeLabel.toLowerCase(), r]));
    let updated = 0;
    setVariants((vs) =>
      vs.map((v) => {
        if (v.colorId !== copyToColor) return v;
        const match = bySize.get(v.sizeLabel.toLowerCase()) ?? sourceRows[0];
        if (!match) return v;
        updated += 1;
        return { ...v, stock: match.stock, price: match.price, isActive: match.isActive };
      }),
    );
    if (updated === 0) {
      setErr('Target colour has no matching variants. Generate variants first.');
    } else {
      flashInfo(`Copied stock & pricing settings to ${updated} variant(s).`);
    }
  };

  const imageTabs = useMemo(() => {
    const ids = new Set<string>([
      ...selectedColorIds,
      ...usedColorIds,
      ...images.map((i) => i.colorId).filter(Boolean),
    ]);
    return [...ids].map((cid) => colorMap.get(cid)).filter((c): c is ColorOpt => !!c);
  }, [selectedColorIds, usedColorIds, images, colorMap]);

  const visibleImages = useMemo(() => {
    if (activeImageTab === 'ALL') return images;
    if (activeImageTab === 'GENERAL') return images.filter((i) => i.colorId === '');
    return images.filter((i) => i.colorId === activeImageTab);
  }, [images, activeImageTab]);

  const handleUploaded = (u: { url: string; publicId: string }[]) => {
    const remaining = MAX_IMAGES - images.length;
    if (remaining <= 0) {
      setErr(`Maximum ${MAX_IMAGES} images per product.`);
      return;
    }
    const targetColorId =
      activeImageTab !== 'ALL' && activeImageTab !== 'GENERAL' ? activeImageTab : '';
    const slice = u.slice(0, remaining);
    setImages((prev) => [
      ...prev,
      ...slice.map((x) => ({
        key: uid(),
        url: x.url,
        publicId: x.publicId,
        alt: '',
        colorId: targetColorId,
        isNew: true,
      })),
    ]);
    if (u.length > remaining) {
      setErr(`Only ${remaining} image(s) added (max ${MAX_IMAGES} per product).`);
    } else if (targetColorId) {
      flashInfo(`Uploaded ${slice.length} image(s) for ${colorMap.get(targetColorId)?.name ?? 'colour'}.`);
    }
  };

  const removeImage = async (img: ImageRow) => {
    setImages((p) => p.filter((x) => x.key !== img.key));
    if (img.isNew) {
      await api('/admin/uploads', { method: 'DELETE', body: { publicId: img.publicId } }).catch(
        () => undefined,
      );
    }
  };

  const setPrimaryImage = (key: string) => {
    setImages((prev) => {
      const idx = prev.findIndex((i) => i.key === key);
      if (idx <= 0) return prev;
      const item = prev[idx];
      return [item, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
    });
    flashInfo('Updated primary product photo.');
  };

  const reorderImageByKey = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    setImages((prev) => {
      const from = prev.findIndex((i) => i.key === fromKey);
      const to = prev.findIndex((i) => i.key === toKey);
      if (from < 0 || to < 0) return prev;
      const copy = [...prev];
      const [item] = copy.splice(from, 1);
      copy.splice(to, 0, item);
      return copy;
    });
  };

  const baseSkuPreview = (f.sku.trim() || skuPart(f.name.slice(0, 8)) || 'LT-NEW').toUpperCase();
  const regNum = Number(f.regularPrice || 0);
  const saleNum = f.salePrice !== '' ? Number(f.salePrice) : null;
  const effectivePrice = saleNum !== null && !Number.isNaN(saleNum) && saleNum > 0 ? saleNum : regNum;
  const discountPct =
    regNum > 0 && saleNum !== null && saleNum > 0 && saleNum < regNum
      ? Math.round(((regNum - saleNum) / regNum) * 100)
      : 0;

  const inventoryStats = useMemo(() => {
    let totalStock = 0;
    let inStock = 0;
    let outOfStock = 0;
    let lowStock = 0;
    const byColor = new Map<string, number>();

    for (const v of variants) {
      if (!v.isActive) continue;
      const q = Math.max(0, Number(v.stock || 0) || 0);
      totalStock += q;
      if (q === 0) outOfStock += 1;
      else {
        inStock += 1;
        if (q <= 5) lowStock += 1;
      }
      const key = v.colorId || 'GENERAL';
      byColor.set(key, (byColor.get(key) ?? 0) + q);
    }

    return { totalStock, inStock, outOfStock, lowStock, byColor };
  }, [variants]);

  const primaryPreviewImg =
    images.find((i) => !isSizeChart(i.alt))?.url ?? images[0]?.url ?? null;

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        name: f.name.trim(),
        slug: f.slug.trim() || undefined,
        sku: f.sku.trim() || undefined,
        categoryId: f.categoryId,
        brandId: f.brandId || null,
        shortDescription: f.shortDescription,
        description: f.description,
        regularPrice: f.regularPrice,
        salePrice: f.salePrice === '' ? null : f.salePrice,
        status: f.status,
        isFeatured: f.isFeatured,
        isNewArrival: f.isNewArrival,
        isPreOrder: f.isPreOrder,
        weightGrams: f.weightGrams === '' ? null : Number(f.weightGrams),
        tags: f.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        seoTitle: f.seoTitle || null,
        seoDescription: f.seoDescription || null,
        variants: variants.map((v) => ({
          id: v.id,
          sizeLabel: v.sizeLabel.trim() || null,
          colorId: v.colorId || null,
          price: v.price === '' ? null : v.price,
          stock: Number(v.stock || 0),
          isActive: v.isActive,
        })),
        images: images.map((i) => ({
          id: i.id,
          url: i.url,
          publicId: i.publicId,
          alt: i.alt || null,
          colorId: i.colorId || null,
        })),
      };
      return id
        ? api(`/admin/products/${id}`, { method: 'PUT', body: payload })
        : api('/admin/products', { method: 'POST', body: payload });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'products'] });
      qc.invalidateQueries({ queryKey: ['admin', 'product', id] });
      qc.invalidateQueries({ queryKey: ['admin', 'inventory'] });
      qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
      nav('/admin/products');
    },
    onError: (e) => setErr(errorMessage(e)),
  });

  // AI Product Auto-Fill
  const aiFill = useMutation({
    mutationFn: async () => {
      const targetImg = images.find((i) => !isSizeChart(i.alt)) ?? images[0];
      if (!targetImg) throw new Error('Upload at least one product image first.');
      return api<{
        name: string;
        category: string;
        categoryId: string | null;
        shortDescription: string;
        description: string;
        tags: string[];
        attributes?: Record<string, string | undefined>;
      }>('/admin/generate-product-details', {
        method: 'POST',
        body: { imageUrl: targetImg.url },
      });
    },
    onSuccess: (d) => {
      setF((prev) => ({
        ...prev,
        name: d.name || prev.name,
        categoryId: d.categoryId || prev.categoryId,
        shortDescription: d.shortDescription || prev.shortDescription,
        description: d.description || prev.description,
        tags: d.tags?.length ? d.tags.join(', ') : prev.tags,
      }));
      setSections((prev) => ({ ...prev, basic: true }));
      flashInfo(
        d.category
          ? `AI filled product details (matched category: ${d.category}). Review and edit before saving.`
          : 'AI filled product details. Review and edit before saving.',
      );
    },
    onError: (e) => setErr(errorMessage(e)),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!f.name.trim()) return setErr('Enter a product name.');
    if (!f.categoryId) return setErr('Choose a category.');
    if (f.regularPrice === '' || Number.isNaN(Number(f.regularPrice))) {
      return setErr('Enter the regular price in Taka.');
    }
    if (saleNum !== null && !Number.isNaN(saleNum) && saleNum >= regNum) {
      return setErr('Discounted price must be lower than the regular price.');
    }
    if (variants.length > MAX_VARIANTS) {
      return setErr(`Maximum ${MAX_VARIANTS} variants per product.`);
    }
    if (images.length > MAX_IMAGES) {
      return setErr(`Maximum ${MAX_IMAGES} images per product.`);
    }
    if (duplicateKeys.size > 0) {
      setSections((prev) => ({ ...prev, variants: true }));
      return setErr('Fix duplicate colour + size combinations highlighted in red before saving.');
    }
    if (
      variants.some(
        (v) => v.stock !== '' && (!Number.isInteger(Number(v.stock)) || Number(v.stock) < 0),
      )
    ) {
      return setErr('Stock must be a whole number, 0 or more.');
    }
    save.mutate();
  };

  if (id && existing.isLoading) return <p className="py-10 text-sm text-charcoal/60">Loading product…</p>;
  if (id && existing.isError) return <Notice>Product not found.</Notice>;

  return (
    <form onSubmit={submit} className="max-w-6xl pb-24">
      <PageHeader title={id ? 'Edit product' : 'New product'}>
        <Link to="/admin/products" className="text-sm underline">
          ← Products
        </Link>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save product'}
        </Button>
      </PageHeader>

      <Notice>{err}</Notice>
      {info && <Notice kind="success">{info}</Notice>}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="border border-charcoal/10 bg-white px-3 py-2.5">
          <p className="text-[11px] uppercase tracking-wider text-charcoal/50">Colours</p>
          <p className="text-lg font-semibold">{usedColorIds.length || selectedColorIds.length}</p>
        </div>
        <div className="border border-charcoal/10 bg-white px-3 py-2.5">
          <p className="text-[11px] uppercase tracking-wider text-charcoal/50">Variants</p>
          <p className="text-lg font-semibold">
            {variants.length} <span className="text-xs font-normal text-charcoal/50">/ {MAX_VARIANTS}</span>
          </p>
        </div>
        <div className="border border-charcoal/10 bg-white px-3 py-2.5">
          <p className="text-[11px] uppercase tracking-wider text-charcoal/50">Total Stock</p>
          <p className="text-lg font-semibold">{inventoryStats.totalStock}</p>
        </div>
        <div className="border border-charcoal/10 bg-white px-3 py-2.5">
          <p className="text-[11px] uppercase tracking-wider text-charcoal/50">Images</p>
          <p className="text-lg font-semibold">
            {images.length} <span className="text-xs font-normal text-charcoal/50">/ {MAX_IMAGES}</span>
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {/* 1. Basic Information */}
        <CollapsibleSection
          step={1}
          title="Basic Information"
          subtitle="Name, category, brand, SKU, and descriptions"
          open={sections.basic}
          onToggle={() => toggleSection('basic')}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="name">Product name *</Label>
              <Input
                id="name"
                value={f.name}
                onChange={(e) => set('name', e.target.value)}
                placeholder="e.g. Premium Oversized T-Shirt"
                required
              />
            </div>
            <div>
              <Label htmlFor="cat">Category *</Label>
              <Select id="cat" value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
                <option value="">Select…</option>
                {lk?.categories
                  .filter((c) => !c.parentId)
                  .flatMap((c) => [
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>,
                    ...lk.categories
                      .filter((s) => s.parentId === c.id)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          — {s.name}
                        </option>
                      )),
                  ])}
              </Select>
            </div>
            <div>
              <Label htmlFor="brand">Brand</Label>
              <Select id="brand" value={f.brandId} onChange={(e) => set('brandId', e.target.value)}>
                <option value="">No brand</option>
                {lk?.brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="sku">Base SKU</Label>
              <Input
                id="sku"
                value={f.sku}
                onChange={(e) => set('sku', e.target.value)}
                placeholder="Leave empty to auto-generate (e.g. LT-XXXX)"
              />
            </div>
            <div>
              <Label htmlFor="slug">URL slug</Label>
              <Input
                id="slug"
                value={f.slug}
                onChange={(e) => set('slug', e.target.value)}
                placeholder="Generated automatically from name"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="short">Short description</Label>
              <Input
                id="short"
                value={f.shortDescription}
                onChange={(e) => set('shortDescription', e.target.value)}
                placeholder="1-line summary shown near price"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="desc">Full description</Label>
              <Textarea
                id="desc"
                className="min-h-[120px]"
                value={f.description}
                onChange={(e) => set('description', e.target.value)}
                placeholder="Fabric details, fit notes, care instructions…"
              />
            </div>
            <div>
              <Label htmlFor="tags">Tags (comma separated)</Label>
              <Input
                id="tags"
                value={f.tags}
                onChange={(e) => set('tags', e.target.value)}
                placeholder="cotton, summer, oversized"
              />
            </div>
            <div>
              <Label htmlFor="w">Weight (grams, optional)</Label>
              <Input
                id="w"
                inputMode="numeric"
                value={f.weightGrams}
                onChange={(e) => set('weightGrams', e.target.value.replace(/\D/g, ''))}
              />
            </div>
          </div>
        </CollapsibleSection>

        {/* 2. Product Pricing */}
        <CollapsibleSection
          step={2}
          title="Product Pricing"
          subtitle="Default prices for all variants (individual overrides available below)"
          badge={regNum > 0 ? formatBDT(effectivePrice) : undefined}
          open={sections.pricing}
          onToggle={() => toggleSection('pricing')}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="rp">Regular price (৳) *</Label>
              <Input
                id="rp"
                inputMode="decimal"
                value={f.regularPrice}
                onChange={(e) => set('regularPrice', e.target.value)}
                placeholder="e.g. 1290"
                required
              />
            </div>
            <div>
              <Label htmlFor="sp">Discounted / sale price (৳)</Label>
              <Input
                id="sp"
                inputMode="decimal"
                value={f.salePrice}
                onChange={(e) => set('salePrice', e.target.value)}
                placeholder="Optional"
              />
              {discountPct > 0 && (
                <p className="mt-1 text-xs font-medium text-green-700">
                  Customers save {discountPct}% ({formatBDT(regNum - (saleNum ?? 0))})
                </p>
              )}
            </div>
          </div>
          {f.isPreOrder && effectivePrice > 0 && (
            <div className="mt-4 rounded border border-gold/50 bg-beige/60 px-3 py-2 text-xs text-charcoal">
              <strong>Pre-order split preview:</strong> 50% advance on product price ={' '}
              <strong>{formatBDT(effectivePrice / 2)}</strong> · remaining{' '}
              <strong>{formatBDT(effectivePrice / 2)}</strong> + delivery charge on delivery.
            </div>
          )}
        </CollapsibleSection>

        {/* 3. Colour & Size Selection */}
        <CollapsibleSection
          step={3}
          title="Colour & Size Selection"
          subtitle="Pick multiple colours and sizes, then generate all combinations in one click"
          badge={`${selectedColorIds.length} col · ${selectedSizes.length} size`}
          open={sections.builder}
          onToggle={() => toggleSection('builder')}
        >
          <div className="space-y-6">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-charcoal/60">
                Quick add common colours
              </p>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_COLORS.map((preset) => {
                  const match = colorOpts.find(
                    (c) => c.name.toLowerCase() === preset.name.toLowerCase(),
                  );
                  const active = match ? selectedColorIds.includes(match.id) : false;
                  return (
                    <button
                      key={preset.name}
                      type="button"
                      disabled={creatingColor}
                      onClick={() =>
                        match ? toggleColor(match.id) : createOrSelectColor(preset.name, preset.hex)
                      }
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition',
                        active
                          ? 'border-charcoal bg-charcoal text-ivory'
                          : 'border-charcoal/20 bg-white text-charcoal hover:border-charcoal',
                      )}
                    >
                      <span
                        className="h-3 w-3 rounded-full border border-black/15"
                        style={{ background: preset.hex }}
                      />
                      <span>{preset.name}</span>
                      {active && <Check className="h-3 w-3" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-charcoal/60">
                  Your saved colours ({colorOpts.length})
                </p>
                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-charcoal/40" />
                  <Input
                    value={colorSearch}
                    onChange={(e) => setColorSearch(e.target.value)}
                    placeholder="Filter colours…"
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              </div>
              <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto rounded border border-charcoal/10 bg-beige/25 p-2.5">
                {filteredColors.map((c) => {
                  const selected = selectedColorIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleColor(c.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition',
                        selected
                          ? 'border-gold bg-charcoal text-ivory ring-1 ring-gold'
                          : 'border-charcoal/20 bg-white text-charcoal hover:border-charcoal',
                      )}
                    >
                      <span
                        className="h-3 w-3 rounded-full border border-black/15"
                        style={{ background: c.hex }}
                      />
                      <span>{c.name}</span>
                      {selected && <Check className="h-3 w-3 text-gold" />}
                    </button>
                  );
                })}
                {filteredColors.length === 0 && (
                  <p className="text-xs text-charcoal/50">No matching colours. Add a custom one below.</p>
                )}
              </div>
            </div>

            <div className="rounded border border-dashed border-charcoal/25 bg-white p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-charcoal/60">
                Add custom colour
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[160px] flex-1">
                  <Label htmlFor="cc-name" className="text-xs">
                    Colour name
                  </Label>
                  <Input
                    id="cc-name"
                    value={customColorName}
                    onChange={(e) => setCustomColorName(e.target.value)}
                    placeholder="e.g. Bottle Green"
                    className="h-9 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="cc-hex" className="text-xs">
                    Swatch &amp; HEX
                  </Label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      aria-label="Pick colour"
                      value={/^#[0-9a-fA-F]{6}$/.test(customColorHex) ? customColorHex : '#1E2A4A'}
                      onChange={(e) => setCustomColorHex(e.target.value.toUpperCase())}
                      className="h-9 w-10 cursor-pointer rounded border border-charcoal/20 bg-white p-0.5"
                    />
                    <Input
                      id="cc-hex"
                      value={customColorHex}
                      onChange={(e) => setCustomColorHex(e.target.value)}
                      className="h-9 w-24 font-mono text-xs uppercase"
                      placeholder="#1E2A4A"
                    />
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={creatingColor}
                  onClick={() => createOrSelectColor(customColorName, customColorHex)}
                >
                  <Plus className="h-4 w-4" /> {creatingColor ? 'Adding…' : 'Add & select'}
                </Button>
              </div>
            </div>

            {selectedColorIds.length > 0 && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="text-xs font-medium text-charcoal/70">
                    Selected colours ({selectedColorIds.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedColorIds([])}
                    className="text-xs text-charcoal/60 underline hover:text-red-700"
                  >
                    Clear all
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedColorIds.map((cid) => {
                    const c = colorMap.get(cid);
                    if (!c) return null;
                    return (
                      <span
                        key={cid}
                        className="inline-flex items-center gap-1.5 rounded-full bg-charcoal px-2.5 py-1 text-xs text-ivory"
                      >
                        <span
                          className="h-3 w-3 rounded-full border border-white/30"
                          style={{ background: c.hex }}
                        />
                        {c.name}
                        <button
                          type="button"
                          aria-label={`Remove ${c.name}`}
                          onClick={() => toggleColor(cid)}
                          className="rounded-full p-0.5 hover:bg-white/20"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="border-t border-charcoal/10 pt-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="size-preset">Add sizes from preset</Label>
                  <Select
                    id="size-preset"
                    value={presetId}
                    onChange={(e) => applySizePreset(e.target.value)}
                  >
                    <option value="">Choose size preset…</option>
                    {lk?.sizeSystems.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.options.join(', ')})
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="custom-sizes">Or type sizes (comma separated)</Label>
                  <div className="flex gap-2">
                    <Input
                      id="custom-sizes"
                      value={customSizeInput}
                      onChange={(e) => setCustomSizeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomSizes();
                        }
                      }}
                      placeholder="S, M, L, XL, XXL"
                    />
                    <Button type="button" variant="outline" onClick={addCustomSizes}>
                      Add
                    </Button>
                  </div>
                </div>
              </div>

              {selectedSizes.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {selectedSizes.map((s) => (
                    <span
                      key={s}
                      className="inline-flex items-center gap-1 rounded border border-charcoal/30 bg-white px-2.5 py-1 text-xs font-medium"
                    >
                      {s}
                      <button
                        type="button"
                        aria-label={`Remove size ${s}`}
                        onClick={() => setSelectedSizes((p) => p.filter((x) => x !== s))}
                        className="text-charcoal/50 hover:text-red-700"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSelectedSizes([])}
                    className="ml-1 text-xs text-charcoal/60 underline hover:text-red-700"
                  >
                    Clear sizes
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3 rounded bg-beige/60 p-4">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <Label htmlFor="def-stock" className="text-xs">
                    Default stock per variant
                  </Label>
                  <Input
                    id="def-stock"
                    type="number"
                    min={0}
                    value={defaultStock}
                    onChange={(e) => setDefaultStock(e.target.value)}
                    className="h-9 w-28 bg-white"
                  />
                </div>
                <div>
                  <Label htmlFor="def-price" className="text-xs">
                    Default price override (optional)
                  </Label>
                  <Input
                    id="def-price"
                    inputMode="decimal"
                    value={defaultPriceOverride}
                    onChange={(e) => setDefaultPriceOverride(e.target.value)}
                    placeholder="Use product price"
                    className="h-9 w-40 bg-white"
                  />
                </div>
              </div>
              <Button type="button" variant="gold" onClick={generateVariants}>
                <Sparkles className="h-4 w-4" />
                Generate Variants ({comboCount} combos)
              </Button>
            </div>
          </div>
        </CollapsibleSection>

        {/* 4. Variant Management */}
        <CollapsibleSection
          step={4}
          title="Variant Management"
          subtitle="Filter, select multiple rows, and bulk edit stock, price, or availability"
          badge={`${variants.length} / ${MAX_VARIANTS}`}
          open={sections.variants}
          onToggle={() => toggleSection('variants')}
        >
          <div className="mb-3 flex flex-wrap gap-2">
            <div className="relative min-w-[160px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-charcoal/40" />
              <Input
                value={varSearch}
                onChange={(e) => setVarSearch(e.target.value)}
                placeholder="Search colour or size…"
                className="h-9 pl-8 text-xs"
              />
            </div>
            <Select
              value={varFilterColor}
              onChange={(e) => setVarFilterColor(e.target.value)}
              className="h-9 w-36 text-xs"
              aria-label="Filter by colour"
            >
              <option value="ALL">All colours</option>
              <option value="NONE">No colour</option>
              {usedColorIds.map((cid) => (
                <option key={cid} value={cid}>
                  {colorMap.get(cid)?.name ?? cid}
                </option>
              ))}
            </Select>
            <Select
              value={varFilterSize}
              onChange={(e) => setVarFilterSize(e.target.value)}
              className="h-9 w-32 text-xs"
              aria-label="Filter by size"
            >
              <option value="ALL">All sizes</option>
              <option value="NONE">No size</option>
              {usedSizes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
            <Select
              value={varFilterStatus}
              onChange={(e) => setVarFilterStatus(e.target.value as typeof varFilterStatus)}
              className="h-9 w-32 text-xs"
              aria-label="Filter by status"
            >
              <option value="ALL">All status</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Disabled</option>
              <option value="OUT">Out of stock</option>
            </Select>
          </div>

          {selectedKeys.size > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded border border-gold bg-beige/70 p-3 text-xs">
              <span className="font-semibold">{selectedKeys.size} selected:</span>
              <div className="flex items-center gap-1">
                <Input
                  type="number"
                  min={0}
                  value={bulkStock}
                  onChange={(e) => setBulkStock(e.target.value)}
                  placeholder="Stock"
                  className="h-8 w-20 bg-white text-xs"
                />
                <Button type="button" size="sm" variant="outline" onClick={applyBulkStock}>
                  Set stock
                </Button>
              </div>
              <div className="flex items-center gap-1">
                <Input
                  inputMode="decimal"
                  value={bulkPrice}
                  onChange={(e) => setBulkPrice(e.target.value)}
                  placeholder="Price ৳"
                  className="h-8 w-24 bg-white text-xs"
                />
                <Button type="button" size="sm" variant="outline" onClick={() => applyBulkPrice(false)}>
                  Set price
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => applyBulkPrice(true)}>
                  Clear price
                </Button>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => applyBulkActive(true)}>
                Enable
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => applyBulkActive(false)}>
                Disable
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="text-red-700"
                onClick={deleteSelectedVariants}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
              <button
                type="button"
                className="ml-auto underline"
                onClick={() => setSelectedKeys(new Set())}
              >
                Clear
              </button>
            </div>
          )}

          {usedColorIds.length >= 2 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded border border-charcoal/10 bg-beige/25 px-3 py-2 text-xs">
              <Copy className="h-3.5 w-3.5 text-charcoal/60" />
              <span className="font-medium">Copy stock &amp; price from</span>
              <Select
                value={copyFromColor}
                onChange={(e) => setCopyFromColor(e.target.value)}
                className="h-8 w-36 bg-white text-xs"
              >
                <option value="">Source colour…</option>
                {usedColorIds.map((cid) => (
                  <option key={cid} value={cid}>
                    {colorMap.get(cid)?.name}
                  </option>
                ))}
              </Select>
              <span>to</span>
              <Select
                value={copyToColor}
                onChange={(e) => setCopyToColor(e.target.value)}
                className="h-8 w-36 bg-white text-xs"
              >
                <option value="">Target colour…</option>
                {usedColorIds.map((cid) => (
                  <option key={cid} value={cid}>
                    {colorMap.get(cid)?.name}
                  </option>
                ))}
              </Select>
              <Button type="button" size="sm" variant="outline" onClick={copyColourSettings}>
                Apply
              </Button>
            </div>
          )}

          {duplicateKeys.size > 0 && (
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-red-700">
              <AlertTriangle className="h-4 w-4" /> Duplicate colour + size combinations detected. Update or remove highlighted rows.
            </p>
          )}

          <div className="overflow-x-auto rounded border border-charcoal/10">
            <table className="w-full min-w-[740px] text-sm">
              <thead className="bg-beige/50 text-left text-[11px] uppercase tracking-wider text-charcoal/60">
                <tr>
                  <th className="w-9 px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label="Select all visible variants"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllFiltered}
                    />
                  </th>
                  <th className="py-2 pr-2">Colour</th>
                  <th className="py-2 pr-2">Size</th>
                  <th className="py-2 pr-2">Auto SKU</th>
                  <th className="py-2 pr-2">Price override (৳)</th>
                  <th className="py-2 pr-2">Stock</th>
                  <th className="py-2 pr-2 text-center">Active</th>
                  <th className="w-24 py-2 pr-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-charcoal/10 bg-white">
                {filteredVariants.map((v) => {
                  const fullIdx = variants.findIndex((x) => x.key === v.key);
                  const cObj = colorMap.get(v.colorId);
                  const isDup = duplicateKeys.has(variantComboKey(v.sizeLabel, v.colorId));
                  const autoSku = [
                    baseSkuPreview,
                    v.sizeLabel ? skuPart(v.sizeLabel) : null,
                    cObj ? skuPart(cObj.name) : null,
                  ]
                    .filter(Boolean)
                    .join('-');
                  return (
                    <tr
                      key={v.key}
                      className={cn(
                        isDup && 'bg-red-50',
                        !v.isActive && !isDup && 'opacity-60',
                        selectedKeys.has(v.key) && !isDup && 'bg-gold/10',
                      )}
                    >
                      <td className="px-3 py-1.5">
                        <input
                          type="checkbox"
                          aria-label="Select variant"
                          checked={selectedKeys.has(v.key)}
                          onChange={() => toggleSelectRow(v.key)}
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <div className="flex items-center gap-1.5">
                          {cObj && (
                            <span
                              className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                              style={{ background: cObj.hex }}
                            />
                          )}
                          <Select
                            aria-label="Colour"
                            value={v.colorId}
                            onChange={(e) => setVar(v.key, { colorId: e.target.value })}
                            className="h-8 min-w-[120px] text-xs"
                          >
                            <option value="">None</option>
                            {colorOpts.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </Select>
                        </div>
                      </td>
                      <td className="py-1.5 pr-2">
                        <Input
                          aria-label="Size"
                          value={v.sizeLabel}
                          onChange={(e) => setVar(v.key, { sizeLabel: e.target.value })}
                          placeholder="none"
                          className="h-8 w-24 text-xs"
                        />
                      </td>
                      <td className="py-1.5 pr-2 font-mono text-[11px] text-charcoal/60">
                        {autoSku}
                      </td>
                      <td className="py-1.5 pr-2">
                        <Input
                          aria-label="Price override"
                          inputMode="decimal"
                          value={v.price}
                          onChange={(e) => setVar(v.key, { price: e.target.value })}
                          placeholder={f.regularPrice || 'default'}
                          className="h-8 w-28 text-xs"
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <Input
                          aria-label="Stock"
                          type="number"
                          min={0}
                          value={v.stock}
                          onChange={(e) => setVar(v.key, { stock: e.target.value })}
                          className="h-8 w-20 text-xs"
                        />
                      </td>
                      <td className="py-1.5 pr-2 text-center">
                        <input
                          type="checkbox"
                          aria-label="Active"
                          checked={v.isActive}
                          onChange={(e) => setVar(v.key, { isActive: e.target.checked })}
                        />
                      </td>
                      <td className="whitespace-nowrap py-1.5 pr-3 text-right">
                        <button
                          type="button"
                          aria-label="Move up"
                          className="p-1 text-charcoal/60 hover:text-charcoal"
                          onClick={() => setVariants((a) => move(a, fullIdx, -1))}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Move down"
                          className="p-1 text-charcoal/60 hover:text-charcoal"
                          onClick={() => setVariants((a) => move(a, fullIdx, 1))}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Remove variant"
                          className="p-1 text-red-700 hover:bg-red-50"
                          onClick={() =>
                            setVariants((a) => (a.length > 1 ? a.filter((x) => x.key !== v.key) : a))
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredVariants.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-xs text-charcoal/50">
                      No variants match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setVariants((a) => [...a, blankVariant()])}
              disabled={variants.length >= MAX_VARIANTS}
            >
              <Plus className="h-4 w-4" /> Add single row
            </Button>
            {id && (
              <p className="text-xs text-charcoal/50">
                Stock changes are automatically recorded as adjustments in inventory history.
              </p>
            )}
          </div>
        </CollapsibleSection>

        {/* 5. Colour-Specific Images + AI Auto-Fill */}
        <CollapsibleSection
          step={5}
          title="Colour-Specific Images"
          subtitle="Upload photos per colour, auto-fill details with AI, drag to reorder, or mark a Size chart"
          badge={`${images.length} / ${MAX_IMAGES}`}
          open={sections.images}
          onToggle={() => toggleSection('images')}
        >
          <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveImageTab('ALL')}
              className={cn(
                'shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                activeImageTab === 'ALL'
                  ? 'border-charcoal bg-charcoal text-ivory'
                  : 'border-charcoal/20 bg-white text-charcoal hover:border-charcoal',
              )}
            >
              All ({images.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveImageTab('GENERAL')}
              className={cn(
                'shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                activeImageTab === 'GENERAL'
                  ? 'border-charcoal bg-charcoal text-ivory'
                  : 'border-charcoal/20 bg-white text-charcoal hover:border-charcoal',
              )}
            >
              General / All colours ({images.filter((i) => !i.colorId).length})
            </button>
            {imageTabs.map((c) => {
              const cnt = images.filter((i) => i.colorId === c.id).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveImageTab(c.id)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                    activeImageTab === c.id
                      ? 'border-gold bg-charcoal text-ivory ring-1 ring-gold'
                      : 'border-charcoal/20 bg-white text-charcoal hover:border-charcoal',
                  )}
                >
                  <span
                    className="h-3 w-3 rounded-full border border-black/15"
                    style={{ background: c.hex }}
                  />
                  <span>{c.name}</span>
                  <span className="opacity-70">({cnt})</span>
                </button>
              );
            })}
          </div>

          <div className="rounded border border-dashed border-charcoal/25 bg-beige/25 p-3">
            <div className="flex flex-wrap items-center gap-3">
              <ImageUploader onUploaded={handleUploaded} />
              <Button
                type="button"
                variant="gold"
                size="sm"
                disabled={images.length === 0 || aiFill.isPending}
                onClick={() => {
                  setErr('');
                  aiFill.mutate();
                }}
              >
                {aiFill.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Analyzing photo…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" /> Auto-fill with AI
                  </>
                )}
              </Button>
            </div>
            <p className="mt-2 text-xs text-charcoal/60">
              {activeImageTab !== 'ALL' && activeImageTab !== 'GENERAL' ? (
                <>
                  Uploading here automatically assigns images to{' '}
                  <strong>{colorMap.get(activeImageTab)?.name}</strong>.
                </>
              ) : (
                <>
                  Pick a colour tab above to auto-tag uploads, or reassign using the dropdown. Drag cards to reorder.
                </>
              )}{' '}
              Tick <strong>Size chart</strong> to show an image under Description instead of the main slider.
            </p>
          </div>

          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {visibleImages.map((im) => {
              const fullIdx = images.findIndex((x) => x.key === im.key);
              const isPrimary = fullIdx === 0 && !isSizeChart(im.alt);
              const sizeChart = isSizeChart(im.alt);
              return (
                <li
                  key={im.key}
                  draggable
                  onDragStart={() => setDragKey(im.key)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragKey) reorderImageByKey(dragKey, im.key);
                    setDragKey(null);
                  }}
                  onDragEnd={() => setDragKey(null)}
                  className={cn(
                    'space-y-1.5 rounded border bg-white p-2 transition',
                    dragKey === im.key ? 'border-gold opacity-50' : 'border-charcoal/15',
                    isPrimary && 'ring-2 ring-gold',
                  )}
                >
                  <div className="relative aspect-[3/4] overflow-hidden bg-beige">
                    <Img src={im.url} alt={im.alt} width={240} />
                    {isPrimary && (
                      <span className="absolute left-1.5 top-1.5 rounded bg-charcoal px-1.5 py-0.5 text-[10px] font-semibold uppercase text-gold">
                        Primary
                      </span>
                    )}
                    {sizeChart && (
                      <span className="absolute left-1.5 top-1.5 rounded bg-gold px-1.5 py-0.5 text-[10px] font-semibold uppercase text-charcoal">
                        Size chart
                      </span>
                    )}
                  </div>
                  <Select
                    aria-label="Image colour"
                    className="h-7 text-[11px]"
                    value={im.colorId}
                    onChange={(e) =>
                      setImages((p) =>
                        p.map((x) => (x.key === im.key ? { ...x, colorId: e.target.value } : x)),
                      )
                    }
                  >
                    <option value="">All colours</option>
                    {colorOpts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-charcoal/80">
                    <input
                      type="checkbox"
                      checked={sizeChart}
                      onChange={(e) =>
                        setImages((p) =>
                          p.map((x) =>
                            x.key === im.key
                              ? { ...x, alt: e.target.checked ? 'Size chart' : '' }
                              : x,
                          ),
                        )
                      }
                    />
                    <span>Size chart</span>
                  </label>
                  <div className="flex items-center justify-between pt-0.5">
                    <span className="flex items-center">
                      {!isPrimary && !sizeChart && (
                        <button
                          type="button"
                          title="Set as primary photo"
                          aria-label="Set as primary photo"
                          className="p-1 text-gold-dark hover:bg-beige"
                          onClick={() => setPrimaryImage(im.key)}
                        >
                          <Star className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Move earlier"
                        className="p-1 text-charcoal/60 hover:text-charcoal"
                        onClick={() => setImages((a) => move(a, fullIdx, -1))}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move later"
                        className="p-1 text-charcoal/60 hover:text-charcoal"
                        onClick={() => setImages((a) => move(a, fullIdx, 1))}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </span>
                    <button
                      type="button"
                      aria-label="Remove image"
                      className="p-1 text-red-700 hover:bg-red-50"
                      onClick={() => removeImage(im)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {visibleImages.length === 0 && (
            <p className="mt-4 text-center text-xs text-charcoal/50">
              No images in this tab yet. Upload images above.
            </p>
          )}
        </CollapsibleSection>

        {/* 6. Inventory Overview */}
        <CollapsibleSection
          step={6}
          title="Inventory Summary"
          subtitle="Live stock health and breakdown across colours"
          badge={`${inventoryStats.totalStock} units`}
          open={sections.inventory}
          onToggle={() => toggleSection('inventory')}
        >
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded bg-beige/50 p-3">
              <p className="flex items-center gap-1 text-xs text-charcoal/60">
                <Package className="h-3.5 w-3.5" /> Total units
              </p>
              <p className="mt-1 text-xl font-semibold">{inventoryStats.totalStock}</p>
            </div>
            <div className="rounded bg-green-50 p-3">
              <p className="text-xs text-green-800">In-stock variants</p>
              <p className="mt-1 text-xl font-semibold text-green-900">{inventoryStats.inStock}</p>
            </div>
            <div className="rounded bg-orange-50 p-3">
              <p className="text-xs text-orange-800">Low stock (≤5)</p>
              <p className="mt-1 text-xl font-semibold text-orange-900">{inventoryStats.lowStock}</p>
            </div>
            <div className="rounded bg-red-50 p-3">
              <p className="text-xs text-red-800">Out of stock</p>
              <p className="mt-1 text-xl font-semibold text-red-900">{inventoryStats.outOfStock}</p>
            </div>
          </div>

          <div className="space-y-2">
            {[...inventoryStats.byColor.entries()].map(([cid, qty]) => {
              const c = cid === 'GENERAL' ? null : colorMap.get(cid);
              const pct =
                inventoryStats.totalStock > 0
                  ? Math.round((qty / inventoryStats.totalStock) * 100)
                  : 0;
              return (
                <div key={cid} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium">
                      {c && (
                        <span
                          className="h-3 w-3 rounded-full border border-black/15"
                          style={{ background: c.hex }}
                        />
                      )}
                      {c ? c.name : 'No colour'}
                    </span>
                    <span className="text-charcoal/60">
                      {qty} units ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-beige">
                    <div className="h-full bg-charcoal transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </CollapsibleSection>

        {/* 7. SEO & Additional Information */}
        <CollapsibleSection
          step={7}
          title="SEO & Additional Information"
          subtitle="Search engine title, description, and Google preview"
          open={sections.seo}
          onToggle={() => toggleSection('seo')}
        >
          <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
            <div className="space-y-4">
              <div>
                <Label htmlFor="st">SEO title</Label>
                <Input
                  id="st"
                  value={f.seoTitle}
                  onChange={(e) => set('seoTitle', e.target.value)}
                  placeholder={f.name || 'Product title | Lavish Things'}
                />
              </div>
              <div>
                <Label htmlFor="sd">SEO description</Label>
                <Textarea
                  id="sd"
                  value={f.seoDescription}
                  onChange={(e) => set('seoDescription', e.target.value)}
                  placeholder={f.shortDescription || 'Short summary for Google search results'}
                />
              </div>
            </div>
            <div className="h-fit rounded border border-charcoal/10 bg-beige/25 p-4 text-xs">
              <p className="mb-2 flex items-center gap-1 uppercase tracking-wider text-charcoal/50">
                <Layers className="h-3.5 w-3.5" /> Search Preview
              </p>
              <p className="text-sm font-medium text-blue-800">
                {f.seoTitle || f.name || 'Your product title'} | Lavish Things
              </p>
              <p className="mt-0.5 truncate text-green-800">
                lavish-things/product/{f.slug || skuPart(f.name || 'product').toLowerCase()}
              </p>
              <p className="mt-1 line-clamp-2 text-charcoal/70">
                {f.seoDescription ||
                  f.shortDescription ||
                  f.description ||
                  'Add a short description to improve click-through rate in search results.'}
              </p>
            </div>
          </div>
        </CollapsibleSection>

        {/* 8. Final Preview & Publish */}
        <CollapsibleSection
          step={8}
          title="Final Preview & Publish"
          subtitle="Review how this product looks on the storefront and publish"
          badge={f.status}
          open={sections.preview}
          onToggle={() => toggleSection('preview')}
        >
          <div className="grid gap-6 md:grid-cols-[1fr_240px]">
            <div className="space-y-4">
              <div>
                <Label htmlFor="status">Visibility status</Label>
                <Select
                  id="status"
                  value={f.status}
                  onChange={(e) => set('status', e.target.value)}
                  className="max-w-xs"
                >
                  <option value="DRAFT">Draft (hidden from store)</option>
                  <option value="ACTIVE">Published (visible to customers)</option>
                  <option value="ARCHIVED">Archived (hidden)</option>
                </Select>
              </div>
              <div className="flex flex-wrap gap-5 pt-1 text-sm">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={f.isFeatured}
                    onChange={(e) => set('isFeatured', e.target.checked)}
                  />
                  Featured
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={f.isNewArrival}
                    onChange={(e) => set('isNewArrival', e.target.checked)}
                  />
                  New arrival
                </label>
                <label className="flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={f.isPreOrder}
                    onChange={(e) => set('isPreOrder', e.target.checked)}
                  />
                  Pre-order (50% advance on product price)
                </label>
              </div>
            </div>

            <div>
              <p className="mb-2 flex items-center gap-1 text-xs uppercase tracking-wider text-charcoal/50">
                <Eye className="h-3.5 w-3.5" /> Card Preview
              </p>
              <div className="overflow-hidden border border-charcoal/15 bg-white">
                <div className="relative aspect-[3/4] bg-beige">
                  <Img src={primaryPreviewImg} alt={f.name || 'Preview'} width={300} />
                  {f.isPreOrder && (
                    <span className="absolute left-2 top-2 bg-charcoal px-2 py-0.5 text-[10px] font-semibold uppercase text-gold">
                      Pre-Order
                    </span>
                  )}
                  {discountPct > 0 && !f.isPreOrder && (
                    <span className="absolute left-2 top-2 bg-gold px-2 py-0.5 text-[10px] font-semibold text-charcoal">
                      -{discountPct}%
                    </span>
                  )}
                </div>
                <div className="space-y-1 p-3">
                  <p className="line-clamp-2 text-sm font-medium leading-snug">
                    {f.name || 'Product name'}
                  </p>
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-semibold">
                      {effectivePrice > 0 ? formatBDT(effectivePrice) : '৳0'}
                    </span>
                    {discountPct > 0 && (
                      <span className="text-xs text-charcoal/50 line-through">
                        {formatBDT(regNum)}
                      </span>
                    )}
                  </div>
                  {usedColorIds.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {usedColorIds.slice(0, 8).map((cid) => {
                        const c = colorMap.get(cid);
                        if (!c) return null;
                        return (
                          <span
                            key={cid}
                            title={c.name}
                            className="h-3.5 w-3.5 rounded-full border border-black/15"
                            style={{ background: c.hex }}
                          />
                        );
                      })}
                      {usedColorIds.length > 8 && (
                        <span className="text-[10px] text-charcoal/50">
                          +{usedColorIds.length - 8}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </CollapsibleSection>
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-charcoal/15 bg-ivory/95 px-4 py-3 backdrop-blur lg:left-60">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <p className="hidden text-xs text-charcoal/60 sm:block">
            {variants.length} variant{variants.length === 1 ? '' : 's'} · {inventoryStats.totalStock} total stock · {images.length} image{images.length === 1 ? '' : 's'}
          </p>
          <div className="ml-auto flex items-center gap-2">
            <Link
              to="/admin/products"
              className="inline-flex h-10 items-center border border-charcoal px-4 text-sm hover:bg-beige"
            >
              Cancel
            </Link>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : 'Save product'}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
