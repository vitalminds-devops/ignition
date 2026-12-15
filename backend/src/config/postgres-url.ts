import { z } from 'zod';

export const postgresUrlSchema = z.url({ protocol: /^(postgresql|postgres)$/ });
