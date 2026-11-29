# ShopGCode — Conversational CNC Mill & Lathe PWA

An offline-first Progressive Web App for conversational CNC Mill & Lathe G-code generation, 2.5D DXF/SVG CAM, toolpath backplotting, and Web Serial DNC transfer.

**Live App (GitHub Pages):** `https://zadrian9.github.io/ShopGcode/`

---

## Features

- **Mill Conversational Operations:** Facing, Bolt Circle, Hole Pattern, Circular & Rectangular Pockets, Boss/Contour Chamfering, Slot & Hex Milling, Thread Milling, and Stick-Font Engraving (linear & circular).
- **2.5D CAD Import:** Import DXF and SVG geometry for pocketing, profiling, and drilling.
- **Lathe Conversational Engine:** OD/ID Rough & Finish Turning, Grooving/Parting, Threading, Drilling, and 2-axis CAD profile turning.
- **Multi-Controller Post-Processor:** Fanuc, Haas (Modern & Classic), and LinuxCNC profiles with `G90`/`G91` support, canned-cycle expansion, and M97/M98 subprograms.
- **Interactive Backplotter & Synced G-Code Viewer:** Step-by-step single-block simulation with XY, XZ, and Isometric views.
- **Local-First Shop Storage:** IndexedDB offline cache + optional Direct Local Folder JSON sync (File System Access API with `.bak` recovery), Printable Setup Sheets, Tool & Machine Managers, and Web Serial DNC drip-feed.

---

## Safety Notice

> **Always dry-run and verify all generated G-code before cutting.**
> Run single-block, graphics prove-out, or above-part dry runs with reduced rapid override to confirm tool clearances, work offsets, tool length offsets, spindle speeds, and feedrates. You are solely responsible for verifying all NC output prior to running it on any machine tool.

---

## Local Development

```bash
npm install
npm run dev       # Start Vite dev server with PWA support
npm run lint      # Run oxlint static analysis
npm test          # Run Vitest unit & G-code safety tests
npm run verify    # Run Vitest + TypeScript check + production Vite build
```

---

## Deploying to GitHub Pages

1. Push this directory as the root of the `zadrian9/ShopGcode` repository on the `main` branch.
2. In GitHub repository settings, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. The included workflow at `.github/workflows/deploy.yml` automatically runs `npm ci`, `npm run verify`, and deploys `dist/` to `https://zadrian9.github.io/ShopGcode/`.

---

## License

This project is dual-licensed:

- **Open Source License — GNU AGPLv3:** Free to use, study, modify, and share under the terms of the [GNU Affero General Public License v3.0](LICENSE). Any modifications or hosted/networked deployments of modified versions must be made available as source code under the same AGPLv3 terms.
- **Commercial License:** If you wish to use, redistribute, or incorporate ShopGCode in a closed-source, proprietary, or commercial product without complying with GNU AGPLv3 source-disclosure obligations, please contact the repository owner (`@zadrian9`) to obtain a commercial license.
