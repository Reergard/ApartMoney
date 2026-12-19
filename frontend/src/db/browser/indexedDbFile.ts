/*
 * Файл базы в IndexedDB браузера. Только для разработки: данные не шифруются.
 */

const DB_NAME = 'apartmoney';
const STORE = 'files';

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function withStore<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openStore().then(
    (idb) =>
      new Promise<T>((resolve, reject) => {
        const tx = idb.transaction(STORE, mode);
        const request = action(tx.objectStore(STORE));
        tx.oncomplete = () => {
          idb.close();
          resolve(request.result);
        };
        tx.onerror = () => {
          idb.close();
          reject(tx.error);
        };
      }),
  );
}

export async function loadFile(key: string): Promise<Uint8Array | null> {
  const value = await withStore<unknown>('readonly', (store) => store.get(key));
  return value instanceof Uint8Array ? value : null;
}

export function saveFile(key: string, bytes: Uint8Array): Promise<void> {
  return withStore('readwrite', (store) => store.put(bytes, key)).then(() => undefined);
}

export function deleteFile(key: string): Promise<void> {
  return withStore('readwrite', (store) => store.delete(key)).then(() => undefined);
}
