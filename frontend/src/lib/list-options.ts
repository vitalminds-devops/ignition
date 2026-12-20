import { getBrowserApi } from './api-client';

export async function allOptions<T>(
  path: string,
  filters: Record<string, string>,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ ...filters, pageSize: '100' });
  const api = getBrowserApi();
  const first = await api.list<T>(path + '?' + query.toString(), { signal });
  const rows = [...first.data];
  for (let page = 2; page <= first.meta.totalPages; page++) {
    query.set('page', String(page));
    rows.push(
      ...(await api.list<T>(path + '?' + query.toString(), { signal })).data,
    );
  }
  return rows;
}
