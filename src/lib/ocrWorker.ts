import { createWorker, Worker } from 'tesseract.js';

let workerPromise: Promise<Worker> | null = null;
let workerFailed = false;

async function getOcrWorker(): Promise<Worker | null> {
  if (workerFailed) return null;
  if (!workerPromise) {
    workerPromise = createWorker('eng').catch((err) => {
      console.warn('Local OCR worker unavailable, using visual/filename heuristics:', err);
      workerFailed = true;
      workerPromise = null;
      throw err;
    });
  }
  try {
    return await workerPromise;
  } catch {
    return null;
  }
}

export async function recognizeScreenshotText(dataUrl: string): Promise<string | null> {
  try {
    const worker = await getOcrWorker();
    if (!worker) return null;
    const {
      data: { text },
    } = await worker.recognize(dataUrl);
    return text?.trim() || '';
  } catch (err) {
    console.warn('OCR recognition skipped for item:', err);
    return null;
  }
}

export async function terminateOcrWorker(): Promise<void> {
  if (workerPromise) {
    try {
      const w = await workerPromise;
      await w.terminate();
    } catch {
      // Ignore termination errors
    } finally {
      workerPromise = null;
    }
  }
}
