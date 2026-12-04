import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_MACHINES,
  type CoordMode,
  type MachineProfile,
  type PostOptions,
  type SubprogramMode,
  type ToolpathOperation,
  type UnitSystem,
} from './core/ir';
import { postProcessJob } from './core/postProcessor';
import { parseGcodeToSim } from './core/gcodeParser';
import { generateFacing, type FacingParams } from './core/generators/facing';
import { generateBoltCircle, type BoltCircleParams } from './core/generators/boltCircle';
import { generateHolePattern, type HolePatternParams } from './core/generators/holePatterns';
import { generateCircularPocket, type CircularPocketParams } from './core/generators/circularPocket';
import { generateRectPocket, type RectPocketParams } from './core/generators/rectPocket';
import { generateBossChamfer, type BossChamferParams } from './core/generators/bossChamfer';
import { generateSlotHex, type SlotHexParams } from './core/generators/slotHex';
import { generateThreadMill, type ThreadMillParams } from './core/generators/threadMill';
import { generateEngraving, type EngravingParams } from './core/generators/engraving';
import { generate25dFromCad, type Cam25dParams } from './core/cad/cam25d';
import { SAMPLE_BRACKET_DXF, type CadDocument } from './core/cad/types';
import { parseDxf } from './core/cad/dxfParser';
import {
  generateLatheProgram,
  postProcessLatheJob,
  SAMPLE_LATHE_SHAFT_DXF,
  type LatheOpType,
  type LatheParams,
  type LathePlotData,
  type LatheStackItem,
} from './core/lathe/latheEngine';
import { Backplotter } from './components/Backplotter';
import { SyncedGcodeViewer } from './components/SyncedGcodeViewer';
import { ParamDiagram } from './components/ParamDiagram';
import { StorageMeter } from './components/StorageMeter';
import { CadImportPanel } from './components/CadImportPanel';
import { EngravingPanel } from './components/EngravingPanel';
import { HolePatternPanel } from './components/HolePatternPanel';
import { SlotHexPanel } from './components/SlotHexPanel';
import { BossChamferPanel } from './components/BossChamferPanel';
import { ToolManagerModal } from './components/ToolManagerModal';
import { JobStackPanel, type StackedOpItem } from './components/JobStackPanel';
import { LathePanel } from './components/LathePanel';
import { DncPanel } from './components/DncPanel';
import { ShopUtilitiesPanel } from './components/ShopUtilitiesPanel';
import { DisclaimerModal } from './components/DisclaimerModal';
import { SettingsModal } from './components/SettingsModal';
import { MachineManagerModal } from './components/MachineManagerModal';
import { SetupSheetModal } from './components/SetupSheetModal';
import { FirstRunStorageModal } from './components/FirstRunStorageModal';
import { CubikoPresetsPanel } from './components/CubikoPresetsPanel';
import { getCubikoCncOpValues, type CubikoCncPreset } from './core/cubikoPresets';
import {
  dbApi,
  DEFAULT_SETUP_META,
  type FullShopBackup,
  type SavedJob,
  type ShopSetupMeta,
  type ToolRecord,
} from './storage/db';
import {
  checkFolderPermission,
  clearDirectoryHandle,
  getSavedStorageMode,
  hasChosenStorageMode,
  loadDirectoryHandle,
  pickLocalFolder,
  readAllFromFolder,
  setSavedStorageMode,
  writeAllToFolder,
  type DirHandleLike,
  type StorageMode,
} from './storage/localFolderSync';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface WindowWithSavePicker extends Window {
  showSaveFilePicker?: (opts: {
    suggestedName: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<{
    createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
  }>;
}

type MachineMode = 'mill' | 'lathe';
type LeftTab = 'params' | 'stack' | 'tools' | 'jobs';
type MobileTab = 'params' | 'simulate' | 'gcode' | 'tools';
type WorkspaceSplit = 'split' | 'plot' | 'code';

type OpTab =
  | 'facing'
  | 'boltCircle'
  | 'holePattern'
  | 'circPocket'
  | 'rectPocket'
  | 'bossChamfer'
  | 'slotHex'
  | 'threadMill'
  | 'engrave'
  | 'cad25d'
  | 'lathe'
  | 'utils';

type PendingPostAction = 'copy' | 'download' | 'usb' | 'dnc' | null;

const ALL_WCS = ['G54', 'G55', 'G56', 'G57', 'G58', 'G59'] as const;

function scaleFields<T extends object>(obj: T, factor: number, keys: Array<keyof T>): T {
  const copy = { ...obj };
  for (const k of keys) {
    const val = copy[k];
    if (typeof val === 'number') {
      (copy as Record<keyof T, unknown>)[k] = Number((val * factor).toFixed(4));
    }
  }
  return copy;
}

export default function App() {
  const [machineMode, setMachineMode] = useState<MachineMode>('mill');
  const [activeTab, setActiveTab] = useState<OpTab>('facing');
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('shopgcode-theme') === 'light' ? 'light' : 'dark'
  );

  // Responsive Layout State
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [leftTab, setLeftTab] = useState<LeftTab>('params');
  const [workspaceSplit, setWorkspaceSplit] = useState<WorkspaceSplit>('split');
  const [mobileTab, setMobileTab] = useState<MobileTab>('params');

  // Local Folder Sync & First-Run Storage State
  const [storageMode, setStorageMode] = useState<StorageMode>(() => getSavedStorageMode());
  const [storageModalOpen, setStorageModalOpen] = useState<boolean>(() => !hasChosenStorageMode());
  const [isFirstRunChoice, setIsFirstRunChoice] = useState<boolean>(() => !hasChosenStorageMode());
  const [folderName, setFolderName] = useState<string | null>(null);
  const [folderNeedsReconnect, setFolderNeedsReconnect] = useState(false);
  const [folderWarnings, setFolderWarnings] = useState<string[]>([]);
  const dirHandleRef = useRef<DirHandleLike | null>(null);

  // PWA Install Prompt
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalonePwa, setIsStandalonePwa] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches
  );

  // Shop Data
  const [machines, setMachines] = useState<MachineProfile[]>(Object.values(DEFAULT_MACHINES));
  const [selectedMachineId, setSelectedMachineId] = useState<string>('haas-default');
  const [tools, setTools] = useState<ToolRecord[]>([]);
  const [showAllTools, setShowAllTools] = useState(false);
  const [savedJobs, setSavedJobs] = useState<SavedJob[]>([]);
  const [setupMeta, setSetupMeta] = useState<ShopSetupMeta>(DEFAULT_SETUP_META);
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [copied, setCopied] = useState(false);

  // Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [machineMgrOpen, setMachineMgrOpen] = useState(false);
  const [setupSheetOpen, setSetupSheetOpen] = useState(false);
  const [toolModalOpen, setToolModalOpen] = useState(false);
  const [editingTool, setEditingTool] = useState<ToolRecord | null>(null);
  const [dncOpen, setDncOpen] = useState(false);
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingPostAction>(null);

  // 2-Way Simulator <-> G-Code Sync & External .NC Backplotting
  const [activeSimLine, setActiveSimLine] = useState<number | null>(null);
  const [jumpToLine, setJumpToLine] = useState<{ line: number; nonce: number } | null>(null);
  const [externalGcode, setExternalGcode] = useState<string | null>(null);

  // Multi-Op Stacks + Edit-in-Place IDs
  const [jobStack, setJobStack] = useState<StackedOpItem[]>([]);
  const [editingMillStackId, setEditingMillStackId] = useState<string | null>(null);
  const [outputViewMode, setOutputViewMode] = useState<'single' | 'stack'>('single');

  const [latheStack, setLatheStack] = useState<LatheStackItem[]>([]);
  const [editingLatheStackId, setEditingLatheStackId] = useState<string | null>(null);
  const [latheViewMode, setLatheViewMode] = useState<'single' | 'stack'>('single');

  // Global Post Options (Multi-Vise G54-G59!)
  const [units, setUnits] = useState<UnitSystem>('inch');
  const [coordMode, setCoordMode] = useState<CoordMode>('G90');
  const [subprogramMode, setSubprogramMode] = useState<SubprogramMode>('none');
  const [programNumber, setProgramNumber] = useState(1000);
  const [subprogramNumber, setSubprogramNumber] = useState(1001);
  const [workOffsets, setWorkOffsets] = useState<string[]>(['G54']);
  const [expandCannedCycles, setExpandCannedCycles] = useState(false);
  const [includeLineNumbers, setIncludeLineNumbers] = useState(false);
  const [maxZPlane, setMaxZPlane] = useState('');
  const [globalSafeZ, setGlobalSafeZ] = useState('');
  const [drillRetractMode, setDrillRetractMode] = useState<'G98' | 'G99'>('G98');
  const [chuckSafeZ, setChuckSafeZ] = useState('');
  const [latheSafeIdxX, setLatheSafeIdxX] = useState('');
  const [latheSafeIdxZ, setLatheSafeIdxZ] = useState('');

  // Milling Cycle States
  const [facing, setFacing] = useState<FacingParams>({
    toolNumber: 1, toolDiameter: 2.0, startX: 0, startY: 0, lengthX: 6.0, widthY: 4.0,
    zTop: 0.05, zBottom: 0, stepDown: 0.05, stepOverPercent: 70, overtravel: 0.15,
    mode: 'zigzag', safeZ: 1.0, rPlane: 0.1, rpm: 1800, feedXY: 28, feedPlunge: 10, coolant: 'flood',
  });

  const [boltCircle, setBoltCircle] = useState<BoltCircleParams>({
    toolNumber: 4, toolDiameter: 0.25, centerX: 2.0, centerY: 2.0, boltCircleDiameter: 3.0,
    holeCount: 6, startAngleDeg: 0, cycle: 'G83', zTop: 0, zBottom: -0.75, rPlane: 0.1,
    safeZ: 1.0, peckQ: 0.15, dwellP: 0.5, rpm: 2400, feed: 10, coolant: 'flood',
  });

  const [holePattern, setHolePattern] = useState<HolePatternParams>({
    patternMode: 'grid', toolNumber: 4, toolDiameter: 0.25,
    startX: 0.5, startY: 0.5, colsX: 4, rowsY: 3, spacingX: 1.0, spacingY: 0.75,
    holeCount: 5, lineSpacing: 0.75, angleDeg: 0,
    manualCoordsText: '0.5, 0.5\n3.5, 0.5\n3.5, 2.5\n0.5, 2.5\n2.0, 1.5',
    cycle: 'G83', zTop: 0, zBottom: -0.6, rPlane: 0.1, safeZ: 1.0,
    peckQ: 0.15, dwellP: 0.5, rpm: 2400, feed: 10, coolant: 'flood',
  });

  const [circPocket, setCircPocket] = useState<CircularPocketParams>({
    toolNumber: 2, toolDiameter: 0.5, centerX: 2.0, centerY: 2.0, pocketDiameter: 2.25,
    zTop: 0, zBottom: -0.5, stepDown: 0.125, stepOverPercent: 45, finishAllowance: 0.015,
    safeZ: 1.0, rPlane: 0.1, rpm: 3800, feedXY: 30, feedPlunge: 8, climb: true, coolant: 'flood',
  });

  const [rectPocket, setRectPocket] = useState<RectPocketParams>({
    toolNumber: 2, toolDiameter: 0.5, centerX: 3.0, centerY: 2.0, lengthX: 3.5, widthY: 2.0,
    cornerRadius: 0.375, zTop: 0, zBottom: -0.375, stepDown: 0.125, stepOverPercent: 45,
    finishAllowance: 0.015, safeZ: 1.0, rPlane: 0.1, rpm: 3800, feedXY: 30, feedPlunge: 8,
    climb: true, coolant: 'flood',
  });

  const [bossChamfer, setBossChamfer] = useState<BossChamferParams>({
    mode: 'circular-boss', toolNumber: 2, toolDiameter: 0.5, centerX: 0, centerY: 0,
    stockDiameter: 3.5, bossDiameter: 1.75,
    stockLengthX: 4.5, stockWidthY: 3.0, bossLengthX: 2.25, bossWidthY: 1.25, bossCornerRadius: 0.1875,
    chamferShape: 'rectangle', chamferSide: 'outside', chamferWidth: 0.03, chamferAngleDeg: 90,
    chamferTipDia: 0, chamferTipOffset: 0.05,
    zTop: 0, zBottom: -0.375, stepDown: 0.125, stepOverPercent: 45, finishAllowance: 0.015,
    safeZ: 1.0, rPlane: 0.1, rpm: 3800, feedXY: 28, feedPlunge: 8, climb: true, coolant: 'flood',
  });

  const [slotHex, setSlotHex] = useState<SlotHexParams>({
    mode: 'hex', toolNumber: 2, toolDiameter: 0.5, centerX: 0, centerY: 0,
    slotLength: 2.5, slotWidth: 0.75, angleDeg: 0,
    sides: 6, acrossFlats: 1.25, stockDiameter: 1.75,
    zTop: 0, zBottom: -0.5, stepDown: 0.125, stepOverPercent: 45, finishAllowance: 0.01,
    safeZ: 1.0, rPlane: 0.1, rpm: 3800, feedXY: 28, feedPlunge: 8, climb: true, coolant: 'flood',
  });

  const [threadMill, setThreadMill] = useState<ThreadMillParams>({
    toolNumber: 5, cutterDiameter: 0.29, centerX: 2.0, centerY: 2.0, threadType: 'ID',
    hand: 'RH', form: 'single', majorDiameter: 0.5, pitch: 0.0769, zTop: 0, threadDepth: 0.6,
    radialPasses: 2, springPass: true, safeZ: 1.0, rPlane: 0.1, rpm: 4500, feedPerimeter: 18,
    coolant: 'flood',
  });

  const [engrave, setEngrave] = useState<EngravingParams>({
    mode: 'circular', text: 'PART NO. 1042', bottomText: 'REV B - USA',
    toolNumber: 7, toolDiameter: 0.125, charHeight: 0.22, widthScalePct: 100,
    charSpacingPct: 25, lineSpacingPct: 50, originX: 0, originY: 0, linearAlign: 'center',
    rotationDeg: 0, mirrorX: false, mirrorY: false, centerX: 0, centerY: 0, arcRadius: 1.5,
    arcPlacement: 'both', topAngleDeg: 90, bottomAngleDeg: 270, arcRadialAlign: 'center',
    zTop: 0, zDepth: -0.008, stepDown: 0.008, rPlane: 0.05, safeZ: 1.0,
    rpm: 6000, feedXY: 15, feedPlunge: 6, coolant: 'off',
  });

  // 2.5D Mill CAD State
  const [cadDoc, setCadDoc] = useState<CadDocument | null>(() =>
    parseDxf(SAMPLE_BRACKET_DXF, 'sample-bracket.dxf')
  );
  const [svgDpi, setSvgDpi] = useState(96);
  const [cam25d, setCam25d] = useState<Cam25dParams>({
    opType: 'profile-outside', originPreset: 'bottom-left', scale: 1.0, enabledLayers: ['OUTLINE'],
    toolNumber: 2, toolDiameter: 0.5, zTop: 0, zBottom: -0.25, stepDown: 0.125,
    stepOverPercent: 50, finishAllowance: 0.01, safeZ: 1.0, rPlane: 0.1, rpm: 3800,
    feedXY: 28, feedPlunge: 8, climb: true, compMode: 'computer', leadInLength: 0.2,
    tabsEnabled: false, tabCount: 4, tabWidth: 0.25, tabHeight: 0.06,
    drillCycle: 'G83', drillMinDia: 0.1, drillMaxDia: 0.4, peckQ: 0.15, coolant: 'flood',
  });

  // Lathe Turning + Lathe CAD State
  const [latheCadDoc, setLatheCadDoc] = useState<CadDocument | null>(() =>
    parseDxf(SAMPLE_LATHE_SHAFT_DXF, 'sample-stepped-shaft.dxf')
  );
  const [lathe, setLathe] = useState<LatheParams>({
    opType: 'od-rough', toolNumber: 1, diameterMode: true, speedMode: 'G96',
    spindleSpeed: 500, maxRpmClamp: 2500, feedMode: 'G99', roughFeed: 0.01, finishFeed: 0.005,
    stockDia: 2.0, finishDia: 1.5, zStart: 0, zLength: 2.5, depthOfCut: 0.06,
    finishAllowX: 0.02, finishAllowZ: 0.005, chamfer: 0.04, isID: false,
    cadScale: 1.0, cadFlipZ: false, cadEnabledLayers: ['PROFILE'],
    grooveZ: -1.5, grooveWidth: 0.25, toolWidth: 0.125, peckQ: 0.08,
    threadPitch: 0.0625, threadFirstDoc: 0.012, threadSpringPasses: 2,
    drillDepth: 1.5, drillPeck: 0.2, useCannedCycles: true, coolant: 'flood',
  });

  // Mirror IndexedDB -> Local Folder
  const mirrorToFolder = async (override?: {
    tools?: ToolRecord[];
    machines?: MachineProfile[];
    jobs?: SavedJob[];
    setupMeta?: ShopSetupMeta;
  }) => {
    if (storageMode !== 'folder' || !dirHandleRef.current || folderNeedsReconnect) return;
    try {
      const fresh = await dbApi.initDefaults();
      await writeAllToFolder(dirHandleRef.current, {
        tools: override?.tools ?? fresh.tools,
        machines: override?.machines ?? fresh.machines,
        jobs: override?.jobs ?? fresh.jobs,
        setupMeta: override?.setupMeta ?? fresh.setupMeta,
      });
    } catch {
      setFolderNeedsReconnect(true);
    }
  };

  const syncFromHandle = useCallback(async (handle: DirHandleLike, requestPerm: boolean) => {
    const perm = await checkFolderPermission(handle, requestPerm);
    setFolderName(handle.name);
    if (perm !== 'granted') {
      setFolderNeedsReconnect(true);
      return;
    }
    setFolderNeedsReconnect(false);
    dirHandleRef.current = handle;

    const res = await readAllFromFolder(handle);
    if (res.warnings.length > 0) setFolderWarnings(res.warnings);

    if (res.hadFiles) {
      if (res.data.tools) for (const t of res.data.tools) await dbApi.saveTool(t);
      if (res.data.machines) for (const m of res.data.machines) await dbApi.saveMachine(m);
      if (res.data.jobs) for (const j of res.data.jobs) await dbApi.saveJob(j);
      if (res.data.setupMeta) await dbApi.saveSetupMeta(res.data.setupMeta);
      const fresh = await dbApi.initDefaults();
      setTools(fresh.tools);
      setMachines(fresh.machines);
      setSavedJobs(fresh.jobs);
      setSetupMeta(fresh.setupMeta);
    } else {
      const fresh = await dbApi.initDefaults();
      await writeAllToFolder(handle, fresh);
    }
  }, []);

  const reloadDb = async (alsoMirror = false) => {
    const data = await dbApi.initDefaults();
    setTools(data.tools);
    setMachines(data.machines);
    setSavedJobs(data.jobs);
    setSetupMeta(data.setupMeta);
    if (alsoMirror) await mirrorToFolder(data);
  };

  useEffect(() => {
    (async () => {
      const data = await dbApi.initDefaults();
      setTools(data.tools);
      setMachines(data.machines);
      setSavedJobs(data.jobs);
      setSetupMeta(data.setupMeta);
      if (getSavedStorageMode() === 'folder') {
        const handle = await loadDirectoryHandle();
        if (handle) {
          dirHandleRef.current = handle;
          await syncFromHandle(handle, false);
        } else {
          setFolderNeedsReconnect(true);
        }
      }
    })();

    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    const onInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => { setIsStandalonePwa(true); setInstallPrompt(null); };
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    window.addEventListener('beforeinstallprompt', onInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
      window.removeEventListener('beforeinstallprompt', onInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [syncFromHandle]);

  const handleChooseBrowserStorage = async () => {
    setSavedStorageMode('browser');
    setStorageMode('browser');
    setFolderNeedsReconnect(false);
    setFolderName(null);
    dirHandleRef.current = null;
    await clearDirectoryHandle();
    setIsFirstRunChoice(false);
    setStorageModalOpen(false);
  };

  const handleChooseLocalFolder = async () => {
    const handle = await pickLocalFolder();
    setStorageMode('folder');
    setIsFirstRunChoice(false);
    setStorageModalOpen(false);
    await syncFromHandle(handle, true);
  };

  const handleSyncFolderNow = async () => {
    setFolderWarnings([]);
    const handle = dirHandleRef.current ?? (await loadDirectoryHandle());
    if (handle) await syncFromHandle(handle, true);
    else setStorageModalOpen(true);
  };

  const handleThemeChange = (t: 'dark' | 'light') => {
    setTheme(t);
    localStorage.setItem('shopgcode-theme', t);
  };

  const handleMachineModeChange = (mode: MachineMode) => {
    setMachineMode(mode);
    setExternalGcode(null);
    setEditingMillStackId(null);
    setEditingLatheStackId(null);
    if (mode === 'lathe') setActiveTab('lathe');
    else if (activeTab === 'lathe') setActiveTab('facing');
  };

  const toggleWorkOffset = (wcs: string) => {
    setWorkOffsets((prev) => {
      if (prev.includes(wcs)) {
        return prev.length > 1 ? prev.filter((x) => x !== wcs) : prev; // Always keep at least 1 WCS
      }
      return [...prev, wcs].sort();
    });
  };

  const handleChangeUnits = (nextUnits: UnitSystem, convertNumbers: boolean) => {
    if (nextUnits === units) return;
    setUnits(nextUnits);
    if (!convertNumbers) return;
    const f = nextUnits === 'mm' ? 25.4 : 1 / 25.4;

    setFacing((p) => scaleFields(p, f, ['toolDiameter', 'startX', 'startY', 'lengthX', 'widthY', 'zTop', 'zBottom', 'stepDown', 'overtravel', 'safeZ', 'rPlane', 'feedXY', 'feedPlunge']));
    setBoltCircle((p) => scaleFields(p, f, ['toolDiameter', 'centerX', 'centerY', 'boltCircleDiameter', 'zTop', 'zBottom', 'rPlane', 'safeZ', 'peckQ', 'feed']));
    setHolePattern((p) => scaleFields(p, f, ['toolDiameter', 'startX', 'startY', 'spacingX', 'spacingY', 'lineSpacing', 'zTop', 'zBottom', 'rPlane', 'safeZ', 'peckQ', 'feed']));
    setCircPocket((p) => scaleFields(p, f, ['toolDiameter', 'centerX', 'centerY', 'pocketDiameter', 'zTop', 'zBottom', 'stepDown', 'finishAllowance', 'safeZ', 'rPlane', 'feedXY', 'feedPlunge']));
    setRectPocket((p) => scaleFields(p, f, ['toolDiameter', 'centerX', 'centerY', 'lengthX', 'widthY', 'cornerRadius', 'zTop', 'zBottom', 'stepDown', 'finishAllowance', 'safeZ', 'rPlane', 'feedXY', 'feedPlunge']));
    setBossChamfer((p) => scaleFields(p, f, ['toolDiameter', 'centerX', 'centerY', 'stockDiameter', 'bossDiameter', 'stockLengthX', 'stockWidthY', 'bossLengthX', 'bossWidthY', 'bossCornerRadius', 'chamferWidth', 'chamferTipDia', 'chamferTipOffset', 'zTop', 'zBottom', 'stepDown', 'finishAllowance', 'safeZ', 'rPlane', 'feedXY', 'feedPlunge']));
    setSlotHex((p) => scaleFields(p, f, ['toolDiameter', 'centerX', 'centerY', 'slotLength', 'slotWidth', 'acrossFlats', 'stockDiameter', 'zTop', 'zBottom', 'stepDown', 'finishAllowance', 'safeZ', 'rPlane', 'feedXY', 'feedPlunge']));
    setThreadMill((p) => scaleFields(p, f, ['cutterDiameter', 'centerX', 'centerY', 'majorDiameter', 'pitch', 'zTop', 'threadDepth', 'safeZ', 'rPlane', 'feedPerimeter']));
    setEngrave((p) => scaleFields(p, f, ['toolDiameter', 'charHeight', 'originX', 'originY', 'centerX', 'centerY', 'arcRadius', 'zTop', 'zDepth', 'stepDown', 'rPlane', 'safeZ', 'feedXY', 'feedPlunge']));
    setCam25d((p) => scaleFields(p, f, ['toolDiameter', 'zTop', 'zBottom', 'stepDown', 'finishAllowance', 'safeZ', 'rPlane', 'feedXY', 'feedPlunge', 'leadInLength', 'tabWidth', 'tabHeight', 'drillMinDia', 'drillMaxDia', 'peckQ']));
    setLathe((p) => scaleFields(p, f, ['roughFeed', 'finishFeed', 'stockDia', 'finishDia', 'zStart', 'zLength', 'depthOfCut', 'finishAllowX', 'finishAllowZ', 'chamfer', 'grooveZ', 'grooveWidth', 'toolWidth', 'peckQ', 'threadPitch', 'threadFirstDoc', 'drillDepth', 'drillPeck']));
    const scaleStr = (s: string) => {
      if (s.trim() === '') return s;
      const n = Number(s);
      return Number.isFinite(n) ? String(Math.round(n * f * 10000) / 10000) : s;
    };
    setMaxZPlane(scaleStr);
    setGlobalSafeZ(scaleStr);
    setChuckSafeZ(scaleStr);
    setLatheSafeIdxX(scaleStr);
    setLatheSafeIdxZ(scaleStr);
  };

  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === selectedMachineId) ?? DEFAULT_MACHINES.haas,
    [machines, selectedMachineId]
  );

  const handleSelectMachine = (id: string) => {
    setSelectedMachineId(id);
    const nextMachine = machines.find((m) => m.id === id);
    if (nextMachine && nextMachine.defaultUnits !== units) {
      handleChangeUnits(nextMachine.defaultUnits, true);
    }
  };

  const parsedMaxZPlane = useMemo(() => {
    if (maxZPlane.trim() === '') return undefined;
    const n = Number(maxZPlane);
    return Number.isFinite(n) ? n : undefined;
  }, [maxZPlane]);

  const parsedGlobalSafeZ = useMemo(() => {
    if (globalSafeZ.trim() === '') return undefined;
    const n = Number(globalSafeZ);
    return Number.isFinite(n) ? n : undefined;
  }, [globalSafeZ]);

  const parsedChuckSafeZ = useMemo(() => {
    if (chuckSafeZ.trim() === '') return undefined;
    const n = Number(chuckSafeZ);
    return Number.isFinite(n) ? n : undefined;
  }, [chuckSafeZ]);

  const parsedLatheSafeIdxX = useMemo(() => {
    if (latheSafeIdxX.trim() === '') return undefined;
    const n = Number(latheSafeIdxX);
    return Number.isFinite(n) ? n : undefined;
  }, [latheSafeIdxX]);

  const parsedLatheSafeIdxZ = useMemo(() => {
    if (latheSafeIdxZ.trim() === '') return undefined;
    const n = Number(latheSafeIdxZ);
    return Number.isFinite(n) ? n : undefined;
  }, [latheSafeIdxZ]);

  // Live Generation & Post-Processing
  const { activeOp, previewOp, lathePlot, result, error, isExternalMode } = useMemo(() => {
    if (externalGcode) {
      const parsed = parseGcodeToSim(externalGcode);
      return {
        activeOp: null, previewOp: null, lathePlot: null,
        result: { gcode: externalGcode, bounds: parsed.bounds, estimatedSeconds: 0, warnings: [] },
        error: null, isExternalMode: true,
      };
    }

    const primaryWcs = workOffsets[0] ?? 'G54';

    if (machineMode === 'lathe' && activeTab !== 'utils') {
      try {
        const latheSafety = {
          chuckSafeZ: parsedChuckSafeZ,
          turretSafeX: parsedLatheSafeIdxX,
          turretSafeZ: parsedLatheSafeIdxZ,
          toolLibrary: tools,
        };
        const out =
          latheViewMode === 'stack' && latheStack.length > 0
            ? postProcessLatheJob(latheStack, selectedMachine, units, programNumber, primaryWcs, subprogramMode, subprogramNumber, latheSafety)
            : generateLatheProgram(lathe, selectedMachine, units, programNumber, primaryWcs, latheCadDoc, subprogramMode, subprogramNumber, latheSafety);
        return {
          activeOp: null, previewOp: null, lathePlot: out.plot as LathePlotData,
          result: out.result, error: null, isExternalMode: false,
        };
      } catch (err) {
        return {
          activeOp: null, previewOp: null, lathePlot: null, result: null,
          error: err instanceof Error ? err.message : 'Invalid lathe parameters.',
          isExternalMode: false,
        };
      }
    }

    let singleOp: ToolpathOperation | null = null;
    let singleErr: string | null = null;

    try {
      singleOp =
        activeTab === 'facing' || activeTab === 'utils'
          ? generateFacing(facing)
          : activeTab === 'boltCircle'
          ? generateBoltCircle(boltCircle)
          : activeTab === 'holePattern'
          ? generateHolePattern(holePattern)
          : activeTab === 'circPocket'
          ? generateCircularPocket(circPocket)
          : activeTab === 'rectPocket'
          ? generateRectPocket(rectPocket)
          : activeTab === 'bossChamfer'
          ? generateBossChamfer(bossChamfer)
          : activeTab === 'slotHex'
          ? generateSlotHex(slotHex)
          : activeTab === 'threadMill'
          ? generateThreadMill(threadMill)
          : activeTab === 'engrave'
          ? generateEngraving(engrave)
          : cadDoc
          ? generate25dFromCad(cadDoc, cam25d)
          : (() => { throw new Error('Import a DXF or SVG file to begin.'); })();
    } catch (err) {
      singleErr = err instanceof Error ? err.message : 'Invalid machining parameters.';
    }

    const postOpts: PostOptions = {
      machine: selectedMachine, units, coordMode, subprogramMode,
      programNumber, subprogramNumber, workOffset: primaryWcs, workOffsets,
      expandCannedCycles, includeLineNumbers, optionalStopBeforeTool: true,
      subprogramStartsAtDatum: true,
      maxZPlane: parsedMaxZPlane,
      globalSafeZ: parsedGlobalSafeZ,
      drillRetractMode,
      toolLibrary: tools,
    };

    try {
      if (outputViewMode === 'stack' && jobStack.length > 0) {
        const ops = jobStack.map((item) => item.op);
        const combinedPreview: ToolpathOperation = {
          name: `MULTI-OP JOB (${ops.length} OPS)`,
          datumX: ops[0].datumX, datumY: ops[0].datumY, safeZ: ops[0].safeZ,
          commands: ops.flatMap((o) => o.commands),
          cadPreview: ops.flatMap((o) => o.cadPreview ?? []),
        };
        return {
          activeOp: activeTab === 'utils' ? null : singleOp,
          previewOp: combinedPreview, lathePlot: null,
          result: postProcessJob(ops, postOpts), error: null, isExternalMode: false,
        };
      }
      if (!singleOp) {
        return { activeOp: null, previewOp: null, lathePlot: null, result: null, error: singleErr, isExternalMode: false };
      }
      return {
        activeOp: activeTab === 'utils' ? null : singleOp,
        previewOp: singleOp, lathePlot: null,
        result: postProcessJob([singleOp], postOpts), error: null, isExternalMode: false,
      };
    } catch (err) {
      return {
        activeOp: activeTab === 'utils' ? null : singleOp,
        previewOp: null, lathePlot: null, result: null,
        error: err instanceof Error ? err.message : 'Post-processing failed.',
        isExternalMode: false,
      };
    }
  }, [
    externalGcode, machineMode, activeTab, facing, boltCircle, holePattern,
    circPocket, rectPocket, bossChamfer, slotHex, threadMill, engrave, cadDoc, cam25d,
    lathe, latheCadDoc, jobStack, outputViewMode, latheStack, latheViewMode,
    selectedMachine, units, coordMode, subprogramMode, programNumber,
    subprogramNumber, workOffsets, expandCannedCycles, includeLineNumbers,
    parsedMaxZPlane, parsedGlobalSafeZ, drillRetractMode,
    parsedChuckSafeZ, parsedLatheSafeIdxX, parsedLatheSafeIdxZ, tools,
  ]);

  const getCurrentParamsSnapshot = (): Record<string, unknown> => {
    const raw =
      activeTab === 'facing' ? facing
      : activeTab === 'boltCircle' ? boltCircle
      : activeTab === 'holePattern' ? holePattern
      : activeTab === 'circPocket' ? circPocket
      : activeTab === 'rectPocket' ? rectPocket
      : activeTab === 'bossChamfer' ? bossChamfer
      : activeTab === 'slotHex' ? slotHex
      : activeTab === 'threadMill' ? threadMill
      : activeTab === 'engrave' ? engrave
      : activeTab === 'cad25d' ? cam25d
      : lathe;
    return structuredClone(raw) as unknown as Record<string, unknown>;
  };

  const restoreParamsForTab = (tab: OpTab, params: Record<string, unknown>) => {
    if (tab === 'facing') setFacing(params as unknown as FacingParams);
    if (tab === 'boltCircle') setBoltCircle(params as unknown as BoltCircleParams);
    if (tab === 'holePattern') setHolePattern(params as unknown as HolePatternParams);
    if (tab === 'circPocket') setCircPocket(params as unknown as CircularPocketParams);
    if (tab === 'rectPocket') setRectPocket(params as unknown as RectPocketParams);
    if (tab === 'bossChamfer') setBossChamfer(params as unknown as BossChamferParams);
    if (tab === 'slotHex') setSlotHex(params as unknown as SlotHexParams);
    if (tab === 'threadMill') setThreadMill(params as unknown as ThreadMillParams);
    if (tab === 'engrave') setEngrave(params as unknown as EngravingParams);
    if (tab === 'cad25d') setCam25d(params as unknown as Cam25dParams);
    if (tab === 'lathe') setLathe(params as unknown as LatheParams);
  };

  const applyToolToActiveOp = (t: ToolRecord) => {
    if (machineMode === 'lathe') {
      setLathe((p) => ({
        ...p,
        toolNumber: t.toolNumber,
        speedMode: t.category === 'lathe-thread' ? 'G97' : 'G96',
        spindleSpeed: t.defaultRpm || p.spindleSpeed,
        maxRpmClamp: t.maxRpmClamp ?? p.maxRpmClamp,
        roughFeed: t.category === 'lathe-thread' ? p.roughFeed : (t.defaultFeedXY || p.roughFeed),
        finishFeed: t.defaultFeedPlunge || p.finishFeed,
        isID: t.category === 'lathe-id' || t.threadSide === 'ID' ? true : t.category === 'lathe-od' || t.threadSide === 'OD' ? false : p.isID,
        toolWidth: t.category === 'lathe-groove' ? t.diameter : p.toolWidth,
        peckQ: t.category === 'lathe-groove' && t.peckQ ? t.peckQ : p.peckQ,
        threadPitch: t.category === 'lathe-thread' && t.tpiOrPitch ? t.tpiOrPitch : p.threadPitch,
        threadFirstDoc: t.category === 'lathe-thread' && t.defaultFeedXY ? t.defaultFeedXY : p.threadFirstDoc,
      }));
      return;
    }
    if (activeTab === 'facing') setFacing((p) => ({ ...p, toolNumber: t.toolNumber, toolDiameter: t.diameter, rpm: t.defaultRpm, feedXY: t.defaultFeedXY || p.feedXY, feedPlunge: t.defaultFeedPlunge }));
    else if (activeTab === 'boltCircle') setBoltCircle((p) => ({ ...p, toolNumber: t.toolNumber, toolDiameter: t.diameter, rpm: t.defaultRpm, feed: t.defaultFeedPlunge, cycle: t.category === 'tap' ? 'G84' : p.cycle === 'G84' ? 'G83' : p.cycle }));
    else if (activeTab === 'holePattern') setHolePattern((p) => ({ ...p, toolNumber: t.toolNumber, toolDiameter: t.diameter, rpm: t.defaultRpm, feed: t.defaultFeedPlunge, cycle: t.category === 'tap' ? 'G84' : p.cycle === 'G84' ? 'G83' : p.cycle }));
    else if (activeTab === 'circPocket') setCircPocket((p) => ({ ...p, toolNumber: t.toolNumber, toolDiameter: t.diameter, rpm: t.defaultRpm, feedXY: t.defaultFeedXY || p.feedXY, feedPlunge: t.defaultFeedPlunge }));
    else if (activeTab === 'rectPocket') setRectPocket((p) => ({ ...p, toolNumber: t.toolNumber, toolDiameter: t.diameter, rpm: t.defaultRpm, feedXY: t.defaultFeedXY || p.feedXY, feedPlunge: t.defaultFeedPlunge }));
    else if (activeTab === 'bossChamfer') {
      setBossChamfer((p) => ({
        ...p,
        toolNumber: t.toolNumber,
        toolDiameter: t.diameter,
        rpm: t.defaultRpm,
        feedXY: t.defaultFeedXY || p.feedXY,
        feedPlunge: t.defaultFeedPlunge,
        chamferAngleDeg: t.category === 'chamfer' && t.includedAngle ? t.includedAngle : p.chamferAngleDeg,
        chamferTipDia: t.category === 'chamfer' && t.tipDiameter !== undefined ? t.tipDiameter : p.chamferTipDia,
      }));
    }
    else if (activeTab === 'slotHex') setSlotHex((p) => ({ ...p, toolNumber: t.toolNumber, toolDiameter: t.diameter, rpm: t.defaultRpm, feedXY: t.defaultFeedXY || p.feedXY, feedPlunge: t.defaultFeedPlunge }));
    else if (activeTab === 'threadMill') setThreadMill((p) => ({ ...p, toolNumber: t.toolNumber, cutterDiameter: t.diameter, rpm: t.defaultRpm, feedPerimeter: t.defaultFeedXY || p.feedPerimeter, form: t.threadMillForm ?? p.form, pitch: t.tpiOrPitch ?? p.pitch }));
    else if (activeTab === 'engrave') setEngrave((p) => ({ ...p, toolNumber: t.toolNumber, toolDiameter: t.diameter, rpm: t.defaultRpm, feedXY: t.defaultFeedXY || p.feedXY, feedPlunge: t.defaultFeedPlunge }));
    else if (activeTab === 'cad25d') setCam25d((p) => ({ ...p, toolNumber: t.toolNumber, toolDiameter: t.diameter, rpm: t.defaultRpm, feedXY: t.defaultFeedXY || p.feedXY, feedPlunge: t.defaultFeedPlunge, drillCycle: t.category === 'tap' ? 'G84' : p.drillCycle }));
  };

  const applyCubikoCncPreset = (preset: CubikoCncPreset) => {
    const v = getCubikoCncOpValues(preset, units);
    if (activeTab === 'facing') setFacing((p) => ({ ...p, ...v }));
    else if (activeTab === 'boltCircle') setBoltCircle((p) => ({ ...p, toolDiameter: v.toolDiameter, peckQ: v.stepDown, rpm: v.rpm, feed: v.feedPlunge, coolant: v.coolant }));
    else if (activeTab === 'holePattern') setHolePattern((p) => ({ ...p, toolDiameter: v.toolDiameter, peckQ: v.stepDown, rpm: v.rpm, feed: v.feedPlunge, coolant: v.coolant }));
    else if (activeTab === 'circPocket') setCircPocket((p) => ({ ...p, ...v }));
    else if (activeTab === 'rectPocket') setRectPocket((p) => ({ ...p, ...v }));
    else if (activeTab === 'bossChamfer') setBossChamfer((p) => ({ ...p, ...v }));
    else if (activeTab === 'slotHex') setSlotHex((p) => ({ ...p, ...v }));
    else if (activeTab === 'threadMill') setThreadMill((p) => ({ ...p, cutterDiameter: v.toolDiameter, rpm: v.rpm, feedPerimeter: v.feedXY, coolant: v.coolant }));
    else if (activeTab === 'engrave') setEngrave((p) => ({ ...p, ...v }));
    else if (activeTab === 'cad25d') setCam25d((p) => ({ ...p, ...v, peckQ: v.stepDown }));
  };

  const visibleTools = useMemo(() => {
    if (showAllTools) return tools;
    return tools.filter((t) =>
      machineMode === 'lathe'
        ? t.category.startsWith('lathe-') || t.category === 'drill'
        : !t.category.startsWith('lathe-')
    );
  }, [tools, machineMode, showAllTools]);

  // CRUD & Synced Persistence
  const handleSaveTool = async (tool: ToolRecord) => {
    await dbApi.saveTool(tool);
    await reloadDb(true);
    setToolModalOpen(false);
    setEditingTool(null);
  };

  const handleExportTools = () => {
    const blob = new Blob([JSON.stringify(tools, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'shop-tool-library.json'; a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportTools = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as ToolRecord[];
      if (!Array.isArray(parsed)) return;
      for (const t of parsed) if (t.id && t.name) await dbApi.saveTool(t);
      await reloadDb(true);
    } catch { alert('Invalid tool library JSON.'); }
  };

  const handleExportFullBackup = async () => {
    const backup = await dbApi.exportFullBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `shopgcode-full-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFullBackup = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as FullShopBackup;
      await dbApi.importFullBackup(parsed);
      await reloadDb(true);
      alert('Full shop backup restored!');
    } catch { alert('Invalid Shop Backup JSON file.'); }
  };

  // Mill Stack: Add or Update In-Place
  const handleAddOrUpdateMillStack = () => {
    if (!activeOp) return;
    const tc = activeOp.commands.find((c) => c.type === 'toolChange');
    const toolNum = tc && tc.type === 'toolChange' ? tc.toolNumber : 1;
    const snap = getCurrentParamsSnapshot();

    if (editingMillStackId) {
      setJobStack((prev) =>
        prev.map((item) =>
          item.id === editingMillStackId
            ? { ...item, toolNumber: toolNum, op: activeOp, sourceTab: activeTab, sourceParams: snap }
            : item
        )
      );
      setEditingMillStackId(null);
      setOutputViewMode('stack');
      setLeftTab('stack');
    } else {
      setJobStack((prev) => [
        ...prev,
        { id: `op-${Date.now()}`, toolNumber: toolNum, op: activeOp, sourceTab: activeTab, sourceParams: snap },
      ]);
    }
  };

  const handleEditMillStackItem = (item: StackedOpItem) => {
    if (!item.sourceTab || !item.sourceParams) return;
    const tab = item.sourceTab as OpTab;
    setExternalGcode(null);
    setActiveTab(tab);
    restoreParamsForTab(tab, item.sourceParams);
    setEditingMillStackId(item.id);
    setOutputViewMode('single');
    setLeftTab('params');
    setMobileTab('params');
  };

  // Lathe Stack: Add or Update In-Place
  const handleAddOrUpdateLatheStack = () => {
    const labelMap: Record<LatheOpType, string> = {
      'od-rough': lathe.isID ? `ID BORE Ø${lathe.finishDia}` : `OD TURN Ø${lathe.finishDia}`,
      'profile-cad': `CAD PROFILE (${latheCadDoc?.fileName ?? 'DXF'})`,
      face: `FACE Z${lathe.zStart}`,
      'groove-part': lathe.finishDia === 0 ? `PART OFF Z${lathe.grooveZ}` : `GROOVE Z${lathe.grooveZ}`,
      thread: `THREAD P${lathe.threadPitch}`,
      drill: `DRILL Z-${lathe.drillDepth}`,
    };

    if (editingLatheStackId) {
      setLatheStack((prev) =>
        prev.map((item) =>
          item.id === editingLatheStackId
            ? { ...item, label: labelMap[lathe.opType], params: { ...lathe }, cadDoc: latheCadDoc }
            : item
        )
      );
      setEditingLatheStackId(null);
      setLatheViewMode('stack');
      setLeftTab('stack');
    } else {
      setLatheStack((prev) => [
        ...prev,
        { id: `lop-${Date.now()}`, label: labelMap[lathe.opType], params: { ...lathe }, cadDoc: latheCadDoc },
      ]);
    }
  };

  const handleEditLatheStackItem = (item: LatheStackItem) => {
    setExternalGcode(null);
    setActiveTab('lathe');
    setLathe({ ...item.params });
    if (item.cadDoc) setLatheCadDoc(item.cadDoc);
    setEditingLatheStackId(item.id);
    setLatheViewMode('single');
    setLeftTab('params');
    setMobileTab('params');
  };

  // Saved Jobs
  const handleSaveJob = async () => {
    if (activeTab === 'utils') return;
    const job: SavedJob = {
      id: `job-${Date.now()}`,
      name: `${activeOp?.name ?? `LATHE ${lathe.opType}`} (${new Date().toLocaleTimeString()})`,
      opType: activeTab,
      params: getCurrentParamsSnapshot(),
      updatedAt: Date.now(),
    };
    await dbApi.saveJob(job);
    await reloadDb(true);
  };

  const handleLoadJob = (job: SavedJob) => {
    const tab = job.opType as OpTab;
    setExternalGcode(null);
    setEditingMillStackId(null);
    setEditingLatheStackId(null);
    setMachineMode(tab === 'lathe' ? 'lathe' : 'mill');
    setActiveTab(tab);
    restoreParamsForTab(tab, job.params);
    setLeftTab('params');
    setMobileTab('params');
  };

  // Disclaimer-gated Post Actions
  const executePostAction = async (action: Exclude<PendingPostAction, null>) => {
    if (!result) return;
    const fileName = `O${String(programNumber).padStart(selectedMachine.programNumberDigits ?? 4, '0')}${selectedMachine.fileExtension}`;

    if (action === 'copy') {
      navigator.clipboard.writeText(result.gcode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } else if (action === 'usb') {
      const win = window as WindowWithSavePicker;
      if (win.showSaveFilePicker) {
        try {
          const handle = await win.showSaveFilePicker({
            suggestedName: fileName,
            types: [{ description: 'CNC G-Code Program', accept: { 'text/plain': ['.nc', '.tap', '.ngc', '.mpf', '.i', '.txt'] } }],
          });
          const writable = await handle.createWritable();
          await writable.write(result.gcode);
          await writable.close();
          return;
        } catch { return; }
      }
      const blob = new Blob([result.gcode], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fileName; a.click();
      URL.revokeObjectURL(url);
    } else if (action === 'download') {
      const blob = new Blob([result.gcode], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fileName; a.click();
      URL.revokeObjectURL(url);
    } else if (action === 'dnc') {
      setDncOpen(true);
    }
  };

  const requestPostAction = (action: Exclude<PendingPostAction, null>) => {
    if (disclaimerAccepted) executePostAction(action);
    else setPendingAction(action);
  };

  const numInput = (label: string, value: number, onChange: (v: number) => void, step = 0.05) => (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
      />
    </label>
  );

  const coolantSelect = (
    value: 'flood' | 'mist' | 'off',
    onChange: (c: 'flood' | 'mist' | 'off') => void
  ) => (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Coolant</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as 'flood' | 'mist' | 'off')}
        className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
      >
        <option value="flood">Flood (M08)</option>
        <option value="mist">Mist (M07)</option>
        <option value="off">Off (M09)</option>
      </select>
    </label>
  );

  const diagramKey =
    activeTab === 'slotHex'
      ? slotHex.mode
      : activeTab === 'bossChamfer'
      ? bossChamfer.mode
      : activeTab === 'lathe'
      ? `lathe-${lathe.opType}`
      : activeTab;

  const latheDropdownValue = activeTab === 'utils' ? 'utils' : `lathe-${lathe.opType}`;
  const activeStackCount = machineMode === 'mill' ? jobStack.length : latheStack.length;
  const isEditingStack = machineMode === 'mill' ? Boolean(editingMillStackId) : Boolean(editingLatheStackId);

  const renderParamsContent = () => (
    <div className="space-y-3">
      {/* EDITING-IN-PLACE BANNER */}
      {isEditingStack && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500 bg-amber-950/60 px-2.5 py-2 text-xs text-amber-200">
          <span className="font-bold">✎ Editing Stacked Op</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={machineMode === 'mill' ? handleAddOrUpdateMillStack : handleAddOrUpdateLatheStack}
              className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-500"
            >
              Update Op
            </button>
            <button
              type="button"
              onClick={() => { setEditingMillStackId(null); setEditingLatheStackId(null); }}
              className="rounded bg-slate-800 px-2 py-1 text-[11px]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* UNIFIED OPERATION DROPDOWN */}
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
          {machineMode === 'lathe' ? 'Lathe Cycle / Mode' : 'Mill Operation / Mode'}
        </span>
        {machineMode === 'mill' ? (
          <select
            value={activeTab}
            onChange={(e) => { setExternalGcode(null); setActiveTab(e.target.value as OpTab); }}
            className="min-h-[42px] rounded-lg border border-cyan-600/60 bg-slate-950 px-3 py-2 text-sm font-bold text-slate-100 focus:border-cyan-400 focus:outline-none"
          >
            <optgroup label="Milling Conversational">
              <option value="facing">1. Rectangular Facing</option>
              <option value="boltCircle">2. Bolt Hole Circle (Drill / Tap)</option>
              <option value="holePattern">3. Hole Patterns (Grid / Line / XY)</option>
              <option value="circPocket">4. Circular Pocket</option>
              <option value="rectPocket">5. Rectangular Pocket</option>
              <option value="bossChamfer">6. Circ/Rect Boss &amp; Edge Chamfer</option>
              <option value="slotHex">7. Keyway Slot &amp; Hex / Flats</option>
              <option value="threadMill">8. Thread Milling (ID / OD)</option>
              <option value="engrave">9. Text Engraving (Linear / Arc)</option>
            </optgroup>
            <optgroup label="2.5D CAD Import">
              <option value="cad25d">10. DXF / SVG 2.5D Import</option>
            </optgroup>
            <optgroup label="Shop Utilities">
              <option value="utils">11. External .NC Simulator &amp; Calcs</option>
            </optgroup>
          </select>
        ) : (
          <select
            value={latheDropdownValue}
            onChange={(e) => {
              const val = e.target.value;
              setExternalGcode(null);
              if (val === 'utils') setActiveTab('utils');
              else {
                setActiveTab('lathe');
                setLathe((prev) => ({ ...prev, opType: val.replace('lathe-', '') as LatheOpType }));
              }
            }}
            className="min-h-[42px] rounded-lg border border-amber-500/70 bg-slate-950 px-3 py-2 text-sm font-bold text-slate-100 focus:border-amber-400 focus:outline-none"
          >
            <optgroup label="Lathe Turning Cycles (G18 XZ)">
              <option value="lathe-od-rough">1. OD / ID Rough &amp; Finish (G71 / G70)</option>
              <option value="lathe-face">2. Lathe Facing (Z Passes)</option>
              <option value="lathe-groove-part">3. OD Grooving / Parting (G75)</option>
              <option value="lathe-thread">4. Single-Point Threading (G76)</option>
              <option value="lathe-drill">5. Centerline Peck Drilling (G83)</option>
            </optgroup>
            <optgroup label="2D CAD Profile Turning">
              <option value="lathe-profile-cad">6. DXF / SVG Profile Turning (G71 / G70)</option>
            </optgroup>
            <optgroup label="Shop Utilities">
              <option value="utils">7. External .NC Simulator &amp; Calcs</option>
            </optgroup>
          </select>
        )}
      </label>

      {activeTab !== 'utils' && <ParamDiagram opKey={diagramKey} />}

      {machineMode === 'mill' && selectedMachine.id === 'cubiko-default' && activeTab !== 'utils' && (
        <CubikoPresetsPanel
          units={units}
          isCubikoSelected
          onApplyCncPreset={applyCubikoCncPreset}
          onSelectCubikoMachine={() => handleSelectMachine('cubiko-default')}
        />
      )}

      {activeTab === 'facing' && (
        <div className="grid grid-cols-2 gap-2.5">
          {numInput('Tool #', facing.toolNumber, (v) => setFacing({ ...facing, toolNumber: v }), 1)}
          {numInput('Cutter Dia', facing.toolDiameter, (v) => setFacing({ ...facing, toolDiameter: v }))}
          {numInput('Start X', facing.startX, (v) => setFacing({ ...facing, startX: v }))}
          {numInput('Start Y', facing.startY, (v) => setFacing({ ...facing, startY: v }))}
          {numInput('Length X', facing.lengthX, (v) => setFacing({ ...facing, lengthX: v }))}
          {numInput('Width Y', facing.widthY, (v) => setFacing({ ...facing, widthY: v }))}
          {numInput('Z Top', facing.zTop, (v) => setFacing({ ...facing, zTop: v }))}
          {numInput('Z Final', facing.zBottom, (v) => setFacing({ ...facing, zBottom: v }))}
          {numInput('Stepdown', facing.stepDown, (v) => setFacing({ ...facing, stepDown: v }))}
          {numInput('Stepover %', facing.stepOverPercent, (v) => setFacing({ ...facing, stepOverPercent: v }), 5)}
          {numInput('Edge Overtravel', facing.overtravel, (v) => setFacing({ ...facing, overtravel: Math.max(0, v) }), 0.05)}
          {numInput('R-Plane Z', facing.rPlane, (v) => setFacing({ ...facing, rPlane: v }))}
          {numInput('Safe Z', facing.safeZ, (v) => setFacing({ ...facing, safeZ: v }))}
          {numInput('Spindle RPM', facing.rpm, (v) => setFacing({ ...facing, rpm: v }), 100)}
          {numInput('Feed XY', facing.feedXY, (v) => setFacing({ ...facing, feedXY: v }), 1)}
          {numInput('Plunge Feed', facing.feedPlunge, (v) => setFacing({ ...facing, feedPlunge: v }), 1)}
          {coolantSelect(facing.coolant, (c) => setFacing({ ...facing, coolant: c }))}
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase text-slate-400">Cut Strategy</span>
            <select value={facing.mode} onChange={(e) => setFacing({ ...facing, mode: e.target.value as 'zigzag' | 'oneway' })} className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm">
              <option value="zigzag">Zig-Zag (Bi-Directional)</option>
              <option value="oneway">One-Way (Climb Only)</option>
            </select>
          </label>
        </div>
      )}

      {activeTab === 'boltCircle' && (
        <div className="grid grid-cols-2 gap-2.5">
          {numInput('Tool #', boltCircle.toolNumber, (v) => setBoltCircle({ ...boltCircle, toolNumber: v }), 1)}
          {numInput('Center X', boltCircle.centerX, (v) => setBoltCircle({ ...boltCircle, centerX: v }))}
          {numInput('Center Y', boltCircle.centerY, (v) => setBoltCircle({ ...boltCircle, centerY: v }))}
          {numInput('Bolt Circle Dia', boltCircle.boltCircleDiameter, (v) => setBoltCircle({ ...boltCircle, boltCircleDiameter: v }))}
          {numInput('# of Holes', boltCircle.holeCount, (v) => setBoltCircle({ ...boltCircle, holeCount: Math.max(1, Math.round(v)) }), 1)}
          {numInput('Start Angle°', boltCircle.startAngleDeg, (v) => setBoltCircle({ ...boltCircle, startAngleDeg: v }), 15)}
          {numInput('R-Plane Z', boltCircle.rPlane, (v) => setBoltCircle({ ...boltCircle, rPlane: v }))}
          {numInput('Safe Z', boltCircle.safeZ, (v) => setBoltCircle({ ...boltCircle, safeZ: v }))}
          {numInput('Z Bottom', boltCircle.zBottom, (v) => setBoltCircle({ ...boltCircle, zBottom: v }))}
          {numInput('Peck Q', boltCircle.peckQ, (v) => setBoltCircle({ ...boltCircle, peckQ: v }))}
          {numInput('Dwell P (s)', boltCircle.dwellP, (v) => setBoltCircle({ ...boltCircle, dwellP: Math.max(0, v) }), 0.1)}
          {numInput('RPM', boltCircle.rpm, (v) => setBoltCircle({ ...boltCircle, rpm: v }), 100)}
          {numInput('Feed Rate', boltCircle.feed, (v) => setBoltCircle({ ...boltCircle, feed: v }), 1)}
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase text-slate-400">Cycle</span>
            <select value={boltCircle.cycle} onChange={(e) => setBoltCircle({ ...boltCircle, cycle: e.target.value as BoltCircleParams['cycle'] })} className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm">
              <option value="G81">G81 Drill</option>
              <option value="G82">G82 Spot / Dwell</option>
              <option value="G83">G83 Deep Peck</option>
              <option value="G73">G73 Chip Break</option>
              <option value="G84">G84 Rigid Tap</option>
            </select>
          </label>
          <div className="col-span-2">
            {coolantSelect(boltCircle.coolant, (c) => setBoltCircle({ ...boltCircle, coolant: c }))}
          </div>
        </div>
      )}

      {activeTab === 'holePattern' && <HolePatternPanel params={holePattern} onChange={setHolePattern} />}

      {activeTab === 'circPocket' && (
        <div className="grid grid-cols-2 gap-2.5">
          {numInput('Tool #', circPocket.toolNumber, (v) => setCircPocket({ ...circPocket, toolNumber: v }), 1)}
          {numInput('Tool Dia', circPocket.toolDiameter, (v) => setCircPocket({ ...circPocket, toolDiameter: v }))}
          {numInput('Center X', circPocket.centerX, (v) => setCircPocket({ ...circPocket, centerX: v }))}
          {numInput('Center Y', circPocket.centerY, (v) => setCircPocket({ ...circPocket, centerY: v }))}
          {numInput('Pocket Dia', circPocket.pocketDiameter, (v) => setCircPocket({ ...circPocket, pocketDiameter: v }))}
          {numInput('Z Top', circPocket.zTop, (v) => setCircPocket({ ...circPocket, zTop: v }))}
          {numInput('Z Bottom', circPocket.zBottom, (v) => setCircPocket({ ...circPocket, zBottom: v }))}
          {numInput('Stepdown', circPocket.stepDown, (v) => setCircPocket({ ...circPocket, stepDown: v }))}
          {numInput('Stepover %', circPocket.stepOverPercent, (v) => setCircPocket({ ...circPocket, stepOverPercent: v }), 5)}
          {numInput('Finish Stock', circPocket.finishAllowance, (v) => setCircPocket({ ...circPocket, finishAllowance: v }), 0.005)}
          {numInput('R-Plane Z', circPocket.rPlane, (v) => setCircPocket({ ...circPocket, rPlane: v }))}
          {numInput('Safe Z', circPocket.safeZ, (v) => setCircPocket({ ...circPocket, safeZ: v }))}
          {numInput('RPM', circPocket.rpm, (v) => setCircPocket({ ...circPocket, rpm: v }), 100)}
          {numInput('Feed XY', circPocket.feedXY, (v) => setCircPocket({ ...circPocket, feedXY: v }), 1)}
          {numInput('Plunge/Helix F', circPocket.feedPlunge, (v) => setCircPocket({ ...circPocket, feedPlunge: v }), 1)}
          {coolantSelect(circPocket.coolant, (c) => setCircPocket({ ...circPocket, coolant: c }))}
          <div className="col-span-2 grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
            <button type="button" onClick={() => setCircPocket({ ...circPocket, climb: true })} className={`min-h-[36px] ${circPocket.climb ? 'bg-cyan-600 text-white' : 'bg-slate-950 text-slate-400'}`}>Climb (G03)</button>
            <button type="button" onClick={() => setCircPocket({ ...circPocket, climb: false })} className={`min-h-[36px] ${!circPocket.climb ? 'bg-amber-600 text-white' : 'bg-slate-950 text-slate-400'}`}>Conventional (G02)</button>
          </div>
        </div>
      )}

      {activeTab === 'rectPocket' && (
        <div className="grid grid-cols-2 gap-2.5">
          {numInput('Tool #', rectPocket.toolNumber, (v) => setRectPocket({ ...rectPocket, toolNumber: v }), 1)}
          {numInput('Tool Dia', rectPocket.toolDiameter, (v) => setRectPocket({ ...rectPocket, toolDiameter: v }))}
          {numInput('Center X', rectPocket.centerX, (v) => setRectPocket({ ...rectPocket, centerX: v }))}
          {numInput('Center Y', rectPocket.centerY, (v) => setRectPocket({ ...rectPocket, centerY: v }))}
          {numInput('Length X', rectPocket.lengthX, (v) => setRectPocket({ ...rectPocket, lengthX: v }))}
          {numInput('Width Y', rectPocket.widthY, (v) => setRectPocket({ ...rectPocket, widthY: v }))}
          {numInput('Corner Radius', rectPocket.cornerRadius, (v) => setRectPocket({ ...rectPocket, cornerRadius: v }))}
          {numInput('Z Top', rectPocket.zTop, (v) => setRectPocket({ ...rectPocket, zTop: v }))}
          {numInput('Z Bottom', rectPocket.zBottom, (v) => setRectPocket({ ...rectPocket, zBottom: v }))}
          {numInput('Stepdown', rectPocket.stepDown, (v) => setRectPocket({ ...rectPocket, stepDown: v }))}
          {numInput('Stepover %', rectPocket.stepOverPercent, (v) => setRectPocket({ ...rectPocket, stepOverPercent: Math.max(5, Math.min(95, v)) }), 5)}
          {numInput('Finish Stock', rectPocket.finishAllowance, (v) => setRectPocket({ ...rectPocket, finishAllowance: v }), 0.005)}
          {numInput('R-Plane Z', rectPocket.rPlane, (v) => setRectPocket({ ...rectPocket, rPlane: v }))}
          {numInput('Safe Z', rectPocket.safeZ, (v) => setRectPocket({ ...rectPocket, safeZ: v }))}
          {numInput('RPM', rectPocket.rpm, (v) => setRectPocket({ ...rectPocket, rpm: v }), 100)}
          {numInput('Feed XY', rectPocket.feedXY, (v) => setRectPocket({ ...rectPocket, feedXY: v }), 1)}
          {numInput('Plunge / Ramp F', rectPocket.feedPlunge, (v) => setRectPocket({ ...rectPocket, feedPlunge: v }), 1)}
          {coolantSelect(rectPocket.coolant, (c) => setRectPocket({ ...rectPocket, coolant: c }))}
          <div className="col-span-2 grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
            <button type="button" onClick={() => setRectPocket({ ...rectPocket, climb: true })} className={`min-h-[36px] ${rectPocket.climb ? 'bg-cyan-600 text-white' : 'bg-slate-950 text-slate-400'}`}>Climb (G03)</button>
            <button type="button" onClick={() => setRectPocket({ ...rectPocket, climb: false })} className={`min-h-[36px] ${!rectPocket.climb ? 'bg-amber-600 text-white' : 'bg-slate-950 text-slate-400'}`}>Conventional (G02)</button>
          </div>
        </div>
      )}

      {activeTab === 'bossChamfer' && <BossChamferPanel params={bossChamfer} onChange={setBossChamfer} />}
      {activeTab === 'slotHex' && <SlotHexPanel params={slotHex} onChange={setSlotHex} />}

      {activeTab === 'threadMill' && (
        <div className="grid grid-cols-2 gap-2.5">
          {numInput('Tool #', threadMill.toolNumber, (v) => setThreadMill({ ...threadMill, toolNumber: v }), 1)}
          {numInput('Cutter Dia', threadMill.cutterDiameter, (v) => setThreadMill({ ...threadMill, cutterDiameter: v }))}
          {numInput('Center X', threadMill.centerX, (v) => setThreadMill({ ...threadMill, centerX: v }))}
          {numInput('Center Y', threadMill.centerY, (v) => setThreadMill({ ...threadMill, centerY: v }))}
          {numInput('Major Dia', threadMill.majorDiameter, (v) => setThreadMill({ ...threadMill, majorDiameter: v }))}
          {numInput('Pitch (1/TPI)', threadMill.pitch, (v) => setThreadMill({ ...threadMill, pitch: v }), 0.005)}
          {numInput('Z Top', threadMill.zTop, (v) => setThreadMill({ ...threadMill, zTop: v }))}
          {numInput('Thread Depth', threadMill.threadDepth, (v) => setThreadMill({ ...threadMill, threadDepth: v }))}
          {numInput('Radial Passes', threadMill.radialPasses, (v) => setThreadMill({ ...threadMill, radialPasses: Math.max(1, Math.round(v)) }), 1)}
          {numInput('R-Plane Z', threadMill.rPlane, (v) => setThreadMill({ ...threadMill, rPlane: v }))}
          {numInput('Safe Z', threadMill.safeZ, (v) => setThreadMill({ ...threadMill, safeZ: v }))}
          {numInput('RPM', threadMill.rpm, (v) => setThreadMill({ ...threadMill, rpm: v }), 100)}
          {numInput('Edge Feed', threadMill.feedPerimeter, (v) => setThreadMill({ ...threadMill, feedPerimeter: v }), 1)}
          {coolantSelect(threadMill.coolant, (c) => setThreadMill({ ...threadMill, coolant: c }))}
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase text-slate-400">ID / OD</span>
            <select value={threadMill.threadType} onChange={(e) => setThreadMill({ ...threadMill, threadType: e.target.value as 'ID' | 'OD' })} className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm">
              <option value="ID">Internal (ID)</option>
              <option value="OD">External (OD)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase text-slate-400">Hand &amp; Form</span>
            <select
              value={`${threadMill.hand}-${threadMill.form}`}
              onChange={(e) => {
                const [hand, form] = e.target.value.split('-') as ['RH' | 'LH', 'single' | 'multiform'];
                setThreadMill({ ...threadMill, hand, form });
              }}
              className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm"
            >
              <option value="RH-single">RH Single-Point</option>
              <option value="RH-multiform">RH Multi-Form</option>
              <option value="LH-single">LH Single-Point</option>
              <option value="LH-multiform">LH Multi-Form</option>
            </select>
          </label>
          <label className="col-span-2 flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={threadMill.springPass}
              onChange={(e) => setThreadMill({ ...threadMill, springPass: e.target.checked })}
            />
            Add Final Spring Pass (Zero-Stock Cleanup)
          </label>
        </div>
      )}

      {activeTab === 'engrave' && <EngravingPanel params={engrave} onChange={setEngrave} />}
      {activeTab === 'cad25d' && <CadImportPanel cadDoc={cadDoc} onLoadDoc={setCadDoc} svgDpi={svgDpi} onSvgDpiChange={setSvgDpi} params={cam25d} onChange={setCam25d} />}
      {activeTab === 'lathe' && <LathePanel params={lathe} onChange={setLathe} latheCadDoc={latheCadDoc} onLoadLatheCad={setLatheCadDoc} />}
      {activeTab === 'utils' && (
        <ShopUtilitiesPanel
          activeGcode={result?.gcode ?? ''}
          units={units}
          onSimulateExternalGcode={(txt) => {
            setExternalGcode(txt);
            setMobileTab('simulate');
          }}
        />
      )}

      {/* ADD / UPDATE STACK + MULTI-VISE WCS + POST OPTIONS FOOTER */}
      {activeTab !== 'utils' && (
        <div className="space-y-2.5 border-t border-slate-800 pt-3 text-xs">
          <button
            type="button"
            disabled={machineMode === 'mill' ? !activeOp : activeTab !== 'lathe'}
            onClick={machineMode === 'mill' ? handleAddOrUpdateMillStack : handleAddOrUpdateLatheStack}
            className={`min-h-[38px] w-full rounded-lg px-3 py-2 text-xs font-bold text-white disabled:opacity-40 ${
              isEditingStack ? 'bg-amber-600 hover:bg-amber-500' : 'bg-emerald-700 hover:bg-emerald-600'
            }`}
          >
            {isEditingStack
              ? '✓ Save Changes to Stacked Op'
              : `+ Add to ${machineMode === 'lathe' ? 'Lathe Turret' : 'Multi-Op'} Stack (${activeStackCount})`}
          </button>

          <div className="grid grid-cols-2 gap-2">
            {numInput('Prog O#', programNumber, setProgramNumber, 1)}
            {numInput('Sub P#', subprogramNumber, setSubprogramNumber, 1)}
          </div>

          {/* MULTI-VISE / MULTI-WCS SELECTOR (G54–G59) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase text-slate-400">
                {machineMode === 'mill' ? 'Work Offsets / Multi-Vise Loop' : 'Work Offset (WCS)'}
              </span>
              {machineMode === 'mill' && workOffsets.length > 1 && (
                <span className="rounded bg-cyan-900/60 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300">
                  {workOffsets.length} Vises Active
                </span>
              )}
            </div>
            <div className="grid grid-cols-6 gap-1">
              {ALL_WCS.map((wcs) => {
                const active = workOffsets.includes(wcs);
                return (
                  <button
                    key={wcs}
                    type="button"
                    onClick={() =>
                      machineMode === 'lathe' ? setWorkOffsets([wcs]) : toggleWorkOffset(wcs)
                    }
                    className={`min-h-[34px] rounded border font-mono text-[11px] font-bold transition ${
                      active
                        ? 'border-cyan-500 bg-cyan-600 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    {wcs}
                  </button>
                );
              })}
            </div>
          </div>

          {machineMode === 'mill' ? (
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold uppercase text-slate-400">
                    Max Z Ceiling ({units})
                  </span>
                  <input
                    type="number"
                    step={units === 'inch' ? 0.05 : 1}
                    placeholder="Off"
                    value={maxZPlane}
                    onChange={(e) => setMaxZPlane(e.target.value)}
                    className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-amber-300 placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold uppercase text-slate-400">
                    Global Safe Z ({units})
                  </span>
                  <input
                    type="number"
                    step={units === 'inch' ? 0.05 : 1}
                    placeholder="Per-Op"
                    value={globalSafeZ}
                    onChange={(e) => setGlobalSafeZ(e.target.value)}
                    className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
                <div className="flex flex-wrap gap-3">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={expandCannedCycles} onChange={(e) => setExpandCannedCycles(e.target.checked)} />
                    Expand Canned
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={includeLineNumbers} onChange={(e) => setIncludeLineNumbers(e.target.checked)} />
                    N-Lines
                  </label>
                </div>
                <select
                  aria-label="Drill cycle retract mode"
                  value={drillRetractMode}
                  onChange={(e) => setDrillRetractMode(e.target.value as 'G98' | 'G99')}
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-cyan-300"
                >
                  <option value="G98">G98 (Initial Z)</option>
                  <option value="G99">G99 (R-Plane)</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-3 gap-1.5">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold uppercase text-slate-400">Chuck Z Limit</span>
                  <input
                    type="number"
                    step={units === 'inch' ? 0.1 : 1}
                    placeholder="Off"
                    value={chuckSafeZ}
                    onChange={(e) => setChuckSafeZ(e.target.value)}
                    className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-red-300 placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold uppercase text-slate-400">Safe Idx XØ</span>
                  <input
                    type="number"
                    step={units === 'inch' ? 0.1 : 1}
                    placeholder={selectedMachine.turretSafeX !== undefined ? String(selectedMachine.turretSafeX) : 'G28'}
                    value={latheSafeIdxX}
                    onChange={(e) => setLatheSafeIdxX(e.target.value)}
                    className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold uppercase text-slate-400">Safe Idx Z</span>
                  <input
                    type="number"
                    step={units === 'inch' ? 0.1 : 1}
                    placeholder={selectedMachine.turretSafeZ !== undefined ? String(selectedMachine.turretSafeZ) : 'G28'}
                    value={latheSafeIdxZ}
                    onChange={(e) => setLatheSafeIdxZ(e.target.value)}
                    className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  const renderStackBlock = () =>
    machineMode === 'mill' ? (
      <JobStackPanel
        stack={jobStack}
        editingId={editingMillStackId}
        viewMode={outputViewMode}
        onViewModeChange={(m) => { setExternalGcode(null); setOutputViewMode(m); }}
        onAddCurrent={handleAddOrUpdateMillStack}
        onEdit={handleEditMillStackItem}
        onMove={(idx, dir) => {
          setJobStack((prev) => {
            const t = idx + dir;
            if (t < 0 || t >= prev.length) return prev;
            const c = [...prev];
            [c[idx], c[t]] = [c[t], c[idx]];
            return c;
          });
        }}
        onRemove={(id) => {
          if (editingMillStackId === id) setEditingMillStackId(null);
          setJobStack((prev) => {
            const next = prev.filter((x) => x.id !== id);
            if (next.length === 0) setOutputViewMode('single');
            return next;
          });
        }}
        onClear={() => { setJobStack([]); setEditingMillStackId(null); setOutputViewMode('single'); }}
        canAddCurrent={Boolean(activeOp)}
      />
    ) : (
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-amber-400">
            Lathe Turret Stack ({latheStack.length})
          </h2>
          {latheStack.length > 0 && (
            <button type="button" onClick={() => { setLatheStack([]); setEditingLatheStackId(null); setLatheViewMode('single'); }} className="text-[11px] text-slate-400 hover:text-red-400">
              Clear All
            </button>
          )}
        </div>
        <button
          type="button"
          disabled={activeTab !== 'lathe'}
          onClick={handleAddOrUpdateLatheStack}
          className="mb-2 min-h-[38px] w-full rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-40"
        >
          + Add Lathe Op to Stack
        </button>
        <div className="mb-2 grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-[11px] font-bold">
          <button type="button" onClick={() => setLatheViewMode('single')} className={`py-1.5 ${latheViewMode === 'single' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400'}`}>Single Op</button>
          <button type="button" disabled={latheStack.length === 0} onClick={() => setLatheViewMode('stack')} className={`py-1.5 disabled:opacity-40 ${latheViewMode === 'stack' ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-400'}`}>Combined ({latheStack.length})</button>
        </div>
        <div className="space-y-1.5 text-xs">
          {latheStack.length === 0 ? (
            <p className="rounded bg-slate-950/60 p-2 text-[11px] text-slate-500">
              Stack Face → OD Rough → Drill → Thread → Part-Off into one lathe program.
            </p>
          ) : (
            latheStack.map((item, idx) => {
              const isEd = editingLatheStackId === item.id;
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-1 rounded border px-2 py-1.5 ${
                    isEd ? 'border-amber-500 bg-amber-950/40 ring-1 ring-amber-400' : 'border-slate-800 bg-slate-950'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{idx + 1}. {item.label}</div>
                    <div className="font-mono text-[10px] text-amber-400">
                      T{String(item.params.toolNumber).padStart(2, '0')}{String(item.params.toolNumber).padStart(2, '0')} {isEd ? '· EDITING' : ''}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => handleEditLatheStackItem(item)} title="Edit In-Place" className="rounded bg-amber-700/80 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-amber-600">✎</button>
                    <button type="button" disabled={idx === 0} onClick={() => setLatheStack((prev) => { const c = [...prev]; [c[idx], c[idx - 1]] = [c[idx - 1], c[idx]]; return c; })} className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] disabled:opacity-30">↑</button>
                    <button type="button" disabled={idx === latheStack.length - 1} onClick={() => setLatheStack((prev) => { const c = [...prev]; [c[idx], c[idx + 1]] = [c[idx + 1], c[idx]]; return c; })} className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] disabled:opacity-30">↓</button>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingLatheStackId === item.id) setEditingLatheStackId(null);
                        setLatheStack((prev) => {
                          const next = prev.filter((x) => x.id !== item.id);
                          if (next.length === 0) setLatheViewMode('single');
                          return next;
                        });
                      }}
                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-red-900 hover:text-red-200"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );

  const renderToolsBlock = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            {machineMode === 'lathe' ? 'Turret Tools' : 'Mill Tools'}
          </h2>
          <button type="button" onClick={() => setShowAllTools((v) => !v)} className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400 hover:text-white">
            {showAllTools ? 'Filter' : 'All'}
          </button>
        </div>
        <div className="flex gap-1">
          <button type="button" onClick={handleExportTools} className="rounded bg-slate-800 px-1.5 py-1 text-[10px] font-semibold">Exp</button>
          <label className="cursor-pointer rounded bg-slate-800 px-1.5 py-1 text-[10px] font-semibold">
            Imp
            <input type="file" accept=".json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImportTools(f); e.target.value = ''; }} />
          </label>
          <button type="button" onClick={() => { setEditingTool(null); setToolModalOpen(true); }} className="rounded bg-cyan-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-cyan-500">
            + Add
          </button>
        </div>
      </div>
      <div className="space-y-1.5">
        {visibleTools.map((t) => (
          <div key={t.id} className="flex items-center justify-between gap-1 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-xs hover:border-cyan-500">
            <button type="button" onClick={() => { applyToolToActiveOp(t); setLeftTab('params'); setMobileTab('params'); }} className="min-w-0 flex-1 text-left">
              <div className="truncate font-bold">T{t.toolNumber} — {t.name}</div>
              <div className="font-mono text-[11px] text-slate-400">
                {t.category === 'lathe-od' ? `${t.insertShape ?? 'OD'} · R${t.cornerRadius ?? t.diameter} · S${t.defaultRpm}`
                  : t.category === 'lathe-id' ? `MinØ${t.minBoreDia ?? t.diameter} · S${t.defaultRpm}`
                  : t.category === 'lathe-groove' ? `W${t.diameter} · Q${t.peckQ ?? 0.08} · F${t.defaultFeedXY}`
                  : t.category === 'lathe-thread' ? `${t.threadAngle ?? 60}° ${t.threadSide ?? 'OD'} · P${t.tpiOrPitch ?? t.diameter}`
                  : `Ø${t.diameter} | S${t.defaultRpm} | F${t.defaultFeedXY || t.defaultFeedPlunge}`}
              </div>
            </button>
            <div className="flex gap-1">
              <button type="button" onClick={() => { setEditingTool(t); setToolModalOpen(true); }} className="rounded bg-slate-800 px-2 py-1 text-[10px]">✎</button>
              <button type="button" onClick={async () => { await dbApi.deleteTool(t.id); await reloadDb(true); }} className="rounded bg-slate-800 px-2 py-1 text-[10px] text-slate-400 hover:bg-red-900 hover:text-red-200">✕</button>
            </div>
          </div>
        ))}
      </div>
      {machineMode === 'mill' && (
        <CubikoPresetsPanel
          units={units}
          isCubikoSelected={selectedMachine.id === 'cubiko-default'}
          onApplyCncPreset={applyCubikoCncPreset}
          onSelectCubikoMachine={() => handleSelectMachine('cubiko-default')}
        />
      )}
    </div>
  );

  const renderJobsBlock = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Saved Offline Jobs</h2>
        <button type="button" disabled={activeTab === 'utils'} onClick={handleSaveJob} className="rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-40">
          + Save Current
        </button>
      </div>
      <div className="space-y-1.5 text-xs">
        {savedJobs.length === 0 && <p className="text-slate-500">No saved setups yet.</p>}
        {savedJobs.map((j) => (
          <div key={j.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2">
            <button type="button" onClick={() => handleLoadJob(j)} className="truncate text-left font-semibold hover:text-cyan-400">
              {j.name}
            </button>
            <button type="button" onClick={async () => { await dbApi.deleteJob(j.id); await reloadDb(true); }} className="ml-2 text-slate-500 hover:text-red-400">✕</button>
          </div>
        ))}
      </div>
      {machineMode === 'mill' && (
        <CubikoPresetsPanel
          units={units}
          isCubikoSelected={selectedMachine.id === 'cubiko-default'}
          onApplyCncPreset={applyCubikoCncPreset}
          onSelectCubikoMachine={() => handleSelectMachine('cubiko-default')}
        />
      )}
    </div>
  );

  return (
    <div className={`${theme === 'light' ? 'shop-light' : ''} flex h-screen flex-col overflow-hidden bg-slate-950 text-slate-100`}>
      {/* COMPACT TOP HEADER */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? 'Hide Left Panel for Wider View' : 'Show Left Panel'}
            className="hidden rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-bold hover:border-cyan-400 lg:inline-flex"
          >
            {sidebarOpen ? '◧ Hide Panel' : '◧ Show Panel'}
          </button>

          <h1 className="text-base font-extrabold tracking-tight text-cyan-400">ShopGCode</h1>

          <div className="flex overflow-hidden rounded-lg border border-slate-700 text-xs font-extrabold">
            <button type="button" onClick={() => handleMachineModeChange('mill')} className={`px-2.5 py-1.5 ${machineMode === 'mill' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400'}`}>MILL</button>
            <button type="button" onClick={() => handleMachineModeChange('lathe')} className={`px-2.5 py-1.5 ${machineMode === 'lathe' ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-400'}`}>LATHE</button>
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="status-pill flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-semibold hover:border-cyan-500"
          >
            <span className="max-w-[130px] truncate text-slate-200 sm:max-w-none">{selectedMachine.name}</span>
            <span className="status-unit-badge rounded bg-cyan-600 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
              {units === 'inch' ? 'IN · G20' : 'MM · G21'}
            </span>
          </button>

          {storageMode === 'folder' && (
            <button
              type="button"
              onClick={handleSyncFolderNow}
              className={`hidden items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold sm:inline-flex ${
                folderNeedsReconnect
                  ? 'border-amber-600 bg-amber-950/60 text-amber-300'
                  : 'border-emerald-700 bg-emerald-950/50 text-emerald-300'
              }`}
            >
              📁 {folderNeedsReconnect ? `Reconnect /${folderName ?? 'Folder'}` : `/${folderName ?? 'Synced'}`}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {machineMode === 'mill' && (
            <div className="hidden overflow-hidden rounded-lg border border-slate-700 text-xs font-bold sm:flex">
              <button type="button" onClick={() => setCoordMode('G90')} className={`px-2 py-1.5 ${coordMode === 'G90' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400'}`}>G90</button>
              <button type="button" onClick={() => setCoordMode('G91')} className={`px-2 py-1.5 ${coordMode === 'G91' ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-400'}`}>G91</button>
            </div>
          )}

          <select
            value={subprogramMode}
            onChange={(e) => setSubprogramMode(e.target.value as SubprogramMode)}
            className="hidden rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs font-semibold md:block"
          >
            <option value="none">Main Only</option>
            <option value="m98">Sub (M98 P{subprogramNumber})</option>
            <option value="m97">Sub Local (M97 P{subprogramNumber})</option>
            <option value="linuxcnc">LinuxCNC Sub</option>
          </select>

          <div className="hidden overflow-hidden rounded-lg border border-slate-700 text-[11px] font-bold lg:flex">
            {([['split', 'Split'], ['plot', 'Plot'], ['code', 'Code']] as Array<[WorkspaceSplit, string]>).map(([m, label]) => (
              <button key={m} type="button" onClick={() => setWorkspaceSplit(m)} className={`px-2 py-1.5 ${workspaceSplit === m ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400'}`}>
                {label}
              </button>
            ))}
          </div>

          <div className="hidden xl:block"><StorageMeter /></div>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-bold hover:border-cyan-400"
          >
            <span>⚙</span>
            <span className="hidden sm:inline">Settings</span>
          </button>

          <span className={`hidden rounded-full px-2 py-0.5 text-[10px] font-bold uppercase xl:inline ${isOnline ? 'bg-emerald-900/60 text-emerald-300' : 'bg-amber-900/60 text-amber-300'}`}>
            {isOnline ? 'Online' : 'Offline'}
          </span>
        </div>
      </header>

      {/* CORRUPTION RECOVERY / FOLDER RECONNECT ALERTS */}
      {(folderWarnings.length > 0 || (storageMode === 'folder' && folderNeedsReconnect)) && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-700 bg-amber-950/60 px-4 py-1.5 text-xs text-amber-200">
          <div>
            {folderWarnings.length > 0
              ? `⚠ ${folderWarnings.join(' ')}`
              : `📁 Local Folder "/${folderName ?? 'Shop'}" needs permission after reload to continue syncing.`}
          </div>
          <div className="flex gap-2">
            {folderNeedsReconnect && (
              <button type="button" onClick={handleSyncFolderNow} className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white">Reconnect Folder</button>
            )}
            {folderWarnings.length > 0 && (
              <button type="button" onClick={() => setFolderWarnings([])} className="rounded bg-slate-800 px-2 py-1 text-[11px]">Dismiss</button>
            )}
          </div>
        </div>
      )}

      {/* ==================== DESKTOP CAM WORKSPACE (lg+) ==================== */}
      <div className="hidden min-h-0 flex-1 overflow-hidden p-3 lg:flex lg:gap-3">
        {sidebarOpen && (
          <aside className="flex w-[370px] shrink-0 flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
            <div className="grid shrink-0 grid-cols-4 border-b border-slate-800 text-xs font-bold">
              {(
                [
                  ['params', 'Params'],
                  ['stack', `Stack (${activeStackCount})`],
                  ['tools', 'Tools'],
                  ['jobs', 'Jobs'],
                ] as Array<[LeftTab, string]>
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setLeftTab(tab)}
                  className={`py-2.5 transition ${
                    leftTab === tab
                      ? 'border-b-2 border-cyan-400 bg-slate-950/60 text-cyan-400'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-3.5">
              {leftTab === 'params' && renderParamsContent()}
              {leftTab === 'stack' && renderStackBlock()}
              {leftTab === 'tools' && renderToolsBlock()}
              {leftTab === 'jobs' && renderJobsBlock()}
            </div>
          </aside>
        )}

        <section className="flex min-w-0 flex-1 flex-col gap-2.5 overflow-hidden">
          {isExternalMode && (
            <div className="flex shrink-0 items-center justify-between rounded-lg border border-cyan-600 bg-cyan-950/40 px-3 py-1.5 text-xs text-cyan-200">
              <span>Simulating External G-Code File</span>
              <button type="button" onClick={() => setExternalGcode(null)} className="rounded bg-slate-800 px-2 py-0.5 font-bold text-white">Return to Generator</button>
            </div>
          )}

          {error ? (
            <div className="rounded-xl border border-red-700 bg-red-950/60 p-4 text-sm text-red-200">
              <strong>Parameter Error:</strong> {error}
            </div>
          ) : (
            result && (
              <>
                {result.warnings.length > 0 && (
                  <div role="alert" className="shrink-0 space-y-1 rounded-lg border border-amber-600/80 bg-amber-950/60 px-3 py-2 text-xs text-amber-200">
                    {result.warnings.map((w) => (
                      <div key={w}>⚠ {w}</div>
                    ))}
                  </div>
                )}

                <div className={`grid min-h-0 flex-1 gap-3 ${workspaceSplit === 'split' ? 'grid-cols-12' : 'grid-cols-1'}`}>
                  {workspaceSplit !== 'code' && (
                    <div className={workspaceSplit === 'split' ? 'col-span-7 flex min-h-0 flex-col' : 'flex min-h-0 flex-col'}>
                      <Backplotter
                        gcode={result.gcode}
                        isLathe={!isExternalMode && machineMode === 'lathe'}
                        operation={previewOp}
                        lathePlot={lathePlot}
                        maxZPlane={!isExternalMode && machineMode === 'mill' ? parsedMaxZPlane : undefined}
                        chuckSafeZ={!isExternalMode && machineMode === 'lathe' ? parsedChuckSafeZ : undefined}
                        onActiveLineChange={setActiveSimLine}
                        jumpToLine={jumpToLine}
                        expanded={workspaceSplit === 'plot'}
                        onToggleExpand={() => setWorkspaceSplit((v) => (v === 'plot' ? 'split' : 'plot'))}
                      />
                    </div>
                  )}

                  {workspaceSplit !== 'plot' && (
                    <div className={workspaceSplit === 'split' ? 'col-span-5 flex min-h-0 flex-col' : 'flex min-h-0 flex-col'}>
                      <SyncedGcodeViewer
                        title={
                          isExternalMode
                            ? 'External G-Code'
                            : machineMode === 'lathe'
                            ? `Lathe (${latheViewMode === 'stack' ? 'Turret Stack' : 'G18'}${subprogramMode !== 'none' ? ` · ${subprogramMode.toUpperCase()}` : ''})`
                            : `G-Code (${coordMode}${workOffsets.length > 1 ? ` · ${workOffsets.length} Vises` : ''}${outputViewMode === 'stack' ? ' · Stacked' : ''})`
                        }
                        gcode={result.gcode}
                        activeLineIndex={activeSimLine}
                        onLineClick={(line) => setJumpToLine({ line, nonce: Date.now() })}
                        fileExtension={selectedMachine.fileExtension}
                        copied={copied}
                        onSetupSheet={() => setSetupSheetOpen(true)}
                        onDnc={() => requestPostAction('dnc')}
                        onCopy={() => requestPostAction('copy')}
                        onSaveUsb={() => requestPostAction('usb')}
                        onDownload={() => requestPostAction('download')}
                      />
                    </div>
                  )}
                </div>

                <div className="shop-card flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs">
                  <div className="flex flex-wrap gap-3 font-mono">
                    <span><span className="text-slate-400">X:</span> {result.bounds.minX.toFixed(3)}..{result.bounds.maxX.toFixed(3)}</span>
                    <span><span className="text-slate-400">Y:</span> {result.bounds.minY.toFixed(3)}..{result.bounds.maxY.toFixed(3)}</span>
                    <span className="text-amber-300"><span className="text-slate-400">Z:</span> {result.bounds.minZ.toFixed(3)}..{result.bounds.maxZ.toFixed(3)}</span>
                    <span className="text-emerald-400">Est ~{result.estimatedSeconds}s</span>
                  </div>
                  <div className="text-[11px] text-amber-300">
                    <strong>⚠ Dry-Run Required:</strong> Verify all code before cutting; operator assumes all liability.
                  </div>
                </div>
              </>
            )
          )}
        </section>
      </div>

      {/* ==================== MOBILE / TABLET WORKSPACE (< lg) ==================== */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 pb-20 lg:hidden">
        {mobileTab === 'params' && (
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5">{renderParamsContent()}</div>
        )}

        {mobileTab === 'simulate' && (
          <div className="flex flex-1 flex-col gap-2.5">
            {error ? (
              <div className="rounded-xl border border-red-700 bg-red-950/60 p-4 text-sm text-red-200">{error}</div>
            ) : (
              result && (
                <>
                  {result.warnings.length > 0 && (
                    <div role="alert" className="space-y-1 rounded-lg border border-amber-600/80 bg-amber-950/60 px-3 py-2 text-xs text-amber-200">
                      {result.warnings.map((w) => (
                        <div key={w}>⚠ {w}</div>
                      ))}
                    </div>
                  )}
                  <div className="h-[58vh] min-h-[340px]">
                    <Backplotter
                      gcode={result.gcode}
                      isLathe={!isExternalMode && machineMode === 'lathe'}
                      operation={previewOp}
                      lathePlot={lathePlot}
                      maxZPlane={!isExternalMode && machineMode === 'mill' ? parsedMaxZPlane : undefined}
                      chuckSafeZ={!isExternalMode && machineMode === 'lathe' ? parsedChuckSafeZ : undefined}
                      onActiveLineChange={setActiveSimLine}
                      jumpToLine={jumpToLine}
                    />
                  </div>
                  <div className="shop-card grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-900 p-2.5 font-mono text-xs">
                    <div>X: {result.bounds.minX.toFixed(3)}..{result.bounds.maxX.toFixed(3)}</div>
                    <div>Y: {result.bounds.minY.toFixed(3)}..{result.bounds.maxY.toFixed(3)}</div>
                    <div className="text-amber-300">Z: {result.bounds.minZ.toFixed(3)}..{result.bounds.maxZ.toFixed(3)}</div>
                    <div className="text-emerald-400">Est: ~{result.estimatedSeconds}s</div>
                  </div>
                </>
              )
            )}
          </div>
        )}

        {mobileTab === 'gcode' && result && (
          <div className="flex flex-1 flex-col gap-2">
            {result.warnings.length > 0 && (
              <div role="alert" className="space-y-1 rounded-lg border border-amber-600/80 bg-amber-950/60 px-3 py-2 text-xs text-amber-200">
                {result.warnings.map((w) => (
                  <div key={w}>⚠ {w}</div>
                ))}
              </div>
            )}
            <div className="rounded-lg border border-amber-700/70 bg-amber-950/30 px-3 py-2 text-[11px] text-amber-200">
              <strong>⚠ Dry-Run Required:</strong> Always verify and dry-run all G-code above the part before cutting. You assume all liability for crashes or damage.
            </div>
            <div className="h-[64vh] min-h-[360px]">
              <SyncedGcodeViewer
                title={machineMode === 'lathe' ? 'Lathe G-Code' : `G-Code (${coordMode})`}
                gcode={result.gcode}
                activeLineIndex={activeSimLine}
                onLineClick={(line) => { setJumpToLine({ line, nonce: Date.now() }); setMobileTab('simulate'); }}
                fileExtension={selectedMachine.fileExtension}
                copied={copied}
                onSetupSheet={() => setSetupSheetOpen(true)}
                onDnc={() => requestPostAction('dnc')}
                onCopy={() => requestPostAction('copy')}
                onSaveUsb={() => requestPostAction('usb')}
                onDownload={() => requestPostAction('download')}
              />
            </div>
          </div>
        )}

        {mobileTab === 'tools' && (
          <div className="space-y-4">
            {renderStackBlock()}
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">{renderToolsBlock()}</div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">{renderJobsBlock()}</div>
          </div>
        )}
      </div>

      {/* MOBILE / TABLET BOTTOM NAV */}
      <nav className="shop-card fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-slate-800 bg-slate-900 lg:hidden">
        {(
          [
            ['params', '⚙ Params'],
            ['simulate', '▶ Simulate'],
            ['gcode', '</> G-Code'],
            ['tools', `🔧 Tools (${activeStackCount})`],
          ] as Array<[MobileTab, string]>
        ).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMobileTab(tab)}
            className={`min-h-[54px] text-xs font-bold transition ${
              mobileTab === tab ? 'border-t-2 border-cyan-400 bg-slate-950/70 text-cyan-400' : 'text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* ==================== MODALS ==================== */}
      {storageModalOpen && (
        <FirstRunStorageModal
          isFirstRun={isFirstRunChoice}
          currentMode={storageMode}
          currentFolderName={folderName}
          onChooseBrowser={handleChooseBrowserStorage}
          onChooseLocalFolder={handleChooseLocalFolder}
          onClose={() => setStorageModalOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          machines={machines}
          selectedMachineId={selectedMachineId}
          onSelectMachine={handleSelectMachine}
          onOpenMachineManager={() => { setSettingsOpen(false); setMachineMgrOpen(true); }}
          units={units}
          onChangeUnits={handleChangeUnits}
          theme={theme}
          onChangeTheme={handleThemeChange}
          storageMode={storageMode}
          folderName={folderName}
          folderNeedsReconnect={folderNeedsReconnect}
          onOpenStorageSwitcher={() => { setSettingsOpen(false); setIsFirstRunChoice(false); setStorageModalOpen(true); }}
          onSyncFolderNow={handleSyncFolderNow}
          canInstallPwa={Boolean(installPrompt)}
          isStandalonePwa={isStandalonePwa}
          onInstallPwa={async () => {
            if (!installPrompt) return;
            await installPrompt.prompt();
            await installPrompt.userChoice;
            setInstallPrompt(null);
          }}
          onExportFullBackup={handleExportFullBackup}
          onImportFullBackup={handleImportFullBackup}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {machineMgrOpen && (
        <MachineManagerModal
          machines={machines}
          selectedMachineId={selectedMachineId}
          onSelectMachine={handleSelectMachine}
          onSaveMachine={async (m) => { await dbApi.saveMachine(m); await reloadDb(true); }}
          onDeleteMachine={async (id) => { await dbApi.deleteMachine(id); await reloadDb(true); }}
          onClose={() => setMachineMgrOpen(false)}
        />
      )}

      {setupSheetOpen && result && (
        <SetupSheetModal
          programNumber={programNumber}
          programName={previewOp?.name ?? (machineMode === 'lathe' ? `LATHE ${lathe.opType.toUpperCase()}` : activeTab.toUpperCase())}
          machine={selectedMachine}
          units={units}
          workOffset={workOffsets.join(', ')}
          modeLabel={machineMode === 'lathe' ? 'Lathe (G18)' : `Mill (${coordMode})`}
          gcode={result.gcode}
          bounds={result.bounds}
          estimatedSeconds={result.estimatedSeconds}
          setupMeta={setupMeta}
          onSaveMeta={async (m) => { setSetupMeta(m); await dbApi.saveSetupMeta(m); await mirrorToFolder({ setupMeta: m }); }}
          onClose={() => setSetupSheetOpen(false)}
        />
      )}

      {toolModalOpen && (
        <ToolManagerModal
          initialTool={editingTool}
          units={units}
          defaultIsLathe={machineMode === 'lathe'}
          onSave={handleSaveTool}
          onClose={() => { setToolModalOpen(false); setEditingTool(null); }}
        />
      )}

      {dncOpen && result && <DncPanel gcode={result.gcode} machine={selectedMachine} onClose={() => setDncOpen(false)} />}

      {pendingAction && (
        <DisclaimerModal
          actionLabel={
            pendingAction === 'copy'
              ? 'Copy G-Code'
              : pendingAction === 'usb'
              ? 'Save to USB / Folder'
              : pendingAction === 'download'
              ? 'Download File'
              : 'Open DNC Transfer'
          }
          onCancel={() => setPendingAction(null)}
          onConfirm={(skip) => {
            if (skip) setDisclaimerAccepted(true);
            const act = pendingAction;
            setPendingAction(null);
            executePostAction(act);
          }}
        />
      )}
    </div>
  );
}