import { winInterval } from './draftStats';
import type { Cohort, Counts, InventorySample } from './inventoryRanks';

export type BuildSort = 'confidence' | 'wins' | 'popular';
export type Build = Counts & { ids: string[]; low: number };
export const sizes = [6,5,4,3] as const;
export const minimums = [1,2,5,10] as const;

export function buildTable(sample: InventorySample | undefined, cohort: Cohort) {
  const offset = {all:0,longRuns:2,highRank:4}[cohort];
  const table = new Map<string,Build>();
  let games = 0, wins = 0;
  for (const [key,bins] of Object.entries(sample?.bags ?? {})) {
    const n = bins[offset], w = bins[offset+1];
    const ids = key.split('|');
    if (!n || w < 0 || w > n || ids.length !== 6) continue;
    games += n;
    wins += w;
    // Deduplicate equivalent subsets when a player held several copies.
    const seen = new Set<string>();
    for (let mask=1;mask<64;mask++) {
      const parts = ids.filter((_,i)=>mask & (1<<i));
      if (parts.length < 3) continue;
      const k = parts.join('|');
      if (seen.has(k)) continue;
      seen.add(k);
      const row = table.get(k) ?? {ids:parts,games:0,wins:0,low:0};
      row.games += n;
      row.wins += w;
      table.set(k,row);
    }
  }
  for (const row of table.values()) row.low = winInterval(row.wins,row.games)!.low;
  return {table,games,wins};
}

export function winningBuilds({table}: ReturnType<typeof buildTable>, sort: BuildSort, min: number) {
  const score = (r:Build)=>sort==='popular' ? r.wins : sort==='wins' ? r.wins/r.games : r.low;
  const order = (a:Build,b:Build)=>score(b)-score(a) || b.games-a.games ||
    a.ids.join('|').localeCompare(b.ids.join('|'));
  const groups: Build[][] = [[],[],[],[]];
  for (const r of table.values()) {
    if (!r.wins || r.games<min) continue;
    const group=groups[6-r.ids.length];
    group.push(r);
    group.sort(order);
    if (group.length>3) group.pop();
  }
  return groups.map(group=>group.map(row=>{
    const flex: Build[]=[];
    if (row.ids.length<6) {
      for (const candidate of table.values()) {
        if (candidate.ids.length!==row.ids.length+1 || candidate.games<min || !candidate.wins) continue;
        const rest=candidate.ids.slice();
        for (const id of row.ids) {
          const i=rest.indexOf(id);
          if(i===-1) break;
          rest.splice(i,1);
        }
        if (rest.length===1) flex.push({...candidate,ids:rest});
      }
    }
    return {...row,flex:flex.sort(order).slice(0,3)};
  }));
}
