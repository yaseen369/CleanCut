// Downloads the speech model and keeps it in the browser, so the next visit starts quickly.

const FOLDER = new URL("./models/parakeet-110m/", import.meta.url).href;
const CACHE_NAME = "cleancut-model-3";
// GitHub allows files of up to 100 MB, so the main network is stored in pieces.
const FILES = {
  hearing: ["model.int8.onnx.part0", "model.int8.onnx.part1", "model.int8.onnx.part2"],
  memory: ["memory.int8.onnx"],
  joiner: ["joiner.int8.onnx"],
  tokens: ["tokens.json"],
};
const TOTAL_BYTES = 137028507;

// Returns the files as Blobs, which every worker can read without copying them around.
export async function loadModel(onProgress) {
  let loaded = 0;
  const onBytes = (count) => {
    loaded += count;
    onProgress(Math.min(1, loaded / TOTAL_BYTES));
  };

  removeOldCaches();
  const files = await Promise.all(
    Object.entries(FILES).map(async ([name, pieces]) => {
      return [name, new Blob(await Promise.all(pieces.map((piece) => loadFile(piece, onBytes))))];
    }),
  );
  if (loaded !== TOTAL_BYTES) {
    throw new Error("The speech model didn't download completely. Reload the page and try again.");
  }
  return Object.fromEntries(files);
}

async function loadFile(name, onBytes) {
  const cache = await globalThis.caches?.open(CACHE_NAME).catch(() => null);
  const saved = await cache?.match(FOLDER + name).catch(() => null);
  if (saved) {
    const bytes = await saved.arrayBuffer();
    onBytes(bytes.byteLength);
    return bytes;
  }

  const response = await fetch(FOLDER + name).catch(() => null);
  if (!response?.ok) {
    throw new Error("The speech model couldn't be downloaded. Check your connection and try again.");
  }

  const reader = response.body.getReader();
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    chunks.push(value);
    onBytes(value.length);
  }

  const blob = new Blob(chunks);
  // Saving a copy must not hold up the video. A full disk or a private window only means no copy is kept.
  cache?.put(FOLDER + name, new Response(blob)).catch(() => {});
  return blob;
}

// Frees the space used by the speech models of earlier versions.
async function removeOldCaches() {
  try {
    const names = await caches.keys();
    names
      .filter((name) => name === "transformers-cache" || (name.startsWith("cleancut-") && name !== CACHE_NAME))
      .forEach((name) => caches.delete(name));
  } catch {
    // Nothing to clean up where storage is blocked.
  }
}
