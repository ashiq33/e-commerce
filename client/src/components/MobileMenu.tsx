import { ChevronDown, ChevronRight, ShoppingBag, Tag, Truck, User, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

export interface NavCategory {
  id: string;
  name: string;
  slug: string;
  children?: { id: string; name: string; slug: string }[];
}

interface MobileMenuProps {
  open: boolean;
  onClose: () => void;
  categories: NavCategory[];
  cartCount: number;
  user?: { name: string } | null;
}

type GroupKey = 'men' | 'women' | 'accessories';

const isWomen = (c: NavCategory) => /\bwomen'?s?\b|\blad(y|ies)\b|\bfemale\b|\bgirls?\b/i.test(`${c.name} ${c.slug}`);
const isMen = (c: NavCategory) => !isWomen(c) && /\bmen'?s?\b|\bmale\b|\bboys?\b/i.test(`${c.name} ${c.slug}`);
const isAcc = (c: NavCategory) => /\bbags?\b|\baccessor/i.test(`${c.name} ${c.slug}`);

export function MobileMenu({ open, onClose, categories, cartCount, user }: MobileMenuProps) {
  const [expanded, setExpanded] = useState<GroupKey | null>('men');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const groups = useMemo(() => {
    const men: NavCategory[] = [];
    const women: NavCategory[] = [];
    const accessories: NavCategory[] = [];
    const other: NavCategory[] = [];

    for (const c of categories) {
      if (isWomen(c)) women.push(c);
      else if (isMen(c)) men.push(c);
      else if (isAcc(c)) accessories.push(c);
      else other.push(c);
    }

    return [
      { key: 'men' as GroupKey, label: 'Men', items: men },
      { key: 'women' as GroupKey, label: 'Women', items: women },
      { key: 'accessories' as GroupKey, label: 'Bags & Accessories', items: accessories },
    ].filter((g) => g.items.length > 0).concat(
      other.length ? [] : [],
    ).map((g) => g).concat(other.length ? [] : []) && {
      sections: [
        { key: 'men' as GroupKey, label: 'Men', items: men },
        { key: 'women' as GroupKey, label: 'Women', items: women },
        { key: 'accessories' as GroupKey, label: 'Bags & Accessories', items: accessories },
      ].filter((g) => g.items.length > 0),
      other,
    };
  }, [categories]);

  if (!open) return null;

  const toggle = (key: GroupKey) => setExpanded((cur) => (cur === key ? null : key));

  return (
    <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <button
        type="button"
        aria-label="Close menu"
        onClick={onClose}
        className="fixed inset-0 bg-charcoal/45 backdrop-blur-[2px]"
      />

      <aside className="relative z-10 flex h-full w-[86%] max-w-[340px] flex-col bg-ivory text-charcoal shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-charcoal/10 px-5 py-4">
          <span className="font-serif text-lg tracking-[0.25em]">MENU</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="rounded-full p-1.5 text-charcoal/80 transition hover:bg-charcoal/5 hover:text-charcoal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <nav className="flex-1 overflow-y-auto px-5 py-3">
          {/* Quick Links */}
          <div className="space-y-1 border-b border-charcoal/10 pb-3">
            <Link to="/" onClick={onClose} className="block py-2 text-sm font-medium hover:text-gold-dark">
              Home
            </Link>
            <Link to="/products" onClick={onClose} className="block py-2 text-sm font-medium hover:text-gold-dark">
              All Products
            </Link>
            <Link to="/products?isNew=true" onClick={onClose} className="block py-2 text-sm font-medium text-gold-dark hover:underline">
              New Arrivals
            </Link>
            <Link to="/products?onSale=true" onClick={onClose} className="flex items-center gap-2 py-2 text-sm font-medium text-red-700 hover:underline">
              <Tag className="h-3.5 w-3.5" /> Offers &amp; Sale
            </Link>
          </div>

          {/* Department Accordions */}
          <div className="divide-y divide-charcoal/10 py-1">
            {groups.sections.map((section) => {
              const isOpen = expanded === section.key;
              return (
                <div key={section.key} className="py-1">
                  <button
                    type="button"
                    onClick={() => toggle(section.key)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between py-3 text-left text-xs font-semibold uppercase tracking-[0.18em] text-charcoal"
                  >
                    <span>{section.label}</span>
                    <ChevronDown className={cn('h-4 w-4 text-charcoal/60 transition-transform duration-200', isOpen && 'rotate-180')} />
                  </button>

                  {isOpen && (
                    <div className="mb-2 space-y-3 pl-2">
                      {section.items.map((cat) => (
                        <div key={cat.id}>
                          <Link
                            to={`/category/${cat.slug}`}
                            onClick={onClose}
                            className="flex items-center justify-between py-1 text-sm font-medium text-charcoal hover:text-gold-dark"
                          >
                            <span>{cat.name}</span>
                            <ChevronRight className="h-3.5 w-3.5 text-charcoal/40" />
                          </Link>
                          {cat.children && cat.children.length > 0 && (
                            <ul className="mt-1 space-y-1 border-l border-charcoal/15 pl-3">
                              {cat.children.map((sub) => (
                                <li key={sub.id}>
                                  <Link
                                    to={`/category/${sub.slug}`}
                                    onClick={onClose}
                                    className="block py-1 text-sm text-charcoal/70 hover:text-charcoal"
                                  >
                                    {sub.name}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {groups.other.map((cat) => (
              <div key={cat.id} className="py-2">
                <Link
                  to={`/category/${cat.slug}`}
                  onClick={onClose}
                  className="flex items-center justify-between py-1 text-sm font-medium hover:text-gold-dark"
                >
                  <span>{cat.name}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-charcoal/40" />
                </Link>
                {cat.children && cat.children.length > 0 && (
                  <ul className="mt-1 space-y-1 border-l border-charcoal/15 pl-3">
                    {cat.children.map((sub) => (
                      <li key={sub.id}>
                        <Link
                          to={`/category/${sub.slug}`}
                          onClick={onClose}
                          className="block py-1 text-sm text-charcoal/70 hover:text-charcoal"
                        >
                          {sub.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </nav>

        {/* Pinned Footer */}
        <div className="space-y-1 border-t border-charcoal/10 bg-white px-5 py-4">
          <Link
            to={user ? '/account' : '/login'}
            onClick={onClose}
            className="flex items-center gap-3 py-2 text-sm text-charcoal/85 hover:text-charcoal"
          >
            <User className="h-4 w-4 text-charcoal/60" />
            <span>{user ? user.name : 'Sign in / Account'}</span>
          </Link>
          <Link
            to="/cart"
            onClick={onClose}
            className="flex items-center gap-3 py-2 text-sm text-charcoal/85 hover:text-charcoal"
          >
            <ShoppingBag className="h-4 w-4 text-charcoal/60" />
            <span>Cart ({cartCount})</span>
          </Link>
          <Link
            to="/track-order"
            onClick={onClose}
            className="flex items-center gap-3 py-2 text-sm text-charcoal/85 hover:text-charcoal"
          >
            <Truck className="h-4 w-4 text-charcoal/60" />
            <span>Track order</span>
          </Link>
        </div>
      </aside>
    </div>
  );
}
