import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

export function Section({ title, subtitle, href, linkLabel = 'View all', children }: { title: string; subtitle?: string; href?: string; linkLabel?: string; children: ReactNode }) {
  return (
    <section className="container-x py-12 sm:py-16">
      <div className="mb-8 flex items-end justify-between gap-4">
        <div>
          {subtitle && <p className="mb-1 text-xs uppercase tracking-brand text-gold-dark">{subtitle}</p>}
          <h2 className="section-title">{title}</h2>
        </div>
        {href && (
          <Link to={href} className="hidden items-center gap-1 text-sm underline-offset-4 hover:text-gold-dark hover:underline sm:inline-flex">
            {linkLabel} <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
