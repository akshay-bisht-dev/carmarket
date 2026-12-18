import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center">
      <p className="text-5xl font-bold text-brand-600">404</p>
      <h1 className="h1 mt-4">Page not found</h1>
      <p className="muted mt-2">The car or page you were looking for may have been sold or removed.</p>
      <Link href="/cars" className="btn btn-primary mt-6">Browse cars</Link>
    </div>
  );
}
