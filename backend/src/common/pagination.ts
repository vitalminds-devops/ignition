const MAX_PAGE_OFFSET = 2_147_483_647;

export function pageOffset(page: number, pageSize: number): number | null {
  const index = page - 1;
  if (index > Math.floor(MAX_PAGE_OFFSET / pageSize)) return null;
  return index * pageSize;
}

export async function findPage<T>(
  page: number,
  pageSize: number,
  select: (offset: number) => PromiseLike<T[]>,
): Promise<T[]> {
  const offset = pageOffset(page, pageSize);
  return offset === null ? [] : select(offset);
}
