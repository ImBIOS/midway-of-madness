# Midway Oracle

Data-driven tactical companion for Dota 2 Midway of Madness (Dark Carnival Act II).

Live app: [https://imbios.github.io/midway-of-madness/](https://imbios.github.io/midway-of-madness/)

## What it solves

- **Shop advisor.** Computes exact roll weights from Valve's `dark_carnival_game_mode.vdata` constants (12x upgrade bait multiplier, 0.75x antique upgrade effectiveness, 0.05x skipped-affordable penalty, 0.04x normal vs 0.20x reroll unaffordable weights, and per-round item cost caps). Evaluates regular slots, Limited-Time Offers, Extra Lives, and quadratic reroll timing.
- **Event NPC offer advisor.** Rates every offer across all 16 Funhouse Event NPCs (Fortuna, Eggmund, Zappy, Doozy, Asmodeal, Keeno, Splashy, Tubby, Bashy, Pogo, Ditto, Recycleseus, Shifty, Smitty, Rubick, and Crumpy) using your active hero, difficulty, round, gold, lives, and Eldritch curse state.
- **Hero picker and 4-player synergy draft.** Ranks all 31 heroes by teammate-adjusted strength and Divine+ win rate from millions of recent OpenDota public runs, with all 465 pairwise hero synergies and top and bottom 4-hero squads.
- **Antiques, souvenirs, augments, and Strange Exchange.** Shows each hero's Valve item pool, Antique recipes (`ExcludeInCraftables` shop recipe flags), 16 core and 16 flex souvenirs with linked souvenir augments, and Strange Exchange Cogs point math.

## Daily data pipeline

GitHub Actions runs `.github/workflows/daily-update-and-deploy.yml` every day at `04:00 UTC`.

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

Build the production bundle with `bun run build`.

## Feedback and issues

Open a GitHub issue at [ImBIOS/midway-of-madness/issues](https://github.com/ImBIOS/midway-of-madness/issues) to report a wrong mechanic, request a hero or NPC rule change, or suggest a feature.
