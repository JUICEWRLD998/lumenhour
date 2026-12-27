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
      const request = act(db.transaction("kv", mode).objectStore("kv"));
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error);
    });
  } finally {
    db.close();
  }
}

export const load = <T>(key: string) => run<T | undefined>("readonly", (s) => s.get(key));
export const save = (key: string, value: unknown) => run("readwrite", (s) => s.put(value, key));

/** Houses opened in this browser, with the test accounts that opened them. */
export interface MyHouse {
  id: number;
  seller: string;
  payer: string;
  opened: number;
}
export const myHouses = async () => (await load<MyHouse[]>("houses")) ?? [];
