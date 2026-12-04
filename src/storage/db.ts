import { DEFAULT_MACHINES, type MachineProfile } from '../core/ir';

export type ToolCategory =
  | 'endmill'
  | 'facemill'
  | 'drill'
  | 'tap'
  | 'threadmill'
  | 'chamfer'
  | 'lathe-od'
  | 'lathe-id'
  | 'lathe-groove'
  | 'lathe-thread';

export interface ToolRecord {
  id: string;
  toolNumber: number;
  name: string;
  category: ToolCategory;
  diameter: number;
  flutes: number;
  defaultRpm: number;
  defaultFeedXY: number;
  defaultFeedPlunge: number;
  // Mill-specific specs
  cornerRadius?: number;
  fluteLength?: number;
  leadAngle?: number;
  pointAngle?: number;
  tpiOrPitch?: number;
  tapType?: 'cut' | 'form';
  threadMillForm?: 'single' | 'multiform';
  tipDiameter?: number;
  includedAngle?: number;
  // Lathe-specific specs
  insertShape?: string;          // e.g., CNMG 80°, DNMG 55°, VNMG 35°
  hand?: 'RH' | 'LH' | 'neutral';
  minBoreDia?: number;           // ID Boring Bar minimum bore diameter
  maxReach?: number;             // ID Boring Bar overhang / Groove max depth
  maxRpmClamp?: number;          // G50 max RPM clamp for G96 CSS
  peckQ?: number;                // Groove / Cutoff default peck Q
  threadAngle?: number;          // 60° UN/Metric, 55° Whitworth, 29° ACME
  threadSide?: 'OD' | 'ID';      // Thread insert orientation
}

export interface SavedJob {
  id: string;
  name: string;
  opType: string;
  params: Record<string, unknown>;
  updatedAt: number;
}

export interface ShopSetupMeta {
  id: 'setup-meta';
  companyName: string;
  programmerName: string;
  logoDataUrl: string;
}

export interface FullShopBackup {
  version: number;
  exportedAt: string;
  tools: ToolRecord[];
  machines: MachineProfile[];
  jobs: SavedJob[];
  setupMeta: ShopSetupMeta;
}

const DB_NAME = 'cnc-conversational-db';
const DB_VERSION = 2;

export const DEFAULT_SETUP_META: ShopSetupMeta = {
  id: 'setup-meta',
  companyName: '',
  programmerName: '',
  logoDataUrl: '',
};

export const STARTER_TOOLS: ToolRecord[] = [
  { id: 't1', toolNumber: 1, name: '2.0" 45° Face Mill', category: 'facemill', diameter: 2.0, flutes: 5, leadAngle: 45, defaultRpm: 1800, defaultFeedXY: 28, defaultFeedPlunge: 10 },
  { id: 't2', toolNumber: 2, name: '1/2" 4FL Flat Endmill', category: 'endmill', diameter: 0.5, flutes: 4, cornerRadius: 0, fluteLength: 1.25, defaultRpm: 3800, defaultFeedXY: 30, defaultFeedPlunge: 8 },
  { id: 't3', toolNumber: 3, name: '1/4" 3FL Flat Endmill', category: 'endmill', diameter: 0.25, flutes: 3, cornerRadius: 0, fluteLength: 0.75, defaultRpm: 6000, defaultFeedXY: 24, defaultFeedPlunge: 6 },
  { id: 't4', toolNumber: 4, name: '1/4" 135° Jobber Drill', category: 'drill', diameter: 0.25, flutes: 2, pointAngle: 135, defaultRpm: 2400, defaultFeedXY: 0, defaultFeedPlunge: 10 },
  { id: 't5', toolNumber: 5, name: '0.290" Single-Point Thread Mill', category: 'threadmill', diameter: 0.29, flutes: 3, threadMillForm: 'single', tpiOrPitch: 0.0625, defaultRpm: 4500, defaultFeedXY: 18, defaultFeedPlunge: 10 },
  { id: 't6', toolNumber: 6, name: '3/8-16 Spiral Flute Tap', category: 'tap', diameter: 0.375, flutes: 3, tpiOrPitch: 16, tapType: 'cut', defaultRpm: 500, defaultFeedXY: 0, defaultFeedPlunge: 31.25 },
  { id: 't7', toolNumber: 7, name: '3/8" 90° Chamfer / Engraver', category: 'chamfer', diameter: 0.375, flutes: 4, tipDiameter: 0, includedAngle: 90, defaultRpm: 6000, defaultFeedXY: 18, defaultFeedPlunge: 8 },
  { id: 'lt1', toolNumber: 1, name: 'CNMG 432 OD Rough/Finish', category: 'lathe-od', diameter: 0.0312, cornerRadius: 0.0312, insertShape: 'CNMG 80°', hand: 'RH', maxRpmClamp: 2500, flutes: 1, defaultRpm: 550, defaultFeedXY: 0.01, defaultFeedPlunge: 0.005 },
  { id: 'lt2', toolNumber: 2, name: 'CCMT 32.51 ID Boring Bar', category: 'lathe-id', diameter: 0.5, minBoreDia: 0.625, maxReach: 2.5, cornerRadius: 0.0156, maxRpmClamp: 2200, flutes: 1, defaultRpm: 450, defaultFeedXY: 0.008, defaultFeedPlunge: 0.004 },
  { id: 'lt3', toolNumber: 3, name: '0.125" Cutoff / Groove Blade', category: 'lathe-groove', diameter: 0.125, maxReach: 1.25, cornerRadius: 0, peckQ: 0.08, maxRpmClamp: 2000, flutes: 1, defaultRpm: 400, defaultFeedXY: 0.004, defaultFeedPlunge: 0.004 },
  { id: 'lt4', toolNumber: 4, name: '60° OD Laydown Thread Insert', category: 'lathe-thread', diameter: 0.0625, tpiOrPitch: 0.0625, threadAngle: 60, threadSide: 'OD', flutes: 1, defaultRpm: 800, defaultFeedXY: 0.012, defaultFeedPlunge: 0.004 },
];

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('tools')) db.createObjectStore('tools', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('machines')) db.createObjectStore('machines', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('jobs')) db.createObjectStore('jobs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function notifyStorageChange() {
  window.dispatchEvent(new CustomEvent('storage-updated'));
}

async function getAll<T>(storeName: string): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function putItem<T>(storeName: string, item: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => { notifyStorageChange(); resolve(); };
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteItem(storeName: string, id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => { notifyStorageChange(); resolve(); };
    tx.onerror = () => reject(tx.error);
  });
}

export const dbApi = {
  async initDefaults(): Promise<{
    tools: ToolRecord[];
    machines: MachineProfile[];
    jobs: SavedJob[];
    setupMeta: ShopSetupMeta;
  }> {
    let tools = await getAll<ToolRecord>('tools');
    if (tools.length === 0) {
      for (const t of STARTER_TOOLS) await putItem('tools', t);
      tools = STARTER_TOOLS;
    }
    tools.sort((a, b) => a.toolNumber - b.toolNumber);

    const machines = await getAll<MachineProfile>('machines');
    const machineMap = new Map(machines.map((m) => [m.id, m]));
    for (const def of Object.values(DEFAULT_MACHINES)) {
      const existing = machineMap.get(def.id);
      if (!existing) {
        await putItem('machines', def);
        machines.push(def);
      } else {
        const patched: MachineProfile = {
          ...existing,
          supportsSubprograms: existing.supportsSubprograms ?? def.supportsSubprograms,
          supportsCoolant: existing.supportsCoolant ?? def.supportsCoolant,
          workAreaMm: existing.workAreaMm ?? def.workAreaMm,
          defaultBaudRate: existing.defaultBaudRate ?? def.defaultBaudRate,
        };
        if (
          patched.supportsSubprograms !== existing.supportsSubprograms ||
          patched.supportsCoolant !== existing.supportsCoolant ||
          patched.workAreaMm !== existing.workAreaMm ||
          patched.defaultBaudRate !== existing.defaultBaudRate
        ) {
          await putItem('machines', patched);
          const idx = machines.findIndex((m) => m.id === def.id);
          if (idx >= 0) machines[idx] = patched;
        }
      }
    }

    const jobs = await getAll<SavedJob>('jobs');
    const metaList = await getAll<ShopSetupMeta>('meta');
    const setupMeta = metaList.find((m) => m.id === 'setup-meta') ?? DEFAULT_SETUP_META;

    return { tools, machines, jobs, setupMeta };
  },

  saveTool: (t: ToolRecord) => putItem('tools', t),
  deleteTool: (id: string) => deleteItem('tools', id),
  saveMachine: (m: MachineProfile) => putItem('machines', m),
  deleteMachine: (id: string) => deleteItem('machines', id),
  saveJob: (j: SavedJob) => putItem('jobs', j),
  deleteJob: (id: string) => deleteItem('jobs', id),
  saveSetupMeta: (m: ShopSetupMeta) => putItem('meta', m),

  async exportFullBackup(): Promise<FullShopBackup> {
    const { tools, machines, jobs, setupMeta } = await this.initDefaults();
    return { version: 2, exportedAt: new Date().toISOString(), tools, machines, jobs, setupMeta };
  },

  async importFullBackup(backup: FullShopBackup): Promise<void> {
    if (Array.isArray(backup.tools)) {
      for (const t of backup.tools) if (t.id && t.name) await putItem('tools', t);
    }
    if (Array.isArray(backup.machines)) {
      for (const m of backup.machines) if (m.id && m.name) await putItem('machines', m);
    }
    if (Array.isArray(backup.jobs)) {
      for (const j of backup.jobs) if (j.id && j.name) await putItem('jobs', j);
    }
    if (backup.setupMeta && backup.setupMeta.id === 'setup-meta') {
      await putItem('meta', backup.setupMeta);
    }
  },
};