export type ControllerType = 'fanuc' | 'haas' | 'haas-classic' | 'linuxcnc' | 'grbl';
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
  rigidTapRequiresM29: boolean;
  safeStartLine: string;
  endRetractLine: string;
  fileExtension: string;
  maxRpm?: number;
  maxFeed?: number;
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

export const DEFAULT_MACHINES: Record<ControllerType, MachineProfile> = {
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
    rigidTapRequiresM29: true,
    safeStartLine: 'G17 G40 G49 G80 G90',
    endRetractLine: 'G91 G28 Z0.\nG28 Y0.\nG90',
    fileExtension: '.nc',
    maxRpm: 10000,
    maxFeed: 400,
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
    rigidTapRequiresM29: false,
    safeStartLine: 'G17 G40 G49 G80 G90',
    endRetractLine: 'G53 G00 Z0.\nG53 G00 Y0.',
    fileExtension: '.nc',
    maxRpm: 8100,
    maxFeed: 500,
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
    rigidTapRequiresM29: false,
    safeStartLine: 'G00 G17 G40 G49 G80 G90',
    endRetractLine: 'G91 G28 Z0.\nG28 Y0.\nG90',
    fileExtension: '.nc',
    maxRpm: 7500,
    maxFeed: 300,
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
    rigidTapRequiresM29: false,
    safeStartLine: 'G17 G40 G49 G80 G90 G64 P0.001',
    endRetractLine: 'G53 G00 Z0.',
    fileExtension: '.ngc',
    maxRpm: 5000,
    maxFeed: 200,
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
    rigidTapRequiresM29: false,
    safeStartLine: 'G17 G90 G94',
    endRetractLine: 'G53 G0 Z0.',
    fileExtension: '.nc',
    maxRpm: 24000,
    maxFeed: 3000,
  },
};