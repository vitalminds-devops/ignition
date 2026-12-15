/**
 * The last copy of what the offline driver forms need (AC-42.6), per user. Its own
 * database, so the outbox database never needs an upgrade while entries are queued.
 */
const DB_NAME = 'ignition-context';
const DB_VERSION = 1;
const COPIES = 'copies';

let database: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(COPIES))
        request.result.createObjectStore(COPIES);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      database = null;
      reject(request.error ?? new Error('The saved copy could not be opened.'));
    };
  });
  return database;
}

function keyOf(userId: string, name: string): string {
  return userId + ':' + name;
}

async function run<T>(
  mode: IDBTransactionMode,
  change: (copies: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const transaction = (await openDatabase()).transaction(COPIES, mode);
  const request = change(transaction.objectStore(COPIES));
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    const fail = () =>
      reject(transaction.error ?? new Error('The saved copy failed.'));
    transaction.onerror = fail;
    transaction.onabort = fail;
  });
  return request?.result;
}

export async function readOfflineCopy<T>(
  userId: string,
  name: string,
): Promise<T | undefined> {
  return (await run('readonly', (copies) =>
    copies.get(keyOf(userId, name)),
  )) as T | undefined;
}

export async function saveOfflineCopy(
  userId: string,
  name: string,
  value: unknown,
): Promise<void> {
  await run('readwrite', (copies) => copies.put(value, keyOf(userId, name)));
}

/** Sign out: the next person on this phone must not see this user's data. */
export async function clearOfflineCopies(userId: string): Promise<void> {
  const prefix = keyOf(userId, '');
  await run('readwrite', (copies) =>
    copies.delete(IDBKeyRange.bound(prefix, prefix + '￿')),
  );
}
