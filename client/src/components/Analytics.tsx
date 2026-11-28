import { useEffect } from 'react';
import { useSettings } from '@/hooks/queries';

// Loads Google Analytics / Facebook Pixel only when their IDs are set in Admin > Settings.
export function Analytics() {
  const { data } = useSettings();
  const ga = data?.gaMeasurementId;
  const fb = data?.fbPixelId;

  useEffect(() => {
    if (!ga || !/^G-[A-Z0-9]+$/i.test(ga) || document.getElementById('ga-script')) return;
    const s = document.createElement('script');
    s.id = 'ga-script';
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${ga}`;
    document.head.appendChild(s);
    const w = window as unknown as { dataLayer: unknown[]; gtag: (...a: unknown[]) => void };
    w.dataLayer = w.dataLayer || [];
    w.gtag = function () { w.dataLayer.push(arguments); }; // eslint-disable-line prefer-rest-params
    w.gtag('js', new Date());
    w.gtag('config', ga);
  }, [ga]);

  useEffect(() => {
    if (!fb || !/^\d{5,20}$/.test(fb) || document.getElementById('fb-pixel')) return;
    const marker = document.createElement('meta');
    marker.id = 'fb-pixel';
    document.head.appendChild(marker);
    // Standard Facebook Pixel bootstrap
    /* eslint-disable */
    (function (f: any, b: Document, e: string, v: string) {
      if (f.fbq) return;
      const n: any = (f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); });
      if (!f._fbq) f._fbq = n;
      n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
      const t = b.createElement(e) as HTMLScriptElement; t.async = true; t.src = v;
      b.head.appendChild(t);
    })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    (window as any).fbq('init', fb);
    (window as any).fbq('track', 'PageView');
    /* eslint-enable */
  }, [fb]);

  return null;
}
