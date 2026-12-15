import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export function loadRootEnv(keys) {
  let values;
  try {
    values = parseEnv(readFileSync(new URL('../.env', import.meta.url), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }

  for (const key of keys) {
    if (values[key] !== undefined) process.env[key] ??= values[key];
  }
}
