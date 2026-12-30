import type { EvaluatedNpc } from '../engine/npcAdvisor';
import type { OcrScanResult } from '../engine/ocrMatcher';
import type { MidwayDataset } from '../types/midway';
import { ItemSummary } from './ItemRecipeTree';

export function NpcDecision({ dataset, entry }: { dataset: MidwayDataset; entry: EvaluatedNpc }) {
  const pick = entry.offers.find((offer) => offer.id === entry.recommendedOfferId);
  const skip = entry.verdict === 'SKIP';
  return (
    <div className="min-w-0 space-y-1 text-xs leading-relaxed text-[#e6dff0]">
      <p className="font-bold text-[#fff6e5]">
        {skip ? 'Skip these offers' : pick ? `Choose “${pick.label}”` : entry.headline}
      </p>
      {pick?.description && <p><strong className="text-[#e2b154]">Offer</strong> · {pick.description}</p>}
      <p><strong className="text-[#7cf3e2]">Our reasoning</strong> · {entry.reasoning}</p>
      {pick?.items.map((item) => <ItemSummary key={item.id} dataset={dataset} item={item} />)}
    </div>
  );
}

export function ScanAdvice({ dataset, scan }: { dataset: MidwayDataset; scan: OcrScanResult }) {
  return (
    <div className="mt-2 space-y-2 text-xs leading-relaxed text-[#e6dff0]">
      {scan.matchedNpc ? (
        <NpcDecision dataset={dataset} entry={scan.matchedNpc} />
      ) : (
        <p><strong className="text-[#7cf3e2]">Guide</strong> · {scan.recommendation}</p>
      )}
      {scan.matchedItems.map((item) => (
        <div key={item.id} className="min-w-0 rounded-md border border-white/15 bg-white/5 p-2">
          <ItemSummary dataset={dataset} item={item} />
        </div>
      ))}
      {scan.matchedSouvenirs.length > 0 && (
        <p>We prefer core souvenirs, then flexible options. Within each pool we use the text match, then the number of linked augments.</p>
      )}
      {scan.matchedSouvenirs.map(({ souvenir, rank, reason }) => (
        <div key={souvenir.id} className="flex items-start gap-2 rounded-md bg-white/5 p-2">
          {souvenir.imgUrl && <img src={souvenir.imgUrl} alt="" className="h-6 w-6 rounded object-cover" />}
          <p><strong>#{rank} {souvenir.name}</strong> · {reason}</p>
        </div>
      ))}
      {scan.matchedAugments.length > 0 && (
        <p>We favor hero abilities, extra levels and faster casts. These are guide preferences.</p>
      )}
      {scan.matchedAugments.map(({ augment, rank, title, detail, reason }) => (
        <div key={augment.id} className="flex items-start gap-2 rounded-md bg-white/5 p-2">
          {augment.imgUrl && <img src={augment.imgUrl} alt="" className="h-6 w-6 rounded object-cover" />}
          <div>
            <strong>#{rank} {title}</strong>
            <p>{detail}</p>
            <p className="text-[#7cf3e2]">{reason}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
