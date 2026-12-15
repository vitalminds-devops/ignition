import Link from 'next/link';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { jobOrdersPath, jobOrderUrl } from './api';
import type { JobOrder } from './api';

/** Job orders › New job order, or Job orders › JO-2026-0001 › Edit. */
export function JobOrderFormBreadcrumb({
  order,
}: {
  order?: Pick<JobOrder, 'id' | 'number'>;
}) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link href={jobOrdersPath}>Job orders</Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        {order && (
          <>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href={jobOrderUrl(order.id)} className="font-mono">
                  {order.number}
                </Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
          </>
        )}
        <BreadcrumbItem>
          <BreadcrumbPage>{order ? 'Edit' : 'New job order'}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}
