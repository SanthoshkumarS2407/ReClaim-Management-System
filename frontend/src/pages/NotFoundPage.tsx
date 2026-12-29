import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="border border-swiss-black bg-white p-8 sm:p-12">
      <p className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-swiss-red">
        Error 404
      </p>
      <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-swiss-black sm:text-4xl">
        Route Not Found
      </h1>
      <p className="mt-3 max-w-lg text-sm text-swiss-muted">
        The requested route does not exist in this initial system scaffold.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-2 border border-swiss-black px-4 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black transition-colors hover:bg-swiss-surface"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Overview</span>
      </Link>
    </div>
  );
}
