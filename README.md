# Midway Oracle

Data-driven tactical companion and open-source Desktop Overlay for Dota 2 Midway of Madness (Dark Carnival Act II).

- Live Web App: [https://imbios.github.io/midway-of-madness/](https://imbios.github.io/midway-of-madness/)
- Compact Steam / Web Overlay HUD: [https://imbios.github.io/midway-of-madness/#hud](https://imbios.github.io/midway-of-madness/#hud)
- Desktop Overlay Releases (Windows, Linux, macOS): [GitHub Releases](https://github.com/ImBIOS/midway-of-madness/releases/latest)

## Features

- **Step-by-step Play Guide.** Pick your hero and follow a zero-setup round-by-round checklist from Round 1 to Round 14 (Cogliacci), including your #1 Antique bait component, core early/mid/late items, top Souvenirs and Ability Augments, and active-round Event NPC cheat sheet.
- **Desktop Overlay + Valve GSI + Local Offline Screen OCR.** Native Tauri v2 always-on-top transparent HUD (`Alt+F8` show/hide, `Alt+F9` local Screen OCR scan, `Alt+F10` click-through lock, plus System Tray controls so Dota 2's `F8` Quickbuy and `F9` Pause stay untouched). Listens to official Valve `-gamestateintegration` HTTP POSTs for live Hero, Gold, and Owned Components, and runs locally bundled offline OCR (`tesseract.js` WASM + English traineddata) to read Funhouse Shop offers, Event NPCs, and Souvenir/Augment popups.
- **Hero Picker & Team Synergy.** Compare OpenDota wins, sample sizes, dates and rank groups. The guide shows how teammate results, role balance and optional personal history contribute to each draft score.
- **Item recipes.** Search the Codex by item or ingredient. Recipes expand inline down to base items, including duplicates, alternate paths, upgrade levels and recipe fees. Price differences and disabled recipes are marked.
- **Shop Calculator & Event NPCs.** Estimates shop odds using Valve's weights and a model of draws without replacement. Each recommendation shows the relevant prices or offer values and explains the judgment behind it. Public matches do not report individual NPC choices.

## VAC safety & privacy

Midway Oracle is 100% read-only and open source:

- **Valve GSI** uses Valve's official `-gamestateintegration` localhost JSON webhook (`127.0.0.1:41905/gsi`, rejecting browser cross-origin headers).
- **Screen OCR** reads only local screen pixels inside a locally bundled offline WebAssembly worker (no screenshots leave your PC and no OCR scripts are fetched from external CDNs).
- **Zero memory reading, zero DLL injection, and zero game binary/asset edits** (1-click setup only writes Valve's official GSI `.cfg` file in `cfg/gamestate_integration/`).

## Daily data pipeline

GitHub Actions runs `.github/workflows/daily-update-and-deploy.yml` every day at `04:00 UTC` using Bun:

1. Fetches Valve's base item recipes, Dark Carnival overrides, scripts and localization from `SteamDatabase/GameTracking-Dota2`.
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
