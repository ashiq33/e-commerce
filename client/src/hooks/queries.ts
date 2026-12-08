import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Banner, CardProduct, Category, Paged, Settings } from '@/types';

const TEN_MIN = 10 * 60 * 1000;
const FIVE_MIN = 5 * 60 * 1000;
const TWO_MIN = 2 * 60 * 1000;

export const useSettings = () =>
  useQuery({ queryKey: ['settings'], queryFn: () => api<{ settings: Settings }>('/settings/public').then((r) => r.settings), staleTime: TEN_MIN });

export const useNavigation = () =>
  useQuery({
    queryKey: ['navigation'],
    queryFn: () => api<{ categories: Category[]; links: { id: string; label: string; href: string }[] }>('/navigation'),
    staleTime: TEN_MIN,
  });

export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: () => api<{ categories: Category[] }>('/categories').then((r) => r.categories), staleTime: TEN_MIN });

export const useBanners = (placement: 'HERO' | 'PROMO') =>
  useQuery({ queryKey: ['banners', placement], queryFn: () => api<{ banners: Banner[] }>('/banners', { query: { placement } }).then((r) => r.banners), staleTime: TEN_MIN });

export const useProducts = (query: Record<string, string | number | boolean | undefined>, enabled = true) =>
  useQuery({ queryKey: ['products', query], queryFn: () => api<Paged<CardProduct>>('/products', { query }), enabled, staleTime: TWO_MIN, placeholderData: (prev) => prev });

export const useBestSellers = () =>
  useQuery({ queryKey: ['best-sellers'], queryFn: () => api<{ items: CardProduct[] }>('/products/best-sellers').then((r) => r.items), staleTime: FIVE_MIN });
