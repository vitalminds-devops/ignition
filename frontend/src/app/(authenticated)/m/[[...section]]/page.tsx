import { notFound } from 'next/navigation';
import { EmptyState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';

const sections = {
  '': { title: 'Home', empty: 'No vehicle assigned' },
  trips: { title: 'My trips', empty: 'No trips yet' },
  wash: { title: 'Car washes', empty: 'No car washes yet' },
  vehicle: { title: 'My vehicle', empty: 'No vehicle assigned' },
} as const;

export default async function DriverSection({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  await requireSession('driver');
  const key = (await params).section?.join('/') ?? '';
  if (!Object.hasOwn(sections, key)) notFound();
  const { title, empty } = sections[key as keyof typeof sections];
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <EmptyState title={empty} />
    </div>
  );
}
