// IndexedDB: fotos del dataset, modelos cargados desde el dispositivo y registro de lotes.
const dbName = 'lectorQaGalletas';
const dbVersion = 3;
let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, dbVersion);
      request.onupgradeneeded = () => {
        const db = request.result;
        const existing = db.objectStoreNames;
        if (!existing.contains('photos')) db.createObjectStore('photos', { keyPath: 'id', autoIncrement: true });
        if (!existing.contains('models')) db.createObjectStore('models', { keyPath: 'product' });
        if (!existing.contains('records')) db.createObjectStore('records', { keyPath: 'id', autoIncrement: true });
        if (!existing.contains('captures')) db.createObjectStore('captures', { keyPath: 'id', autoIncrement: true });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

async function run(storeName, mode, action) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = action(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onerror = () => reject(tx.error);
  });
}

export const photoStore = {
  add: (photo) => run('photos', 'readwrite', (store) => store.add({ ...photo, createdAt: Date.now() })),
  getAll: () => run('photos', 'readonly', (store) => store.getAll()),
  remove: (id) => run('photos', 'readwrite', (store) => store.delete(id)),
  clear: () => run('photos', 'readwrite', (store) => store.clear())
};

export const modelStore = {
  save: (product, files) => run('models', 'readwrite', (store) => store.put({ product, files })),
  get: (product) => run('models', 'readonly', (store) => store.get(product)),
  remove: (product) => run('models', 'readwrite', (store) => store.delete(product))
};

export const recordStore = {
  add: (record) => run('records', 'readwrite', (store) => store.add({ ...record, createdAt: Date.now() })),
  getAll: () => run('records', 'readonly', (store) => store.getAll()),
  remove: (id) => run('records', 'readwrite', (store) => store.delete(id)),
  clear: () => run('records', 'readwrite', (store) => store.clear())
};

export const captureStore = {
  add: (capture) => run('captures', 'readwrite', (store) => store.add({ ...capture, createdAt: Date.now() })),
  getAll: () => run('captures', 'readonly', (store) => store.getAll()),
  clear: () => run('captures', 'readwrite', (store) => store.clear())
};
