import { useEffect } from 'react';

const SITE = ((import.meta.env.VITE_SITE_URL as string | undefined) || '').replace(/\/$/, '');

function setMeta(attr: 'name' | 'property', key: string, content: string | undefined) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!content) return el?.remove();
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

interface Seo {
  title: string;
  description?: string;
  image?: string | null;
  path?: string;
  noindex?: boolean;
  jsonLd?: object;
  type?: 'website' | 'product';
}

/**
 * Sets page title, description, Open Graph tags, canonical link and JSON-LD structured data.
 * NOTE: this runs in the browser. Google reads it; Facebook/WhatsApp link previews do not run JavaScript,
 * so for rich social previews you need pre-rendering (see README, "SEO limits").
 */
export function useSeo({ title, description, image, path, noindex, jsonLd, type = 'website' }: Seo) {
  useEffect(() => {
    document.title = title;
    const url = SITE ? SITE + (path ?? window.location.pathname) : window.location.href;
    setMeta('name', 'description', description);
    setMeta('name', 'robots', noindex ? 'noindex,nofollow' : undefined);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:type', type);
    setMeta('property', 'og:url', url);
    setMeta('property', 'og:image', image ?? undefined);
    setMeta('name', 'twitter:card', image ? 'summary_large_image' : 'summary');

    let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'canonical';
      document.head.appendChild(link);
    }
    link.href = url;

    let script = document.getElementById('ld-json') as HTMLScriptElement | null;
    if (jsonLd) {
      if (!script) {
        script = document.createElement('script');
        script.id = 'ld-json';
        script.type = 'application/ld+json';
        document.head.appendChild(script);
      }
      script.textContent = JSON.stringify(jsonLd);
    } else script?.remove();
    return () => {
      document.getElementById('ld-json')?.remove();
    };
  }, [title, description, image, path, noindex, type, JSON.stringify(jsonLd ?? null)]); // eslint-disable-line react-hooks/exhaustive-deps
}
