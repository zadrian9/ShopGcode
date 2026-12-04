export type ControllerType =
  | 'fanuc'
  | 'haas'
  | 'haas-classic'
  | 'linuxcnc'
  | 'grbl'
  | 'siemens'
  | 'heidenhain';
export type UnitSystem = 'inch' | 'mm';
export type CoordMode = 'G90' | 'G91';
export type SubprogramMode = 'none' | 'm98' | 'm97' | 'linuxcnc';
export type DrillCycleType = 'G81' | 'G82' | 'G83' | 'G73' | 'G84';

export interface MachineProfile {
  id: string;
  name: string;
  controller: ControllerType;
  defaultUnits: UnitSystem;
  usePercentWrapper: boolean;
  programNumberPrefix: 'O' | 'none';
  programNumberDigits: 4 | 5;
  commentStyle: 'paren' | 'semicolon';
  supportsCannedCycles: boolean;
  supportsSubprograms?: boolean;
  supportsCoolant?: boolean;
  rigidTapRequiresM29: boolean;
  safeStartLine: string;
  endRetractLine: string;
  fileExtension: string;
  maxRpm?: number;
  maxFeed?: number;
  workAreaMm?: { x: number; y: number; z: number };
  defaultBaudRate?: number;
  turretSafeX?: number;
  turretSafeZ?: number;
}

export interface PostOptions {
  machine: MachineProfile;
  units: UnitSystem;
  coordMode: CoordMode;
  subprogramMode: SubprogramMode;
  programNumber: number;
  subprogramNumber: number;
  workOffset: string;
  /** Optional Multi-Vise / Multi-WCS list (e.g., ['G54', 'G55', 'G56']) */
  workOffsets?: string[];
  expandCannedCycles: boolean;
  includeLineNumbers: boolean;
  optionalStopBeforeTool: boolean;
  subprogramStartsAtDatum: boolean;
  maxZPlane?: number;
  globalSafeZ?: number;
  drillRetractMode?: 'G98' | 'G99';
  toolLibrary?: Array<{
    toolNumber: number;
    name: string;
    category: string;
    fluteLength?: number;
    diameter?: number;
    maxReach?: number;
    minBoreDia?: number;
  }>;
}

export type IRCommand =
  | { type: 'comment'; text: string }
  | { type: 'toolChange'; toolNumber: number; hOffset: number; dOffset: number; description?: string }
  | { type: 'spindle'; rpm: number; dir: 'cw' | 'ccw' | 'off' }
  | { type: 'coolant'; mode: 'flood' | 'mist' | 'off' }
  | { type: 'cutterComp'; mode: 'G40' | 'G41' | 'G42'; dOffset?: number }
  | { type: 'rapid'; x?: number; y?: number; z?: number }
  | { type: 'linear'; x?: number; y?: number; z?: number; feed?: number }
  | {
      type: 'arc';
      cw: boolean;
      x: number;
      y: number;
      z?: number;
      cx: number;
      cy: number;
      feed?: number;
    }
  | {
      type: 'drillCycle';
      cycle: DrillCycleType;
      holes: Array<{ x: number; y: number }>;
      zBottom: number;
      rPlane: number;
      retractZ: number;
      peckQ?: number;
      dwellP?: number;
      feed: number;
      rpm?: number;
    };

export interface ToolpathOperation {
  name: string;
  datumX: number;
  datumY: number;
  safeZ: number;
  commands: IRCommand[];
  cadPreview?: Array<{ points: Array<{ x: number; y: number }>; closed: boolean }>;
}

export interface BoundingBox {
  minX: number; maxX: number;
  minY: number; maxY: number;
  minZ: number; maxZ: number;
}

export interface PostResult {
  gcode: string;
  bounds: BoundingBox;
  estimatedSeconds: number;
  warnings: string[];
}

export const DEFAULT_MACHINES: Record<string, MachineProfile> = {
  fanuc: {
    id: 'fanuc-default',
    name: 'Fanuc 0i / 31i Mill',
    controller: 'fanuc',
    defaultUnits: 'inch',
    usePercentWrapper: true,
    programNumberPrefix: 'O',
    programNumberDigits: 4,
    commentStyle: 'paren',
    supportsCannedCycles: true,
    supportsSubprograms: true,
    supportsCoolant: true,
    rigidTapRequiresM29: true,
    safeStartLine: 'G17 G40 G49 G80 G90',
    endRetractLine: 'G91 G28 Z0.\nG28 Y0.\nG90',
    fileExtension: '.nc',
    maxRpm: 10000,
    maxFeed: 400,
    defaultBaudRate: 9600,
  },
  haas: {
    id: 'haas-default',
    name: 'Haas NGC Mill',
    controller: 'haas',
    defaultUnits: 'inch',
    usePercentWrapper: true,
    programNumberPrefix: 'O',
    programNumberDigits: 5,
    commentStyle: 'paren',
    supportsCannedCycles: true,
    supportsSubprograms: true,
    supportsCoolant: true,
    rigidTapRequiresM29: false,
    safeStartLine: 'G17 G40 G49 G80 G90',
    endRetractLine: 'G53 G00 Z0.\nG53 G00 Y0.',
    fileExtension: '.nc',
    maxRpm: 8100,
    maxFeed: 650,
    defaultBaudRate: 115200,
  },
  'haas-classic': {
    id: 'haas-classic-default',
    name: 'Haas Classic (Pre-NGC)',
    controller: 'haas-classic',
    defaultUnits: 'inch',
    usePercentWrapper: true,
    programNumberPrefix: 'O',
    programNumberDigits: 5,
    commentStyle: 'paren',
    supportsCannedCycles: true,
    supportsSubprograms: true,
    supportsCoolant: true,
    rigidTapRequiresM29: false,
    safeStartLine: 'G00 G17 G40 G49 G80 G90',
    endRetractLine: 'G91 G28 Z0.\nG28 Y0.\nG90',
    fileExtension: '.nc',
    maxRpm: 7500,
    maxFeed: 500,
    defaultBaudRate: 9600,
  },
  linuxcnc: {
    id: 'linuxcnc-default',
    name: 'LinuxCNC / PathPilot',
    controller: 'linuxcnc',
    defaultUnits: 'inch',
    usePercentWrapper: false,
    programNumberPrefix: 'none',
    programNumberDigits: 4,
    commentStyle: 'paren',
    supportsCannedCycles: true,
    supportsSubprograms: true,
    supportsCoolant: true,
    rigidTapRequiresM29: false,
    safeStartLine: 'G17 G40 G49 G80 G90 G64 P0.001',
    endRetractLine: 'G53 G00 Z0.',
    fileExtension: '.ngc',
    maxRpm: 10000,
    maxFeed: 200,
    defaultBaudRate: 115200,
  },
  grbl: {
    id: 'grbl-default',
    name: 'GRBL / Hobby CNC',
    controller: 'grbl',
    defaultUnits: 'mm',
    usePercentWrapper: false,
    programNumberPrefix: 'none',
    programNumberDigits: 4,
    commentStyle: 'semicolon',
    supportsCannedCycles: false,
    supportsSubprograms: false,
    supportsCoolant: true,
    rigidTapRequiresM29: false,
    safeStartLine: 'G17 G90 G94',
    endRetractLine: 'G53 G0 Z0',
    fileExtension: '.nc',
    maxRpm: 24000,
    maxFeed: 3000,
    defaultBaudRate: 115200,
  },
  cubiko: {
    id: 'cubiko-default',
    name: 'Genmitsu Cubiko (GRBL 1.1)',
    controller: 'grbl',
    defaultUnits: 'mm',
    usePercentWrapper: false,
    programNumberPrefix: 'none',
    programNumberDigits: 4,
    commentStyle: 'semicolon',
    supportsCannedCycles: false,
    supportsSubprograms: false,
    supportsCoolant: false,
    rigidTapRequiresM29: false,
    safeStartLine: 'G17 G90 G94',
    endRetractLine: 'G53 G0 Z0',
    fileExtension: '.nc',
    maxRpm: 10000,
    maxFeed: 2000,
    workAreaMm: { x: 145, y: 110, z: 40 },
    defaultBaudRate: 115200,
  },
  siemens: {
    id: 'siemens-default',
    name: 'Siemens SINUMERIK 840D / ONE',
    controller: 'siemens',
    defaultUnits: 'mm',
    usePercentWrapper: false,
    programNumberPrefix: 'none',
    programNumberDigits: 4,
    commentStyle: 'semicolon',
    supportsCannedCycles: false,
    supportsSubprograms: false,
    supportsCoolant: true,
    rigidTapRequiresM29: false,
    safeStartLine: 'G17 G40 G90 G94',
    endRetractLine: 'SUPA G00 Z0 D0',
    fileExtension: '.mpf',
    maxRpm: 12000,
    maxFeed: 10000,
    defaultBaudRate: 115200,
  },
  heidenhain: {
    id: 'heidenhain-default',
    name: 'Heidenhain TNC7 / iTNC (ISO)',
    controller: 'heidenhain',
    defaultUnits: 'mm',
    usePercentWrapper: false,
    programNumberPrefix: 'none',
    programNumberDigits: 4,
    commentStyle: 'semicolon',
    supportsCannedCycles: false,
    supportsSubprograms: false,
    supportsCoolant: true,
    rigidTapRequiresM29: false,
    safeStartLine: 'G17 G40 G90 G94',
    endRetractLine: 'G00 Z0 M91',
    fileExtension: '.i',
    maxRpm: 18000,
    maxFeed: 10000,
    defaultBaudRate: 115200,
  },
};