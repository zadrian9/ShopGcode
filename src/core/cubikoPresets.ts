import cubikoPresetsRaw from '../data/cubiko_presets.json';
import type { UnitSystem } from './ir';

export interface CubikoCncPreset {
  id: string;
  material: string;
  spindle: string;
  cutDepthPerPassMm: number;
  feedRateMmMin: number;
  spindleSpeedRpm: number | null;
  tool: string;
  remarks: string | null;
}

export interface CubikoLaserPreset {
  id: string;
  material: string;
  operation: 'engrave' | 'cut';
  powerPercent: number;
  speedPercent: number;
  note: string | null;
}

export interface CubikoPresetCatalog {
  metadata: {
    name: string;
    sourceUrl: string;
    units: {
      cnc: {
        cutDepthPerPassMm: string;
        feedRateMmMin: string;
        spindleSpeedRpm: string;
      };
      laser: {
        powerPercent: string;
        speedPercent: string;
      };
    };
  };
  cnc: CubikoCncPreset[];
  laser: CubikoLaserPreset[];
}

export const CUBIKO_PRESETS = cubikoPresetsRaw as CubikoPresetCatalog;

export const CUBIKO_SPECS = {
  workAreaMm: { x: 145, y: 110, z: 40 },
  maxRpm: 10000,
  maxFeedMmMin: 2000,
  firmware: 'GRBL 1.1h',
  baudRate: 115200,
} as const;

export interface CubikoCncOpValues {
  stepDown: number;
  feedXY: number;
  feedPlunge: number;
  rpm: number;
  toolDiameter: number;
  coolant: 'off';
}

/**
 * Converts a Cubiko CNC preset (stored in metric mm & mm/min) into active job units.
 */
export function getCubikoCncOpValues(preset: CubikoCncPreset, units: UnitSystem): CubikoCncOpValues {
  const toolDiameterMm =
    preset.tool === '3.175 Single-Flute End Mill'
      ? 3.175
      : preset.tool === 'Tapered Bit' || preset.tool === 'Pen'
        ? 0.5
        : 3.175;

  const feedPlungeMmMin = Math.max(30, Math.round(preset.feedRateMmMin * 0.35));
  const rpm = preset.spindleSpeedRpm ?? 0;

  if (units === 'inch') {
    const r4 = (v: number) => Math.round((v / 25.4) * 10000) / 10000;
    const r2 = (v: number) => Math.round((v / 25.4) * 100) / 100;
    return {
      stepDown: r4(preset.cutDepthPerPassMm),
      feedXY: r2(preset.feedRateMmMin),
      feedPlunge: r2(feedPlungeMmMin),
      rpm,
      toolDiameter: r4(toolDiameterMm),
      coolant: 'off',
    };
  }

  return {
    stepDown: preset.cutDepthPerPassMm,
    feedXY: preset.feedRateMmMin,
    feedPlunge: feedPlungeMmMin,
    rpm,
    toolDiameter: toolDiameterMm,
    coolant: 'off',
  };
}

/**
 * Estimates laser feed rate in mm/min from Cubiko's percentage speed setting.
 */
export function estimateLaserFeedMmMin(speedPercent: number): number {
  return Math.round((speedPercent / 100) * CUBIKO_SPECS.maxFeedMmMin);
}
