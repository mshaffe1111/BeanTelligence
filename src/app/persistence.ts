export interface PersistenceHealth {
  readonly localStorageAvailable: boolean;
  readonly indexedDbAvailable: boolean;
  readonly fileSystemAccessAvailable: boolean;
  readonly lastSavedAt: string | null;
  readonly snapshotCount: number;
  readonly sandboxed?: boolean;
}

export interface StoredSnapshotMeta {
  readonly id: string;
  readonly label: string;
  readonly createdAt: string;
  readonly byteLength: number;
}

interface StoredSnapshotRecord extends StoredSnapshotMeta {
  readonly payload: string;
}

export interface FilePickResult {
  readonly name: string;
  readonly content: string;
  readonly source: "fs-access" | "input-fallback";
}

export interface PersistenceAdapter {
  isSandboxed(): boolean;
  probeHealth(): Promise<PersistenceHealth>;
  loadRawState(key?: string): string | null;
  saveRawState(raw: string, key?: string): boolean;
  writeSafetySnapshot(label: string, payload: string): Promise<StoredSnapshotMeta | null>;
  listSafetySnapshots(): Promise<StoredSnapshotMeta[]>;
  readSafetySnapshot(id: string): Promise<string | null>;
  openTextFile(acceptExtensions?: readonly string[]): Promise<FilePickResult | null>;
  downloadTextFile(filename: string, content: string, mimeType?: string): boolean;
  saveTextFile(
    filename: string,
    content: string,
    mimeType?: string,
  ): Promise<"fs-access" | "download-fallback" | "cancelled">;
}

interface FileSystemFileHandleLike {
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}

interface FileSystemAccessWindow extends Window {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandleLike[]>;
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandleLike>;
}

const DEFAULT_STORAGE_KEY = "beantelligence:state:v2";
const QA_SANDBOX_STORAGE_KEY = "beantelligence:qa-sandbox:v6";
const DEFAULT_DB_NAME = "beantelligence-vault-v1";
const SNAPSHOT_STORE = "snapshots";

/**
 * Detects isolated QA/sandbox mode (`?qa=1` or `?sandbox=1`).
 * When active, ALL persistence stays strictly in ephemeral memory so automated
 * browser tests never pollute the User's real localStorage or IndexedDB vault.
 */
export function isQaSandboxSearch(
  search: string = globalThis.window?.location?.search ?? "",
  hash: string = globalThis.window?.location?.hash ?? "",
): boolean {
  const checkParams = (raw: string): boolean => {
    if (!raw) return false;
    try {
      const params = new URLSearchParams(raw);
      return params.get("qa") === "1" || params.get("sandbox") === "1";
    } catch {
      return false;
    }
  };
  if (checkParams(search)) return true;
  const hashQueryIdx = hash.indexOf("?");
  if (hashQueryIdx >= 0 && checkParams(hash.slice(hashQueryIdx))) return true;
  return false;
}

function checkLocalStorage(): boolean {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return false;
    const probeKey = "__bt_probe__";
    storage.setItem(probeKey, "1");
    storage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

function checkIndexedDb(): boolean {
  return typeof globalThis.indexedDB !== "undefined" && globalThis.indexedDB !== null;
}

function checkFileSystemAccess(): boolean {
  const win = globalThis.window as FileSystemAccessWindow | undefined;
  return Boolean(
    win && typeof win.showOpenFilePicker === "function" && typeof win.showSaveFilePicker === "function",
  );
}

function openSnapshotDb(dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
  });
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * Triggers a synchronous browser Blob file download inside the active user gesture.
 * Appends `<a download="...">` to `document.body`, clicks synchronously, and cleans up
 * the anchor + revokes the ObjectURL after 1000ms (never at t=0ms before Chromium starts download).
 */
function triggerBrowserBlobDownload(
  filename: string,
  content: string,
  mimeType = "application/json;charset=utf-8",
): boolean {
  const win = globalThis.window;
  if (!win || !win.document?.body) return false;
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return false;
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = win.document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    link.style.display = "none";
    win.document.body.appendChild(link);
    link.click();
    win.setTimeout(() => {
      link.remove();
      if (typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(url);
      }
    }, 1000);
    return true;
  } catch {
    return false;
  }
}

function checkSessionStorage(): boolean {
  try {
    const storage = globalThis.sessionStorage;
    if (!storage) return false;
    const probeKey = "__bt_qa_probe__";
    storage.setItem(probeKey, "1");
    storage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

function toQaSandboxKey(key: string): string {
  if (key === "beantelligence:workspace:v6" || key === DEFAULT_STORAGE_KEY) {
    return QA_SANDBOX_STORAGE_KEY;
  }
  return `beantelligence:qa-sandbox:${key}`;
}

function createQaSandboxPersistence(defaultKey: string, maxSnapshots: number): PersistenceAdapter {
  const memKv = new Map<string, string>();
  const memSnapshots: StoredSnapshotRecord[] = [];
  let lastSavedAt: string | null = null;

  return {
    isSandboxed(): boolean {
      return true;
    },
    async probeHealth(): Promise<PersistenceHealth> {
      return {
        localStorageAvailable: checkSessionStorage(),
        indexedDbAvailable: false,
        fileSystemAccessAvailable: false,
        lastSavedAt,
        snapshotCount: memSnapshots.length,
        sandboxed: true,
      };
    },
    loadRawState(key = defaultKey): string | null {
      const qaKey = toQaSandboxKey(key);
      if (checkSessionStorage()) {
        try {
          const fromSession = globalThis.sessionStorage.getItem(qaKey);
          if (fromSession !== null) return fromSession;
        } catch {
          // Fall back to ephemeral in-memory map
        }
      }
      return memKv.get(qaKey) ?? null;
    },
    saveRawState(raw: string, key = defaultKey): boolean {
      const qaKey = toQaSandboxKey(key);
      memKv.set(qaKey, raw);
      if (checkSessionStorage()) {
        try {
          globalThis.sessionStorage.setItem(qaKey, raw);
        } catch {
          // Keep in-memory copy when sessionStorage quota is tight
        }
      }
      lastSavedAt = new Date().toISOString();
      return true;
    },
    async writeSafetySnapshot(label: string, payload: string): Promise<StoredSnapshotMeta | null> {
      const createdAt = new Date().toISOString();
      const id = `qa_snap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const record: StoredSnapshotRecord = {
        id,
        label,
        createdAt,
        byteLength: new TextEncoder().encode(payload).byteLength,
        payload,
      };
      memSnapshots.unshift(record);
      if (memSnapshots.length > maxSnapshots) {
        memSnapshots.length = maxSnapshots;
      }
      lastSavedAt = createdAt;
      return { id: record.id, label: record.label, createdAt: record.createdAt, byteLength: record.byteLength };
    },
    async listSafetySnapshots(): Promise<StoredSnapshotMeta[]> {
      return memSnapshots.map(({ id, label, createdAt, byteLength }) => ({
        id,
        label,
        createdAt,
        byteLength,
      }));
    },
    async readSafetySnapshot(id: string): Promise<string | null> {
      return memSnapshots.find((s) => s.id === id)?.payload ?? null;
    },
    async openTextFile(acceptExtensions: readonly string[] = [".json", ".csv", ".txt"]): Promise<FilePickResult | null> {
      const win = globalThis.window;
      if (!win) return null;
      return new Promise<FilePickResult | null>((resolve) => {
        const input = win.document.createElement("input");
        input.type = "file";
        input.accept = acceptExtensions.join(",");
        input.style.display = "none";
        let settled = false;
        const finish = (result: FilePickResult | null): void => {
          if (settled) return;
          settled = true;
          input.remove();
          resolve(result);
        };
        input.addEventListener("change", () => {
          const file = input.files?.[0];
          if (!file) {
            finish(null);
            return;
          }
          void file
            .text()
            .then((content) => finish({ name: file.name, content, source: "input-fallback" }))
            .catch(() => finish(null));
        });
        input.addEventListener("cancel", () => finish(null));
        win.document.body.appendChild(input);
        input.click();
      });
    },
    downloadTextFile(
      filename: string,
      content: string,
      mimeType = "application/json;charset=utf-8",
    ): boolean {
      const ok = triggerBrowserBlobDownload(filename, content, mimeType);
      if (ok) {
        lastSavedAt = new Date().toISOString();
      }
      return ok;
    },
    async saveTextFile(
      filename: string,
      content: string,
      mimeType = "application/json;charset=utf-8",
    ): Promise<"fs-access" | "download-fallback" | "cancelled"> {
      const ok = triggerBrowserBlobDownload(filename, content, mimeType);
      if (!ok) return "cancelled";
      lastSavedAt = new Date().toISOString();
      return "download-fallback";
    },
  };
}

export function createLocalPersistence(options?: {
  storageKey?: string;
  dbName?: string;
  maxSnapshots?: number;
  sandbox?: boolean;
}): PersistenceAdapter {
  const defaultKey = options?.storageKey ?? DEFAULT_STORAGE_KEY;
  const dbName = options?.dbName ?? DEFAULT_DB_NAME;
  const maxSnapshots = options?.maxSnapshots ?? 12;

  if (options?.sandbox ?? isQaSandboxSearch()) {
    return createQaSandboxPersistence(defaultKey, maxSnapshots);
  }

  let lastSavedAt: string | null = null;

  const listSafetySnapshots = async (): Promise<StoredSnapshotMeta[]> => {
    if (!checkIndexedDb()) return [];
    let db: IDBDatabase | null = null;
    try {
      db = await openSnapshotDb(dbName);
      const records = await new Promise<StoredSnapshotRecord[]>((resolve, reject) => {
        const tx = db!.transaction(SNAPSHOT_STORE, "readonly");
        const req = tx.objectStore(SNAPSHOT_STORE).getAll();
        req.onsuccess = () => resolve((req.result as StoredSnapshotRecord[]) ?? []);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB getAll failed"));
      });
      return records
        .map(({ id, label, createdAt, byteLength }) => ({ id, label, createdAt, byteLength }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch {
      return [];
    } finally {
      db?.close();
    }
  };

  const writeSafetySnapshot = async (label: string, payload: string): Promise<StoredSnapshotMeta | null> => {
    if (!checkIndexedDb()) return null;
    let db: IDBDatabase | null = null;
    try {
      db = await openSnapshotDb(dbName);
      const createdAt = new Date().toISOString();
      const id = `snap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const record: StoredSnapshotRecord = {
        id,
        label,
        createdAt,
        byteLength: new TextEncoder().encode(payload).byteLength,
        payload,
      };

      await new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(SNAPSHOT_STORE, "readwrite");
        tx.objectStore(SNAPSHOT_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
      });

      const all = await listSafetySnapshots();
      if (all.length > maxSnapshots) {
        const stale = all.slice(maxSnapshots);
        await new Promise<void>((resolve, reject) => {
          const tx = db!.transaction(SNAPSHOT_STORE, "readwrite");
          const store = tx.objectStore(SNAPSHOT_STORE);
          for (const item of stale) {
            store.delete(item.id);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error("IndexedDB prune failed"));
        });
      }

      lastSavedAt = createdAt;
      return { id: record.id, label: record.label, createdAt: record.createdAt, byteLength: record.byteLength };
    } catch {
      return null;
    } finally {
      db?.close();
    }
  };

  const readSafetySnapshot = async (id: string): Promise<string | null> => {
    if (!checkIndexedDb()) return null;
    let db: IDBDatabase | null = null;
    try {
      db = await openSnapshotDb(dbName);
      const record = await new Promise<StoredSnapshotRecord | undefined>((resolve, reject) => {
        const tx = db!.transaction(SNAPSHOT_STORE, "readonly");
        const req = tx.objectStore(SNAPSHOT_STORE).get(id);
        req.onsuccess = () => resolve(req.result as StoredSnapshotRecord | undefined);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB read failed"));
      });
      return record?.payload ?? null;
    } catch {
      return null;
    } finally {
      db?.close();
    }
  };

  const openTextFile = async (
    acceptExtensions: readonly string[] = [".json", ".csv", ".txt"],
  ): Promise<FilePickResult | null> => {
    const win = globalThis.window as FileSystemAccessWindow | undefined;
    if (!win) return null;

    if (typeof win.showOpenFilePicker === "function") {
      try {
        const handles = await win.showOpenFilePicker({
          multiple: false,
          types: [
            {
              description: "BeanTelligence Coffee Files",
              accept: {
                "application/json": [".json"],
                "text/csv": [".csv"],
                "text/plain": [...acceptExtensions],
              },
            },
          ],
        });
        const handle = handles[0];
        if (!handle) return null;
        const file = await handle.getFile();
        return {
          name: file.name,
          content: await file.text(),
          source: "fs-access",
        };
      } catch (error) {
        if (isAbortError(error)) return null;
      }
    }

    return new Promise<FilePickResult | null>((resolve) => {
      const input = win.document.createElement("input");
      input.type = "file";
      input.accept = acceptExtensions.join(",");
      input.style.display = "none";
      let settled = false;

      const finish = (result: FilePickResult | null): void => {
        if (settled) return;
        settled = true;
        input.remove();
        resolve(result);
      };

      input.addEventListener("change", () => {
        const file = input.files?.[0];
        if (!file) {
          finish(null);
          return;
        }
        void file
          .text()
          .then((content) => finish({ name: file.name, content, source: "input-fallback" }))
          .catch(() => finish(null));
      });
      input.addEventListener("cancel", () => finish(null));
      win.document.body.appendChild(input);
      input.click();
    });
  };

  const saveTextFile = async (
    filename: string,
    content: string,
    mimeType = "application/json;charset=utf-8",
  ): Promise<"fs-access" | "download-fallback" | "cancelled"> => {
    const win = globalThis.window as FileSystemAccessWindow | undefined;
    if (!win) return "cancelled";

    if (typeof win.showSaveFilePicker === "function") {
      try {
        const ext = filename.includes(".") ? `.${filename.split(".").pop()}` : ".json";
        const handle = await win.showSaveFilePicker({
          suggestedName: filename,
          types: [
            {
              description: "BeanTelligence Export",
              accept: { [mimeType.split(";")[0] ?? "text/plain"]: [ext] },
            },
          ],
        });
        const writable = await handle.createWritable();
        await writable.write(content);
        await writable.close();
        lastSavedAt = new Date().toISOString();
        return "fs-access";
      } catch (error) {
        if (isAbortError(error)) return "cancelled";
      }
    }

    const ok = triggerBrowserBlobDownload(filename, content, mimeType);
    if (!ok) return "cancelled";
    lastSavedAt = new Date().toISOString();
    return "download-fallback";
  };

  const downloadTextFile = (
    filename: string,
    content: string,
    mimeType = "application/json;charset=utf-8",
  ): boolean => {
    const ok = triggerBrowserBlobDownload(filename, content, mimeType);
    if (ok) {
      lastSavedAt = new Date().toISOString();
    }
    return ok;
  };

  return {
    isSandboxed(): boolean {
      return false;
    },
    async probeHealth(): Promise<PersistenceHealth> {
      const snapshots = await listSafetySnapshots();
      return {
        localStorageAvailable: checkLocalStorage(),
        indexedDbAvailable: checkIndexedDb(),
        fileSystemAccessAvailable: checkFileSystemAccess(),
        lastSavedAt,
        snapshotCount: snapshots.length,
        sandboxed: false,
      };
    },
    loadRawState(key = defaultKey): string | null {
      if (!checkLocalStorage()) return null;
      try {
        return globalThis.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    saveRawState(raw: string, key = defaultKey): boolean {
      if (!checkLocalStorage()) return false;
      try {
        globalThis.localStorage.setItem(key, raw);
        lastSavedAt = new Date().toISOString();
        return true;
      } catch {
        return false;
      }
    },
    writeSafetySnapshot,
    listSafetySnapshots,
    readSafetySnapshot,
    openTextFile,
    downloadTextFile,
    saveTextFile,
  };
}
