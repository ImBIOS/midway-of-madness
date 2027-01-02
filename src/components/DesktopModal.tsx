import { useEffect, useRef } from 'react';

interface Props {
  open: boolean;
  onClose: () => void;
  onOpenHudMode: () => void;
  onRunDemoGsi: () => void;
}

export function DesktopModal({open,onClose,onOpenHudMode,onRunDemoGsi}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  if (!open) return null;
  return <dialog ref={ref} onCancel={onClose} aria-labelledby="desktop-title"
    className="m-auto max-w-md rounded-2xl border border-white/15 bg-[#17121d] p-6 text-sm leading-relaxed text-white backdrop:bg-black/70">
    <h2 id="desktop-title" className="text-xl font-bold text-[#ffe29a]">Midway Oracle · Blood desktop</h2>
    <p className="my-3">Compare observed hero inventories and plan your next shop action offline. The native Linux build includes its own data snapshot and keeps your run journal on this computer.</p>
    <a href="https://imbios.github.io/midway-of-madness/downloads/midway-linux-x86_64.tar.gz"
      className="mb-2 inline-block rounded-lg bg-[#5eead4] px-3 py-2 font-bold text-black">Download Linux x86-64</a>
    <a className="ml-2 underline" href="https://imbios.github.io/midway-of-madness/downloads/SHA256SUMS">Checksum</a>
    <a className="block text-[#5eead4] underline" href="https://github.com/ImBIOS/midway-of-madness/tree/main/desktop" target="_blank" rel="noreferrer">Build instructions and supported features</a>
    <div className="mt-5 flex flex-wrap gap-3">
      <button onClick={()=>{onClose();onOpenHudMode();}}>Compact web HUD</button>
      <button onClick={()=>{onClose();onRunDemoGsi();}}>Try demo data</button>
      <button className="ml-auto text-[#ffe29a]" onClick={onClose}>Close</button>
    </div>
  </dialog>;
}
