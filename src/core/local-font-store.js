/**
 * SillyTavern 伴侣 (st-mate) · 本地自定义字体 IndexedDB 持久化仓库
 * 仅在当前设备浏览器 / TauriTavern 本地保存用户导入的 .ttf / .otf / .woff2 / .woff 字体二进制，
 * 绝不写入 extension_settings（0 膨胀 settings.json），离线秒载、零跨域、零服务端依赖。
 */

const DB_NAME = 'stm_local_fonts_v1';
const STORE_NAME = 'fonts';
const READER_FONT_KEY = 'reader_custom_font';
export const MAX_LOCAL_FONT_BYTES = 45 * 1024 * 1024; // 45 MB 上限（足够容纳几乎全部中文字库）

let memFallbackRecord = null;

function openFontDb() {
  const idb = globalThis.indexedDB;
  if (!idb || typeof idb.open !== 'function') {
    return Promise.resolve(null);
  }
  return new Promise(resolve => {
    try {
      const req = idb.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLocalFontFile(file) {
  if (!file || typeof file !== 'object') {
    throw new Error('未选择有效的字体文件');
  }
  const size = Number(file.size || 0);
  if (size <= 0) {
    throw new Error('字体文件内容为空');
  }
  if (size > MAX_LOCAL_FONT_BYTES) {
    throw new Error('字体文件超过 45MB 上限，建议使用压缩率更高的 .woff2 或 .ttf 字体');
  }

  const name = String(file.name || 'custom-font.ttf').trim().slice(0, 120) || 'custom-font.ttf';
  const type = String(file.type || '').trim();
  const record = {
    blob: file,
    name,
    type,
    size,
    updatedAt: Date.now(),
  };

  memFallbackRecord = record;

  const db = await openFontDb();
  if (!db) {
    return { name, size, persisted: false };
  }

  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record, READER_FONT_KEY);
      tx.oncomplete = () => {
        db.close?.();
        resolve({ name, size, persisted: true });
      };
      tx.onerror = () => {
        db.close?.();
        resolve({ name, size, persisted: false });
      };
    } catch {
      db.close?.();
      resolve({ name, size, persisted: false });
    }
  });
}

export async function loadLocalFontFile() {
  const db = await openFontDb();
  if (!db) {
    return memFallbackRecord;
  }
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(READER_FONT_KEY);
      req.onsuccess = () => {
        const rec = req.result || memFallbackRecord || null;
        if (rec) memFallbackRecord = rec;
        db.close?.();
        resolve(rec);
      };
      req.onerror = () => {
        db.close?.();
        resolve(memFallbackRecord || null);
      };
    } catch {
      db.close?.();
      resolve(memFallbackRecord || null);
    }
  });
}

export async function clearLocalFontFile() {
  memFallbackRecord = null;
  const db = await openFontDb();
  if (!db) return true;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(READER_FONT_KEY);
      tx.oncomplete = () => {
        db.close?.();
        resolve(true);
      };
      tx.onerror = () => {
        db.close?.();
        resolve(false);
      };
    } catch {
      db.close?.();
      resolve(false);
    }
  });
}
