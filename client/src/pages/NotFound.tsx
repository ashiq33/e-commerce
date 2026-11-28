import { Link } from 'react-router-dom';
import { buttonVariants } from '@/components/ui';
import { useSeo } from '@/lib/seo';

export default function NotFound() {
  useSeo({ title: 'Page not found', noindex: true });
  return (
    <div className="container-x py-28 text-center">
      <p className="font-display text-7xl text-gold">404</p>
      <h1 className="mt-4 text-3xl">We couldn’t find that page</h1>
      <Link to="/" className={buttonVariants({ className: 'mt-8' })}>Back to home</Link>
    </div>
  );
}
