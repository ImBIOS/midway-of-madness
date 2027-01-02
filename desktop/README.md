# Midway Oracle for Windows and Linux

The x86-64 desktop companion runs offline. Blood calls GTK 3 directly and embeds the public game and inventory snapshots in the executable. You can use the shop calculator without Dota or a server.

## Run the app

**Windows 10 or 11 x64** — Extract the entire ZIP, then open `MidwayOracle\bin\MidwayOracle.exe`. Keep the DLLs and the `share` directory with the program. The archive includes GTK. If Windows reports a missing Visual C++ runtime, install the [Microsoft x64 redistributable](https://aka.ms/vs/17/release/vc_redist.x64.exe). Windows saves your journal in `%LOCALAPPDATA%\MidwayOracle\runs.json`. To update, close the app and extract the new archive into a fresh directory.

**Linux x86-64** — Install GTK 3. On Ubuntu 24.04 the package is `libgtk-3-0t64`. Extract the release archive and run `./midway` in a graphical session. Use **Keep on top** to keep the window visible over a windowed game.

1. Pick your hero. Select all runs, runs of at least 35 minutes, or rank tier 70 and above.
2. Choose the 95% Wilson lower bound, usage frequency or raw win rate. **Won / held** counts wins and games where the item appeared in a final inventory.
3. Click a ranked item to target it. Clear **Target** to use the first three unowned, priced hero-pool items in the selected ranking. If there are no observations, choose a target manually.
4. Enter the round, gold, reserve and rerolls already used this round. Type an item name in each offer field or pick one from the list. Select the discounted slot. The limited offer uses Valve's default limited discount.
5. Separate owned item names with commas. A new round clears offers and rerolls. Changing heroes also clears your target and inventory.
6. Open **Recipes** for the current targets and offers. Each tree lists nested components, repeated ingredients, alternative paths and known fees. Offer headings use the offered price. Components show their list prices.

A final inventory shows what a player held when the run ended. It cannot establish when the player bought an item or whether the item caused a win. The default ranking uses the lower endpoint of a 95% Wilson win interval. Ties favor more observations, then item ID. The app excludes unobserved items.

The **Recipes** tab also shows the selected cohort’s rank, win count, raw rate and lower confidence bound for every target and offer.

## Winning builds

Open **Builds** and select a hero. The group selector below the tabs applies to items and builds. Choose a full inventory or a core of three to five items. Choose 1, 2, 5 or 10 minimum appearances and sort by lower confidence bound, raw win rate or total wins. When no winning build meets the minimum, the next smaller qualifying core appears.

Click a card to track its missing items, or a flex row to add that option with its core. **Recipes** shows the missing targets. A single manual target replaces build tracking. Changing heroes clears it. The ranking includes losses and counts each combination once per player, regardless of slot order. Only items in the hero pool can contribute to modeled regular reroll odds.

## Read the recommendation

The calculator protects your reserve and checks the current shop cap. It prefers an affordable target, then a missing direct component from the recipe with the most parts already held. It counts duplicate components separately. If a target appears but costs too much, the app shows the shortfall.

The regular roll model draws without replacement from the hero's item and Antique pools. It applies Valve's round limits, escalating reroll price, upgrade weights, Antique modifier, affordability penalty and skipped-offer penalty. A hit means the next shop contains a target you can buy after the fee and reserve. The calculator recommends rolling only after you enter all regular offers and a hit is more likely than a miss, or the last shop has a positive hit chance. The limited slot is separate. These estimates cover the next shop and direct components. They do not forecast a full run.

## Compare your own choices

Choose the action you actually took under **Your choice**. Click **Log choice** to start or continue a run. Choose **Win** or **Loss** when the run ends. An unfinished run persists after closing the app. Finish that run before logging another hero.

The action menu shows wins and total runs for each comparable action. A match requires the same hero, patch, round, priced offers and affordable actions. Only the first matching decision in each completed run counts. Gold, owned items, difficulty and teammates can still differ. With all regular offers entered, personal results take precedence only if every available action has evidence and the leading 95% Wilson interval sits above every alternative.

On Linux the app stores choices, recommendations, outcomes and inventory observations in `$XDG_STATE_HOME/midway-oracle/runs.json`, defaulting to `~/.local/state/midway-oracle/runs.json`. Only one instance can write this history. The app sends no history or screenshots to a server.

## Connect Valve Game State Integration

1. Run `./midway --gsi-config` and save its output as `gamestate_integration_midway.cfg` in Dota's `game/dota/cfg/gamestate_integration/` directory. Keep any existing configuration you still need.
2. Add `-gamestateintegration` to Dota's launch options and restart Dota.
3. Check **Valve GSI**. Midway listens for local HTTP POST requests at `http://127.0.0.1:41905/gsi`. Uncheck the box to stop listening.

The feed can update hero, gold and recognized inventory slots. Enter the round and offers manually. During a logged run, the journal saves distinct GSI inventory snapshots as observations. An item appearing in a slot does not count as a purchase. Other local processes can post to the listener. The app rejects requests with browser origin headers and bodies larger than 256 KiB.

## Scan a screenshot

On Windows, put Tesseract with English language data on PATH. On Linux, install `tesseract-ocr` and `tesseract-ocr-eng`. Select a cropped English shop image and click **Scan screenshot**. Check the recognized names and set the discount yourself. The scanner fills empty regular slots only. It can miss stylized text or match unrelated names visible in a full screenshot. It does not capture your desktop.

## Build and test

Windows builds use PowerShell 7, Git Bash, jq, 7-Zip, LLVM, Visual Studio C++ tools, a Windows SDK and Bun. From the project root run `bash desktop/build.sh --snapshot-only`, then `./desktop/windows.ps1` in PowerShell. The build verifies pinned Blood and GTK archives, tests the engine and launches the packaged GUI. Run `bun scripts/verify-desktop.ts release/MidwayOracle/bin/MidwayOracle.exe` to check every ranking against the web app. See [the Windows workflow](../.github/workflows/windows.yml).

Use Blood 0.0.29 with Clang 18, LLD, Bun, jq, Bash and GTK 3 on Linux x86-64. Put `blood`, `clang` and `ld.lld` on your path. Run these commands at the repository root.

```sh
./desktop/build.sh
./desktop/.build/midway --summary
./desktop/.build/midway --rank 'Legion Commander'
./desktop/.build/midway
```

The script selects fields from `public/data/midway-data.json` and `public/data/inventories.json`, generates the ignored `snapshot.blood`, then checks, lints, tests and compiles the package. Rebuild after refreshing either snapshot. Set `MIDWAY_DATA` to an absolute directory to choose another snapshot pair. Set `MIDWAY_ALLOW_EMPTY=1` to build without inventory data during development.

The release executable runs from any directory. Use `--scan /path/to/shop.png` to check local OCR or `--rank 'Axe'` to print all-run Wilson rankings without opening a window.

At build time Bun prepares the public ranking tables and caches optional item artwork in the ignored build directory. Set `MIDWAY_NO_ART=1` for a network-free snapshot with text labels. The application runs in Blood and needs neither Bun nor a network connection. Use `--builds` to print default recommendations for all heroes.
