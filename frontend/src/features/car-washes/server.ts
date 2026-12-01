import 'server-only';
import { headers } from 'next/headers';
import { getServerApi } from '@/lib/server-api';
import { carWashesQuery, carWashesUrl } from './api';
import type { CarWash } from './api';

export type WashSearchParams = Record<string, string | string[] | undefined>;

export async function washServerOptions() {
  return { headers: { cookie: (await headers()).get('cookie') ?? '' } };
}

export async function readCarWashPage(params: WashSearchParams) {
  const entries = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') entries.set(key, value);
  }
  const query = carWashesQuery(entries).toString();
  const initial = await getServerApi().list<CarWash>(
    carWashesUrl(query),
    await washServerOptions(),
  );
  return { initial, initialQuery: query };
}
