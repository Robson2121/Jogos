const DB_NAME = 'vektor_native_roms_db';
const STORE_NAME = 'rom_files';
const DB_VERSION = 1;
const MAX_CACHED_ROM_BYTES = 128 * 1024 * 1024; // 128 MB cap for IndexedDB browser playback

interface StoredRomEntry {
  gameId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: string;
  blob: Blob;
}

function openRomDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'gameId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function putStoredRomFile(gameId: string, file: File): Promise<boolean> {
  if (!file || file.size === 0 || file.size > MAX_CACHED_ROM_BYTES) {
    return false;
  }
  const db = await openRomDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const entry: StoredRomEntry = {
      gameId,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      updatedAt: new Date().toISOString(),
      blob: file,
    };
    store.put(entry);
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function getStoredRomFile(gameId: string): Promise<File | null> {
  try {
    const db = await openRomDatabase();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(gameId);
      req.onsuccess = () => {
        const result = req.result as StoredRomEntry | undefined;
        db.close();
        if (!result || !result.blob) {
          resolve(null);
          return;
        }
        const file = new File([result.blob], result.fileName, {
          type: result.mimeType || 'application/octet-stream',
        });
        resolve(file);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function deleteStoredRomFile(gameId: string): Promise<void> {
  try {
    const db = await openRomDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(gameId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore storage cleanup errors
  }
}
