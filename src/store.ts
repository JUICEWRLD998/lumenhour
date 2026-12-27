/** A small key and value store in IndexedDB, which can hold keys that JavaScript may not read. */
const open = () => new Promise<IDBDatabase>((done, fail) => {
  const request = indexedDB.open("lumenhour", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("kv");
  request.onsuccess = () => done(request.result);
  request.onerror = () => fail(request.error);
});

async function run<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((done, fail) => {
      const change = db.transaction("kv", mode);
      const request = act(change.objectStore("kv"));
      // Only a completed transaction is really stored. A request alone can still be undone by a crash.
      change.oncomplete = () => done(request.result);
      change.onabort = change.onerror = () => fail(change.error);
    });
  } finally {
    db.close();
  }
}

export const load = <T>(key: string) => run<T | undefined>("readonly", (s) => s.get(key));
export const save = (key: string, value: unknown) => run("readwrite", (s) => s.put(value, key));

/** Links of the plans this browser made as a seller, the newest first. */
export const myPlans = async () => (await load<string[]>("plans")) ?? [];
