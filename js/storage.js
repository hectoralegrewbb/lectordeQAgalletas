// IndexedDB: fotos del dataset y modelos cargados desde el dispositivo.
const dbName = 'lectorQaGalletas';
const dbVersion = 1;
let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, dbVersion);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('photos', { keyPath: 'id', autoIncrement: true });
        db.createObjectStore('models', { keyPath: 'product' });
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
