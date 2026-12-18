import Link from 'next/link';

export const metadata = { title: 'Offline' };

export default function Offline() {
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center">
      <h1 className="h1">You are offline</h1>
      <p className="muted mt-2">Check your connection. Your saved cars are still available.</p>
      <Link href="/account/favourites" className="btn btn-primary mt-6">Open saved cars</Link>
    </div>
  );
}
