import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface Lookups {
  categories: { id: string; name: string; parentId: string | null; sortOrder: number }[];
  brands: { id: string; name: string }[];
  colors: { id: string; name: string; hex: string }[];
  sizeSystems: { id: string; name: string; options: string[] }[];
}

/** Categories, brands, colors and size presets used by the product form and filters. */
export function useLookups() {
  return useQuery({
    queryKey: ['admin-lookups'],
    queryFn: async (): Promise<Lookups> => {
      const [c, b, col, s] = await Promise.all([
        api<{ categories: Lookups['categories'] }>('/admin/categories'),
        api<{ brands: Lookups['brands'] }>('/admin/brands'),
        api<{ colors: Lookups['colors'] }>('/admin/colors'),
        api<{ sizeSystems: Lookups['sizeSystems'] }>('/admin/size-systems'),
      ]);
      return { categories: c.categories, brands: b.brands, colors: col.colors, sizeSystems: s.sizeSystems };
    },
    staleTime: 60_000,
  });
}
