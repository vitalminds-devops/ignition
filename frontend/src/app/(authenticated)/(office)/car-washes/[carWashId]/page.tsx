import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { carWashUrl } from '@/features/car-washes/api';
import type { CarWash } from '@/features/car-washes/api';
import { CarWashDetail } from '@/features/car-washes/car-wash-detail';
import { washServerOptions } from '@/features/car-washes/server';
import { createAbility } from '@/features/shell/navigation';
import { ApiError } from '@/lib/api-client';
import { getServerApi } from '@/lib/server-api';

export default async function OfficeCarWashDetailPage({
  params,
}: {
  params: Promise<{ carWashId: string }>;
}) {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'CarWash')) return <ForbiddenState />;
  const id = z.uuid().safeParse((await params).carWashId);
  if (!id.success) notFound();
  const record = await getServerApi()
    .request<CarWash>(carWashUrl(id.data), await washServerOptions())
    .catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 403) return null;
      if (error instanceof ApiError && error.status === 404) notFound();
      throw error;
    });
  if (!record) return <ForbiddenState />;
  return (
    <CarWashDetail
      initial={record}
      csrfToken={session.csrfToken}
      canUpdate={ability.can('update', 'CarWash')}
    />
  );
}
