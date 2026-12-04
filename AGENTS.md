# ShopGCode Project Guidelines

## Scope & Architecture
- **Overview:** Offline-first React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + `vite-plugin-pwa` v2 conversational CNC Mill & Lathe G-code generator and simulator PWA, deployed to `https://zadrian9.github.io/ShopGcode/`.
- **Key Entry Points & Directories:**
  - `src/App.tsx`: App state, inline Mill operation panels, global post-processor & safety options, unit conversion (`handleChangeUnits`), and desktop/mobile workspace layouts.
  - `src/components/`: Dedicated operation panels (`*Panel.tsx`), interactive canvas `Backplotter.tsx`, `SyncedGcodeViewer.tsx`, `DncPanel.tsx` (Web Serial), `SetupSheetModal.tsx`, `ToolManagerModal.tsx`, `MachineManagerModal.tsx`, and `ModalDialog.tsx`.
  - `src/core/`: IR & machine profiles (`ir.ts`), Mill post-processor (`postProcessor.ts`), simulator parser (`gcodeParser.ts`), Mill generators (`generators/`), 2.5D DXF/SVG CAM (`cad/`), Lathe engine (`lathe/latheEngine.ts`), and unit/safety tests (`__tests__/gcodeSafety.test.ts`).
  - `src/storage/`: IndexedDB persistence (`db.ts`) and File System Access API local-folder JSON sync with `.bak` recovery (`localFolderSync.ts`).

## Current Status & Priorities
- **Implemented:** 10 Mill conversational & 2.5D DXF/SVG modes, 6 Lathe turning & CAD modes, Multi-Op Job & Turret stacks, Multi-Vise WCS (`G54`–`G59`), interactive backplotter, Web Serial DNC (with GRBL 115200/8N1 defaults), printable Setup Sheet, Tool/Machine managers, Genmitsu Cubiko CNC & Laser material presets (`src/data/cubiko_presets.json` / `src/core/cubikoPresets.ts`), machine profiles for Fanuc, Haas NGC/Classic, LinuxCNC/PathPilot, GRBL/Cubiko, Siemens SINUMERIK 840D (`.mpf`), and Heidenhain TNC7 ISO (`.i`), Max Z ceiling auto-clamping, `G98`/`G99` drill retract, machine RPM/feed/travel-envelope checks, tool LOC/reach/min-bore checks, lathe chuck keep-out & safe turret index, full generator-to-UI parameter parity, and automated GitHub Pages deployment (`.github/workflows/deploy.yml`).
- **Next / Optional Enhancements:** Fixture/clamp keep-out Z warnings, high-feed `G01` safe Z approach mode, and configurable inter-tool retract (`G53` / `G28` / `G30`).

## Generator-to-UI Parameter Parity
- Every machining parameter defined in `*Params` interfaces (`src/core/generators/*.ts`, `src/core/cad/cam25d.ts`, `src/core/lathe/latheEngine.ts`) that affects generated G-code must have a corresponding UI input in `src/App.tsx` or its dedicated panel component (`src/components/*Panel.tsx`).
- When adding, renaming, or removing any parameter in a generator or lathe engine, update the corresponding panel UI, `App.tsx` unit-conversion (`handleChangeUnits`), and saved-job snapshot handling in the same change.

## CNC Post-Processor & Safety Invariants
- Preserve Fanuc/Haas explicit decimal-point formatting on `X/Y/Z/I/J/R/F` words and embedded dry-run/liability header comments.
- Preserve Max Z Plane (`maxZPlane`) auto-clamping and warnings, `G98`/`G99` drill retract selection, machine `maxRpm`/`maxFeed` clamping (with inch/mm conversion), `workAreaMm` travel-envelope warnings, controller-specific arc/dwell/subprogram/coolant rules (GRBL `M00`/inlined subs/no `M07`, Fanuc integer-ms `G04 P`, LinuxCNC metric `G64 P0.025`, Siemens `D1`/`SUPA`/`G71`/`G04 F`, Heidenhain `%O#### G71`/absolute `I`/`J` in `G90`/`M91`), tool LOC (`fluteLength`) / reach (`maxReach`) / minimum bore (`minBoreDia`) warnings, and lathe `chuckSafeZ` keep-out + safe turret index (`turretSafeX`/`turretSafeZ`) handling.

## Security, Modals & Modern Web Hygiene
- Never use `document.write`, `innerHTML`, or raw HTML string interpolation with user-entered metadata or G-code comments (e.g., `SetupSheetModal.tsx` must build DOM nodes programmatically via `createElement` + `textContent`).
- Wrap all modal overlays in `src/components/ModalDialog.tsx` (native `<dialog>` + `showModal()`) rather than custom `div` backdrops.

## Verification
- On Windows PowerShell, invoke npm scripts via `npm.cmd`.
- Before finishing any code change, run `npm.cmd run lint` (0 warnings, 0 errors) and `npm.cmd run verify` (`vitest run && tsc -b && vite build`).
