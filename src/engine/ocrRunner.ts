import type { Worker } from 'tesseract.js';

let workerPromise: Promise<Worker> | null = null;

function resolveLocalOcrBaseUrl(): string {
  if (typeof window === 'undefined') {
    return './ocr';
  }
  const base = new URL('./ocr/', window.location.href);
  return base.href.replace(/\/$/, '');
}

async function getOcrWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const ocrBase = resolveLocalOcrBaseUrl();
      const worker = await createWorker('eng', 1, {
        workerBlobURL: false,
        workerPath: `${ocrBase}/worker.min.js`,
        corePath: `${ocrBase}/tesseract-core-lstm.wasm.js`,
        langPath: ocrBase,
      });
      return worker;
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

export async function terminateOcrWorker(): Promise<void> {
  if (!workerPromise) return;
  const pending = workerPromise;
  workerPromise = null;
  try {
    const w = await pending;
    await w.terminate();
  } catch {
    return;
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read screenshot image'));
    reader.readAsDataURL(blob);
  });
}

async function preprocessImageForDarkHud(source: string | Blob): Promise<string> {
  if (typeof document === 'undefined') {
    return typeof source === 'string' ? source : '';
  }

  const objectUrl = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode screenshot image'));
      el.src = objectUrl;
    });

    const maxWidth = 1600;
    const scale =
      img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : img.naturalWidth < 900 ? 1.5 : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return typeof source === 'string' ? source : await blobToDataUrl(source);
    }

    ctx.drawImage(img, 0, 0, width, height);
    const frame = ctx.getImageData(0, 0, width, height);
    const data = frame.data;

    let lumSum = 0;
    const pixelCount = width * height;
    for (let i = 0; i < data.length; i += 4) {
      lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    const avgLum = lumSum / Math.max(1, pixelCount);
    const isDarkUi = avgLum < 120;

    for (let i = 0; i < data.length; i += 4) {
      let lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (isDarkUi) {
        lum = 255 - lum;
      }
      const contrasted = lum < 145 ? Math.max(0, (lum - 30) * 1.15) : Math.min(255, lum * 1.18);
      data[i] = contrasted;
      data[i + 1] = contrasted;
      data[i + 2] = contrasted;
      data[i + 3] = 255;
    }

    ctx.putImageData(frame, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    if (typeof source !== 'string') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function runLocalOcrOnImage(
  source: string | Blob,
  onStatus?: (message: string) => void
): Promise<string> {
  onStatus?.('Preparing Dota 2 HUD contrast...');
  const prepared = await preprocessImageForDarkHud(source);
  onStatus?.('Running local offline OCR...');
  const worker = await getOcrWorker();
  const {
    data: { text },
  } = await worker.recognize(prepared);
  return text ?? '';
}
