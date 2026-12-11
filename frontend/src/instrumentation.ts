export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { getServerEnv, getPublicEnv } = await import('@/lib/env');
    getServerEnv({ API_INTERNAL_URL: process.env.API_INTERNAL_URL });
    getPublicEnv();
  }
}
