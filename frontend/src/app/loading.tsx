import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <div role="status" className="mx-auto max-w-7xl space-y-5 p-6">
      <span className="sr-only">Loading…</span>
      <Skeleton aria-hidden className="h-8 w-40 motion-reduce:animate-none" />
      <Skeleton
        aria-hidden
        className="h-48 w-full motion-reduce:animate-none"
      />
    </div>
  );
}
