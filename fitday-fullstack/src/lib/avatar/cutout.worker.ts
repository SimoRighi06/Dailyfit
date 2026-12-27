/**
 * Worker dello scontorno: esegue U-2-Netp (public/models/u2netp.onnx) fuori dal thread della pagina.
 * Riceve il tensore 1×3×320×320 già normalizzato e restituisce la maschera 320×320 (0–255).
 */
import * as ort from "onnxruntime-web/wasm";

export const CUTOUT_SIZE = 320;

type Request = { id: number; input: Float32Array };

ort.env.wasm.numThreads = 1; // il sito non è cross-origin isolated: niente thread

let session: Promise<ort.InferenceSession> | null = null;
let queue: Promise<unknown> = Promise.resolve(); // la sessione accetta una sola esecuzione alla volta

async function run({ id, input }: Request) {
  try {
    session ??= ort.InferenceSession.create("/models/u2netp.onnx?v=1").catch((e) => {
      session = null;
      throw e;
    });
    const s = await session;
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, CUTOUT_SIZE, CUTOUT_SIZE]) });
    const data = out[s.outputNames[0]].data as Float32Array;
    let min = Infinity, max = -Infinity;
    for (const v of data) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const mask = new Uint8Array(CUTOUT_SIZE * CUTOUT_SIZE);
    for (let i = 0; i < mask.length; i++) mask[i] = ((data[i] - min) / (max - min || 1)) * 255;
    self.postMessage({ id, mask });
  } catch (e) {
    self.postMessage({ id, error: e instanceof Error ? e.message : String(e) });
  }
}

self.onmessage = (event: MessageEvent<Request>) => {
  queue = queue.then(() => run(event.data));
};
