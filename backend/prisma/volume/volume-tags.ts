/** Prefixes that mark every load-test row, so the wipe deletes only those rows. */
export const LOAD_TAGS = {
  username: 'load.',
  plate: 'LOAD ',
  license: 'LOADTEST-',
  name: 'Load test ',
  storageKey: 'load-test/',
} as const;

/**
 * Checks the database name in the URL matches the one the dev typed, so a wrong
 * URL can't seed or wipe another database by accident.
 */
export function assertTargetDatabase(
  url: string,
  confirmed: string | undefined,
): void {
  const name = new URL(url).pathname.slice(1);
  if (!confirmed || confirmed !== name)
    throw new Error(
      `Pass --database ${name || '<name>'} to confirm the target database.`,
    );
}
