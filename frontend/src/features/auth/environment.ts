export type EnvironmentLabel = 'Dev' | 'Staging';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * The non-production environment a request host belongs to, so testers never
 * mistake Dev or Staging for the live system. Production returns null.
 */
export function getEnvironmentLabel(
  host: string | null,
): EnvironmentLabel | null {
  const name = (host ?? '').split(':')[0].toLowerCase();
  if (name.startsWith('staging.')) return 'Staging';
  if (name.startsWith('dev.') || LOCAL_HOSTS.has(name)) return 'Dev';
  return null;
}
