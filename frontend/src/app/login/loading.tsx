import { Skeleton } from '@/components/ui/skeleton';

export default function LoginLoading() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Loading sign-in form…</span>
      {[1, 2].map((field) => (
        <div key={field} aria-hidden className="space-y-2">
          <Skeleton className="h-5 w-16 motion-reduce:animate-none" />
          <Skeleton className="h-11 w-full rounded-md motion-reduce:animate-none" />
        </div>
      ))}
      <Skeleton
        aria-hidden
        className="mt-7 h-11 w-full rounded-md motion-reduce:animate-none"
      />
    </div>
  );
}
