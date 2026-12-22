// Runs speech recognition (Whisper) in a background worker, using only files served with this site.
import { env, pipeline } from "./vendor/transformers.js";

const SAMPLE_RATE = 16000;
const MAX_SEGMENT = 28 * SAMPLE_RATE;
const MIN_SEGMENT = 18 * SAMPLE_RATE;
const WINDOW = SAMPLE_RATE / 10;
const SILENCE_LEVEL = 0.002;
// Whisper reports words slightly late. Measured at 0.1 to 0.35 seconds on test recordings.
const TIMESTAMP_LAG = 0.15;

env.allowRemoteModels = false;
env.allowLocalModels = true;
// A path, not a full URL: the library ignores local files that are given as full URLs.
env.localModelPath = new URL("./models/", import.meta.url).pathname;
env.backends.onnx.wasm.wasmPaths = {
  wasm: new URL("./vendor/ort-wasm-simd-threaded.wasm", import.meta.url).href,
};

let recognizer;

self.onmessage = async ({ data: audio }) => {
  try {
    recognizer ||= await loadRecognizer();
    self.postMessage({ type: "result", ...(await transcribe(audio)) });
  } catch (error) {
    console.error(error);
    self.postMessage({ type: "error", message: error?.message || String(error) });
  }
};

function loadRecognizer() {
  const files = new Map();
  self.postMessage({ type: "loading", fraction: 0 });

  return pipeline("automatic-speech-recognition", "whisper-base.en", {
    device: "wasm",
    dtype: "q8",
    progress_callback: ({ status, file, loaded, total }) => {
      if (status !== "progress" || !total) {
        return;
      }

      files.set(file, { loaded, total });
      const sums = [...files.values()].reduce(
        (sum, item) => ({ loaded: sum.loaded + item.loaded, total: sum.total + item.total }),
        { loaded: 0, total: 0 },
      );
      self.postMessage({ type: "loading", fraction: sums.loaded / sums.total });
    },
  });
}

async function transcribe(audio) {
  const words = [];
  let start = 0;

  while (start < audio.length) {
    self.postMessage({ type: "progress", fraction: start / audio.length });
    const end = findSegmentEnd(audio, start);
    const segment = audio.subarray(start, end);

    // Whisper invents words when it is given silence, so quiet segments are skipped.
    if (loudestWindow(segment) > SILENCE_LEVEL) {
      const offset = start / SAMPLE_RATE - TIMESTAMP_LAG;
      const limit = end / SAMPLE_RATE;
      const { chunks = [] } = await recognizer(segment, { return_timestamps: "word" });
      for (const { text, timestamp } of chunks) {
        const from = Math.min(Math.max(0, offset + (timestamp[0] ?? 0)), limit);
        const to = Math.min(offset + (timestamp[1] ?? timestamp[0] + 0.5), limit);
        words.push({ word: text.trim(), start: from, end: Math.max(from, to) });
      }
    }

    start = end;
  }

  return { words, text: words.map((item) => item.word).join(" ") };
}

// Whisper hears at most 30 seconds at a time. Cut at the quietest moment so words stay whole.
function findSegmentEnd(audio, start) {
  if (audio.length - start <= MAX_SEGMENT) {
    return audio.length;
  }

  let quietest = Infinity;
  let end = start + MAX_SEGMENT;
  for (let at = start + MIN_SEGMENT; at + WINDOW <= start + MAX_SEGMENT; at += WINDOW / 2) {
    const level = windowLevel(audio, at);
    if (level < quietest) {
      quietest = level;
      end = at + WINDOW / 2;
    }
  }

  return end;
}

function loudestWindow(audio) {
  let loudest = 0;
  for (let at = 0; at < audio.length; at += WINDOW) {
    loudest = Math.max(loudest, windowLevel(audio, at));
  }

  return loudest;
}

function windowLevel(audio, at) {
  const end = Math.min(at + WINDOW, audio.length);
  let sum = 0;
  for (let index = at; index < end; index += 1) {
    sum += audio[index] ** 2;
  }

  return Math.sqrt(sum / (end - at));
}
