def group($key): if $key == "all" then . else .[$key] end;
def cohort($key; $ids):
  (group($key)) as $totals |
  {games: ($totals.games // 0), wins: ($totals.wins // 0),
   records: [(.items // {}) | to_entries[] |
      select(.key as $id | $ids | has($id)) |
      .key as $id | .value | group($key) |
      select(.games > 0 and .wins >= 0 and .wins <= .games) |
      {id: $id, games, wins}]};

def display_name:
  if .name == "Dagon" then "Dagon " + (.id | split("_")[2] // "1")
  elif (.name == "Boots of Bearing" or .name == "Tranquil Boots") and (.id | startswith("item_dc_"))
  then .name + " (DC)" else .name end;

$sample[0] as $inventory |
INDEX(.items[]; .id) as $ids |
if (.heroes | length) == 0 or (.rounds | length) != 15 or ($inventory.heroes | type) != "object"
then error("Invalid Midway snapshot") else . end |
{
  generated: $inventory.generatedAt, patch: .meta.patchLabel,
  matches: $inventory.matches,
  heroes: [.heroes[] | $inventory.heroes[.internalName] as $stats |
    {id: .internalName, name, pool: (.itemPool + .antiquePool | unique),
     samples: [("all", "longRuns", "highRank") as $key | $stats | cohort($key; $ids)]}] | sort_by(.name),
  items: [.items[] | {id, name: display_name, cost: (.cost // 0), antique: .isAntique,
    recipes: (if (.recipes | length) > 0 then [.recipes[] | {parts: .components, fee: .recipeCost}]
              elif (.components | length) > 0 then [{parts: .components, fee: null}]
              else [] end)}] | sort_by(.name),
  rounds: [.rounds[] | {name, shop: .hasShopkeeper, minimum: .shopMinItemCost,
    maximum: .shopMaxItemCost, base: .rerollBaseCost}],
  shop: (.shopConfig | {discount: .priceDiscountPct, special: .limitedTimeDiscountPct,
    step: .rerollEscalatingCost, quadratic: .rerollQuadraticCost, slots: .maxRegularItems,
    antique: .antiqueWeightMultiplier, upgrade: .upgradeWeightMultiplier,
    effectiveness: .antiqueUpgradeEffectiveness, expensive: .notAffordableRerollWeightMultiplier,
    skipped: .skippedAffordableWeightMultiplier})
}
