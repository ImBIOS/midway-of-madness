# Midway Oracle

[Midway Oracle](https://imbios.github.io/midway-of-madness/) is a free Dota 2 Midway of Madness guide and desktop overlay. Compare heroes, plan your build and check prices while you play Dark Carnival Act II.

[Open the draft tool](https://imbios.github.io/midway-of-madness/) · [Compact HUD](https://imbios.github.io/midway-of-madness/#hud) · [Download the desktop overlay](https://github.com/ImBIOS/midway-of-madness/releases/latest)

## Midway of Madness guides

- [Hero builds and win rates](https://imbios.github.io/midway-of-madness/heroes/) include public match records, teammate results and individual hero guides.
- [Item recipes](https://imbios.github.io/midway-of-madness/items/) and [Antiques](https://imbios.github.io/midway-of-madness/antiques/) show components, upgrades and fees.
- [Event NPC offers](https://imbios.github.io/midway-of-madness/npcs/) explain the rewards and tradeoffs for each choice.
- [Shop odds and reroll costs](https://imbios.github.io/midway-of-madness/shop/) include round limits and an explanation of how the calculator estimates offer chances.

## Features

- **Step-by-step Play Guide.** Pick your hero and follow a zero-setup round-by-round checklist from Round 1 to Round 14 (Cogliacci), including your #1 Antique bait component, core early/mid/late items, top Souvenirs and Ability Augments, and active-round Event NPC cheat sheet.
- **Desktop Overlay + Valve GSI + Local Offline Screen OCR.** Native Tauri v2 always-on-top transparent HUD (`Alt+F8` show/hide, `Alt+F9` local Screen OCR scan, `Alt+F10` click-through lock, plus System Tray controls so Dota 2's `F8` Quickbuy and `F9` Pause stay untouched). Listens to official Valve `-gamestateintegration` HTTP POSTs for live Hero, Gold, and Owned Components, and runs locally bundled offline OCR (`tesseract.js` WASM + English traineddata) to read Funhouse Shop offers, Event NPCs, and Souvenir/Augment popups.
- **Hero Picker & Team Synergy.** Compare OpenDota wins, sample sizes, dates and rank groups. The guide shows how teammate results, role balance and optional personal history contribute to each draft score.
- **Item recipes.** Search the Codex by item or ingredient. Recipes expand inline down to base items, including duplicates, alternate paths, upgrade levels and recipe fees. Price differences and disabled recipes are marked.
- **Shop Calculator & Event NPCs.** Estimates shop odds using Valve's weights and a model of draws without replacement. Each recommendation shows the relevant prices or offer values and explains the judgment behind it. Public matches do not report individual NPC choices.

## Plan an item build

Open **Item build planner** in [Play Match](https://imbios.github.io/midway-of-madness/#guide) or [Shop Calc](https://imbios.github.io/midway-of-madness/#shop). Track up to four unfinished goals at a time. Additional tracked items enter the plan as you mark earlier ones owned. Enter each inventory copy separately. The planner shares offers, discounts and inventory with Shop Calc. Changing rounds clears temporary offers. Resetting a run also clears inventory.

The forecast starts with your current wallet. Adjust the assumed share of each round’s per-player gold pool, credited after that round. The 100% default is a full-pool scenario. The planner reports the minimum constant share needed for its displayed purchase dates. A life reserve keeps that amount unspent. Rerolls, sales and other expenses are excluded. Update the wallet after purchases and remove consumed parts when editing inventory manually.

The planner compares purchase orders, waiting versus taking affordable upgrades, and buying up to one known component in advance. It prioritizes tracked completions, total completions, earlier combined purchase rounds and lower spend, in that order. It applies shop limits to list prices and treats future offers and recipe availability as conditional. It budgets listed fees and marks inferred price gaps. A component can be consumed only once across the roadmap.

Automatic suggestions aim for one Antique and fill remaining slots with core equipment. Within each group, the planner sorts by matched personal comparisons won minus lost, then current affordable offers or ready recipes, then remaining price. The guide’s initial Antique is a role-based preference. Public hero statistics do not establish whether buying a particular item improves your chances.

## Compare your own choices

Open **Run history** in Play Guide, Shop, NPC Offers or Codex. Pick an action and add the alternatives you actually had. Select **Start run and log choice** to save your first decision. Check the displayed hero, difficulty, round, lives and gold before each entry. The journal also records the inventory and shop offers currently entered in the app.

Finish with a win or loss and enter the last round played. A run counts as clearing a round if you reached a later round or won. For a comparison, the app counts the first decision per finished run with the same hero, patch, difficulty, round, lives and selected options available. Gold, inventory and teammate differences can still affect the result.

The app shows 95% Wilson intervals for observed win rates. It calls out a personal favorite only when every option has observations and the leading interval sits above all the others. This is a conservative display rule. It cannot establish that a choice caused a win. Shop probabilities estimate whether an item appears. Role fit, spending priorities and perk order remain judgment calls.

The journal keeps one unfinished run and up to 200 completed runs in local browser or desktop app storage. It sends no history to a server. Use **Undo last choice**, **Discard run** or **Clear history** to remove entries. Clearing browser storage also removes the journal.

## VAC safety & privacy

Midway Oracle is 100% read-only and open source:

- **Valve GSI** uses Valve's official `-gamestateintegration` localhost JSON webhook (`127.0.0.1:41905/gsi`, rejecting browser cross-origin headers).
- **Screen OCR** reads only local screen pixels inside a locally bundled offline WebAssembly worker (no screenshots leave your PC and no OCR scripts are fetched from external CDNs).
- **Zero memory reading, zero DLL injection, and zero game binary/asset edits** (1-click setup only writes Valve's official GSI `.cfg` file in `cfg/gamestate_integration/`).

## Daily data pipeline

The [GitHub Actions workflow](.github/workflows/daily-update-and-deploy.yml) schedules a daily refresh at `04:00 UTC` using Bun.

1. Fetches Valve's base item recipes, Dark Carnival overrides, scripts and localization from `SteamDatabase/GameTracking-Dota2`.
2. Queries OpenDota Explorer SQL (`game_mode = 19` and `lobby_type = 12`) for the latest 5,000,000 match IDs.
3. Validates `public/data/midway-data.json` and runs the Vitest suite.
4. Renders the draft, reference guides and [sitemap](https://imbios.github.io/midway-of-madness/sitemap.xml) from the same snapshot. Checks the generated HTML, canonical URLs, structured data, page links and assets before publishing to GitHub Pages.

## Local development

```bash
bun install
bun run data:update
bun run data:verify
bun run test
bun run dev
```

Build the production web bundle with `bun run build`, then run `bun run site:verify` and `bun run preview`. The build uses the public dataset only. The browser loads saved preferences when it starts the interactive app.

The site URL in [pages.tsx](scripts/site/pages.tsx) sets the base for canonical links, sharing metadata and the sitemap. Change it if you publish a fork at another address.

To build the native desktop overlay, run

```bash
bun run desktop:build
```

## Feedback and issues

Open a GitHub issue at [ImBIOS/midway-of-madness/issues](https://github.com/ImBIOS/midway-of-madness/issues) to report a wrong mechanic, request a hero or NPC rule change, or report an overlay bug.

## Buy, save or reroll

Enter the regular offers and mark the discount in Play Match or Shop Calc. The top decision uses the first confirmed purchase in the forecast, including an early part if that improves the plan. Otherwise it favors a reroll only with a full shop and a better than even chance of seeing a new affordable goal, or a positive chance in the last shop. Those thresholds express a spending preference. The odds combine target weights without double counting hits, using gold after the roll, held parts and skipped affordable offers. The model omits pins, special slots and future discounts.

Log the action you took on the card and finish the run in Run history. For the same hero, patch, difficulty, round and lives, the first logged shop decision containing all currently affordable choices counts once per run. A personal preference can override the budget rule when its lower 95% Wilson bound exceeds every other upper bound. A reroll still needs a complete shop. Teams, inventory, prices and player skill can differ. These observations cannot establish the best winning probability.

The production engine is TypeScript. The standalone Blood 0.0.29 experiment in `experiments/decision` tests the fallback action rule given an already selected purchase and computed odds. Run `blood test` or `blood test --engine vm` there. It is independent of the release build.
