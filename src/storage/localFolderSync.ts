import type { MachineProfile } from '../core/ir';
import type { SavedJob, ShopSetupMeta, ToolRecord } from './db';

export type StorageMode = 'browser' | 'folder';

interface FileWritableLike {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

interface FileHandleLike {
  getFile: () => Promise<File>;
  createWritable: () => Promise<FileWritableLike>;
}

export interface DirHandleLike {
  name: string;
  queryPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<FileHandleLike>;
}

interface WindowWithDirPicker extends Window {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<DirHandleLike>;
}

export interface FolderSyncBundle {
  tools: ToolRecord[];
  machines: MachineProfile[];
  jobs: SavedJob[];
  setupMeta: ShopSetupMeta;
}

export interface FolderReadResult {
  data: Partial<FolderSyncBundle>;
  warnings: string[];
  hadFiles: boolean;
}

const HANDLE_DB = 'cnc-folder-handle-db';
const HANDLE_STORE = 'handles';
const HANDLE_KEY = 'shop-root-dir';
const MODE_KEY = 'shopgcode-storage-mode';
const CHOSEN_KEY = 'shopgcode-storage-chosen';

export function isLocalFolderSupported(): boolean {
  return typeof (window as WindowWithDirPicker).showDirectoryPicker === 'function';
}

export function getSavedStorageMode(): StorageMode {
  return localStorage.getItem(MODE_KEY) === 'folder' ? 'folder' : 'browser';
}

export function setSavedStorageMode(mode: StorageMode): void {
  localStorage.setItem(MODE_KEY, mode);
  localStorage.setItem(CHOSEN_KEY, '1');
}

export function hasChosenStorageMode(): boolean {
  return localStorage.getItem(CHOSEN_KEY) === '1';
}

// Persist FileSystemDirectoryHandle inside a dedicated IndexedDB store
function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(HANDLE_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(HANDLE_STORE)) {
        req.result.createObjectStore(HANDLE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDirectoryHandle(handle: DirHandleLike): Promise<void> {
  const db = await openHandleDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HANDLE_STORE, 'readwrite');
    tx.objectStore(HANDLE_STORE).put(handle, HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadDirectoryHandle(): Promise<DirHandleLike | null> {
  try {
    const db = await openHandleDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, 'readonly');
      const req = tx.objectStore(HANDLE_STORE).get(HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as DirHandleLike | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearDirectoryHandle(): Promise<void> {
  const db = await openHandleDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HANDLE_STORE, 'readwrite');
    tx.objectStore(HANDLE_STORE).delete(HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function pickLocalFolder(): Promise<DirHandleLike> {
  const win = window as WindowWithDirPicker;
  if (!win.showDirectoryPicker) {
    throw new Error('Direct Local Folder requires Chrome or Edge on desktop.');
  }
  const handle = await win.showDirectoryPicker({ mode: 'readwrite' });
  await saveDirectoryHandle(handle);
  setSavedStorageMode('folder');
  return handle;
}

export async function checkFolderPermission(
  handle: DirHandleLike,
  requestIfNeeded: boolean
): Promise<'granted' | 'prompt' | 'denied'> {
  if (!handle.queryPermission) return 'granted';
  const cur = await handle.queryPermission({ mode: 'readwrite' });
  if (cur === 'granted') return 'granted';
  if (requestIfNeeded && handle.requestPermission) {
    return await handle.requestPermission({ mode: 'readwrite' });
  }
  return cur;
}

// --- SCHEMA VALIDATORS FOR CORRUPTED FILE RESILIENCE ---
const isValidTools = (d: unknown): d is ToolRecord[] =>
  Array.isArray(d) && d.every((x) => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.diameter === 'number');

const isValidMachines = (d: unknown): d is MachineProfile[] =>
  Array.isArray(d) && d.every((x) => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.controller === 'string');

const isValidJobs = (d: unknown): d is SavedJob[] =>
  Array.isArray(d) && d.every((x) => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.opType === 'string');

const isValidMeta = (d: unknown): d is ShopSetupMeta =>
  Boolean(d && typeof d === 'object' && (d as ShopSetupMeta).id === 'setup-meta' && typeof (d as ShopSetupMeta).companyName === 'string');

async function readFileText(dir: DirHandleLike, name: string): Promise<string | null> {
  try {
    const fh = await dir.getFileHandle(name, { create: false });
    const file = await fh.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

async function writeFileText(dir: DirHandleLike, name: string, content: string): Promise<void> {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(content);
  await w.close();
}

// Atomic-style safe write: backs up previous valid file to .bak before overwriting
async function writeResilientJson(dir: DirHandleLike, filename: string, payload: unknown): Promise<void> {
  const nextJson = JSON.stringify(payload, null, 2);
  const prevRaw = await readFileText(dir, filename);
  if (prevRaw && prevRaw.trim().length > 0) {
    try {
      JSON.parse(prevRaw);
      await writeFileText(dir, `${filename}.bak`, prevRaw);
    } catch {
      // Do not overwrite good .bak with a corrupted primary file
    }
  }
  await writeFileText(dir, filename, nextJson);
}

// Resilient read: validates JSON + schema, quarantines corrupted files, recovers from .bak
async function readResilientJson<T>(
  dir: DirHandleLike,
  filename: string,
  validate: (d: unknown) => d is T,
  warnings: string[]
): Promise<{ value?: T; existed: boolean }> {
  const raw = await readFileText(dir, filename);
  if (raw === null) return { existed: false };

  try {
    const parsed = JSON.parse(raw);
    if (validate(parsed)) return { value: parsed, existed: true };
    throw new Error('Schema validation failed');
  } catch {
    // Quarantine corrupted file so user never loses raw text
    const quarantineName = `${filename}.corrupt-${Date.now()}`;
    try {
      await writeFileText(dir, quarantineName, raw);
    } catch {
      // ignore quarantine write failure
    }

    // Attempt recovery from .bak
    const bakRaw = await readFileText(dir, `${filename}.bak`);
    if (bakRaw !== null) {
      try {
        const bakParsed = JSON.parse(bakRaw);
        if (validate(bakParsed)) {
          await writeFileText(dir, filename, bakRaw);
          warnings.push(`Recovered corrupted ${filename} from .bak backup (bad file saved as ${quarantineName}).`);
          return { value: bakParsed, existed: true };
        }
      } catch {
        // .bak also invalid
      }
    }

    warnings.push(`Corrupted ${filename} was quarantined as ${quarantineName}; using local browser cache instead.`);
    return { existed: true };
  }
}

export async function readAllFromFolder(dir: DirHandleLike): Promise<FolderReadResult> {
  const warnings: string[] = [];
  const data: Partial<FolderSyncBundle> = {};
  let hadFiles = false;

  const tRes = await readResilientJson(dir, 'shopgcode-tools.json', isValidTools, warnings);
  if (tRes.existed) hadFiles = true;
  if (tRes.value) data.tools = tRes.value;

  const mRes = await readResilientJson(dir, 'shopgcode-machines.json', isValidMachines, warnings);
  if (mRes.existed) hadFiles = true;
  if (mRes.value) data.machines = mRes.value;

  const jRes = await readResilientJson(dir, 'shopgcode-jobs.json', isValidJobs, warnings);
  if (jRes.existed) hadFiles = true;
  if (jRes.value) data.jobs = jRes.value;

  const metaRes = await readResilientJson(dir, 'shopgcode-meta.json', isValidMeta, warnings);
  if (metaRes.existed) hadFiles = true;
  if (metaRes.value) data.setupMeta = metaRes.value;

  return { data, warnings, hadFiles };
}

export async function writeAllToFolder(dir: DirHandleLike, bundle: FolderSyncBundle): Promise<void> {
  await writeResilientJson(dir, 'shopgcode-tools.json', bundle.tools);
  await writeResilientJson(dir, 'shopgcode-machines.json', bundle.machines);
  await writeResilientJson(dir, 'shopgcode-jobs.json', bundle.jobs);
  await writeResilientJson(dir, 'shopgcode-meta.json', bundle.setupMeta);
}