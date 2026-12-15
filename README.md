# Midway Oracle

Data-driven tactical companion and open-source Desktop Overlay for Dota 2 Midway of Madness (Dark Carnival Act II).

- Live Web App: [https://imbios.github.io/midway-of-madness/](https://imbios.github.io/midway-of-madness/)
- Compact Steam / Web Overlay HUD: [https://imbios.github.io/midway-of-madness/#hud](https://imbios.github.io/midway-of-madness/#hud)
- Desktop Overlay Releases (Windows, Linux, macOS): [GitHub Releases](https://github.com/ImBIOS/midway-of-madness/releases/latest)

## Features

- **Step-by-step Play Guide.** Pick your hero and follow a zero-setup round-by-round checklist from Round 1 to Round 14 (Cogliacci), including your #1 Antique bait component, core early/mid/late items, top Souvenirs and Ability Augments, and active-round Event NPC cheat sheet.
- **Desktop Overlay + Valve GSI + Local Screen OCR.** Native Tauri v2 always-on-top transparent HUD (`F8` show/hide, `F9` local Screen OCR scan, `F10` click-through lock) that listens to official Valve `-gamestateintegration` HTTP POSTs for live Hero, Gold, and Owned Components, and uses offline local OCR (`tesseract.js` WASM + native screen capture) to read Funhouse Shop offers, Event NPCs, and Souvenir/Augment popups.
- **Hero Picker & 4-Hero Team Synergy.** Ranks all 31 heroes by teammate-adjusted win rate and Divine+ performance from millions of recent OpenDota public runs, with all 465 hero duos and optional live exact-lineup OpenDota SQL queries.
- **Valve-Exact Shop Calculator & 16 Event NPCs.** Computes roll odds directly from Valve's `dark_carnival_game_mode.vdata` constants (12x upgrade bait, 0.75x Antique effectiveness, 0.05x skipped-affordable penalty, quadratic reroll cost) and rates every offer across all 16 Funhouse Event NPCs.

## VAC safety & privacy

Midway Oracle is 100% read-only and open source:

- **Valve GSI** uses Valve's official `-gamestateintegration` localhost JSON webhook (`127.0.0.1:41905/gsi`).
- **Screen OCR** reads only local screen pixels inside an offline WebAssembly worker (no screenshots leave your PC).
- **Zero memory reading, zero DLL injection, and zero game file modification.**

## Daily data pipeline

GitHub Actions runs `.github/workflows/daily-update-and-deploy.yml` every day at `04:00 UTC` using Bun:

1. Fetches Valve's Dark Carnival scripts and localization from `SteamDatabase/GameTracking-Dota2`.
2. Queries OpenDota Explorer SQL (`game_mode = 19` and `lobby_type = 12`) for the latest 5,000,000 match IDs.
3. Validates `public/data/midway-data.json` with `scripts/verify-data.mjs` and runs the Vitest suite before building and deploying to GitHub Pages.

## Local development

```bash
bun install
bun run data:update
bun run data:verify
bun run test
bun run dev
```

Build the production web bundle with `bun run build`, or build the native desktop overlay with:

```bash
bun run desktop:build
```

## Feedback and issues

Open a GitHub issue at [ImBIOS/midway-of-madness/issues](https://github.com/ImBIOS/midway-of-madness/issues) to report a wrong mechanic, request a hero or NPC rule change, or report an overlay bug.
