import { DemoBackend, DemoQuoteSnapshot, DemoRequest, DemoResponse } from "./demo-backend";

const STORE = "quotes";
const KEY = "state";

export class DemoQuoteStorage {
  private database?: Promise<IDBDatabase | null>;

  async handle(backend: DemoBackend, request: DemoRequest): Promise<DemoResponse> {
    const database = await (this.database ??= this.open());
    if (!database) return backend.handle(request);
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, "readwrite");
      const store = transaction.objectStore(STORE);
      const read = store.get(KEY);
      let response: DemoResponse | undefined;
      read.onsuccess = () => {
        try {
          const snapshot = read.result as DemoQuoteSnapshot | undefined;
          if (snapshot) backend.restoreQuoteSnapshot(snapshot);
          response = backend.handle(request);
          const updated = backend.quoteSnapshot();
          if (updated) store.put(updated, KEY);
        } catch (error) {
          reject(error);
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(response ?? backend.handle(request));
      transaction.onabort = () => resolve(response ?? backend.handle(request));
    });
  }

  private open(): Promise<IDBDatabase | null> {
    return new Promise(resolve => {
      if (typeof indexedDB === "undefined") {
        resolve(null);
        return;
      }
      let request: IDBOpenDBRequest;
      try {
        request = indexedDB.open("suaoficina-demo-quotes", 1);
      } catch {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
  }
}
