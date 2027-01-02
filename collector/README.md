# Midway final inventories

Run `bun collector/collect.ts 250` from the project root. The optional number limits the next batch to 1–2,500 match requests and defaults to 250. Run one writer per checkout. No API key or database is needed.

The command reads `public/data/midway-data.json` and atomically replaces `public/data/inventories.json` after a successful batch. Keep the latter file between runs. Its `sample.throughMatchId` marks the upper edge of the sampled window. A fresh checkout with that snapshot can continue without the original cache.

## Sampling

1. Ask OpenDota Explorer for the maximum public match ID. Skip the newest 300,000 IDs to give longer runs time to finish. New starts can disproportionately represent short losses.
2. Randomly sample up to the requested limit from the preceding 100,000 IDs, excluding any previously sampled window. Select mode 19, lobby 12, at least 180 seconds and four nonzero Radiant heroes. The cursor advances over the whole window, including unsampled IDs. This is a sample, not a complete history.
3. Read [OpenDota match details](https://api.opendota.com/api) for each ID. The Explorer join to player_matches returned no players for 5,000 recent event matches. Check the match ID, mode, lobby, duration, result and four heroes against the Explorer row. Skip missing or incomplete matches. Count a Radiant victory as a win for all four heroes.
4. Resolve final inventory slots 0–5 against Valve's base and Dark Carnival ability ID files in [GameTracking-Dota2](https://github.com/SteamDatabase/GameTracking-Dota2), pinned to the catalog's Valve commit. Exclude empty slots. Keep only item IDs in the catalog. Report occupied slots outside the catalog in `sample.unmappedSlots`.

The collector spaces requests by at least 1.1 seconds, backs off on HTTP 429 and server errors, and stops when the daily quota runs out. After an interruption, rerun the same command when quota is available. The pending random selection and completed match records live under ignored `collector/.cache/`. A pending batch retains its original size even if the next invocation specifies a different limit. Match records contain the match ID, start time, outcome, duration, average rank, heroes and slot IDs. The collector never saves raw player records or account identifiers.

If the Valve revision changes, the collector stops before combining different versions. To start a fresh sample, archive the existing snapshot and cache outside the checkout first. The previous sample remains usable with its matching catalog.

## Reading the numbers

- `matches` counts complete matches. Hero keys are catalog internal names. Each match contributes four hero games. The sum of hero wins equals four times `sample.wins`.
- Each hero's `items` uses catalog item IDs. Repeated copies count once per player. The same rule applies to `pairs`, keyed by two distinct IDs sorted lexicographically and joined with `|`.
- Hero and item `durationSec` values sum match durations. Divide by games for the mean. `highRank` counts matches with average rank tier at least 70. `longRuns` counts matches lasting at least 35 minutes. These cohorts overlap. Unknown ranks contribute only to the overall and applicable duration counts.
- `generatedAt` is UTC ISO time. `sample.firstStart` and `sample.lastStart` are Unix seconds.
- A final item can reflect how long a team survived and what it could afford. These observations support comparisons within cohorts. They cannot establish purchase order or the effect of buying an item.

Run `bun test collector/collector.test.ts` for offline checks.

When OpenDota supplies a purchase log, the collector keeps the earliest nonnegative timestamp per mapped item per hero appearance. Purchases are separate from final possessions. The coverage denominator counts only player records checked by this collector version, excluding older cache entries. Missing logs supply no purchase evidence.

## Check how rankings carry over

The following example fixes each hero’s top three using 250 matches. It subtracts those initial counts from a larger snapshot from the same sample to score the remaining 1,000 matches. Use a checkout with the matching Valve catalog.

```sh
git show 809d21b:public/data/inventories.json > /tmp/midway-training.json
git show c890f32:public/data/inventories.json > /tmp/midway-combined.json
bun scripts/check-ranking-sample.ts /tmp/midway-training.json /tmp/midway-combined.json
```

In that check, 1,853 of 2,849 held-out appearances of lower-bound picks came from winning teams (65.0%). The raw-rate sort yielded 718 of 1,124 (63.9%), and frequency yielded 2,678 of 4,228 (63.3%). Every lower-bound pick appeared again. Five raw-rate picks had no further observations.

Each selected hero–item pair present at the end counts once per player. Several pairs can share a match and outcome. This is a descriptive check on one sampling window. Different methods cover different items, and survival affects what players can afford. These results cannot establish a purchase advantage or predict the outcome of a shop decision.

## Full inventories

Each hero’s `bags` map counts only matches with six occupied, mapped slots. Keys sort all six IDs, preserving repeated copies. The six values are games and wins for all runs, games and wins for 35+ minutes, then games and wins for rank tier 70+. Cohorts overlap. Empty and unknown slots never create synthetic builds. Losses count in every win-rate denominator.

The web and desktop snapshots derive three-, four- and five-item cores by enumerating subsets of these bags. Each core counts at most once per hero per match. Flex records count the core plus one additional item. They do not assume the alternatives were all present together. No individual player identifiers are published.
