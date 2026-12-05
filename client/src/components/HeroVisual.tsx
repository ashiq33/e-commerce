import { lazy, Suspense, useEffect, useState } from 'react';

const Hero3D = lazy(() => import('./Hero3D'));

function canUse3D(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number };
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (!window.matchMedia('(min-width: 768px)').matches) return false; // phones & small tablets get the static version
  if (nav.connection?.saveData || /2g/.test(nav.connection?.effectiveType ?? '')) return false;
  if ((nav.hardwareConcurrency ?? 8) < 4 || (nav.deviceMemory ?? 8) < 4) return false;
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Lightweight CSS artwork: used on phones, slow devices, reduced-motion, and while the 3D code loads. */
export function StaticHero() {
  return (
    <div className="relative h-full w-full" aria-hidden>
      <div className="absolute left-[12%] top-[10%] h-[70%] w-[70%] rounded-full bg-gradient-to-br from-gold/80 via-gold/30 to-transparent blur-sm" />
      <div className="absolute right-[8%] top-[18%] h-[55%] w-[55%] rounded-full border-[18px] border-gold/70" />
      <div className="absolute bottom-[8%] left-[18%] h-[28%] w-[28%] rounded-full bg-beige shadow-xl" />
      <span className="absolute inset-0 flex items-center justify-center font-display text-7xl tracking-brand text-charcoal/80">LT</span>
    </div>
  );
}

export function HeroVisual() {
  const [use3D, setUse3D] = useState(false);
  useEffect(() => {
    setUse3D(canUse3D());
  }, []);
  if (!use3D) return <StaticHero />;
  return (
    <Suspense fallback={<StaticHero />}>
      <Hero3D />
    </Suspense>
  );
}
