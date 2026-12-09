// YOLO11n in the browser through onnxruntime-web: WebGPU when the browser has it, WebAssembly otherwise.
import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.webgpu.min.mjs";
ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";

const SIZE = 640;
export const KINDS = { 0: "person", 32: "ball", 34: "bat", 38: "racket" };   // the COCO classes this tool uses

export async function load(onProgress) {
  const res = await fetch("models/yolo11n.onnx");
  if (!res.ok) throw new Error("Could not download the model");
  const total = +res.headers.get("content-length") || 10_700_000, reader = res.body.getReader(), parts = [];
  for (let got = 0; ;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onProgress?.(Math.min(1, got / total)); }
  const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
  let session, backend = "WebGPU";
  try { if (!navigator.gpu) throw 0; session = await ort.InferenceSession.create(bytes, { executionProviders: ["webgpu"] }); }
  catch { backend = "WebAssembly"; session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] }); }
  return { session, backend };
}

const canvas = new OffscreenCanvas(SIZE, SIZE), ctx = canvas.getContext("2d", { willReadFrequently: true });
const input = new Float32Array(3 * SIZE * SIZE);

// Returns [{kind, score, box:[x1,y1,x2,y2] in 0..1, color:[r,g,b]}]
export async function detect(model, source, sw, sh, minScore) {
  const scale = Math.min(SIZE / sw, SIZE / sh), w = Math.round(sw * scale), h = Math.round(sh * scale), ox = (SIZE - w) / 2, oy = (SIZE - h) / 2;
  ctx.fillStyle = "#727272"; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.drawImage(source, 0, 0, sw, sh, ox, oy, w, h);
  const px = ctx.getImageData(0, 0, SIZE, SIZE).data, n = SIZE * SIZE;
  for (let i = 0; i < n; i++) { input[i] = px[i * 4] / 255; input[n + i] = px[i * 4 + 1] / 255; input[2 * n + i] = px[i * 4 + 2] / 255; }
  const out = await model.session.run({ [model.session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, SIZE, SIZE]) });
  const { data, dims } = out[model.session.outputNames[0]], count = dims[2];

  const found = [];
  for (let i = 0; i < count; i++) {
    for (const cls of [0, 32, 34, 38]) {
      const score = data[(4 + cls) * count + i];
      if (score < (cls === 0 ? minScore : Math.min(minScore, 0.2))) continue;          // balls are small and score low, so they get a lower bar
      const cx = data[i], cy = data[count + i], bw = data[2 * count + i], bh = data[3 * count + i];
      found.push({ cls, score, raw: [cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2] });
    }
  }
  found.sort((a, b) => b.score - a.score);
  const keep = [];
  for (const f of found) {
    if (keep.some((k) => k.cls === f.cls && overlap(k.raw, f.raw) > 0.5)) continue;
    keep.push(f);
    if (keep.length >= 80) break;
  }
  return keep.map((f) => {
    const [x1, y1, x2, y2] = f.raw;
    return { kind: KINDS[f.cls], score: f.score, color: f.cls === 0 ? shirt(px, x1, y1, x2, y2) : null,
      box: [(x1 - ox) / w, (y1 - oy) / h, (x2 - ox) / w, (y2 - oy) / h].map((v) => Math.min(1, Math.max(0, v))) };
  });
}

function overlap(a, b) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return w <= 0 || h <= 0 ? 0 : (w * h) / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - w * h);
}
// Average colour of the chest: the middle of the box, below the head and above the shorts.
function shirt(px, x1, y1, x2, y2) {
  const w = x2 - x1, h = y2 - y1, ax = Math.max(0, Math.round(x1 + w * 0.3)), bx = Math.min(SIZE - 1, Math.round(x2 - w * 0.3));
  const ay = Math.max(0, Math.round(y1 + h * 0.2)), by = Math.min(SIZE - 1, Math.round(y1 + h * 0.45));
  let r = 0, g = 0, b = 0, c = 0;
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) { const i = (y * SIZE + x) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; c++; }
  return c ? [r / c, g / c, b / c] : null;
}
