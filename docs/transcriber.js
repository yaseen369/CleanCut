// Runs the speech model in a background worker, using only files served with this site.
//
// Receives { type: "listen", audio, phrases } and { type: "search", phrases }.
// Sends "loading", "progress", "heard" (new words and hits), "done", "hits" (after a search) and "error".
import * as ort from "./vendor/onnxruntime.js";
import { BANDS, getFeatures } from "./features.js";
import { levelLoudness } from "./leveler.js";
import { Spotter } from "./spotter.js";

const SAMPLE_RATE = 16000;
const FRAME_SECONDS = 0.08;
// The sound is read in parts. Each part also hears a little of its neighbours, so no word is cut in half.
const PART_SECONDS = 24;
const OVERLAP_SECONDS = 2;

const MODEL_FOLDER = new URL("./models/parakeet-ctc-110m/", import.meta.url).href;
// GitHub allows files of up to 100 MB, so the model is stored in pieces.
const MODEL_FILES = ["model.int8.onnx.part0", "model.int8.onnx.part1", "model.int8.onnx.part2"];
const MODEL_BYTES = 131652171;
const CACHE_NAME = "cleancut-parakeet-ctc-110m-1";

ort.env.wasm.wasmPaths = { wasm: new URL("./vendor/ort-wasm-simd-threaded.wasm", import.meta.url).href };

let model;
// What the model heard in each part, kept so that a changed word list can be searched at once.
let parts = [];
let phrases = [];

self.onmessage = async ({ data }) => {
  try {
    phrases = data.phrases;
    if (data.type === "listen") {
      parts = [];
      model ||= await loadModel();
      await listen(data.audio);
      self.postMessage({ type: "done" });
    } else if (model) {
      const compiled = compile(phrases);
      self.postMessage({ type: "hits", hits: parts.flatMap((part) => findHits(part, compiled)) });
    }
  } catch (error) {
    console.error(error);
    self.postMessage({ type: "error", message: error?.message || String(error) });
  }
};

async function listen(sound) {
  const audio = levelLoudness(sound);
  const partLength = PART_SECONDS * SAMPLE_RATE;
  const overlap = OVERLAP_SECONDS * SAMPLE_RATE;

  for (let start = 0; start < audio.length; start += partLength) {
    self.postMessage({ type: "progress", fraction: start / audio.length });
    const from = Math.max(0, start - overlap);
    const sound = audio.subarray(from, Math.min(audio.length, start + partLength + overlap));
    const part = {
      heard: await hear(sound),
      offset: from / SAMPLE_RATE,
      start: start / SAMPLE_RATE,
      end: start + partLength >= audio.length ? Infinity : (start + partLength) / SAMPLE_RATE,
    };
    parts.push(part);
    // Lets a changed word list arrive while a long video is still being read.
    await new Promise((resolve) => setTimeout(resolve));
    self.postMessage({
      type: "heard",
      words: model.spotter.readWords(part.heard).map((word) => toSeconds(word, part)).filter((word) => isInside(word, part)),
      hits: findHits(part, compile(phrases)),
    });
  }
}

async function hear(sound) {
  const { features, frames } = getFeatures(sound);
  const { session, spotter } = model;
  const [signal, length] = session.inputNames;
  const results = await session.run({
    [signal]: new ort.Tensor("float32", features, [1, BANDS, frames]),
    [length]: new ort.Tensor("int64", BigInt64Array.of(BigInt(frames)), [1]),
  });
  const output = results[session.outputNames[0]];
  return spotter.prepare(output.data, output.dims[1]);
}

function compile(list) {
  return list.map((phrase) => model.spotter.compile(phrase)).filter(({ arcs }) => arcs.length);
}

function findHits(part, compiled) {
  return model.spotter
    .findAll(part.heard, compiled)
    .map((hit) => toSeconds(hit, part))
    .filter((hit) => isInside(hit, part));
}

function toSeconds({ word, first, last }, { offset }) {
  return { word, start: offset + first * FRAME_SECONDS, end: offset + (last + 1) * FRAME_SECONDS };
}

// Neighbouring parts both hear the overlap. Each word belongs to the part that holds its middle.
function isInside({ start, end }, part) {
  const middle = (start + end) / 2;
  return middle >= part.start && middle < part.end;
}

async function loadModel() {
  self.postMessage({ type: "loading", fraction: 0 });
  // Frees the space used by the speech model of earlier versions.
  self.caches?.delete("transformers-cache").catch(() => {});

  let loaded = 0;
  const onBytes = (count) => {
    loaded += count;
    self.postMessage({ type: "loading", fraction: Math.min(1, loaded / MODEL_BYTES) });
  };
  const [tokens, ...pieces] = await Promise.all([
    fetchFile("tokens.json").then((response) => response.json()),
    ...MODEL_FILES.map((name) => loadPiece(name, onBytes)),
  ]);

  const bytes = new Uint8Array(await new Blob(pieces).arrayBuffer());
  if (bytes.length !== MODEL_BYTES) {
    throw new Error("The speech model didn't download completely. Reload the page and try again.");
  }

  const session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
  return { session, spotter: new Spotter(tokens) };
}

async function fetchFile(name) {
  const response = await fetch(MODEL_FOLDER + name);
  if (!response.ok) {
    throw new Error("The speech model couldn't be downloaded. Check your connection and try again.");
  }
  return response;
}

// Keeps downloaded pieces in the browser, so the next visit starts quickly.
async function loadPiece(name, onBytes) {
  const cache = await self.caches?.open(CACHE_NAME).catch(() => null);
  const saved = await cache?.match(MODEL_FOLDER + name);
  if (saved) {
    const blob = await saved.blob();
    onBytes(blob.size);
    return blob;
  }

  const reader = (await fetchFile(name)).body.getReader();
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
  await cache?.put(MODEL_FOLDER + name, new Response(blob)).catch(() => {});
  return blob;
}
