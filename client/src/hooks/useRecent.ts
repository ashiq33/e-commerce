import { useCallback, useState } from 'react';
import { readList, writeList } from '@/lib/storage';

const SEARCH_KEY = 'lt_recent_searches';
const VIEWED_KEY = 'lt_recent_products';

export interface ViewedProduct {
  slug: string;
  name: string;
  image: string | null;
}

export function useRecentSearches() {
  const [list, setList] = useState<string[]>(() => readList<string>(SEARCH_KEY));
  const add = useCallback((term: string) => {
    const t = term.trim();
    if (t.length < 2) return;
    const next = [t, ...readList<string>(SEARCH_KEY).filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 6);
    writeList(SEARCH_KEY, next);
    setList(next);
  }, []);
  const clear = useCallback(() => {
    writeList(SEARCH_KEY, []);
    setList([]);
  }, []);
  return { recent: list, addRecent: add, clearRecent: clear };
}

/** Only name + photo are stored (no prices, which could go out of date). */
export function rememberViewed(p: ViewedProduct) {
  writeList(VIEWED_KEY, [p, ...readList<ViewedProduct>(VIEWED_KEY).filter((x) => x.slug !== p.slug)].slice(0, 12));
}
export const readViewed = () => readList<ViewedProduct>(VIEWED_KEY);
