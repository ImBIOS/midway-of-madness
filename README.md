# Midway Oracle

[Midway Oracle](https://imbios.github.io/midway-of-madness/) is a free Dota 2 Midway of Madness guide and desktop companion. Compare heroes, plan your build and check prices while you play Dark Carnival Act II.

[Open the draft tool](https://imbios.github.io/midway-of-madness/) · [Compact HUD](https://imbios.github.io/midway-of-madness/#hud) · [Windows x64 download](https://github.com/ImBIOS/midway-of-madness/releases/latest/download/MidwayOracle-windows-x64.zip) · [Windows SHA-256](https://github.com/ImBIOS/midway-of-madness/releases/latest/download/MidwayOracle-windows-x64.zip.sha256) · [Linux x86-64 download](https://imbios.github.io/midway-of-madness/downloads/midway-linux-x86_64.tar.gz) · [SHA-256](https://imbios.github.io/midway-of-madness/downloads/SHA256SUMS)

## Midway of Madness guides

- [Hero builds and win rates](https://imbios.github.io/midway-of-madness/heroes/) include public match records, teammate results and individual hero guides.
- [Item recipes](https://imbios.github.io/midway-of-madness/items/) and [Antiques](https://imbios.github.io/midway-of-madness/antiques/) show components, upgrades and fees.
- [Event NPC offers](https://imbios.github.io/midway-of-madness/npcs/) explain the rewards and tradeoffs for each choice.
- [Shop odds and reroll costs](https://imbios.github.io/midway-of-madness/shop/) include round limits and an explanation of how the calculator estimates offer chances.

## Features

- **Step-by-step Play Guide.** Pick your hero and follow a zero-setup round-by-round checklist from Round 1 to Round 14 (Cogliacci), including your #1 Antique bait component, core early/mid/late items, top Souvenirs and Ability Augments, and active-round Event NPC cheat sheet.
- **Hero item rankings.** Compare final inventories by 95% Wilson lower bound, win rate or popularity. Filter to long games, high-rank teams or the hero’s shop pool. Expand an item for its complete recipe or compare pairs.
- **Native Blood desktop.** The Windows and Linux clients use GTK 3, an embedded snapshot, an optional local GSI listener and a local run journal. See the [desktop guide](desktop/README.md) for supported features. Use the web HUD on other platforms.
- **Hero Picker & Team Synergy.** Compare OpenDota wins, sample sizes, dates and rank groups. The guide shows how teammate results, role balance and optional personal history contribute to each draft score.
- **Item recipes.** Search the Codex by item or ingredient. Recipes expand inline down to base items, including duplicates, alternate paths, upgrade levels and recipe fees. Price differences and disabled recipes are marked.
- **Shop Calculator & Event NPCs.** Estimates shop odds using Valve's weights and a model of draws without replacement. Each recommendation shows the relevant prices or offer values and explains the judgment behind it. Public matches do not report individual NPC choices.

## Winning builds

Open [Windranger’s guide](https://imbios.github.io/midway-of-madness/#guide/windrunner) or select any hero. **Winning builds** ranks up to three exact six-slot inventories. Switch to a smaller core to see observed flex options. Choose **Track this build** to replace that hero’s shop targets. The planner considers four unfinished goals at a time, prioritizing confirmed affordable offers. Reroll estimates cover all remaining eligible goals.

The default requires two appearances and orders by the lower 95% Wilson bound. Lower the minimum to one to include single observations. The API exposes the same rankings at `/api/heroes/windrunner/builds?group=all&sort=confidence&min=2`. See [sampling details](collector/README.md).

## Plan an item build

Open **Item build planner** in [Play Match](https://imbios.github.io/midway-of-madness/#guide) or [Shop Calc](https://imbios.github.io/midway-of-madness/#shop). Track up to four unfinished goals at a time. Additional tracked items enter the plan as you mark earlier ones owned. Enter each inventory copy separately. The planner shares offers, discounts and inventory with Shop Calc. Changing rounds clears temporary offers. Resetting a run also clears inventory.

The forecast starts with your current wallet. Adjust the assumed share of each round’s per-player gold pool, credited after that round. The 100% default is a full-pool scenario. The planner reports the minimum constant share needed for its displayed purchase dates. A life reserve keeps that amount unspent. Rerolls, sales and other expenses are excluded. Update the wallet after purchases and remove consumed parts when editing inventory manually.

The planner compares purchase orders, waiting versus taking affordable upgrades, and buying up to one known component in advance. It prioritizes tracked completions, total completions, higher summed lower win bounds for completed items, earlier combined purchase rounds and lower spend, in that order. It applies shop limits to list prices and treats future offers and recipe availability as conditional. It budgets listed fees and marks inferred price gaps. A component can be consumed only once across the roadmap.

Automatic suggestions aim for one Antique and fill remaining slots with core equipment. Within each group, the planner sorts by matched personal comparisons won minus lost, then current affordable offers or ready recipes, then observed item rank and remaining price. Role fit is a fallback for Antiques without observations. Public hero statistics do not establish whether buying a particular item improves your chances.

## Compare your own choices

Use **Log what you did** on the shop card to compare priced choices. A personal override requires a full shop, matching offer prices, reroll fee and affordable choices. Earlier entries without prices stay in Run history. The separate higher-rank estimate counts new items above your best affordable unowned offer that would fit the budget at list price after paying the reroll fee and protecting the reserve.

Open **Run history** in Play Guide, Shop, NPC Offers or Codex. Pick an action and add the alternatives you actually had. Select **Start run and log choice** to save your first decision. Check the displayed hero, difficulty, round, lives and gold before each entry. The journal also records the inventory and shop offers currently entered in the app.

Finish with a win or loss and enter the last round played. A run counts as clearing a round if you reached a later round or won. For a comparison, the app counts the first decision per finished run with the same hero, patch, difficulty, round, lives and selected options available. Gold, inventory and teammate differences can still affect the result.

The app shows 95% Wilson intervals for observed win rates. It calls out a personal favorite only when every option has observations and the leading interval sits above all the others. This is a conservative display rule. It cannot establish that a choice caused a win. Shop probabilities estimate whether an item appears. Role fit, spending priorities and perk order remain judgment calls.

The journal keeps one unfinished run and up to 200 completed runs in browser storage. It sends no history to a server. Use **Undo last choice**, **Discard run** or **Clear history** to remove entries. Clearing browser storage also removes the journal.

## Data and privacy

The client does not read game memory or modify the game binary. The web app runs screenshot OCR locally. The native desktop client uses the system Tesseract executable for screenshot recognition. The server provides public data and a stateless decision API. The web app calculates personalized decisions locally, so run history stays in the browser.

## Daily data pipeline

The [GitHub Actions workflow](.github/workflows/daily-update-and-deploy.yml) schedules a daily refresh at `04:00 UTC` using Bun.

1. Fetches Valve's base item recipes, Dark Carnival overrides, scripts and localization from `SteamDatabase/GameTracking-Dota2`.
2. Queries OpenDota Explorer SQL (`game_mode = 19` and `lobby_type = 12`) for the latest 5,000,000 match IDs.
3. Samples up to 250 eligible matches and resolves item IDs with [the inventory collector](collector/README.md). A Valve revision change starts a fresh sample.
4. Validates `public/data/midway-data.json` and runs the Vitest suite.
5. Renders the draft, reference guides and [sitemap](https://imbios.github.io/midway-of-madness/sitemap.xml) from the same snapshot. Checks the generated HTML, canonical URLs, structured data, page links and assets before publishing to GitHub Pages.

## Local development

```bash
bun install
bun run data:update
bun run data:verify
bun run test
bun run dev
```

### Better Fullstack service

The generated Better Fullstack 2.8.1 workspace uses the existing React and Vite client at the root, the Hono API in `apps/server` and shared configuration under `packages`. The Dockerfile builds both and serves them from one origin. Build locally with the public origin including its trailing slash.

```sh
SITE_URL=http://localhost:3000/ bun run build:full
bun run start
curl http://localhost:3000/api/health
curl http://localhost:3000/api/heroes/legion_commander/items
curl -H 'Content-Type: application/json' -d '{"hero":"legion_commander","round":7,"gold":3120,"targets":["item_bfury"],"offers":["item_bfury"],"discount":"item_bfury"}' http://localhost:3000/api/decision
```

In Coolify, use the Dockerfile on the main branch, port 3000 and health path `/api/health`. Set the build argument `SITE_URL` to the deployment URL for canonical links. The production service starts from the image snapshot and checks the published daily files hourly. Both must match the same Valve revision and be at least as recent as the loaded versions. A failed refresh retains the last working data.

Use `bun run build` for static hosting, then `bun run site:verify`. Use `bun run desktop:build` on Linux. For Windows, see the [native build guide](desktop/README.md#build-and-test).

## Feedback and issues

Open a GitHub issue at [ImBIOS/midway-of-madness/issues](https://github.com/ImBIOS/midway-of-madness/issues) to report a wrong mechanic, request a hero or NPC rule change, or report an overlay bug.

## Buy, save or reroll

Enter the regular offers and mark the discount in Play Match or Shop Calc. The top decision uses the first confirmed purchase in the forecast, including an early part if that improves the plan. Otherwise it favors a reroll only with a full shop and a better than even chance of seeing a new affordable goal, or a positive chance in the last shop. Those thresholds express a spending preference. The odds combine target weights without double counting hits, using gold after the roll, held parts and skipped affordable offers. The model omits pins, special slots and future discounts.

Log the action you took on the card and finish the run in Run history. For the same hero, patch, difficulty, round and lives, the first logged shop decision containing all currently affordable choices counts once per run. A personal preference can override the budget rule when its lower 95% Wilson bound exceeds every other upper bound. A reroll still needs a complete shop. Teams, inventory, prices and player skill can differ. These observations cannot establish the best winning probability.
