# ShopGCode Project Guidelines

## Generator-to-UI Parameter Parity
- Every machining parameter defined in `*Params` interfaces (`src/core/generators/*.ts`, `src/core/cad/cam25d.ts`, `src/core/lathe/latheEngine.ts`) that affects generated G-code must have a corresponding UI input in `src/App.tsx` or its dedicated panel component (`src/components/*Panel.tsx`).
- When adding, renaming, or removing any parameter in a generator or lathe engine, update the corresponding panel UI, `App.tsx` unit-conversion (`handleChangeUnits`), and saved-job snapshot handling in the same change.

## CNC Post-Processor & Safety Invariants
- Preserve Fanuc/Haas explicit decimal-point formatting on `X/Y/Z/I/J/R/F` words and embedded dry-run/liability header comments.
- Preserve Max Z Plane (`maxZPlane`) auto-clamping and warnings, `G98`/`G99` drill retract selection, machine `maxRpm`/`maxFeed` clamping (with inch/mm conversion), tool LOC (`fluteLength`) / reach (`maxReach`) / minimum bore (`minBoreDia`) warnings, and lathe `chuckSafeZ` keep-out + safe turret index (`turretSafeX`/`turretSafeZ`) handling.

## Security, Modals & Modern Web Hygiene
- Never use `document.write`, `innerHTML`, or raw HTML string interpolation with user-entered metadata or G-code comments (e.g., `SetupSheetModal.tsx` must build DOM nodes programmatically via `createElement` + `textContent`).
- Wrap all modal overlays in `src/components/ModalDialog.tsx` (native `<dialog>` + `showModal()`) rather than custom `div` backdrops.

## Verification
- On Windows PowerShell, invoke npm scripts via `npm.cmd`.
- Before finishing any code change, run `npm.cmd run lint` (0 warnings, 0 errors) and `npm.cmd run verify` (`vitest run && tsc -b && vite build`).
